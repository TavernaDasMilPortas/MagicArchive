import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import { digest, fail } from '../../domain/commands.mjs';
import { impactPaths, analyzeImpact } from '../context/impact.mjs';
import { loadCatalog } from '../importer.mjs';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import { discoverProject } from './discovery.mjs';
import { getFoundationStatus } from './ritual.mjs';

function ensureTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_incremental_proposals (
      project_id TEXT NOT NULL,
      evolution_id TEXT NOT NULL,
      mission_id TEXT,
      target_paths_json TEXT NOT NULL,
      recommended_strategy TEXT NOT NULL,
      state TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      proposal_hash TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, evolution_id)
    );
  `);
}

function writeAtomic(targetPath, content) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmp = `${targetPath}.${randomUUID()}.tmp`;
  writeFileSync(tmp, content, 'utf8');
  renameSync(tmp, targetPath);
}

const inside = (path, root) => path === root || path.startsWith(root + '/');
const CATCHALL_ROOTS = new Set(['.', 'assets', 'src', 'source', 'packages', 'scripts', 'lib']);
const THIRD_PARTY_RE = /(?:^|\/)(?:Plugins|ThirdParty|Vendor|External|node_modules|Packages\/com\.)(?:\/|$)/i;

function slugifyDomain(targetPaths) {
  const leaf = String(targetPaths[0] ?? 'domain').split('/').filter(Boolean).pop() ?? 'domain';
  const slug = leaf
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36) || 'module';
  return slug;
}

function disambiguateDomainSlug(targetPaths, existingAgents = []) {
  const baseSlug = slugifyDomain(targetPaths);
  const candidateId = `artifice-${baseSlug}`;
  const conflict = existingAgents.find(a => a.id === candidateId);
  if (!conflict) return baseSlug;
  const overlaps = (conflict.paths ?? []).some(ap => targetPaths.some(tp => inside(tp, ap) || inside(ap, tp)));
  if (overlaps) return baseSlug;
  const parts = String(targetPaths[0] ?? '').replace(/\\/g, '/').split('/').filter(Boolean);
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!seg || CATCHALL_ROOTS.has(seg)) continue;
    const alt = `${seg}-${baseSlug}`.slice(0, 44);
    if (!existingAgents.some(a => a.id === `artifice-${alt}`)) return alt;
  }
  return `${baseSlug}-sub`;
}

export function validateEntityCompositionQuality({
  targetPaths = [],
  authoredFiles = [],
  thirdPartyFiles = [],
  specialistMarkdown = '',
  dossierMarkdown = '',
  dossierPath = ''
} = {}) {
  const checks = [];
  const hasCatchall = targetPaths.some(tp => CATCHALL_ROOTS.has(String(tp).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()));
  checks.push({ id: 'no_generic_root', passed: !hasCatchall });
  checks.push({ id: 'has_authored_evidence', passed: authoredFiles.length > 0 });
  checks.push({ id: 'dossier_non_empty', passed: Boolean(dossierPath && typeof dossierMarkdown === 'string' && dossierMarkdown.trim().length > 40) });
  const requiredSections = ['## Objetivo', '## Quando utilizar', '## Quando não utilizar', '## Escopo permitido', '## Conhecimentos que devem ser consultados', '## Verificações necessárias'];
  const missingSections = specialistMarkdown
    ? requiredSections.filter(sec => !specialistMarkdown.includes(sec))
    : [];
  checks.push({ id: 'specialist_sections_complete', passed: missingSections.length === 0, missingSections });
  const thirdPartyBoundaryClean = !targetPaths.some(tp => THIRD_PARTY_RE.test(tp));
  checks.push({ id: 'third_party_excluded_from_authored_scope', passed: thirdPartyBoundaryClean });
  const passed = checks.every(c => c.passed);
  return {
    passed,
    authoredFilesCount: authoredFiles.length,
    thirdPartyFilesCount: thirdPartyFiles.length,
    checks
  };
}

function buildDossierMarkdown({ domainSlug, title, targetPaths, systems, fileCount, runtimeFiles, editorFiles, dependencies, reason }) {
  return [
    '---',
    `id: dossier-${domainSlug}`,
    `title: ${JSON.stringify(title)}`,
    `paths: ${JSON.stringify(targetPaths)}`,
    `dependsOn: ${JSON.stringify(dependencies)}`,
    '---',
    '',
    `# Dossiê Arquitetural — ${title}`,
    '',
    '## Escopo e Responsabilidades',
    `- **Caminhos cobertos:** ${targetPaths.map(p => `\`${p}\``).join(', ')}`,
    `- **Motivo da evolução incremental:** ${reason}`,
    `- **Arquivos inspecionados:** ${fileCount} (Runtime: ${runtimeFiles}, Editor: ${editorFiles})`,
    `- **Sistemas detectados:** ${systems.map(s => `\`${s.id}\``).join(', ') || '(domínio em consolidação)'}`,
    '',
    '## Dependências e Fronteiras',
    dependencies.length ? dependencies.map(d => `- \`${d}\``).join('\n') : '- Nenhuma dependência externa declarada além dos contratos públicos.',
    '',
    '## Verificações Recomendadas',
    '- Executar `sugerir_verificadores` e `executar_verificador` nos caminhos do domínio antes do fechamento.',
    ''
  ].join('\n');
}

function buildSpecialistSkillMarkdown({ specialistId, title, domainSlug, targetPaths, runtimeFiles, editorFiles, dependencies, reason }) {
  return [
    '---',
    `name: ${specialistId}`,
    `description: ${JSON.stringify(`Especialista incremental para ${title} (${targetPaths.join(', ')}).`)}`,
    '---',
    '',
    `# ${title} (Construtora)`,
    '',
    `- **ID:** \`${specialistId}\``,
    '- **Escopo:** `project`',
    '- **Família / Papel:** `artifice` / `builder`',
    '',
    '## Objetivo',
    `Manter e evoluir ${title} preservando fronteiras de Runtime (${runtimeFiles} arquivo(s)) e Editor (${editorFiles} arquivo(s)). Origem: ${reason}`,
    '',
    '## Quando utilizar',
    ...targetPaths.map(p => `- Alterações ou novas funcionalidades em \`${p}\``),
    '',
    '## Quando não utilizar',
    '- Não editar arquivos fora do OwnershipScope declarado sem coordenação do Conselho.',
    '',
    '## Escopo permitido',
    ...targetPaths.map(p => `- Caminho: \`${p}\``),
    '',
    '## Conhecimentos que devem ser consultados',
    `- \`dossier-${domainSlug}\` via \`ler_conhecimento(id: "dossier-${domainSlug}")\``,
    '',
    '## Procedimento acionável',
    '1. Consultar o dossiê e contratos do domínio via `build_context_pack`.',
    '2. Preservar a separação entre núcleo puro/Runtime e camada fina de Editor.',
    '3. Validar com `sugerir_verificadores` + `executar_verificador` usando `recommendedScope`.',
    '',
    '## Verificações necessárias',
    '- `unity-duplicate-guid` / `unity-asmdef-dependencies` (quando aplicável em Unity) ou testes unitários do domínio.',
    ...(dependencies.length ? ['', '## Dependências observadas', ...dependencies.map(d => `- \`${d}\``)] : []),
    ''
  ].join('\n');
}

function scanTargetSubtree(absRoot, targetPaths, maxFiles = 250) {
  const files = new Set();
  for (const tp of targetPaths) {
    let full;
    try {
      full = resolveSafeProjectPath(absRoot, tp).fullPath;
    } catch {
      continue;
    }
    if (!existsSync(full)) continue;
    const stack = [full];
    while (stack.length && files.size < maxFiles) {
      const cur = stack.pop();
      let entries;
      try {
        entries = readdirSync(cur, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const d of entries) {
        if (d.isSymbolicLink() || ['Library', 'Temp', '.git', 'node_modules'].includes(d.name)) continue;
        const p = join(cur, d.name);
        if (d.isDirectory()) stack.push(p);
        else if (d.isFile()) {
          const rel = relative(absRoot, p).split(sep).join('/');
          if (!rel.endsWith('.meta')) files.add(rel);
        }
        if (files.size >= maxFiles) break;
      }
    }
  }
  return [...files].sort();
}

export function proposeIncrementalEvolution(db, projectId, root, opts = {}) {
  ensureTable(db);
  id(projectId, 'projectId');
  const absRoot = realpathSync(root);
  const targetPaths = impactPaths(Array.isArray(opts.targetPaths) && opts.targetPaths.length ? opts.targetPaths : []);
  if (targetPaths.some(tp => CATCHALL_ROOTS.has(tp.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()))) {
    fail('INVALID_INPUT', 'Generic root ("." / "Assets" / "src") cannot be used as an authored specialist domain; target specific subsystem paths');
  }
  const reason = String(opts.reason ?? 'Detected unmapped domain or incremental subsystem growth').trim().slice(0, 1000);
  const missionId = opts.missionId ? id(opts.missionId, 'missionId') : null;

  const status = getFoundationStatus(db, projectId, { root: absRoot });
  const catalog = loadCatalog(absRoot);
  const existingAgents = (catalog.agents ?? []).filter(a => a.entityKind !== 'skill_only' && !['superseded', 'historical'].includes(a.lifecycleState));

  // Bounded scan scoped ONLY to targetPaths
  const focusedReport = discoverProject(absRoot, {
    focusPaths: targetPaths,
    maxFiles: Number.isSafeInteger(opts.maxFiles) ? opts.maxFiles : 250,
    maxTotalReadBytes: Number.isSafeInteger(opts.maxTotalReadBytes) ? opts.maxTotalReadBytes : 512 * 1024,
    useCache: false
  });

  const matchingSystems = (focusedReport.systems ?? []).filter(s =>
    targetPaths.some(tp => inside(s.rootPath, tp) || inside(tp, s.rootPath) || (s.files ?? []).some(f => inside(f, tp)))
  );
  const subtreeFiles = scanTargetSubtree(absRoot, targetPaths, Number.isSafeInteger(opts.maxFiles) ? opts.maxFiles : 250);
  const discoveredFiles = [...new Set([
    ...subtreeFiles,
    ...matchingSystems.flatMap(s => s.files ?? []).filter(f => targetPaths.some(tp => inside(f, tp)))
  ])].sort();
  const thirdPartyFiles = discoveredFiles.filter(f => THIRD_PARTY_RE.test(f));
  const authoredFiles = discoveredFiles.filter(f => !THIRD_PARTY_RE.test(f));
  const excludedThirdPartyDirs = [...new Set(thirdPartyFiles.map(f => {
    const m = f.match(/^(.*?(?:Plugins|ThirdParty|Vendor|External|node_modules|Packages\/com\.[^/]+))/i);
    return m ? m[1] : f;
  }))].sort();
  const fileCount = authoredFiles.length;
  const runtimeFiles = authoredFiles.filter(f => /(?:^|\/)Runtime(?:\/|$)/i.test(f) || (!/(?:^|\/)Editor(?:\/|$)/i.test(f) && !/Test/i.test(f))).length;
  const editorFiles = authoredFiles.filter(f => /(?:^|\/)Editor(?:\/|$)/i.test(f)).length;
  const asmdefs = authoredFiles.filter(f => f.endsWith('.asmdef'));
  const hasRuntimeEditorSplit = runtimeFiles > 0 && editorFiles > 0;
  // Never propagate spurious dependencies from catch-all root containers (e.g. Assets or .)
  const specificSystems = matchingSystems.filter(s => !CATCHALL_ROOTS.has(String(s.rootPath ?? '').toLowerCase()) && s.looseParentContainer !== true);
  const dependencies = [...new Set(specificSystems.flatMap(s => s.dependencies ?? []))].slice(0, 20);

  // Check current coverage gaps against catalog & foundation session
  const unmappedFromCatalog = targetPaths.filter(tp => !existingAgents.some(a => (a.paths ?? []).some(ap => inside(tp, ap) || inside(ap, tp))));
  const baselineReport = status.session?.discovery
    ? {
        ...status.session.discovery,
        systems: status.session.discovery.systems ?? [],
        dependencyGraph: status.session.discovery.dependencyGraph ?? { edges: [] }
      }
    : { systems: [], dependencyGraph: { edges: [] }, completeness: { truncated: false }, evidenceIndex: { investigationState: 'complete' } };
  const impact = analyzeImpact(baselineReport, targetPaths);

  // Evaluate closest existing specialist using semantic, architectural, dependency, assembly, contract and non-generic path affinity
  const GENERIC_SEGMENTS = new Set([
    'assets', 'src', 'source', 'packages', 'package', 'apps', 'app', 'lib', 'libs',
    'scripts', 'script', 'code', 'modules', 'module', 'components', 'component',
    'client', 'server', 'shared', 'common', 'core', 'internal', 'external',
    'thirdparty', 'plugins', 'project', 'game', 'runtime', 'tests', 'test', 'docs'
  ]);
  const GENERIC_TOKENS = new Set([
    ...GENERIC_SEGMENTS,
    'artifice', 'specialist', 'builder', 'guardian', 'guardiao', 'system', 'systems',
    'manager', 'managers', 'service', 'services', 'data', 'model', 'models',
    'controller', 'controllers', 'handler', 'handlers', 'util', 'utils', 'helper',
    'helpers', 'base', 'abstract', 'interface', 'impl', 'default', 'main', 'index',
    'cs', 'js', 'mjs', 'ts', 'tsx', 'json', 'md', 'asmdef', 'meta'
  ]);
  const norm = p => String(p ?? '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  const tokenize = (text) =>
    String(text ?? '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(t => t.length >= 3 && !GENERIC_TOKENS.has(t));

  const candidateSpecialists = existingAgents.filter(a => a.id.startsWith('artifice-') || a.role === 'builder' || a.role === 'specialist');

  // Auto-detect project-level container prefixes shared by >50% of specialists (e.g. "Assets", "Assets/MyProject")
  const segmentSpecialistFreq = new Map();
  for (const a of candidateSpecialists) {
    const seen = new Set();
    for (const ap of a.paths ?? []) {
      const parts = norm(ap).split('/').filter(Boolean);
      for (let i = 0; i < Math.min(2, parts.length); i++) {
        const seg = parts[i].toLowerCase();
        if (!seen.has(seg)) {
          seen.add(seg);
          segmentSpecialistFreq.set(seg, (segmentSpecialistFreq.get(seg) ?? 0) + 1);
        }
      }
    }
  }
  const projectGenericSegments = new Set(GENERIC_SEGMENTS);
  if (candidateSpecialists.length >= 2) {
    for (const [seg, count] of segmentSpecialistFreq.entries()) {
      if (count / candidateSpecialists.length > 0.5) projectGenericSegments.add(seg);
    }
  }

  // Build target domain profile (architecture, assemblies, dependencies, contracts, symbols)
  const targetAsmdefNames = asmdefs.map(f => f.split('/').pop().replace(/\.asmdef$/i, ''));
  const targetContracts = new Set((impact?.contracts ?? impact?.impactedContracts ?? []).map(c => String(c.id ?? c).toLowerCase()));
  const targetDeps = new Set([
    ...dependencies.map(d => String(d).toLowerCase()),
    ...targetAsmdefNames.map(n => n.toLowerCase())
  ]);
  const targetTokens = new Set([
    ...targetPaths.flatMap(tp => norm(tp).split('/').filter(s => !projectGenericSegments.has(s.toLowerCase())).flatMap(tokenize)),
    ...targetAsmdefNames.flatMap(tokenize),
    ...discoveredFiles.slice(0, 60).flatMap(f => tokenize(f.split('/').pop().replace(/\.[^.]+$/, ''))),
    ...matchingSystems.flatMap(s => [...tokenize(s.name), ...tokenize(s.id), ...tokenize(s.summary ?? '')])
  ]);
  const targetIsEditorTooling =
    editorFiles > 0 ||
    targetPaths.some(tp => /(?:^|\/)(?:Editor|Tools|Tooling|Inspectors?|Studio)(?:\/|$)/i.test(tp)) ||
    targetAsmdefNames.some(n => /editor|tooling|studio/i.test(n));

  const scoredSpecialists = candidateSpecialists
    .map(a => {
      const aPaths = a.paths ?? [];
      const aMetaText = [
        a.id,
        a.title,
        a.description,
        ...(Array.isArray(a.responsibilities) ? a.responsibilities : []),
        ...(Array.isArray(a.skills) ? a.skills : []),
        ...(Array.isArray(a.tags) ? a.tags : []),
        ...(Array.isArray(a.keywords) ? a.keywords : [])
      ].filter(Boolean).join(' ');
      const aTokens = new Set([
        ...tokenize(aMetaText),
        ...aPaths.flatMap(ap => norm(ap).split('/').filter(s => !projectGenericSegments.has(s.toLowerCase())).flatMap(tokenize))
      ]);
      const aDeps = new Set([
        ...(Array.isArray(a.dependencies) ? a.dependencies : []),
        ...(Array.isArray(a.assemblies) ? a.assemblies : []),
        ...(Array.isArray(a.asmdefs) ? a.asmdefs : [])
      ].map(d => String(d).toLowerCase()));
      const aContracts = new Set((Array.isArray(a.contracts) ? a.contracts : []).map(c => String(c.id ?? c).toLowerCase()));
      const specialistIsEditorTooling =
        /(?:editor|tooling|visual|inspector|window|imgui|odin|studio|ui[-_ ]?tool)/i.test(aMetaText) ||
        aPaths.some(ap => /(?:^|\/)(?:Editor|Tools|Tooling)(?:\/|$)/i.test(ap));

      const reasons = [];
      let dependencyScore = 0;
      let contractScore = 0;
      let layerScore = 0;
      let semanticScore = 0;
      let pathScore = 0;
      let penalties = 0;

      // 1. Dependencies & assemblies (highest priority)
      const sharedDeps = [...targetDeps].filter(d => aDeps.has(d) || [...aDeps].some(ad => ad.includes(d) || d.includes(ad)));
      if (sharedDeps.length) {
        dependencyScore = Math.min(36, sharedDeps.length * 18);
        reasons.push(`shared_dependencies(${sharedDeps.slice(0, 3).join(',')})`);
      }

      // 2. Shared contracts
      const sharedContracts = [...targetContracts].filter(c => aContracts.has(c));
      if (sharedContracts.length) {
        contractScore = Math.min(30, sharedContracts.length * 15);
        reasons.push(`shared_contracts(${sharedContracts.length})`);
      }

      // 3. Architectural layer / purpose alignment
      if (targetIsEditorTooling) {
        if (specialistIsEditorTooling) {
          layerScore = 18;
          reasons.push('editor_tooling_layer_match');
        } else {
          penalties -= 8;
          reasons.push('layer_mismatch:editor_tooling_vs_runtime_domain');
        }
      } else if (!specialistIsEditorTooling) {
        layerScore = 4;
        reasons.push('runtime_layer_compatible');
      }

      // 4. Semantic competency / symbol overlap
      const sharedTokens = [...targetTokens].filter(t => aTokens.has(t)).sort();
      if (sharedTokens.length) {
        semanticScore = Math.min(24, sharedTokens.length * 6);
        reasons.push(`semantic_tokens(${sharedTokens.slice(0, 5).join(',')})`);
      }

      // 5. Non-generic path proximity (MAX across paths, never summed; ignores generic containers like Assets/ or project root)
      let bestMeaningfulCommon = 0;
      let bestPath = null;
      for (const ap of aPaths) {
        const apParts = norm(ap).split('/').filter(Boolean);
        for (const tp of targetPaths) {
          const tpParts = norm(tp).split('/').filter(Boolean);
          let idx = 0;
          let meaningfulCommon = 0;
          while (idx < apParts.length && idx < tpParts.length && apParts[idx].toLowerCase() === tpParts[idx].toLowerCase()) {
            if (!projectGenericSegments.has(apParts[idx].toLowerCase())) meaningfulCommon++;
            idx++;
          }
          if (meaningfulCommon > bestMeaningfulCommon) {
            bestMeaningfulCommon = meaningfulCommon;
            bestPath = ap;
          }
        }
      }
      if (bestMeaningfulCommon > 0) {
        pathScore = Math.min(12, bestMeaningfulCommon * 4);
        reasons.push(`meaningful_path_prefix(${bestMeaningfulCommon}):${bestPath}`);
      }

      const score = Math.max(0, dependencyScore + contractScore + layerScore + semanticScore + pathScore + penalties);
      return {
        id: a.id,
        title: a.title ?? a.id,
        paths: aPaths,
        score,
        reasons,
        affinityBreakdown: { dependencyScore, contractScore, layerScore, semanticScore, pathScore, penalties }
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const closest = scoredSpecialists[0] ?? null;
  const domainSlug = disambiguateDomainSlug(targetPaths, existingAgents);
  const proposedSpecialistId = `artifice-${domainSlug}`;
  const title = domainSlug.split('-').map(w => w[0]?.toUpperCase() + w.slice(1)).join(' ');
  const dossierPath = `docs/magicarchive/dossiers/${domainSlug}.md`;
  const authoredTargetPaths = targetPaths.filter(tp => !THIRD_PARTY_RE.test(tp));

  // Heuristic: do NOT auto-create a specialist for trivial <=2 file additions without multi-assembly/runtime-editor boundaries or when only third-party code exists
  const complexityPoints = authoredTargetPaths.length === 0 || authoredFiles.length === 0
    ? 0
    : (fileCount >= 4 ? 2 : fileCount >= 2 ? 1 : 0) +
      (hasRuntimeEditorSplit ? 2 : 0) +
      (asmdefs.length >= 2 ? 2 : asmdefs.length === 1 ? 1 : 0) +
      (specificSystems.length >= 2 ? 1 : 0);

  const recommendedStrategy = complexityPoints >= 3 ? 'create_dedicated_specialist' : 'expand_existing_specialist';

  const dossierMarkdown = buildDossierMarkdown({ domainSlug, title, targetPaths: authoredTargetPaths.length ? authoredTargetPaths : targetPaths, systems: specificSystems, fileCount, runtimeFiles, editorFiles, dependencies, reason });
  const specialistMarkdown = buildSpecialistSkillMarkdown({ specialistId: proposedSpecialistId, title, domainSlug, targetPaths: authoredTargetPaths.length ? authoredTargetPaths : targetPaths, runtimeFiles, editorFiles, dependencies, reason });
  const qualityGate = validateEntityCompositionQuality({
    targetPaths,
    authoredFiles,
    thirdPartyFiles,
    specialistMarkdown,
    dossierMarkdown,
    dossierPath
  });

  const expandDelta = closest ? {
    strategy: 'expand_existing_specialist',
    recommended: recommendedStrategy === 'expand_existing_specialist',
    targetSpecialistId: closest.id,
    addedPaths: unmappedFromCatalog.length ? unmappedFromCatalog.filter(tp => !THIRD_PARTY_RE.test(tp)) : authoredTargetPaths,
    score: closest.score,
    pros: [
      `Reuses existing ${closest.id} without adding specialist count or routing overlap`,
      'Minimal delta to guild-catalog.json and existing dossier'
    ],
    cons: [
      hasRuntimeEditorSplit ? `Mixes distinct Runtime (${runtimeFiles}) and Editor (${editorFiles}) boundaries inside ${closest.id}` : 'Broader OwnershipScope for existing specialist',
      fileCount >= 8 ? `Large subsystem (${fileCount} files) may dilute ${closest.id} context` : 'Low risk for small addition'
    ].filter(Boolean),
    deltaFiles: [
      {
        path: dossierPath,
        action: existsSync(join(absRoot, dossierPath)) ? 'update' : 'create',
        content: dossierMarkdown
      }
    ]
  } : null;

  const dedicatedDelta = {
    strategy: 'create_dedicated_specialist',
    recommended: recommendedStrategy === 'create_dedicated_specialist',
    proposedSpecialistId,
    dossierPath,
    ownershipScope: {
      primaryOwner: proposedSpecialistId,
      include: authoredTargetPaths.length ? authoredTargetPaths : targetPaths,
      exclude: excludedThirdPartyDirs
    },
    routingTriggers: [
      ...(authoredTargetPaths.length ? authoredTargetPaths : targetPaths),
      title,
      ...(hasRuntimeEditorSplit ? ['Runtime + Editor tooling separation'] : [])
    ],
    pros: [
      `Dedicated OwnershipScope for ${(authoredTargetPaths.length ? authoredTargetPaths : targetPaths).join(', ')} (${fileCount} authored files, ${asmdefs.length} asmdef(s))`,
      hasRuntimeEditorSplit ? 'Preserves strict Runtime vs Editor separation without polluting other specialists' : 'Clear routing isolation for future missions'
    ],
    cons: [
      'Adds 1 specialist skill and 1 dossier to catalog and architecture map',
      fileCount <= 2 ? 'Over-fragmentation risk for a very small folder' : 'Requires human approval before materializing'
    ],
    deltaFiles: [
      {
        path: `.agents/skills/${proposedSpecialistId}/SKILL.md`,
        action: existsSync(join(absRoot, `.agents/skills/${proposedSpecialistId}/SKILL.md`)) ? 'update' : 'create',
        content: specialistMarkdown
      },
      {
        path: dossierPath,
        action: existsSync(join(absRoot, dossierPath)) ? 'update' : 'create',
        content: dossierMarkdown
      }
    ]
  };

  const alternatives = [expandDelta, dedicatedDelta].filter(Boolean);
  if (!expandDelta) {
    dedicatedDelta.recommended = true;
  }
  const effectiveRecommendation = alternatives.find(a => a.recommended)?.strategy ?? 'create_dedicated_specialist';

  const existingSpecialistsCount = existingAgents.length;
  const evolutionId = `evo-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const at = new Date().toISOString();
  const proposalBody = {
    schemaVersion: 1,
    evolutionId,
    projectId,
    missionId,
    targetPaths,
    reason,
    state: 'proposed',
    revision: 1,
    requiresUserApproval: true,
    autoMaterialized: false,
    preservesUnaffectedEntities: true,
    unaffectedEntitiesCount: existingSpecialistsCount,
    investigation: {
      boundedScan: true,
      discoveredFilesCount: fileCount,
      authoredFilesCount: authoredFiles.length,
      thirdPartyFilesCount: thirdPartyFiles.length,
      excludedThirdPartyDirs,
      runtimeFilesCount: runtimeFiles,
      editorFilesCount: editorFiles,
      hasRuntimeEditorSplit,
      asmdefs,
      dependencies,
      qualityGate,
      matchingSystems: specificSystems.map(s => ({ id: s.id, rootPath: s.rootPath, fileCount: (s.files ?? []).length })),
      unmappedFromCatalog,
      impactGaps: impact.gaps.map(g => g.id),
      closestExistingSpecialist: closest,
      scoredSpecialists
    },
    recommendedStrategy: effectiveRecommendation,
    alternatives,
    createdAt: at,
    updatedAt: at
  };
  const proposalHash = digest(proposalBody);
  const full = { ...proposalBody, proposalHash };

  db.prepare(`
    INSERT INTO foundation_incremental_proposals(
      project_id, evolution_id, mission_id, target_paths_json, recommended_strategy,
      state, revision, proposal_hash, body, created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    projectId,
    evolutionId,
    missionId,
    JSON.stringify(targetPaths),
    effectiveRecommendation,
    'proposed',
    1,
    proposalHash,
    JSON.stringify(full),
    at,
    at
  );

  return full;
}

export function listIncrementalEvolutions(db, projectId, { state = null, missionId = null, limit = 50, offset = 0 } = {}) {
  ensureTable(db);
  id(projectId, 'projectId');
  const lim = Math.min(100, Math.max(1, Number(limit) || 50));
  const off = Math.max(0, Number(offset) || 0);
  const rows = db.prepare('SELECT body FROM foundation_incremental_proposals WHERE project_id=? ORDER BY created_at DESC, evolution_id ASC').all(projectId);
  const items = rows
    .map(r => JSON.parse(r.body))
    .filter(item => (!state || item.state === state) && (!missionId || item.missionId === missionId));
  return {
    items: items.slice(off, off + lim),
    totalCount: items.length,
    nextOffset: off + lim < items.length ? off + lim : null
  };
}

function verifiedEvolutionProposal(row) {
  let proposal;
  try { proposal=JSON.parse(row.body); }
  catch { fail('INTEGRITY_FAILED','Evolution proposal body is not valid JSON',422); }
  if (!proposal || typeof proposal!=='object' || Array.isArray(proposal)) {
    fail('INTEGRITY_FAILED','Evolution proposal body is invalid',422);
  }
  const {proposalHash,...body}=proposal;
  if (proposalHash!==row.proposal_hash || digest(body)!==row.proposal_hash ||
      proposal.projectId!==row.project_id || proposal.evolutionId!==row.evolution_id ||
      proposal.state!==row.state || proposal.revision!==row.revision) {
    fail('INTEGRITY_FAILED','Evolution proposal no longer matches its persisted revision',422);
  }
  return proposal;
}

function requireEvolutionHash(expectedHash) {
  if (typeof expectedHash!=='string'||! /^[a-f0-9]{64}$/.test(expectedHash)) {
    fail('INVALID_INPUT','Exact SHA-256 expectedHash is required for evolution decisions');
  }
}

export function applyIncrementalEvolution(db, _dataDir, projectId, root, { evolutionId, expectedHash, selectedStrategy = null, actor = 'agent' } = {}) {
  ensureTable(db);
  id(projectId, 'projectId');
  if (actor !== 'local-user') {
    fail('POLICY_DENIED', 'Incremental evolution materialization requires explicit local user approval', 403);
  }
  const absRoot = realpathSync(root);
  const row = db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? AND evolution_id=?').get(projectId, id(evolutionId, 'evolutionId'));
  if (!row) fail('NOT_FOUND', 'Incremental evolution proposal not found', 404);
  if (row.state !== 'proposed') fail('INVALID_TRANSITION', `Evolution proposal is already in state "${row.state}"`, 422);
  requireEvolutionHash(expectedHash);
  if (row.proposal_hash !== expectedHash) {
    fail('REVISION_CONFLICT', 'Evolution proposal hash mismatch', 409, true);
  }

  const proposal = verifiedEvolutionProposal(row);
  const strategy = selectedStrategy ?? proposal.recommendedStrategy;
  const chosen = proposal.alternatives.find(a => a.strategy === strategy);
  if (!chosen) fail('INVALID_INPUT', `Unknown evolution strategy "${strategy}"`);

  const appliedFiles = [];
  for (const df of chosen.deltaFiles ?? []) {
    const safeTarget = resolveSafeProjectPath(absRoot, df.path, { allowedPrefixes: ['.agents/', 'docs/magicarchive/'] }).fullPath;
    writeAtomic(safeTarget, df.content);
    appliedFiles.push({ path: df.path, action: df.action, sha256: hash(df.content) });
  }

  // Update docs/magicarchive/guild-catalog.json incrementally without modifying unrelated agents
  const catalogPath = join(absRoot, 'docs', 'magicarchive', 'guild-catalog.json');
  const catalog = existsSync(catalogPath) ? JSON.parse(readFileSync(catalogPath, 'utf8')) : { schemaVersion: 1, agents: [] };
  if (!Array.isArray(catalog.agents)) catalog.agents = [];
  const untouchedAgentsCount = catalog.agents.length;

  if (strategy === 'create_dedicated_specialist') {
    const resolvedDossier = chosen.dossierPath ?? `docs/magicarchive/dossiers/${slugifyDomain(proposal.targetPaths)}.md`;
    if (!existsSync(resolveSafeProjectPath(absRoot, resolvedDossier, { allowedPrefixes: ['docs/magicarchive/'] }).fullPath)) {
      fail('MISSING_DOSSIER_REFERENCE', `Cannot materialize specialist referencing missing dossier: ${resolvedDossier}`, 422);
    }
    const slug = slugifyDomain(proposal.targetPaths);
    const existsIdx = catalog.agents.findIndex(a => a.id === chosen.proposedSpecialistId);
    const entry = {
      id: chosen.proposedSpecialistId,
      title: slug.split('-').map(w => w[0]?.toUpperCase() + w.slice(1)).join(' '),
      role: 'builder',
      family: 'artifice',
      paths: chosen.ownershipScope?.include ?? proposal.targetPaths,
      exclusions: chosen.ownershipScope?.exclude ?? [],
      systems: [slug],
      dossier: resolvedDossier,
      skillPath: `.agents/skills/${chosen.proposedSpecialistId}/SKILL.md`,
      triggers: chosen.routingTriggers ?? proposal.targetPaths,
      lifecycleState: 'active'
    };
    if (existsIdx >= 0) catalog.agents[existsIdx] = entry;
    else catalog.agents.push(entry);
  } else if (strategy === 'expand_existing_specialist') {
    const existing = catalog.agents.find(a => a.id === chosen.targetSpecialistId);
    if (existing) {
      existing.paths = [...new Set([...(existing.paths ?? []), ...(chosen.addedPaths ?? proposal.targetPaths)])];
      if (existing.dossier && !existsSync(join(absRoot, existing.dossier))) {
        const stubPath = resolveSafeProjectPath(absRoot, existing.dossier, { allowedPrefixes: ['docs/magicarchive/'] }).fullPath;
        const stub = buildDossierMarkdown({
          domainSlug: existing.id.replace(/^artifice-/, ''),
          title: existing.title ?? existing.id,
          targetPaths: existing.paths,
          systems: [],
          fileCount: proposal.investigation?.authoredFilesCount ?? 0,
          runtimeFiles: proposal.investigation?.runtimeFilesCount ?? 0,
          editorFiles: proposal.investigation?.editorFilesCount ?? 0,
          dependencies: proposal.investigation?.dependencies ?? [],
          reason: `Dossiê mínimo fundamentado criado ao expandir ${existing.id}`
        });
        writeAtomic(stubPath, stub);
        appliedFiles.push({ path: existing.dossier, action: 'create', sha256: hash(stub) });
      }
    }
  }
  writeAtomic(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
  appliedFiles.push({ path: 'docs/magicarchive/guild-catalog.json', action: 'update', sha256: hash(readFileSync(catalogPath, 'utf8')) });

  // Update docs/magicarchive/architecture-map.json incrementally if present (or create)
  const archPath = join(absRoot, 'docs', 'magicarchive', 'architecture-map.json');
  const archMap = existsSync(archPath) ? JSON.parse(readFileSync(archPath, 'utf8')) : { schemaVersion: 1, nodes: [], edges: [] };
  if (!Array.isArray(archMap.nodes)) archMap.nodes = [];
  for (const tp of proposal.targetPaths) {
    const slug = slugifyDomain([tp]);
    if (!archMap.nodes.some(n => n.rootPath === tp || n.id === slug)) {
      archMap.nodes.push({
        id: slug,
        rootPath: tp,
        ownerId: strategy === 'create_dedicated_specialist' ? chosen.proposedSpecialistId : chosen.targetSpecialistId,
        evolutionId: proposal.evolutionId
      });
    }
  }
  writeAtomic(archPath, JSON.stringify(archMap, null, 2) + '\n');
  appliedFiles.push({ path: 'docs/magicarchive/architecture-map.json', action: 'update', sha256: hash(readFileSync(archPath, 'utf8')) });

  // Update active foundation_sessions discovery/proposal incrementally if one exists
  const sessRow = db.prepare('SELECT stage, body FROM foundation_sessions WHERE project_id=?').get(projectId);
  if (sessRow) {
    const sess = JSON.parse(sessRow.body);
    if (sess.discovery) {
      sess.discovery.systems ??= [];
      for (const tp of proposal.targetPaths) {
        const slug = slugifyDomain([tp]);
        if (!sess.discovery.systems.some(s => inside(tp, s.rootPath) || inside(s.rootPath, tp))) {
          sess.discovery.systems.push({
            id: slug,
            rootPath: tp,
            files: [],
            dependencies: proposal.investigation.dependencies ?? []
          });
        }
      }
    }
    if (sess.proposal) {
      sess.proposal.proposedSpecialists ??= [];
      if (strategy === 'create_dedicated_specialist' && !sess.proposal.proposedSpecialists.some(s => s.id === chosen.proposedSpecialistId)) {
        sess.proposal.proposedSpecialists.push({
          id: chosen.proposedSpecialistId,
          role: 'builder',
          paths: proposal.targetPaths,
          executionMode: 'skill_reference_only'
        });
      }
    }
    if (sess.materialization?.materializedDefinitions && strategy === 'create_dedicated_specialist') {
      const skillFile = appliedFiles.find(f => f.path.endsWith('SKILL.md'));
      sess.materialization.materializedDefinitions.push({
        id: chosen.proposedSpecialistId,
        version: 1,
        packageHash: skillFile?.sha256 ?? hash(chosen.proposedSpecialistId),
        targetKind: 'skill'
      });
    }
    db.prepare('UPDATE foundation_sessions SET body=?, updated_at=? WHERE project_id=?')
      .run(JSON.stringify(sess), new Date().toISOString(), projectId);
  }

  const at = new Date().toISOString();
  const {proposalHash: _previousProposalHash, ...proposalBody} = proposal;
  const updated = {
    ...proposalBody,
    state: 'applied',
    revision: proposal.revision + 1,
    selectedStrategy: strategy,
    appliedFiles,
    untouchedAgentsCount,
    appliedBy: actor,
    appliedAt: at,
    updatedAt: at
  };
  const nextHash = digest(updated);
  const full = { ...updated, proposalHash: nextHash };

  db.prepare('UPDATE foundation_incremental_proposals SET state=?, revision=?, proposal_hash=?, body=?, updated_at=? WHERE project_id=? AND evolution_id=?')
    .run('applied', full.revision, nextHash, JSON.stringify(full), at, projectId, proposal.evolutionId);

  return full;
}

export function rejectIncrementalEvolution(db, projectId, { evolutionId, expectedHash, reason, actor = 'agent' } = {}) {
  ensureTable(db);
  id(projectId, 'projectId');
  if (actor !== 'local-user') {
    fail('POLICY_DENIED', 'Incremental evolution rejection requires explicit local user approval', 403);
  }
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (!cleanReason) {
    fail('INVALID_INPUT', 'Rejection reason is required');
  }
  if (cleanReason.length > 1000) {
    fail('INVALID_INPUT', 'Rejection reason exceeds 1000 characters');
  }
  requireEvolutionHash(expectedHash);
  const row = db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? AND evolution_id=?').get(projectId, id(evolutionId, 'evolutionId'));
  if (!row) fail('NOT_FOUND', 'Incremental evolution proposal not found', 404);
  if (row.proposal_hash !== expectedHash) {
    fail('REVISION_CONFLICT', 'Evolution proposal hash mismatch', 409, true);
  }
  if (row.state !== 'proposed') {
    fail('INVALID_TRANSITION', `Evolution proposal is already in state "${row.state}"`, 422);
  }

  const proposal = verifiedEvolutionProposal(row);
  const at = new Date().toISOString();
  const { proposalHash: _prevHash, ...withoutHash } = proposal;
  const updated = {
    ...withoutHash,
    state: 'rejected',
    revision: proposal.revision + 1,
    rejectedBy: actor,
    rejectedAt: at,
    rejectionReason: cleanReason,
    updatedAt: at
  };
  const nextHash = digest(updated);
  const full = { ...updated, proposalHash: nextHash };

  db.prepare('UPDATE foundation_incremental_proposals SET state=?, revision=?, proposal_hash=?, body=?, updated_at=? WHERE project_id=? AND evolution_id=?')
    .run('rejected', full.revision, nextHash, JSON.stringify(full), at, projectId, proposal.evolutionId);

  return full;
}
