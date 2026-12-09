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
  const specSysSet = new Set(spec?.systems ?? []);
  const ownedSystems = specSysSet.size ? systems.filter(s => specSysSet.has(s.id)) : systems;
  if (ownedSystems.some(s => s.scopeKind === 'editor_tooling')) return true;
  const paths = [...(spec?.paths ?? []), ...ownedSystems.flatMap(s => [s.rootPath, ...(s.files ?? [])])];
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

const SPECIALIST_DOMAIN_SCORERS = [
  {
    id: 'domain:unity-gameplay-abilities',
    primaryRe: /\b(momo|jogador|player|habilidades?|poder(?:es)?|mana|teleporte|esfera|forca|force|field|ability|abilities|momotiro|shockwave)\b/gi,
    symbolRe: /\b(mana|teleporte|esfera|forcefield|shockwave|momotiro|ihabilidade)\b/gi
  },
  {
    id: 'domain:unity-combat-ai',
    primaryRe: /\b(combate?|combat|inimigos?|enemy|enemies|oponentes?|subboss|hitbox|hurtbox|agro|ataque|dano|damage|navmesh|disparo\s*oponente)\b/gi,
    symbolRe: /\b(agro|ataque|hitbox|hurtbox|oponente|subboss|attackcontroller|disparooponente)\b/gi
  },
  {
    id: 'domain:unity-inventory-ui-session',
    primaryRe: /\b(inventario|inventory|objetos?|itens|item|hud|relogio|texto|pause|pausemanager|session|sessao|espelho|dialogue|hub|gamemanegment)\b/gi,
    symbolRe: /\b(inventario|inventory|pausemanager|controlerelogio|textonatela|botaointeracao|itemcoletavel)\b/gi
  }
];

function scoreSpecialistDomains(spec, systems = [], stack = {}) {
  const isUnity = detectUnityStack(spec, systems, stack);
  const isEditor = detectEditorTooling(spec, systems);
  if (!isUnity || isEditor) {
    return {
      primary: ['domain:module-maintenance-and-extension'],
      complementary: [],
      onDemand: []
    };
  }

  // Build primary identity/ownership corpus ONLY from owned identity, owned systems & write paths
  // (NEVER from dependency-preservation prose in objective/responsibilities or cross-system dependencies).
  const specSysSet = new Set(spec?.systems ?? []);
  const ownedSystems = specSysSet.size
    ? systems.filter(s => specSysSet.has(s.id))
    : systems;
  const ownedIdentityText = [
    spec?.id,
    spec?.title,
    ...(spec?.systems ?? []),
    ...(spec?.paths ?? []),
    ...(spec?.responsibilities ?? []).filter(r => !/preservar contratos com|alternativa de separar/i.test(String(r))),
    ...ownedSystems.flatMap(s => [s.id, s.name, s.rootPath])
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();

  const ownedSymbolsText = [
    ...(spec?.symbols ?? []),
    ...ownedSystems.flatMap(s => [...(s.files ?? []), ...(s.keySymbols ?? []).map(k => k.qualifiedName ?? k.name)])
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();

  const scores = [];
  for (const matcher of SPECIALIST_DOMAIN_SCORERS) {
    const idHits = new Set((ownedIdentityText.match(matcher.primaryRe) ?? []).map(x => x.toLowerCase()));
    const symHits = new Set((ownedSymbolsText.match(matcher.symbolRe) ?? []).map(x => x.toLowerCase()));
    const score = idHits.size * 10 + symHits.size * 3;
    if (score > 0 && BY_ID.has(matcher.id)) {
      scores.push({ id: matcher.id, score, idHitCount: idHits.size });
    }
  }

  scores.sort((a, b) => b.score - a.score || b.idHitCount - a.idHitCount || a.id.localeCompare(b.id));
  if (!scores.length) {
    return {
      primary: ['domain:module-maintenance-and-extension'],
      complementary: [],
      onDemand: SPECIALIST_DOMAIN_SCORERS.map(m => m.id).filter(id => BY_ID.has(id))
    };
  }

  const top = scores[0];
  const primary = [top.id];
  const complementary = [];
  const boundSet = new Set(primary);
  for (const cand of scores.slice(1)) {
    // Require strong owned-identity match (>=2 distinct owned hits and >=65% of top score) to qualify as complementary
    if (cand.idHitCount >= 2 && cand.score >= top.score * 0.65) {
      complementary.push(cand.id);
      boundSet.add(cand.id);
    }
  }
  const onDemand = SPECIALIST_DOMAIN_SCORERS
    .map(m => m.id)
    .filter(id => BY_ID.has(id) && !boundSet.has(id));
  return { primary, complementary, onDemand };
}

function detectDomainIds(spec, systems = [], stack = {}) {
  const { primary, complementary } = scoreSpecialistDomains(spec, systems, stack);
  return [...new Set([...primary, ...complementary])].filter(id => BY_ID.has(id));
}

export function makeBindingFromCompetency(comp, bindingRole = 'primary') {
  return {
    skillId: comp.id,
    layer: comp.layer,
    bindingRole,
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

export function classifyCompetenciesForSpecialist(spec, systems = [], stack = {}) {
  const isEditor = detectEditorTooling(spec, systems);
  const universal = UNIVERSAL_COMPETENCIES.map(c => ({
    competency: c,
    bindingRole: c.id === 'universal:knowledge-and-verification' ? 'primary' : 'complementary'
  }));
  const techIds = detectTechIds(spec, systems, stack);
  const techEntries = techIds
    .map(t => BY_ID.get(`tech:${t}`))
    .filter(Boolean)
    .map(c => ({
      competency: c,
      bindingRole: isEditor && c.id === 'tech:csharp' ? 'complementary' : 'primary'
    }));

  const { primary, complementary, onDemand } = scoreSpecialistDomains(spec, systems, stack);
  const domainEntries = [
    ...primary.map(d => BY_ID.get(d)).filter(Boolean).map(c => ({ competency: c, bindingRole: 'primary' })),
    ...complementary.map(d => BY_ID.get(d)).filter(Boolean).map(c => ({ competency: c, bindingRole: 'complementary' })),
    ...onDemand.map(d => BY_ID.get(d)).filter(Boolean).map(c => ({ competency: c, bindingRole: 'on_demand' }))
  ];
  return [...universal, ...techEntries, ...domainEntries];
}

export function selectCompetenciesForSpecialist(spec, systems = [], stack = {}) {
  return classifyCompetenciesForSpecialist(spec, systems, stack)
    .filter(e => e.bindingRole !== 'on_demand')
    .map(e => e.competency);
}

const MISSION_DOMAIN_PATTERNS = [
  {
    id: 'domain:unity-gameplay-abilities',
    re: /\b(momo|jogador|player|habilidades?|ihabilidade|poder(?:es)?|mana|teleporte|esfera|forca|force|field|ability|abilities|shockwave|momotiro)\b/i
  },
  {
    id: 'domain:unity-combat-ai',
    re: /\b(combate?|combat|inimigos?|enemy|enemies|oponentes?|subboss|hitbox|hurtbox|agro|ataque|dano|damage|ai|navmesh|disparo\s*oponente|attackcontroller)\b/i
  },
  {
    id: 'domain:unity-inventory-ui-session',
    re: /\b(inventario|inventory|objetos?|itens|item|hud|relogio|texto|pause|pausemanager|session|sessao|espelho|coletar|coletavel|ui|hub|gamemanegment|dialogue)\b/i
  }
];

function stripNonOwnershipClauses(text = '') {
  return String(text ?? '')
    // Strip boundary, negation, preservation, consultation, and dependency-reference clauses
    .replace(/\b(preservando|preservar|sem alterar|sem modificar|n[aã]o alterar|n[aã]o modificar|fora de escopo|dependendo de|em integra[cç][aã]o com|sem tocar|evitando alterar|preserving|without modifying|do not touch|outside scope|depending on|read-only consultation of)\b[^.;\n]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyMissionIntent(prompt = '', paths = [], isEditor = false) {
  const cleaned = stripNonOwnershipClauses(prompt).toLowerCase();
  if (isEditor || /\b(ferramenta|editor|menuitem|assetdatabase|editorwindow|validador|inspector tool|custom editor)\b/i.test(cleaned)) {
    return 'tool_creation';
  }
  const hasConsultCue = /\b(consultar?|explicar?|entender|onde fica|como funciona|resumo|mapear|listar|explain|consult|overview|where is|how does)\b/i.test(cleaned);
  const hasMutateCue = /\b(implementar|criar|construir|corrigir|refatorar|alterar|adicionar|estender|fix|build|create|refactor|modify|add|extend|implement)\b/i.test(cleaned);
  if (hasConsultCue && !hasMutateCue) return 'consultation';
  if (/\b(criar|construir|nova capacidade|novo recurso|estender|extens[aã]o|arquitet|refator|build|create|extend|architect|refactor|design)\b/i.test(cleaned)) {
    return 'extension_or_build';
  }
  if (/\b(transversal|cross-domain|m[uú]ltiplos dom[ií]nios|contrato entre|boundary contract)\b/i.test(cleaned)) {
    return 'cross_domain';
  }
  return 'maintenance';
}

function matchDomainIdsFromCorpus(corpus, isUnity, isEditor) {
  const normalized = stripNonOwnershipClauses(corpus).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const matched = [];
  if (isUnity && !isEditor) {
    for (const entry of MISSION_DOMAIN_PATTERNS) {
      if (entry.re.test(normalized)) matched.push(entry.id);
    }
  }
  return [...new Set(matched)].filter(id => BY_ID.has(id));
}

export function selectCompetenciesForMission({
  mission = null,
  specialist = null,
  systems = [],
  directSystems = null,
  stack = {},
  prompt = '',
  paths = [],
  reusedDefinitions = []
} = {}) {
  const isUnity = detectUnityStack(specialist, systems, stack) ||
    paths.some(p => /^(Assets|ProjectSettings)(\/|$)/.test(String(p)));
  const cleanedPrompt = stripNonOwnershipClauses(`${prompt} ${mission?.objective ?? ''}`);
  const missionCorpus = `${cleanedPrompt} ${paths.join(' ')}`.toLowerCase();
  const isEditorPrompt =
    /(?:^|\/)Editor(?:\/|$)|^ProjectSettings(?:\/|$)|MagicArchiveReferenceValidator|MenuItem|AssetDatabase|EditorWindow|ferramenta.*editor|validador/i.test(
      `${cleanedPrompt} ${paths.join(' ')}`
    ) || detectEditorTooling(specialist, systems);
  const missionIntent = classifyMissionIntent(cleanedPrompt, paths, isEditorPrompt);
  const hasRuntimeGameplayCue =
    /\b(gameplay|momo|poder(?:es)?|habilidades?|ihabilidade|mana|teleporte|oponente|inimigos?|combate?|ataque|dano|hitbox|navmesh|inventario|inventory|objetos?|itens|coletavel|pause|hud|awake|start|update|fixedupdate)\b/i.test(missionCorpus);
  const isArchitecturalOrRefactor =
    missionIntent === 'extension_or_build' ||
    missionIntent === 'cross_domain' ||
    /(arquitet|extens|constru|criar|novo|nova|refator|contrat|boundary|fronteira|transversal|interface|architect|build|create|refactor|extend|design|new )/i.test(missionCorpus);

  const roles = new Map();
  const onDemandSet = new Set();
  const assignRole = (id, role) => {
    if (!BY_ID.has(id)) return;
    if (roles.get(id) === 'indispensable') return;
    roles.set(id, role);
    onDemandSet.delete(id);
  };

  // Universal competencies: verification is always indispensable; architecture is indispensable for extension/refactor/contract work
  assignRole('universal:knowledge-and-verification', 'indispensable');
  if (missionIntent !== 'consultation') {
    assignRole(
      'universal:software-engineering-architecture',
      isArchitecturalOrRefactor || (!prompt && !paths.length) ? 'indispensable' : 'complementary'
    );
  } else {
    onDemandSet.add('universal:software-engineering-architecture');
  }

  // Technology competencies
  if (isUnity) {
    assignRole('tech:unity', 'indispensable');
    if (isEditorPrompt) {
      assignRole('tech:unity-editor-tooling', 'indispensable');
      if (hasRuntimeGameplayCue || /(awake|start|update|fixedupdate|lifecycle|ciclo)/i.test(missionCorpus)) {
        assignRole('tech:unity-lifecycle', 'complementary');
      } else {
        onDemandSet.add('tech:unity-lifecycle');
      }
      assignRole('tech:csharp', 'complementary');
    } else {
      assignRole('tech:unity-lifecycle', missionIntent === 'consultation' ? 'complementary' : 'indispensable');
      const csharpIndispensable = /\b(c#|csharp|linq|async|task|generic|struct|delegate)\b/i.test(missionCorpus);
      assignRole('tech:csharp', csharpIndispensable ? 'indispensable' : 'complementary');
    }
  } else {
    const techIds = detectTechIds(specialist ?? { paths }, systems, stack);
    for (const t of techIds) {
      assignRole(`tech:${t}`, 'indispensable');
    }
  }

  // Domain competencies: differentiate ownership, write scope, mission intent, and consultation/dependency.
  const primarySystems = Array.isArray(directSystems) && directSystems.length ? directSystems : systems;
  const specOwnedSysIds = new Set(specialist?.systems ?? []);
  // Prefer directly affected systems owned by the specialist; ignore broad ancestral catch-all systems like root 'assets' when specific systems exist
  const specificPrimarySystems = primarySystems.filter(s => {
    const r = String(s.rootPath ?? '').replace(/\/$/, '').toLowerCase();
    return primarySystems.length <= 1 || (r !== '.' && r !== 'assets' && r !== 'src');
  });
  const ownedPrimarySystems = specOwnedSysIds.size
    ? specificPrimarySystems.filter(s => specOwnedSysIds.has(s.id))
    : specificPrimarySystems;
  const effectivePrimarySystems = ownedPrimarySystems.length ? ownedPrimarySystems : specificPrimarySystems;

  const directSystemsCorpus = effectivePrimarySystems
    .map(s => `${s.id} ${s.name} ${s.rootPath}`)
    .join(' ');
  const pathsDomains = matchDomainIdsFromCorpus(paths.join(' '), isUnity, isEditorPrompt);
  const directSysDomains = matchDomainIdsFromCorpus(directSystemsCorpus, isUnity, isEditorPrompt);
  const promptDomains = matchDomainIdsFromCorpus(cleanedPrompt, isUnity, isEditorPrompt);

  // Derive coherent specialist domain classification when specialist is provided
  const specClassified = specialist
    ? classifyCompetenciesForSpecialist(specialist, systems, stack)
    : [];
  const specPrimaryDomainIds = specClassified
    .filter(e => e.competency.layer === 'domain' && e.bindingRole === 'primary')
    .map(e => e.competency.id);
  const specComplementaryDomainIds = specClassified
    .filter(e => e.competency.layer === 'domain' && e.bindingRole === 'complementary')
    .map(e => e.competency.id);
  const specOnDemandDomainIds = specClassified
    .filter(e => e.competency.layer === 'domain' && e.bindingRole === 'on_demand')
    .map(e => e.competency.id);

  if (isEditorPrompt) {
    assignRole('domain:module-maintenance-and-extension', 'indispensable');
    for (const d of [...pathsDomains, ...promptDomains]) {
      if (d !== 'domain:module-maintenance-and-extension') {
        if (pathsDomains.includes(d)) assignRole(d, 'complementary');
        else onDemandSet.add(d);
      }
    }
  } else {
    const structuralDomains = new Set([...pathsDomains, ...directSysDomains]);
    const indispensableDomains = new Set();

    if (specialist && specPrimaryDomainIds.length) {
      // Keep classification & mission selection coherent:
      // Specialist's primary domain is indispensable when mission operates within its scope or has no conflicting write path.
      const crossesIntoOtherDomain = [...structuralDomains].some(d => !specPrimaryDomainIds.includes(d) && !specComplementaryDomainIds.includes(d));
      for (const d of specPrimaryDomainIds) indispensableDomains.add(d);
      if (crossesIntoOtherDomain || missionIntent === 'cross_domain') {
        for (const d of structuralDomains) indispensableDomains.add(d);
      }
      // Only promote a prompt-mentioned other domain if mission explicitly targets cross-domain work AND it's in structural/path scope
      for (const d of promptDomains) {
        if (specPrimaryDomainIds.includes(d)) indispensableDomains.add(d);
        else if (structuralDomains.has(d)) indispensableDomains.add(d);
        else if (!indispensableDomains.has(d)) onDemandSet.add(d);
      }
    } else {
      // No specialist provided: use structural (paths + direct systems) first, then active prompt intent
      for (const d of structuralDomains) indispensableDomains.add(d);
      if (!indispensableDomains.size) {
        for (const d of promptDomains) indispensableDomains.add(d);
      } else {
        for (const d of promptDomains) {
          if (!indispensableDomains.has(d)) assignRole(d, 'complementary');
        }
      }
    }

    if (indispensableDomains.size) {
      for (const d of indispensableDomains) assignRole(d, 'indispensable');
    } else {
      assignRole('domain:module-maintenance-and-extension', 'indispensable');
    }
    for (const d of specOnDemandDomainIds) {
      if (!roles.has(d)) onDemandSet.add(d);
    }
  }

  // Respect explicit specialist skillBindings: NEVER auto-promote on_demand bindings into complementary delivered competencies!
  if (specialist?.skillBindings?.length) {
    for (const b of specialist.skillBindings) {
      if (!BY_ID.has(b.skillId)) continue;
      if (b.layer !== 'universal' && b.layer !== 'technology' && b.layer !== 'domain') continue;
      if (!isUnity && (b.skillId.includes('unity') || b.skillId === 'tech:csharp')) continue;
      if (isEditorPrompt && !hasRuntimeGameplayCue && b.skillId.startsWith('domain:unity-')) continue;
      if (!isEditorPrompt && b.skillId === 'tech:unity-editor-tooling' && !/(editor|menu|prefabutility|assetdatabase|validator)/i.test(missionCorpus)) continue;
      if (b.bindingRole === 'on_demand') {
        if (!roles.has(b.skillId)) onDemandSet.add(b.skillId);
        continue;
      }
      if (!roles.has(b.skillId)) {
        assignRole(b.skillId, 'complementary');
      }
    }
  }

  const roleRank = { indispensable: 0, complementary: 1 };
  const layerRank = { domain: 0, technology: 1, universal: 2 };
  const competencies = [...roles.keys()]
    .map(id => BY_ID.get(id))
    .filter(Boolean)
    .sort((a, b) =>
      (roleRank[roles.get(a.id)] ?? 9) - (roleRank[roles.get(b.id)] ?? 9) ||
      (layerRank[a.layer] ?? 9) - (layerRank[b.layer] ?? 9) ||
      a.id.localeCompare(b.id)
    );

  // Select pertinent sentinels on demand
  const sentinels = [];
  for (const r of reusedDefinitions ?? []) {
    const rid = String(r.id ?? '').toLowerCase();
    if (!rid.startsWith('sentinela-')) continue;
    if (rid === 'sentinela-integracao' || rid === 'sentinela-referencias') {
      sentinels.push(r);
    } else if (
      rid === 'sentinela-ciclo-vida' &&
      (roles.has('tech:unity-lifecycle') || /awake|start|update|lifecycle|ciclo|inventario|inventory|pause/i.test(missionCorpus))
    ) {
      sentinels.push(r);
    } else if (rid === 'sentinela-serializacao' && (isUnity || /serializ|prefab|meta|guid|save/i.test(missionCorpus))) {
      sentinels.push(r);
    } else if (rid === 'sentinela-configuracao' && (/config|settings|json|asmdef|editor|rule/i.test(missionCorpus) || isEditorPrompt)) {
      sentinels.push(r);
    }
  }

  return {
    competencies,
    sentinels,
    competencyRoles: Object.fromEntries(roles),
    onDemandCompetencies: [...onDemandSet].sort(),
    missionIntent
  };
}

export { ALL_COMPETENCIES, UNIVERSAL_COMPETENCIES, TECHNOLOGY_COMPETENCIES, DOMAIN_COMPETENCIES };
