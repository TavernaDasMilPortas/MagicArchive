import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hash } from '../../domain/index.mjs';
import { validateCompetencyRecord } from './schema.mjs';
import { UNIVERSAL_COMPETENCIES } from './universal.mjs';
import { TECHNOLOGY_COMPETENCIES } from './technology.mjs';
import { DOMAIN_COMPETENCIES } from './domains.mjs';

const ALL_COMPETENCIES = [
  ...UNIVERSAL_COMPETENCIES,
  ...TECHNOLOGY_COMPETENCIES,
  ...DOMAIN_COMPETENCIES
];

const BY_ID = new Map(ALL_COMPETENCIES.map(c => [c.id, c]));

const EXT_TO_TECH = {
  cs: 'csharp',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python'
};

function extractMarkdownSections(markdown) {
  const lines = String(markdown).split(/\r?\n/);
  const sections = [];
  let current = { title: 'overview', lines: [] };
  for (const line of lines) {
    const m = line.match(/^#{1,3}\s+(.+)$/);
    if (m) {
      if (current.lines.length) sections.push({ title: current.title, content: current.lines.join('\n') });
      current = { title: m[1].trim(), lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.length) sections.push({ title: current.title, content: current.lines.join('\n') });
  return sections;
}

export function listCompetencies({ layer = null, stack = null } = {}) {
  const isUnity = Boolean(stack?.engines?.some(e => e.name === 'unity'));
  const languages = new Set((stack?.languages ?? []).map(l => String(l).toLowerCase()));
  return ALL_COMPETENCIES.filter(c => {
    if (layer && c.layer !== layer) return false;
    if (!stack || c.appliesTo.includes('all')) return true;
    if (c.appliesTo.includes('unity') && !isUnity) {
      return c.appliesTo.some(a => a !== 'unity' && languages.has(a));
    }
    if (c.layer === 'technology') {
      return c.appliesTo.some(a => languages.has(a) || (a === 'unity' && isUnity));
    }
    return true;
  });
}

export function getCompetency(id, { version = null } = {}) {
  const comp = BY_ID.get(String(id ?? '').trim()) ?? null;
  if (!comp) return null;
  if (version && String(version) !== String(comp.version)) return null;
  return comp;
}

export function readCompetency(id, { version = null, section = null, maxBytes = 12000 } = {}) {
  const comp = BY_ID.get(String(id ?? '').trim());
  if (!comp) return null;
  if (version && String(version) !== String(comp.version)) {
    throw new Error(`Competency version changed for ${id}: expected ${version}, current ${comp.version}`);
  }
  const cappedBytes = Math.min(24576, Math.max(256, Number(maxBytes ?? 12000)));
  const sections = extractMarkdownSections(comp.markdown);
  let text = comp.markdown;
  let sectionMatched = null;
  if (section) {
    const sec = sections.find(s => s.title.toLowerCase().includes(String(section).toLowerCase()));
    if (sec) {
      text = sec.content;
      sectionMatched = sec.title;
    }
  }
  let sliced = text;
  if (Buffer.byteLength(sliced, 'utf8') > cappedBytes) {
    sliced = Buffer.from(sliced, 'utf8').subarray(0, cappedBytes).toString('utf8');
  }
  return {
    id: comp.id,
    stableId: comp.id,
    type: 'grimoire_competency',
    layer: comp.layer,
    title: comp.title,
    path: comp.resolution.uri,
    scope: comp.layer === 'universal' ? 'general' : comp.layer,
    system: null,
    version: comp.version,
    hash: comp.contentHash,
    contentHash: comp.contentHash,
    provenance: comp.provenance,
    resolution: comp.resolution,
    reuseStrategy: comp.reuseStrategy,
    versionCompatibility: comp.versionCompatibility,
    tags: comp.tags,
    sections: sections.map(s => s.title),
    sectionMatched,
    content: sliced,
    bytesReturned: Buffer.byteLength(sliced, 'utf8'),
    truncated: Buffer.byteLength(text, 'utf8') > Buffer.byteLength(sliced, 'utf8')
  };
}

export function searchCompetencies(query = '', limit = 8, filters = {}) {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const types = Array.isArray(filters.types) ? filters.types : [];
  if (types.length && !types.includes('grimoire_competency') && !types.includes('competency')) {
    return [];
  }
  const scopeFilter = filters.scope ? String(filters.scope).toLowerCase() : null;
  const cappedLimit = Math.min(20, Math.max(1, Number(limit) || 8));

  return ALL_COMPETENCIES
    .filter(c => {
      if (!scopeFilter) return true;
      const effScope = c.layer === 'universal' ? 'general' : c.layer;
      return effScope === scopeFilter || c.layer === scopeFilter;
    })
    .map(c => {
      const idHay = `${c.id} ${c.title} ${c.tags.join(' ')}`.toLowerCase();
      const bodyHay = c.markdown.toLowerCase();
      const titleScore = words.reduce((n, w) => n + (idHay.includes(w) ? 4 : 0), 0);
      const bodyScore = words.reduce((n, w) => n + (bodyHay.includes(w) ? 1 : 0), 0);
      const score = words.length ? titleScore + bodyScore : 1;
      return {
        id: c.id,
        stableId: c.id,
        type: 'grimoire_competency',
        layer: c.layer,
        title: c.title,
        path: c.resolution.uri,
        scope: c.layer === 'universal' ? 'general' : c.layer,
        system: null,
        tags: c.tags,
        version: c.version,
        hash: c.contentHash,
        contentHash: c.contentHash,
        provenance: c.provenance,
        resolution: c.resolution,
        description: c.summary.slice(0, 300),
        snippet: c.summary.slice(0, 300),
        sections: extractMarkdownSections(c.markdown).map(s => s.title),
        score,
        matchReason: titleScore > 0 ? 'competency title/tags match' : 'competency content match',
        nextAction: `Read bounded sections via ler_conhecimento(id: "${c.id}")`
      };
    })
    .filter(x => !words.length || x.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, cappedLimit);
}

/**
 * Verifies that a skillBinding resolves to real, usable, hash-verified content
 * (never accepting an identifier + hash without retrievable substantive content).
 */
export function verifyCompetencyBinding(binding, { projectRoot = null, proposedSkills = [], reusedDefinitions = [] } = {}) {
  if (!binding || typeof binding !== 'object' || !binding.skillId) {
    return { valid: false, resolved: false, reason: 'missing_binding_id' };
  }
  const id = String(binding.skillId);
  const comp = getCompetency(id);
  if (comp) {
    const check = validateCompetencyRecord(comp);
    if (!check.valid) {
      return { valid: false, resolved: false, reason: 'invalid_grimoire_record', errors: check.errors };
    }
    const idOnlyV1 = hash(`${id}:v1`);
    const idOnlyVer = hash(`${id}:${binding.version ?? comp.version}`);
    if (binding.contentHash === idOnlyV1 || binding.contentHash === idOnlyVer) {
      return { valid: false, resolved: false, reason: 'hash_without_content' };
    }
    if (!binding.contentHash || binding.contentHash !== comp.contentHash) {
      return {
        valid: false,
        resolved: true,
        reason: 'content_hash_mismatch',
        expectedHash: comp.contentHash,
        actualHash: binding.contentHash ?? null
      };
    }
    if (!binding.provenance || !binding.resolution?.mcpTool) {
      return { valid: false, resolved: true, reason: 'missing_provenance_or_resolution' };
    }
    return { valid: true, resolved: true, source: 'grimoire_registry', competency: comp };
  }

  // Layer 3 project or reused skill
  if (binding.layer === 'project') {
    const inProposal = proposedSkills.find(sk => sk.id === id);
    if (inProposal) {
      const hasBody = Array.isArray(inProposal.procedure) && inProposal.procedure.length >= 2 && Boolean(inProposal.objective);
      if (!hasBody) {
        return { valid: false, resolved: false, reason: 'project_skill_lacks_content' };
      }
      return { valid: true, resolved: true, source: 'proposed_skill', skill: inProposal };
    }
    if (projectRoot && binding.sourcePath) {
      const full = resolve(projectRoot, binding.sourcePath);
      if (existsSync(full)) {
        const text = readFileSync(full, 'utf8');
        if (text.trim().length >= 40) {
          const actualHash = hash(text);
          if (binding.contentHash && binding.contentHash !== actualHash && binding.reused) {
            // Reused file on disk modified since binding: report mismatch honestly
            return { valid: false, resolved: true, reason: 'project_skill_hash_mismatch', expectedHash: actualHash, actualHash: binding.contentHash };
          }
          return { valid: true, resolved: true, source: 'disk_skill_file', path: binding.sourcePath };
        }
      }
    }
    const reused = reusedDefinitions.find(r => r.id === id);
    if (reused && (reused.objective || (reused.responsibilities ?? []).length)) {
      return { valid: true, resolved: true, source: 'reused_definition' };
    }
  }

  return { valid: false, resolved: false, reason: 'unresolvable_competency_id' };
}

function detectUnityStack(spec, systems = [], stack = {}) {
  if (stack?.engines?.some(e => e.name === 'unity')) return true;
  const comps = new Set((spec?.competencies ?? []).map(c => String(c).toLowerCase()));
  if (comps.has('unity') || comps.has('unity-lifecycle') || comps.has('unity-editor-tooling')) return true;
  const paths = [...(spec?.paths ?? []), ...systems.flatMap(s => [s.rootPath, ...(s.files ?? [])])];
  return paths.some(p => /^(Assets|ProjectSettings)(\/|$)/.test(String(p))) || systems.some(s => Boolean(s.asmdef));
}

function detectEditorTooling(spec, systems = []) {
  if (systems.some(s => s.scopeKind === 'editor_tooling')) return true;
  const paths = [...(spec?.paths ?? []), ...systems.flatMap(s => [s.rootPath, ...(s.files ?? [])])];
  if (paths.some(p => /(?:^|\/)Editor(?:\/|$)/i.test(String(p)))) return true;
  const idLower = String(spec?.id ?? '').toLowerCase();
  return idLower.includes('editor') || (spec?.competencies ?? []).some(c => String(c).includes('editor'));
}

function detectTechIds(spec, systems = [], stack = {}) {
  const isUnity = detectUnityStack(spec, systems, stack);
  const isEditor = detectEditorTooling(spec, systems);
  const techSet = new Set();

  const allFiles = [
    ...(spec?.paths ?? []),
    ...systems.flatMap(s => [...(s.files ?? []), ...(s.sampleFiles ?? [])])
  ];
  for (const f of allFiles) {
    const ext = String(f).split('.').pop()?.toLowerCase();
    if (ext && EXT_TO_TECH[ext]) techSet.add(EXT_TO_TECH[ext]);
  }
  for (const lang of stack?.languages ?? []) {
    const l = String(lang).toLowerCase();
    if (BY_ID.has(`tech:${l}`)) techSet.add(l);
  }
  for (const c of spec?.competencies ?? []) {
    const cl = String(c).toLowerCase();
    if (BY_ID.has(`tech:${cl}`)) techSet.add(cl);
    if (BY_ID.has(cl) && cl.startsWith('tech:')) techSet.add(cl.slice(5));
  }

  if (isUnity) {
    techSet.add('csharp');
    techSet.add('unity');
    const hasLifecycleSignal =
      systems.some(s => (s.lifecycleHooks?.length ?? 0) > 0) ||
      (spec?.competencies ?? []).includes('unity-lifecycle') ||
      !isEditor;
    if (hasLifecycleSignal) techSet.add('unity-lifecycle');
    if (isEditor) techSet.add('unity-editor-tooling');
  }

  // Never leak Unity competencies onto non-Unity projects
  if (!isUnity) {
    techSet.delete('unity');
    techSet.delete('unity-lifecycle');
    techSet.delete('unity-editor-tooling');
  }

  return [...techSet].filter(t => BY_ID.has(`tech:${t}`));
}

function detectDomainIds(spec, systems = [], stack = {}) {
  const isUnity = detectUnityStack(spec, systems, stack);
  const isEditor = detectEditorTooling(spec, systems);
  const rawCorpus = [
    spec?.id,
    spec?.title,
    spec?.objective,
    ...(spec?.systems ?? []),
    ...(spec?.paths ?? []),
    ...(spec?.symbols ?? []),
    ...(spec?.responsibilities ?? []),
    ...systems.flatMap(s => [s.id, s.name, s.rootPath, ...(s.files ?? []), ...(s.keySymbols ?? []).map(k => k.qualifiedName ?? k.name)])
  ]
    .filter(Boolean)
    .join(' ');
  const corpus = rawCorpus.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

  const domainIds = [];
  if (isUnity && !isEditor) {
    if (/\b(momo|jogador|player|habilidades?|poder(?:es)?|mana|teleporte|esfera|forca|force|field|ability|abilities|skill)\b/.test(corpus)) {
      domainIds.push('domain:unity-gameplay-abilities');
    }
    if (/\b(combate?|combat|inimigos?|enemy|enemies|oponentes?|subboss|hitbox|hurtbox|projet[ei]l|projectile|agro|ataque|dano|damage|ai|navmesh)\b/.test(corpus)) {
      domainIds.push('domain:unity-combat-ai');
    }
    if (/\b(inventario|inventory|objetos?|itens|item|hud|relogio|texto|pause|vida|session|sessao|espelho|coletar|ui)\b/.test(corpus)) {
      domainIds.push('domain:unity-inventory-ui-session');
    }
  }

  if (!domainIds.length) {
    domainIds.push('domain:module-maintenance-and-extension');
  }

  return [...new Set(domainIds)].filter(id => BY_ID.has(id));
}

export function makeBindingFromCompetency(comp) {
  return {
    skillId: comp.id,
    layer: comp.layer,
    version: comp.version,
    contentHash: comp.contentHash,
    provenance: comp.provenance,
    resolution: comp.resolution,
    reuseStrategy: comp.reuseStrategy,
    reused: false,
    resolved: true,
    sourcePath: comp.resolution.uri
  };
}

export function selectCompetenciesForSpecialist(spec, systems = [], stack = {}) {
  const universal = UNIVERSAL_COMPETENCIES.map(c => c);
  const techIds = detectTechIds(spec, systems, stack);
  const domainIds = detectDomainIds(spec, systems, stack);

  const selected = [
    ...universal,
    ...techIds.map(t => BY_ID.get(`tech:${t}`)).filter(Boolean),
    ...domainIds.map(d => BY_ID.get(d)).filter(Boolean)
  ];
  return selected;
}

export function selectCompetenciesForMission({
  mission = null,
  specialist = null,
  systems = [],
  stack = {},
  prompt = '',
  paths = [],
  reusedDefinitions = []
} = {}) {
  const isUnity = detectUnityStack(specialist, systems, stack) ||
    paths.some(p => /^(Assets|ProjectSettings)(\/|$)/.test(String(p)));
  const isEditorPrompt =
    /(?:^|\/)Editor(?:\/|$)|^ProjectSettings(?:\/|$)|MagicArchiveReferenceValidator|MenuItem|AssetDatabase|EditorWindow|ferramenta.*editor/i.test(
      `${prompt} ${paths.join(' ')}`
    ) || detectEditorTooling(specialist, systems);

  const ids = new Set(['universal:knowledge-and-verification']);
  const missionCorpus = `${prompt} ${mission?.objective ?? ''} ${paths.join(' ')}`.toLowerCase();

  // Include architecture competency when extending/building/refactoring/coordinating
  if (/(arquitet|extens|constru|criar|novo|nova|refator|contrat|boundary|fronteira|architect|build|create|refactor|extend|design|new )/i.test(missionCorpus) || !prompt) {
    ids.add('universal:software-engineering-architecture');
  }

  if (specialist?.skillBindings?.length) {
    for (const b of specialist.skillBindings) {
      if (b.layer === 'universal' || b.layer === 'technology' || b.layer === 'domain') {
        if (BY_ID.has(b.skillId)) ids.add(b.skillId);
      }
    }
  } else {
    const techIds = detectTechIds(specialist ?? { paths }, systems, stack);
    for (const t of techIds) ids.add(`tech:${t}`);
    const domainIds = detectDomainIds(specialist ?? { paths }, systems, stack);
    for (const d of domainIds) ids.add(d);
  }

  // Prune editor tooling competency for pure runtime missions when editor isn't involved, and prune lifecycle for pure editor-only unless referenced
  if (!isUnity) {
    ids.delete('tech:unity');
    ids.delete('tech:unity-lifecycle');
    ids.delete('tech:unity-editor-tooling');
    ids.delete('domain:unity-gameplay-abilities');
    ids.delete('domain:unity-combat-ai');
    ids.delete('domain:unity-inventory-ui-session');
  } else if (isEditorPrompt && !/(gameplay|momo|oponente|combate|inventario|awake|start|update|fixedupdate)/i.test(missionCorpus)) {
    ids.add('tech:unity-editor-tooling');
    ids.delete('domain:unity-gameplay-abilities');
    ids.delete('domain:unity-combat-ai');
    ids.delete('domain:unity-inventory-ui-session');
  } else if (!isEditorPrompt && !/(editor|menu|prefabutility|assetdatabase|validator)/i.test(missionCorpus)) {
    ids.delete('tech:unity-editor-tooling');
  }

  const competencies = [...ids].map(id => BY_ID.get(id)).filter(Boolean);

  // Select pertinent sentinels on demand
  const sentinels = [];
  for (const r of reusedDefinitions ?? []) {
    const rid = String(r.id ?? '').toLowerCase();
    if (!rid.startsWith('sentinela-')) continue;
    if (rid === 'sentinela-integracao' || rid === 'sentinela-referencias') {
      sentinels.push(r);
    } else if (rid === 'sentinela-ciclo-vida' && (ids.has('tech:unity-lifecycle') || /awake|start|update|lifecycle|ciclo/i.test(missionCorpus))) {
      sentinels.push(r);
    } else if (rid === 'sentinela-serializacao' && (isUnity || /serializ|prefab|meta|guid|save/i.test(missionCorpus))) {
      sentinels.push(r);
    } else if (rid === 'sentinela-configuracao' && (/config|settings|json|asmdef|editor|rule/i.test(missionCorpus) || isEditorPrompt)) {
      sentinels.push(r);
    }
  }

  return { competencies, sentinels };
}

export { ALL_COMPETENCIES, UNIVERSAL_COMPETENCIES, TECHNOLOGY_COMPETENCIES, DOMAIN_COMPETENCIES };
