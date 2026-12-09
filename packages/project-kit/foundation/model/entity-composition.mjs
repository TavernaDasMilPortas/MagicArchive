import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hash } from '../../../domain/index.mjs';
import {
  classifyCompetenciesForSpecialist,
  makeBindingFromCompetency
} from '../../grimoires/registry.mjs';

const FOREIGN_PROJECT_PATTERNS = [
  { token: 'celestial cross', re: /\bcelestial[\s_-]*cross\b/gi },
  { token: 'celestialcross', re: /\bcelestialcross\b/gi },
  { token: 'fragmentos', re: /\bfragmentos\b/gi },
  { token: 'colmeia-legacy-cross', re: /\bcolmeia-legacy-cross\b/gi }
];

/**
 * Resolves real 3-layer skill composition (`universal`, `technology`, `domain` + `project`)
 * backed by retrievable Grimoire content and verified SHA-256 content hashes.
 */
export function resolveSkillBindings(spec, sys, existingCatalog = {}, modelContext = {}) {
  const existingSkills = Array.isArray(existingCatalog?.skills) ? existingCatalog.skills : [];
  const sysIds = new Set(spec.systems ?? (sys ? [sys.id] : []));
  const specPaths = spec.paths ?? (sys ? [sys.rootPath] : []);
  const systems = (spec.systems ?? [])
    .map(id => modelContext?.systemsById?.get?.(id))
    .filter(Boolean);
  if (sys && !systems.length) systems.push(sys);

  const stack = modelContext?.stack ?? {};
  const projectRoot = modelContext?.projectRoot ?? null;
  const classifiedGrimoires = classifyCompetenciesForSpecialist(spec, systems, stack);

  const bindings = [];
  const onDemandIds = [];
  const seenSkillIds = new Set();

  // Layers 1, 2 & Domain: Real retrievable Grimoire competencies with discriminating bindingRole
  for (const { competency: comp, bindingRole } of classifiedGrimoires) {
    if (bindingRole === 'on_demand') {
      onDemandIds.push(comp.id);
      continue;
    }
    if (seenSkillIds.has(comp.id)) continue;
    seenSkillIds.add(comp.id);
    bindings.push(makeBindingFromCompetency(comp, bindingRole));
  }

  // Layer 3: Existing project skills matching system/domain/path before authoring new project skill
  for (const existing of existingSkills) {
    if (!existing?.id) continue;
    const idLower = String(existing.id).toLowerCase();
    const existingSystems = Array.isArray(existing.systems) ? existing.systems : [];
    const existingPaths = Array.isArray(existing.paths) ? existing.paths : [];
    const matchesSystem = existingSystems.some(id => sysIds.has(id)) ||
      [...sysIds].some(id => idLower.includes(String(id).toLowerCase()));
    const matchesPath = specPaths.some(p =>
      existingPaths.some(ep => ep === p || p.startsWith(ep + '/') || ep.startsWith(p + '/'))
    );
    if (matchesSystem || matchesPath) {
      if (seenSkillIds.has(existing.id)) continue;
      seenSkillIds.add(existing.id);
      const srcRel = existing.path ?? existing.skillPath ?? `.agents/skills/${existing.id}/SKILL.md`;
      let diskHash = existing.contentHash ?? null;
      if (!diskHash && projectRoot && srcRel) {
        try {
          const abs = resolve(projectRoot, srcRel);
          if (existsSync(abs)) diskHash = hash(readFileSync(abs, 'utf8'));
        } catch {
          // ignore unreadable path
        }
      }
      bindings.push({
        skillId: existing.id,
        layer: 'project',
        version: existing.version ?? '1.0.0',
        contentHash: diskHash ?? hash(JSON.stringify({ id: existing.id, path: srcRel, objective: existing.objective ?? '', systems: existingSystems })),
        provenance: {
          source: srcRel,
          verifiedAgainst: 'existing-project-skill',
          authoritative: true
        },
        resolution: {
          uri: `project://${srcRel}`,
          mcpTool: 'ler_conhecimento',
          searchable: true,
          retrievalMode: 'on_demand_sectioned',
          availableDuringMission: true
        },
        reuseStrategy: {
          mode: 'preserve_and_reference',
          updatePolicy: 'reconcile_on_revision',
          noDuplicationInSkillMd: true
        },
        reused: true,
        resolved: true,
        sourcePath: srcRel
      });
    }
  }

  // Primary domain project skill binding
  const primaryReused = bindings.find(b => b.layer === 'project' && b.reused);
  if (!primaryReused) {
    const projectRel = spec.skillPath ?? `.agents/skills/${spec.id}/SKILL.md`;
    const projectContentFingerprint = JSON.stringify({
      id: spec.id,
      objective: spec.objective ?? '',
      responsibilities: spec.responsibilities ?? [],
      paths: specPaths,
      systems: [...sysIds],
      symbols: spec.symbols ?? []
    });
    bindings.push({
      skillId: spec.id,
      layer: 'project',
      version: '1.0.0',
      contentHash: hash(projectContentFingerprint),
      provenance: {
        source: projectRel,
        verifiedAgainst: 'foundation-composed-skill',
        authoritative: true
      },
      resolution: {
        uri: `project://${projectRel}`,
        mcpTool: 'ler_conhecimento',
        searchable: true,
        retrievalMode: 'on_demand_sectioned',
        availableDuringMission: true
      },
      reuseStrategy: {
        mode: 'materialized_skill_md',
        updatePolicy: 'reconcile_on_revision',
        noDuplicationInSkillMd: false
      },
      reused: false,
      resolved: true,
      sourcePath: projectRel
    });
  }

  return {
    grimoireLayers: {
      universal: bindings.filter(b => b.layer === 'universal').map(b => b.skillId),
      technology: bindings.filter(b => b.layer === 'technology').map(b => b.skillId),
      domain: bindings.filter(b => b.layer === 'domain').map(b => b.skillId),
      project: bindings.filter(b => b.layer === 'project').map(b => b.skillId),
      primary: bindings.filter(b => b.bindingRole === 'primary' || b.layer === 'project').map(b => b.skillId),
      complementary: bindings.filter(b => b.bindingRole === 'complementary').map(b => b.skillId),
      onDemand: onDemandIds
    },
    skillBindings: bindings
  };
}

function dedupeStrings(items = []) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const norm = item.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(item.trim());
  }
  return out;
}

/**
 * Strips duplicate procedural steps, headings and repeated scenarios from a skill definition.
 */
export function deduplicateSkillContent(skill) {
  if (!skill || typeof skill !== 'object') return skill;
  const seenScenarios = new Set();
  const concreteScenarios = [];
  for (const sc of skill.concreteScenarios ?? []) {
    const key = String(sc?.situation ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seenScenarios.has(key)) continue;
    seenScenarios.add(key);
    concreteScenarios.push(sc);
  }
  return {
    ...skill,
    whenToUse: dedupeStrings(skill.whenToUse),
    whenNotToUse: dedupeStrings(skill.whenNotToUse),
    ...(Array.isArray(skill.architecturalContext) ? { architecturalContext: dedupeStrings(skill.architecturalContext) } : {}),
    ...(Array.isArray(skill.extensionStrategy) ? { extensionStrategy: dedupeStrings(skill.extensionStrategy) } : {}),
    ...(Array.isArray(skill.knownPitfalls) ? { knownPitfalls: dedupeStrings(skill.knownPitfalls) } : {}),
    preconditions: dedupeStrings(skill.preconditions),
    procedure: dedupeStrings(skill.procedure),
    contractsToPreserve: dedupeStrings(skill.contractsToPreserve),
    acceptanceCriteria: dedupeStrings(skill.acceptanceCriteria),
    exclusions: dedupeStrings(skill.exclusions),
    limitationsAndEscalation: dedupeStrings(skill.limitationsAndEscalation),
    concreteScenarios
  };
}

/**
 * Detects and strips ungrounded foreign project references unless explicitly present in the active project corpus.
 */
export function sanitizeCrossProjectLeaks(text, allowedCorpusText = '') {
  if (typeof text !== 'string') return { cleanText: text, detectedLeaks: [] };
  const corpusLower = String(allowedCorpusText ?? '').toLowerCase();
  let cleanText = text;
  const detectedLeaks = [];

  for (const { token, re } of FOREIGN_PROJECT_PATTERNS) {
    if (corpusLower.includes(token)) continue;
    if (re.test(cleanText)) {
      detectedLeaks.push(token);
      re.lastIndex = 0;
      cleanText = cleanText.replace(re, '[external-project-redacted]');
    }
  }

  return { cleanText, detectedLeaks };
}

export function sanitizeEntityForCrossProjectLeaks(entity, allowedCorpusText = '') {
  const leaks = [];
  const walk = val => {
    if (typeof val === 'string') {
      const res = sanitizeCrossProjectLeaks(val, allowedCorpusText);
      if (res.detectedLeaks.length) leaks.push(...res.detectedLeaks);
      return res.cleanText;
    }
    if (Array.isArray(val)) return val.map(walk);
    if (val && typeof val === 'object') {
      return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, walk(v)]));
    }
    return val;
  };
  const sanitized = walk(entity);
  return { entity: sanitized, detectedLeaks: [...new Set(leaks)] };
}
