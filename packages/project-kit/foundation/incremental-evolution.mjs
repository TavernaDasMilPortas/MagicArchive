import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync, unlinkSync, lstatSync } from 'node:fs';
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
  db.exec(`CREATE TABLE IF NOT EXISTS foundation_incremental_journals(project_id TEXT NOT NULL,evolution_id TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(project_id,evolution_id))`);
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

  const status = getFoundationStatus(db, projectId, { root: absRoot,recover:false });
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

  // Only an existing managed local owner can actually be expanded. General
  // reference agents and unowned extension layers are never promoted by this route.
  const localIds=new Set(jsonFile(absRoot,'docs/magicarchive/guild-catalog.json',{agents:[]}).agents.map(a=>a.id));
  const candidateSpecialists = existingAgents.filter(a => localIds.has(a.id)&&(a.id.startsWith('artifice-') || a.role === 'builder' || a.role === 'specialist'));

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

  // Include recovery of a missing dossier explicitly in the reviewed proposal,
  // not as an unreviewed extra write during application.
  if(expandDelta){
    const raw=existingAgents.find(a=>a.id===expandDelta.targetSpecialistId);
    if(raw?.dossier&&!expandDelta.deltaFiles.some(f=>f.path===raw.dossier)&&fileHash(absRoot,raw.dossier,true)===null){
      expandDelta.deltaFiles.push({path:raw.dossier,action:'create',content:buildDossierMarkdown({domainSlug:raw.id.replace(/^artifice-/,''),title:raw.title??raw.id,targetPaths:[...new Set([...(raw.paths??[]),...expandDelta.addedPaths])],systems:specificSystems,fileCount,runtimeFiles,editorFiles,dependencies,reason:'Recuperação explícita de referência ausente: '+reason})});
    }
  }
  const alternatives = [expandDelta, dedicatedDelta].filter(Boolean);
  if (!expandDelta) {
    dedicatedDelta.recommended = true;
  }
  const effectiveRecommendation = alternatives.find(a => a.recommended)?.strategy ?? 'create_dedicated_specialist';

  const existingSpecialistsCount = existingAgents.length;
  const managedPaths=[...new Set(['docs/magicarchive/guild-catalog.json','docs/magicarchive/architecture-map.json',...alternatives.flatMap(a=>a.deltaFiles.map(f=>f.path)),...existingAgents.filter(a=>a.id===closest?.id&&a.dossier).map(a=>a.dossier)])].sort();
  const baseline={rootHash:digest(absRoot),files:managedPaths.map(path=>({path,sha256:fileHash(absRoot,path,true)})),source:sourceManifest(absRoot,targetPaths),foundationHash:status.session?.proposal?.proposalHash??null};
  const evolutionId = `evo-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const at = new Date().toISOString();
  const proposalBody = {
    schemaVersion: 2,
    baseline,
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
  const rows = db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? ORDER BY created_at DESC, evolution_id ASC').all(projectId);
  const items = rows
    .map(r => ({...verifiedEvolutionProposal(r),journalState:journalRead(db,projectId,r.evolution_id)?.state??null}))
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

const managedPrefixes=['.agents/','docs/magicarchive/'];
function fileBytes(root,path,managed=false){
 const target=resolveSafeProjectPath(root,path,managed?{allowedPrefixes:managedPrefixes}:{}).fullPath;
 if(!existsSync(target))return null;
 const st=lstatSync(target);
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1)fail('SCOPE_DENIED','Expected safe regular file: '+path,403);
 if(st.size>16*1024*1024)fail('EVIDENCE_LIMIT','File exceeds exact incremental evidence budget: '+path,422);
 return readFileSync(target);
}
function fileHash(root,path,managed=false){const b=fileBytes(root,path,managed);return b===null?null:hash(b);}
function sourceManifest(root,targetPaths){
 const scanned=scanTargetSubtree(root,targetPaths,251);if(scanned.length>250)fail('EVIDENCE_LIMIT','Narrow incremental scope to 250 discovered files',422);const paths=scanned.filter(p=>!THIRD_PARTY_RE.test(p));
 if(paths.length>250)fail('EVIDENCE_LIMIT','Narrow incremental scope to 250 authored files',422);
 let total=0;const files=paths.map(path=>{const b=fileBytes(root,path);if(b===null)fail('REVISION_CONFLICT','Source disappeared: '+path,409);total+=b.length;if(total>32*1024*1024)fail('EVIDENCE_LIMIT','Narrow incremental scope to 32 MiB authored bytes',422);return {path,sha256:hash(b)};});
 return {files,manifestHash:digest(files)};
}
function getExact(db,p,e,h,state){requireEvolutionHash(h);const row=db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? AND evolution_id=?').get(p,id(e,'evolutionId'));if(!row)fail('NOT_FOUND','Evolution not found',404);if(row.proposal_hash!==h)fail('REVISION_CONFLICT','Evolution proposal hash mismatch',409,true);const proposal=verifiedEvolutionProposal(row);if(state&&proposal.state!==state)fail('INVALID_TRANSITION','Evolution is '+proposal.state,422);return proposal;}
function jsonFile(root,path,fallback){const b=fileBytes(root,path,true);if(b===null)return fallback;let parsed;try{parsed=JSON.parse(b.toString('utf8'))}catch{fail('INTEGRITY_FAILED','Invalid managed JSON: '+path,422)}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail('INTEGRITY_FAILED','Invalid managed object: '+path,422);return parsed;}
function buildDelta(db,p,root,proposal,strategy){
 const b=proposal.baseline;if(!b||proposal.schemaVersion!==2)fail('REPLAN_REQUIRED','Legacy proposal lacks workspace baseline; prepare a new proposal',409);
 if(b.rootHash!==digest(root)||b.foundationHash!==(getFoundationStatus(db,p,{recover:false}).session?.proposal?.proposalHash??null))fail('REVISION_CONFLICT','Workspace or Foundation changed',409);
 if(sourceManifest(root,proposal.targetPaths).manifestHash!==b.source.manifestHash)fail('REVISION_CONFLICT','Authored source changed since proposal',409);
 if(proposal.investigation?.qualityGate?.passed!==true)fail('QUALITY_GATE_BLOCKED','Composition quality failed',422);
 for(const f of b.files)if(fileHash(root,f.path,true)!==f.sha256)fail('REVISION_CONFLICT','Managed baseline changed: '+f.path,409);
 const chosen=proposal.alternatives.find(a=>a.strategy===strategy);if(!chosen)fail('INVALID_INPUT','Unknown evolution strategy');
 const cp='docs/magicarchive/guild-catalog.json',ap='docs/magicarchive/architecture-map.json',catalog=jsonFile(root,cp,{schemaVersion:1,agents:[]}),arch=jsonFile(root,ap,{schemaVersion:1,nodes:[],edges:[]});
 if(!Array.isArray(catalog.agents)||!Array.isArray(arch.nodes)||new Set(catalog.agents.map(a=>a.id)).size!==catalog.agents.length)fail('INTEGRITY_FAILED','Invalid or duplicate catalog ownership',422);
 const writes=new Map(),owner=strategy==='create_dedicated_specialist'?chosen.proposedSpecialistId:chosen.targetSpecialistId,others=catalog.agents.filter(a=>a.id!==owner);
 const owned=strategy==='create_dedicated_specialist'?chosen.ownershipScope?.include??proposal.targetPaths:chosen.addedPaths??proposal.targetPaths;
 const overlap=others.filter(a=>!['superseded','historical'].includes(a.lifecycleState)&&a.entityKind!=='skill_only'&&(a.paths??[]).some(ap=>owned.some(tp=>inside(tp,ap)||inside(ap,tp))));
 if(overlap.length)fail('OWNERSHIP_CONFLICT','Review existing ownership: '+overlap.map(a=>a.id).join(', '),409);
 for(const f of chosen.deltaFiles??[]){if(typeof f.content!=='string'||!b.files.some(x=>x.path===f.path))fail('INTEGRITY_FAILED','Unbound delta',422);if(f.action==='update'&&fileHash(root,f.path,true)!==hash(f.content))fail('CUSTOMIZATION_CONFLICT','Existing artifact requires Academy successor: '+f.path,409);writes.set(f.path,f.content);}
 if(strategy==='create_dedicated_specialist'){
  if(catalog.agents.some(a=>a.id===owner))fail('OWNERSHIP_CONFLICT','Specialist ID already exists',409);
  const dossier=chosen.dossierPath,skill='.agents/skills/'+owner+'/SKILL.md';if(!writes.has(dossier)||!writes.has(skill))fail('MISSING_DOSSIER_REFERENCE','Complete skill and dossier required',422);
  const slug=slugifyDomain(proposal.targetPaths);
  catalog.agents.push({id:owner,title:slug.split('-').map(w=>w[0]?.toUpperCase()+w.slice(1)).join(' '),role:'builder',family:'artifice',paths:owned,exclusions:chosen.ownershipScope?.exclude??[],systems:[slug],dossier,skillPath:skill,triggers:chosen.routingTriggers??proposal.targetPaths,lifecycleState:'active'});
 }else{
  const existing=catalog.agents.find(a=>a.id===owner);if(!existing)fail('OWNERSHIP_CONFLICT','Existing specialist not found',409);
  existing.paths=[...new Set([...(existing.paths??[]),...owned])];
  if(existing.dossier&&!writes.has(existing.dossier)&&fileHash(root,existing.dossier,true)===null)fail('MISSING_DOSSIER_REFERENCE','Existing specialist dossier missing; prepare separate repair',422);
 }
 for(const tp of proposal.targetPaths){const slug=slugifyDomain([tp]),node=arch.nodes.find(n=>n.rootPath===tp||n.id===slug);if(node&&(node.rootPath!==tp||node.ownerId&&node.ownerId!==owner))fail('OWNERSHIP_CONFLICT','Architecture node requires explicit reassignment',409);if(!node)arch.nodes.push({id:slug,rootPath:tp,ownerId:owner,evolutionId:proposal.evolutionId});}
 writes.set(cp,JSON.stringify(catalog,null,2)+'\n');writes.set(ap,JSON.stringify(arch,null,2)+'\n');
 const files=[...writes].map(([path,content])=>{const before=fileBytes(root,path,true),expected=b.files.find(f=>f.path===path);if(!expected||expected.sha256!==(before===null?null:hash(before)))fail('REVISION_CONFLICT','Unbound write: '+path,409);return {path,before:before===null?null:before.toString('base64'),beforeHash:expected.sha256,after:content,afterHash:hash(content)};}).filter(f=>f.beforeHash!==f.afterHash);
 if(!files.length)fail('INVALID_TRANSITION','No localized changes',422);
 return {strategy,owner,files,untouchedAgentsCount:others.length,foundationHash:b.foundationHash};
}
function journalRead(db,p,e){const row=db.prepare('SELECT * FROM foundation_incremental_journals WHERE project_id=? AND evolution_id=?').get(p,e);if(!row)return null;const b=JSON.parse(row.body);if(digest(b)!==row.body_hash||b.projectId!==p||b.evolutionId!==e)fail('INTEGRITY_FAILED','Incremental journal changed',422);return {...row,journal:b};}
function setJournal(db,p,e,state){db.prepare('UPDATE foundation_incremental_journals SET state=?,updated_at=? WHERE project_id=? AND evolution_id=?').run(state,new Date().toISOString(),p,e);}
function links(db,p,e,state){if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='foundation_academy_links'").get())db.prepare('UPDATE foundation_academy_links SET status=? WHERE project_id=? AND evolution_id=?').run(state,p,e);}
function restore(root,files,{interrupted=false}={}){
 for(const f of files){const h=fileHash(root,f.path,true);if(h!==f.afterHash&&(!interrupted||h!==f.beforeHash))fail('ROLLBACK_CONFLICT','Preserve intervening edit: '+f.path,409);if(f.before!==null&&hash(Buffer.from(f.before,'base64'))!==f.beforeHash)fail('INTEGRITY_FAILED','Journal backup changed',422);}
 for(const f of [...files].reverse()){const h=fileHash(root,f.path,true);if(h===f.beforeHash)continue;if(h!==f.afterHash)fail('ROLLBACK_CONFLICT','File changed during rollback: '+f.path,409);const target=resolveSafeProjectPath(root,f.path,{allowedPrefixes:managedPrefixes}).fullPath;if(f.before===null)unlinkSync(target);else writeAtomic(target,Buffer.from(f.before,'base64'));if(fileHash(root,f.path,true)!==f.beforeHash)fail('INTEGRITY_FAILED','Rollback verification failed',422);}
}
function persistState(db,p,proposal,extra){const {proposalHash:prev,...body}=proposal,at=new Date().toISOString(),next={...body,...extra,decisionSourceHash:prev,revision:proposal.revision+1,updatedAt:at},full={...next,proposalHash:digest(next)};if(db.prepare('UPDATE foundation_incremental_proposals SET state=?,revision=?,proposal_hash=?,body=?,updated_at=? WHERE project_id=? AND evolution_id=? AND proposal_hash=?').run(full.state,full.revision,full.proposalHash,JSON.stringify(full),at,p,proposal.evolutionId,prev).changes!==1)fail('REVISION_CONFLICT','Evolution changed during decision',409);links(db,p,proposal.evolutionId,full.state);return full;}
export function readIncrementalEvolution(db,projectId,evolutionId){ensureTable(db);const row=db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? AND evolution_id=?').get(projectId,id(evolutionId,'evolutionId'));if(!row)fail('NOT_FOUND','Evolution not found',404);return {...verifiedEvolutionProposal(row),journalState:journalRead(db,projectId,evolutionId)?.state??null};}
export function previewIncrementalEvolution(db,projectId,root,{evolutionId,expectedHash,selectedStrategy=null}={}){
 ensureTable(db);const p=getExact(db,projectId,evolutionId,expectedHash,'proposed'),plan=buildDelta(db,projectId,realpathSync(root),p,selectedStrategy??p.recommendedStrategy);
 return {projectId,evolutionId,proposalHash:p.proposalHash,strategy:plan.strategy,owner:plan.owner,files:plan.files.map(f=>({path:f.path,baseHash:f.beforeHash,nextHash:f.afterHash,action:f.before===null?'create':'update'})),untouchedAgentsCount:plan.untouchedAgentsCount,previewHash:digest(plan),approvalRequired:true};
}
export function applyIncrementalEvolution(db,_dataDir,projectId,root,{evolutionId,expectedHash,selectedStrategy=null,expectedPreviewHash=null,actor='agent'}={}){
 ensureTable(db);if(actor!=='local-user')fail('POLICY_DENIED','Incremental evolution requires local creator',403);
 const absRoot=realpathSync(root),p=getExact(db,projectId,evolutionId,expectedHash,'proposed');
 if(db.prepare("SELECT 1 FROM foundation_incremental_journals WHERE project_id=? AND state IN ('prepared','rolling_back','rollback_conflict')").get(projectId))fail('RECOVERY_REQUIRED','Resolve interrupted evolution journal first',409);
 const plan=buildDelta(db,projectId,absRoot,p,selectedStrategy??p.recommendedStrategy),previewHash=digest(plan);
 if(expectedPreviewHash!==null&&expectedPreviewHash!==previewHash)fail('REVISION_CONFLICT','Evolution preview changed',409);
 const journal={projectId,evolutionId,proposalHash:p.proposalHash,rootHash:digest(absRoot),previewHash,...plan};
 db.prepare('INSERT INTO foundation_incremental_journals(project_id,evolution_id,state,body,body_hash,updated_at) VALUES(?,?,?,?,?,?)').run(projectId,evolutionId,'prepared',JSON.stringify(journal),digest(journal),new Date().toISOString());
 try{
  for(const f of plan.files){if(fileHash(absRoot,f.path,true)!==f.beforeHash)fail('REVISION_CONFLICT','File changed before apply: '+f.path,409);writeAtomic(resolveSafeProjectPath(absRoot,f.path,{allowedPrefixes:managedPrefixes}).fullPath,f.after);if(fileHash(absRoot,f.path,true)!==f.afterHash)fail('INTEGRITY_FAILED','Evolution write verification failed',422);}
  db.exec('BEGIN IMMEDIATE');try{const full=persistState(db,projectId,p,{state:'applied',selectedStrategy:plan.strategy,appliedFiles:plan.files.map(f=>({path:f.path,action:f.before===null?'create':'update',sha256:f.afterHash})),untouchedAgentsCount:plan.untouchedAgentsCount,appliedBy:actor,appliedAt:new Date().toISOString(),previewHash,baselineFoundationPreserved:true,hostDiscoveryVerified:false});setJournal(db,projectId,evolutionId,'applied');db.exec('COMMIT');return full;}catch(err){db.exec('ROLLBACK');throw err;}
 }catch(err){try{restore(absRoot,plan.files,{interrupted:true});db.prepare("DELETE FROM foundation_incremental_journals WHERE project_id=? AND evolution_id=?").run(projectId,evolutionId);}catch{setJournal(db,projectId,evolutionId,'rollback_conflict');}throw err;}
}
export function rollbackIncrementalEvolution(db,projectId,root,{evolutionId,expectedHash,reason,actor='agent'}={}){
 ensureTable(db);if(actor!=='local-user')fail('POLICY_DENIED','Creator rollback required',403);if(typeof reason!=='string'||!reason.trim()||reason.length>1000)fail('INVALID_INPUT','Rollback reason required');
 const p=getExact(db,projectId,evolutionId,expectedHash),j=journalRead(db,projectId,evolutionId),absRoot=realpathSync(root);
 if(!j||!['applied','prepared','rolling_back','rollback_conflict'].includes(j.state)||j.journal.rootHash!==digest(absRoot))fail('RECOVERY_REQUIRED','Exact evolution journal unavailable',409);
 if(!['applied','proposed'].includes(p.state))fail('INVALID_TRANSITION','Evolution cannot be rolled back',422);
 const interrupted=j.state!=='applied';if(!interrupted&&p.state!=='applied')fail('INTEGRITY_FAILED','Journal/proposal state mismatch',422);
 for(const f of j.journal.files){const h=fileHash(absRoot,f.path,true);if(h!==f.afterHash&&(!interrupted||h!==f.beforeHash))fail('ROLLBACK_CONFLICT','Current bytes differ: '+f.path,409);}
 setJournal(db,projectId,evolutionId,'rolling_back');
 try{restore(absRoot,j.journal.files,{interrupted:true});db.exec('BEGIN IMMEDIATE');try{const next=persistState(db,projectId,p,{state:'rolled_back',rollbackReason:reason.trim(),rolledBackAt:new Date().toISOString(),rolledBackBy:actor,restoredFiles:j.journal.files.map(f=>({path:f.path,sha256:f.beforeHash}))});setJournal(db,projectId,evolutionId,'rolled_back');db.exec('COMMIT');return next;}catch(err){db.exec('ROLLBACK');throw err;}}catch(err){setJournal(db,projectId,evolutionId,'rollback_conflict');throw err;}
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
  if(['prepared','rolling_back','rollback_conflict'].includes(journalRead(db,projectId,evolutionId)?.state))fail('RECOVERY_REQUIRED','Resolve interrupted evolution before rejecting',409);
  const at = new Date().toISOString();
  const { proposalHash: _prevHash, ...withoutHash } = proposal;
  const updated = {
    ...withoutHash,
    state: 'rejected',
    revision: proposal.revision + 1,
    decisionSourceHash:proposal.proposalHash,
    rejectedBy: actor,
    rejectedAt: at,
    rejectionReason: cleanReason,
    updatedAt: at
  };
  const nextHash = digest(updated);
  const full = { ...updated, proposalHash: nextHash };

  db.prepare('UPDATE foundation_incremental_proposals SET state=?, revision=?, proposal_hash=?, body=?, updated_at=? WHERE project_id=? AND evolution_id=?')
    .run('rejected', full.revision, nextHash, JSON.stringify(full), at, projectId, proposal.evolutionId);
  links(db,projectId,proposal.evolutionId,'rejected');
  return full;
}
