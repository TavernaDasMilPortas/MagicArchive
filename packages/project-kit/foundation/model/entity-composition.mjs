import { hash } from '../../../domain/index.mjs';

const FOREIGN_PROJECT_PATTERNS = [
  { token: 'celestial cross', re: /\bcelestial[\s_-]*cross\b/gi },
  { token: 'celestialcross', re: /\bcelestialcross\b/gi },
  { token: 'fragmentos', re: /\bfragmentos\b/gi },
  { token: 'colmeia-legacy-cross', re: /\bcolmeia-legacy-cross\b/gi }
];

/**
 * Resolves 3-layer skill composition (`universal`, `technology`, `project`) and binds
 * existing catalog skills by (skillId, version, contentHash) to avoid duplicate authoring.
 */
export function resolveSkillBindings(spec, sys, existingCatalog = {}, modelContext = {}) {
  const existingSkills = Array.isArray(existingCatalog?.skills) ? existingCatalog.skills : [];
  const technologies = [...new Set(spec.competencies ?? [])].filter(c =>
    ['csharp', 'typescript', 'javascript', 'python', 'unity', 'unity-lifecycle', 'roslyn'].includes(c)
  );
  const sysIds = new Set(spec.systems ?? (sys ? [sys.id] : []));
  const specPaths = spec.paths ?? (sys ? [sys.rootPath] : []);

  const bindings = [];
  const seenSkillIds = new Set();

  // Layer 1: Universal baseline verification & knowledge continuity binding
  bindings.push({
    skillId: 'universal:knowledge-and-verification',
    layer: 'universal',
    version: '1.0.0',
    contentHash: hash('universal:knowledge-and-verification:v1'),
    reused: false,
    sourcePath: null
  });
  seenSkillIds.add('universal:knowledge-and-verification');

  // Layer 2: Technology bindings
  for (const tech of technologies.slice(0, 4)) {
    const skillId = `tech:${tech}`;
    if (seenSkillIds.has(skillId)) continue;
    seenSkillIds.add(skillId);
    bindings.push({
      skillId,
      layer: 'technology',
      version: '1.0.0',
      contentHash: hash(`tech:${tech}:v1`),
      reused: false,
      sourcePath: null
    });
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
      bindings.push({
        skillId: existing.id,
        layer: 'project',
        version: existing.version ?? '1.0.0',
        contentHash: existing.contentHash ?? hash(JSON.stringify({ id: existing.id, path: existing.path ?? existing.skillPath ?? '' })),
        reused: true,
        sourcePath: existing.path ?? existing.skillPath ?? `.agents/skills/${existing.id}/SKILL.md`
      });
    }
  }

  // Primary domain skill binding (marked reused if already covered in layer 3, else newly composed candidate)
  const primaryReused = bindings.find(b => b.layer === 'project' && b.reused);
  if (!primaryReused) {
    bindings.push({
      skillId: spec.id,
      layer: 'project',
      version: '1.0.0',
      contentHash: hash(`project:${spec.id}:${specPaths.join(',')}`),
      reused: false,
      sourcePath: spec.skillPath ?? `.agents/skills/${spec.id}/SKILL.md`
    });
  }

  return {
    grimoireLayers: {
      universal: bindings.filter(b => b.layer === 'universal').map(b => b.skillId),
      technology: bindings.filter(b => b.layer === 'technology').map(b => b.skillId),
      project: bindings.filter(b => b.layer === 'project').map(b => b.skillId)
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
