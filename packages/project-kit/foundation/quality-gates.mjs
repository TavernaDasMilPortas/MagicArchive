import {boundaryStale,BOUNDARY_CHECKER} from './boundary-contracts.mjs';
import { hash } from '../../domain/index.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { listCheckers } from '../checkers/registry.mjs';
import { stale } from '../knowledge.mjs';
import { semanticReviewCoverage,staleSemanticReviews } from './semantic-review.mjs';
import {staleReusedOwners} from './guild-plan.mjs';
import {deriveOmittedSystems} from './knowledge-model.mjs';
import {staleRevisionSystems} from './revision-evidence.mjs';
import {operationalEntityRubric} from './operational-rubric.mjs';
import {previousProposalSummary} from './previous-proposal-review.mjs';
import {validateOwnershipScopes} from './model/ownership-scope.mjs';
import {simulateFoundationRouting} from './routing-simulator.mjs';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../safe-path.mjs';

const GENERIC_BOILERPLATE_PATTERNS = [
  /Contrato completo com evidências independentes\./i,
  /Referência ausente ou alteração fora do escopo\./i,
  /TODO:\s*preencher/i,
  /\blorem ipsum\b/i
];

const VAGUE_ACCEPTANCE_PATTERNS = [
  /^tudo funcionando\.?$/i,
  /^verificado\.?$/i,
  /^ok\.?$/i,
  /^sem erros\.?$/i
];

function jaccardTokens(aList, bList) {
  const tok = arr =>
    new Set(
      (arr ?? [])
        .join(' ')
        .toLowerCase()
        .split(/[^a-z0-9áéíóúãõç_]+/i)
        .filter(w => w.length > 3)
    );
  const a = tok(aList);
  const b = tok(bList);
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / new Set([...a, ...b]).size;
}

function addFinding(findings, byEntity, entityId, entityKind, finding) {
  const entry = {
    entityId,
    entityKind,
    ...finding
  };
  findings.push(entry);
  if (!byEntity[entityId]) {
    byEntity[entityId] = {
      entityId,
      entityKind,
      blocking: [],
      warnings: [],
      acceptableGaps: [],
      status: 'passed'
    };
  }
  if (finding.classification === 'blocking') {
    byEntity[entityId].blocking.push(entry);
    byEntity[entityId].status = 'blocked';
  } else if (finding.classification === 'warning') {
    byEntity[entityId].warnings.push(entry);
    if (byEntity[entityId].status === 'passed') byEntity[entityId].status = 'warning';
  } else {
    byEntity[entityId].acceptableGaps.push(entry);
  }
}

function ensureEntityBucket(byEntity, entityId, entityKind) {
  if (!byEntity[entityId]) {
    byEntity[entityId] = {
      entityId,
      entityKind,
      blocking: [],
      warnings: [],
      acceptableGaps: [],
      status: 'passed'
    };
  }
}

export function evaluateFoundationQuality(root, sessionOrProposal, opts = {}) {
  opts.onPhase?.('deterministic_validation');
  const session = sessionOrProposal?.proposal ? sessionOrProposal : { proposal: sessionOrProposal };
  const proposal = session.proposal ?? {};
  const discovery = session.discovery ?? null;
  const materialization = session.materialization ?? null;

  const findings = [];
  const byEntity = {};
  if(session.requiresV5Recomposition)addFinding(findings,byEntity,'foundation','foundation',{code:'V5_RECOMPOSITION_REQUIRED',classification:'blocking',message:'Proposta de distribuição anterior preservada. Inicie nova Fundação guiada com requireQualityRubric:true antes de aprovar ou materializar.'});
  const registeredCheckers = new Set(listCheckers().map(c => c.checkerId));
  const symbolSet = new Set(
    (discovery?.evidenceIndex?.symbols ?? []).flatMap(s => [s.name, s.qualifiedName].filter(Boolean))
  );

  const specialists = proposal.proposedSpecialists ?? [];
  const skills = proposal.proposedSkills ?? [];
  for (const skill of skills) for (const checkerId of skill.requiredVerifications ?? []) {
    if (!registeredCheckers.has(checkerId)) addFinding(findings, byEntity, skill.id, 'skill', {
      code: 'INVALID_CHECKER_REFERENCE', classification: 'blocking',
      message: `Verificação ${checkerId} não é um checker registrado; decretos e políticas exigem referências próprias.`
    });
  }
  const dossiers = proposal.systemDossiers ?? [];
  const decrees = proposal.proposedDecrees ?? [];
  const contracts = proposal.proposedContracts ?? proposal.knowledgeModel?.contracts ?? [];
  const archNodes = proposal.architectureMap?.nodes ?? [];
  const archEdges = proposal.architectureMap?.edges ?? [];
  const nodeIds = new Set(archNodes.map(n => n.id));
  const dossierIdentity=d=>d.id??(d.slug?`dossier-${d.slug}`:d.systemId?`dossier-${d.systemId}`:null);
  const dossierIds = new Set(dossiers.map(dossierIdentity));
  const skillById = new Map(skills.map(s => [s.id, s]));
  // Case-fold per artifact namespace for portable Windows/Linux catalogs. A
  // specialist and its linked skill may intentionally share a stable ID.
  for(const [kind,items,key] of [
    ['specialist',specialists,x=>x.id],['skill',skills,x=>x.id],
    ['dossier',dossiers,dossierIdentity],['decree',decrees,x=>x.id],
    ['contract',contracts,x=>x.id],['architecture_node',archNodes,x=>x.id]
  ]){
    const seen=new Set();
    for(const item of items){
      const id=key(item),fold=typeof id==='string'?id.toLowerCase():null;
      if(!fold||seen.has(fold))addFinding(findings,byEntity,id??'foundation',kind,{code:'DUPLICATE_OR_INVALID_ENTITY_ID',classification:'blocking',message:'Identidade ausente ou duplicada no mesmo tipo de artefato.'});
      if(fold)seen.add(fold);
    }
  }
  // Activation is keyed by a single ID across skills and rules. A cross-kind
  // collision would otherwise silently overwrite a definition in the ledger.
  const activationIds=new Set(specialists.map(x=>String(x.id??'').toLowerCase()));
  for(const d of decrees){
    const folded=String(d.id??'').toLowerCase();
    if(activationIds.has(folded)||['guild.archmage','colmeia.rainha'].includes(folded))addFinding(findings,byEntity,d.id??'foundation','decree',{code:'DUPLICATE_OR_INVALID_ENTITY_ID',classification:'blocking',message:'Identidade do decreto colide com uma definição de ativação.'});
  }
  function safeArtifactPath(rel,entityId,kind){
    try{
      const normalized=normalizeSafeRelPath(rel);
      return root?resolveSafeProjectPath(root,normalized).fullPath:normalized;
    }catch{
      addFinding(findings,byEntity,entityId,kind,{code:'UNSAFE_FOUNDATION_REFERENCE',classification:'blocking',message:'Referência de arquivo fora do escopo seguro ou com link simbólico: '+String(rel)});
      return null;
    }
  }

  // 1. Specialists checks
  for (let i = 0; i < specialists.length; i++) {
    const sp = specialists[i];
    ensureEntityBucket(byEntity, sp.id, 'specialist');

    // Missing triggers
    if (!Array.isArray(sp.triggers) || sp.triggers.length === 0) {
      addFinding(findings, byEntity, sp.id, 'specialist', {
        code: 'MISSING_TRIGGERS',
        classification: 'blocking',
        message: `Especialista "${sp.id}" não possui gatilhos de atuação declarados.`
      });
    }

    // Nonexistent paths
    for (const p of sp.paths ?? []) {
      const full=safeArtifactPath(p,sp.id,'specialist');
      if (root && full && !existsSync(full)) {
        addFinding(findings, byEntity, sp.id, 'specialist', {
          code: 'NONEXISTENT_PATH',
          classification: 'blocking',
          message: `Caminho "${p}" declarado em "${sp.id}" não existe no workspace.`
        });
      }
    }

    // Nonexistent symbols (only check if evidenceIndex captured symbols)
    if (symbolSet.size > 0) {
      for (const sym of sp.symbols ?? []) {
        const baseSym = String(sym).split('.')[0];
        if (!symbolSet.has(sym) && !symbolSet.has(baseSym)) {
          addFinding(findings, byEntity, sp.id, 'specialist', {
            code: 'NONEXISTENT_SYMBOL',
            classification: 'warning',
            message: `Símbolo "${sym}" citado em "${sp.id}" não foi confirmado no índice atual de símbolos.`
          });
        }
      }
    }

    // Unregistered mandatoryCheckers
    for (const chk of sp.mandatoryCheckers ?? []) {
      if (!registeredCheckers.has(chk)) {
        addFinding(findings, byEntity, sp.id, 'specialist', {
          code: 'UNREGISTERED_CHECKER',
          classification: 'blocking',
          message: `Verificador "${chk}" referenciado por "${sp.id}" não está registrado no registry.`
        });
      }
    }

    // Vague acceptance criteria
    const accList = sp.acceptanceCriteria ?? [];
    if (!accList.length || accList.some(a => VAGUE_ACCEPTANCE_PATTERNS.some(re => re.test(String(a).trim())))) {
      addFinding(findings, byEntity, sp.id, 'specialist', {
        code: 'VAGUE_ACCEPTANCE_CRITERIA',
        classification: 'warning',
        message: `Critérios de aceite ausentes ou vagos em "${sp.id}".`
      });
    }

    // Missing skill or dossier references
    for (const rsk of sp.relatedSkills ?? []) {
      const hasInProposal = skillById.has(rsk) || (proposal.reusedDefinitions ?? []).some(r => r.id === rsk);
      const rel=typeof rsk==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(rsk)?safeArtifactPath(`.agents/skills/${rsk}/SKILL.md`,sp.id,'specialist'):null;
      if(!rel)addFinding(findings,byEntity,sp.id,'specialist',{code:'UNSAFE_FOUNDATION_REFERENCE',classification:'blocking',message:'Identidade de skill inválida.'});
      const existsOnDisk = Boolean(root&&rel&&existsSync(rel));
      if (!hasInProposal && !existsOnDisk) {
        addFinding(findings, byEntity, sp.id, 'specialist', {
          code: 'MISSING_SKILL_REF',
          classification: 'blocking',
          message: `Skill "${rsk}" referenciada por "${sp.id}" não existe na proposta nem no disco.`
        });
      }
    }
    if (sp.dossier) {
      const full=safeArtifactPath(sp.dossier,sp.id,'specialist');
      const dosMatched = dossiers.some(d => d.dossierPath === sp.dossier) || (root && full && existsSync(full));
      if (!dosMatched) {
        addFinding(findings, byEntity, sp.id, 'specialist', {
          code: 'MISSING_DOSSIER_REF',
          classification: 'warning',
          message: `Dossiê "${sp.dossier}" referenciado por "${sp.id}" não está na seleção de dossiês nem no disco.`
        });
      }
    }

    // Redundant responsibilities across specialists
    for (let j = i + 1; j < specialists.length; j++) {
      const other = specialists[j];
      if (sp.role === other.role && jaccardTokens(sp.responsibilities, other.responsibilities) >= 0.75) {
        addFinding(findings, byEntity, sp.id, 'specialist', {
          code: 'REDUNDANT_RESPONSIBILITIES',
          classification: 'warning',
          message: `Responsabilidades altamente redundantes entre "${sp.id}" e "${other.id}".`
        });
      }
    }
  }

  // 2. Skills checks
  for (const sk of skills) {
    ensureEntityBucket(byEntity, sk.id, 'skill');
    if (!Array.isArray(sk.whenToUse) || !sk.whenToUse.length) {
      addFinding(findings, byEntity, sk.id, 'skill', {
        code: 'MISSING_TRIGGERS',
        classification: 'blocking',
        message: `Skill "${sk.id}" sem seção "Quando utilizar".`
      });
    }
    if (!Array.isArray(sk.procedure) || sk.procedure.length < 2) {
      addFinding(findings, byEntity, sk.id, 'skill', {
        code: 'NON_ACTIONABLE_INSTRUCTIONS',
        classification: 'blocking',
        message: `Skill "${sk.id}" não possui procedimento acionável com passos claros.`
      });
    }
    const serializedSkill = JSON.stringify(sk);
    if (GENERIC_BOILERPLATE_PATTERNS.some(re => re.test(serializedSkill))) {
      addFinding(findings, byEntity, sk.id, 'skill', {
        code: 'GENERIC_EXAMPLES',
        classification: 'blocking',
        message: `Skill "${sk.id}" contém exemplo genérico de boilerplate.`
      });
    }
    if (!Array.isArray(sk.concreteScenarios) || sk.concreteScenarios.length === 0) {
      addFinding(findings, byEntity, sk.id, 'skill', {
        code: 'GENERIC_EXAMPLES',
        classification: 'acceptable_gap',
        message: `Skill "${sk.id}" ainda não possui situações concretas derivadas de símbolos/contratos.`
      });
    }
    // Check unnecessary duplication with linked dossier on disk if present
    const linkedDos = dossiers.find(d => `artifice-${d.slug}` === sk.id);
    if (linkedDos && Array.isArray(sk.procedure) && Array.isArray(linkedDos.observedFacts)) {
      const overlap = sk.procedure.filter(p => linkedDos.observedFacts.includes(p));
      if (overlap.length > 2) {
        addFinding(findings, byEntity, sk.id, 'skill', {
          code: 'UNNECESSARY_DUPLICATION',
          classification: 'warning',
          message: `Skill "${sk.id}" duplica fatos inteiros do dossiê "${linkedDos.dossierPath}" em vez de referenciá-lo via MCP.`
        });
      }
    }
  }

  // 3. Decrees checks
  for (const dec of decrees) {
    ensureEntityBucket(byEntity, dec.id, 'decree');
    const serializedDec = JSON.stringify(dec);
    if (GENERIC_BOILERPLATE_PATTERNS.some(re => re.test(serializedDec))) {
      addFinding(findings, byEntity, dec.id, 'decree', {
        code: 'GENERIC_EXAMPLES',
        classification: 'blocking',
        message: `Decreto "${dec.id}" contém exemplos genéricos.`
      });
    }
    if (!dec.trigger && !(dec.paths ?? []).length) {
      addFinding(findings, byEntity, dec.id, 'decree', {
        code: 'MISSING_TRIGGERS',
        classification: 'warning',
        message: `Decreto "${dec.id}" sem gatilho ou escopo de caminhos explícito.`
      });
    }
  }

  // 4. Contracts checks (evidence + claim vs runtime source consistency)
  const runtimeEvPaths = new Set(
    (discovery?.evidenceIndex?.evidences ?? [])
      .filter(e => e.type === 'runtime_initialization' && e.details?.kind === 'field_runtime_assignment')
      .map(e => `${e.path}:${e.symbol}`)
  );
  for (const c of contracts) {
    if(c.status==='rejected')continue;
    ensureEntityBucket(byEntity, c.id, 'contract');
    if (!Array.isArray(c.evidenceIds) || c.evidenceIds.length === 0) {
      addFinding(findings, byEntity, c.id, 'contract', {
        code: 'CONTRACT_WITHOUT_EVIDENCE',
        classification: 'blocking',
        message: `Contrato "${c.component}.${c.property}" proposto sem evidenceIds vinculados.`
      });
    }
    if (c.bindingMode === 'inspector_required' && c.path && runtimeEvPaths.has(`${c.path}:${c.property}`)) {
      addFinding(findings, byEntity, c.id, 'contract', {
        code: 'CLAIM_SOURCE_MISMATCH',
        classification: 'blocking',
        message: `Contrato "${c.component}.${c.property}" marcado como inspector_required, mas ${c.property} é inicializado em runtime em ${c.path}.`
      });
    }
  }

  // 5. Architecture map & dossier consistency
  ensureEntityBucket(byEntity, 'architecture-map', 'architecture_map');
  for (const edge of archEdges) {
    const isExternalAsmdef = edge.legacyKind === 'asmdef_reference' && !nodeIds.has(edge.to);
    if ((!nodeIds.has(edge.from) || (!nodeIds.has(edge.to) && !isExternalAsmdef)) && archNodes.length > 0) {
      addFinding(findings, byEntity, 'architecture-map', 'architecture_map', {
        code: 'ORPHAN_RELATION',
        classification: 'blocking',
        message: `Relação órfã no mapa arquitetônico: "${edge.from}" -> "${edge.to}".`
      });
    }
  }

  for (const dos of dossiers) {
    const dId = dossierIdentity(dos)??'foundation';
    ensureEntityBucket(byEntity, dId, 'dossier');
    const edgeOut = new Set(archEdges.filter(e => e.from === dos.systemId && e.kind !== 'inferred_unconfirmed').map(e => e.to));
    const dosOut = new Set(dos.dependencies?.outgoing ?? []);
    const mismatch = [...dosOut].some(x => !edgeOut.has(x)) || [...edgeOut].some(x => !dosOut.has(x));
    if (mismatch) {
      addFinding(findings, byEntity, dId, 'dossier', {
        code: 'INCONSISTENT_DEPENDENCIES',
        classification: 'blocking',
        message: `Dependências do dossiê "${dId}" divergem do mapa arquitetônico.`
      });
    }
    if (dos.investigationState === 'partial' || dos.investigationState === 'not_analyzed') {
      addFinding(findings, byEntity, dId, 'dossier', {
        code: 'INCOMPLETE_EVIDENCE_GAP',
        classification: 'acceptable_gap',
        message: `Dossiê "${dId}" possui estado de investigação "${dos.investigationState}"; lacunas registradas explicitamente.`
      });
    }
    if (discovery && (discovery.testsAndTools?.testFilesCount ?? 0) === 0 && (discovery.testsAndTools?.detectedTestCasesCount ?? 0) === 0) {
      if ((dos.tests ?? []).length > 0) {
        addFinding(findings, byEntity, dId, 'dossier', {
          code: 'CLAIM_SOURCE_MISMATCH',
          classification: 'blocking',
          message: `Dossiê "${dId}" lista testes que não constam no inventário de descoberta.`
        });
      }
    }
  }

  // 6. Commit provenance/freshness, stale knowledge & proposal vs materialized divergence
  const reviewedCommit = proposal.knowledgeModel?.reviewedCommit ?? proposal.architectureMap?.reviewedCommit ?? null;
  const discoveryHeadCommit = discovery?.git?.headCommit ?? null;
  let liveHeadCommit = null;
  if (root && existsSync(join(root, '.git'))) {
    try {
      const rev = spawnSync('git', ['-c', 'core.quotepath=false', '-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 2500, windowsHide: true });
      if (rev.status === 0 && /^[a-f0-9]{40,64}$/i.test(rev.stdout.trim())) {
        liveHeadCommit = rev.stdout.trim();
      }
    } catch {
      // ignore if git unavailable
    }
  }
  const matchesDiscovery = !reviewedCommit || !discoveryHeadCommit || reviewedCommit === 'nogit' || reviewedCommit === discoveryHeadCommit;
  const matchesLiveHead = !reviewedCommit || !liveHeadCommit || reviewedCommit === 'nogit' || reviewedCommit === liveHeadCommit;
  if (!matchesDiscovery) {
    addFinding(findings, byEntity, 'foundation', 'foundation', {
      code: 'PROPOSAL_DISCOVERY_COMMIT_MISMATCH',
      classification: 'warning',
      message: `Commit revisado na proposta (${reviewedCommit}) diverge do commit registrado na descoberta (${discoveryHeadCommit}); verificar proveniência antes de aprovar.`
    });
  }
  if (!matchesLiveHead) {
    addFinding(findings, byEntity, 'foundation', 'foundation', {
      code: 'REVIEWED_COMMIT_STALE_VS_HEAD',
      classification: 'warning',
      message: `Commit revisado na proposta (${reviewedCommit}) difere do HEAD atual do repositório (${liveHeadCommit}); reavalie freshness das evidências.`
    });
  }
  const commitProvenance = {
    reviewedCommit,
    discoveryHeadCommit,
    liveHeadCommit,
    matchesDiscovery,
    matchesLiveHead
  };
  if (root) {
    try {
      const staleRes = stale(root);
      for (const sd of staleRes.dossiers ?? []) {
        if (sd.needsReview) {
          addFinding(findings, byEntity, sd.stableId ?? sd.id, 'dossier', {
            code: 'STALE_KNOWLEDGE',
            classification: 'warning',
            message: `Dossiê "${sd.path}" desatualizado (${sd.reviewReason}).`
          });
        }
      }
    } catch {
      // ignore if git unavailable
    }

    if (materialization?.managedFileHashes) {
      for (const [relPath, expectedHash] of Object.entries(materialization.managedFileHashes)) {
        const full = safeArtifactPath(relPath,relPath,'materialized_file');
        if(!full)continue;
        if (!existsSync(full)) {
          addFinding(findings, byEntity, relPath, 'materialized_file', {
            code: 'PROPOSAL_MATERIALIZATION_DIVERGENCE',
            classification: 'warning',
            message: `Arquivo materializado "${relPath}" não foi encontrado no workspace.`
          });
        } else if (opts.checkDiskDivergence) {
          const actual = readFileSync(full, 'utf8');
          if (!actual || actual.length === 0) {
            addFinding(findings, byEntity, relPath, 'materialized_file', {
              code: 'PROPOSAL_MATERIALIZATION_DIVERGENCE',
              classification: 'blocking',
              message: `Arquivo materializado "${relPath}" está vazio.`
            });
          }
          else if (hash(actual) !== expectedHash) {
            addFinding(findings, byEntity, relPath, 'materialized_file', { code: 'PROPOSAL_MATERIALIZATION_DIVERGENCE', classification: 'warning', message: `Hash divergente: ${relPath}; revisar personalização antes de atualizar.` });
          }
        }
      }
    }
  }

  // Check missing dossier refs in dependencies
  for (const dos of dossiers) {
    for (const dep of dos.dependencies?.outgoing ?? []) {
      const targetKey = `dossier-${String(dep).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
      if (!dossierIds.has(targetKey) && nodeIds.has(dep) && proposal.knowledgeModel?.systems?.find(s=>s.id===dep)?.classification!=='external_dependency') {
        addFinding(findings, byEntity, dos.id ?? dos.systemId, 'dossier', {
          code: 'MISSING_DOSSIER_REF',
          classification: 'warning',
          message: `Dependência "${dep}" não possui dossiê dedicado na seleção atual.`
        });
      }
    }
  }

  for(const entityId of staleSemanticReviews(root,proposal))addFinding(findings,byEntity,entityId,'semantic_review',{code:'STALE_SEMANTIC_EVIDENCE',classification:'blocking',message:'Evidência alterada ou revisão antiga sem hash; revisar novamente.'});
  // A partial inventory may be useful, but an unobserved authored root cannot be certified.
  for(const system of discovery?.systems??[]){
    const refined=proposal.knowledgeModel?.systems?.find(s=>s.id===system.id);
    const retired=proposal.knowledgeModel?.systemHistory?.some(h=>h.system?.id===system.id&&['ignore','remove','split','merge'].includes(h.action));
    if(!refined&&retired)continue;
    if(!['external_dependency','example','generated'].includes(refined?.classification??system.classification)&&system.fileCount>0&&discovery?.evidenceIndex?.systemInvestigationStates?.[system.id]==='not_analyzed')
      addFinding(findings,byEntity,system.id,'system',{code:'AUTHOR_ROOT_NOT_OBSERVED',classification:'blocking',message:'Raiz sem leitura de código: '+system.rootPath+'. Execute descoberta focalizada antes de aprovar.'});
  }
  if(discovery?.completeness?.inventoryEntries>=discovery?.completeness?.inventoryLimit)
    addFinding(findings,byEntity,'discovery','inventory',{code:'INVENTORY_UNIVERSE_UNKNOWN',classification:'blocking',message:'Limite de inventário atingido; raízes adicionais podem estar ausentes.'});
  const model=proposal.knowledgeModel;
  if(model){
    for(const owner of staleReusedOwners(root,model))addFinding(findings,byEntity,owner,'specialist',{code:'V4_REUSED_OWNER_CHANGED',classification:'blocking',message:'Definição reutilizada ou skill mudou desde o planejamento: '+owner});
    if(model.guildPlan){const omittedById=new Map();for(const omitted of [...deriveOmittedSystems(model),...(proposal.omittedSystems??[])])if(!omittedById.has(omitted.id))omittedById.set(omitted.id,omitted);for(const omitted of omittedById.values()){if(omitted.justifiedOmission===true)continue;addFinding(findings,byEntity,omitted.id,'system',{code:'V4_SYSTEM_WITHOUT_OWNER',classification:'blocking',message:'Sistema relevante sem responsável Artífice com escopo explícito: '+omitted.name});}}
    if(Array.isArray(model.ownershipScopes)&&model.ownershipScopes.length){
      const activeOwnerIds=new Set([
        ...(model.specialists??[]).map(s=>s.id),
        ...(model.reusedDefinitions??[]).map(r=>r.id)
      ]);
      for(const sc of model.ownershipScopes){
        if(sc.scopeKind==='workspace_hygiene'||!sc.primaryOwner)continue;
        if(!activeOwnerIds.has(sc.primaryOwner)){
          addFinding(findings,byEntity,sc.primaryOwner,'specialist',{
            code:'GHOST_OWNER_REFERENCE',
            classification:'blocking',
            message:`Referência fantasma em knowledgeModel.ownershipScopes para especialista inexistente ou removido: "${sc.primaryOwner}".`
          });
        }
      }
      const filesUniverse=[...new Set([
        ...(model.systems??[]).flatMap(s=>s.files??[]),
        ...model.ownershipScopes.flatMap(sc=>(sc.include??[]).filter(p=>/\.[a-z0-9]+$/i.test(p)))
      ])];
      try{
        const scopeCheck=validateOwnershipScopes(model.ownershipScopes,{filesUniverse,projectRoot:root});
        for(const conflict of scopeCheck.conflicts){
          for(const owner of conflict.owners)addFinding(findings,byEntity,owner,'specialist',{code:conflict.code,classification:'blocking',message:conflict.message});
        }
      }catch(err){
        addFinding(findings,byEntity,model.guildPlan?.groups?.[0]?.id??'guild.archmage','specialist',{code:err.code||'OWNERSHIP_SCOPE_INVALID',classification:'blocking',message:err.message});
      }
    }
    for(const c of model.boundaryContracts??[]){
      if(boundaryStale(root,c,model.systems))addFinding(findings,byEntity,c.id,'boundary_contract',{code:'BOUNDARY_EVIDENCE_STALE',classification:'blocking',message:'Contrato de fronteira sem evidência atual ou endpoints válidos: '+c.name});
      if(c.verification.kind!=='manual_runtime'&&!model.verifiers.some(v=>v.checkerId===BOUNDARY_CHECKER))addFinding(findings,byEntity,c.id,'boundary_contract',{code:'BOUNDARY_CHECKER_MISSING',classification:'blocking',message:'Verificador estático obrigatório ausente'});
      if(proposal.qualityProfile==='v5_operational_entities_v1'&&!c.claimRole)addFinding(findings,byEntity,c.id,'boundary_contract',{code:'V5_BOUNDARY_CLAIM_UNCLASSIFIED',classification:'blocking',message:'Classifique a fronteira como comportamento, intenção, invariante proposta, dívida, risco, obsolescência ou hipótese com justificativa e cobertura.'});
      if(c.claimRole==='security_risk')addFinding(findings,byEntity,c.id,'boundary_contract',{code:'V5_SECURITY_RISK_REVIEW',classification:'warning',message:'Risco observado exige análise humana e tratamento explícito; não é vulnerabilidade comprovada nem invariante a preservar: '+c.name});
      if(c.claimVerification==='behavioral_test_required')addFinding(findings,byEntity,c.id,'boundary_contract',{code:'V5_BEHAVIORAL_PROOF_MISSING',classification:'acceptable_gap',message:'Verificação de campo/fixture ou leitura de fonte não comprova a propriedade comportamental: '+c.name});
      if(c.state!=='observed_static'||c.verification.kind==='manual_runtime')addFinding(findings,byEntity,c.id,'boundary_contract',{code:'BOUNDARY_RUNTIME_UNVERIFIED',classification:'acceptable_gap',message:'Contrato não comprovado em runtime: '+c.name});
    }
    for(const systemId of staleRevisionSystems(root,model))addFinding(findings,byEntity,systemId,'system',{code:'STALE_SYSTEM_EVIDENCE',classification:'blocking',message:'Evidência de sistema adicionada por revisão ausente ou alterada; revise arquivos novamente.'});
    const systems=new Set(model.systems.map(s=>s.id));
    for(const spec of model.specialists)for(const systemId of spec.systems??[])if(!systems.has(systemId))addFinding(findings,byEntity,spec.id,'specialist',{code:'UNKNOWN_SYSTEM_REF',classification:'blocking',message:'Referência interna inexistente: '+systemId});
    for(const contract of model.contracts??[])if(contract.systemId&&!systems.has(contract.systemId))addFinding(findings,byEntity,contract.id,'contract',{code:'UNKNOWN_SYSTEM_REF',classification:'blocking',message:'Contrato referencia sistema inexistente: '+contract.systemId});
  }

  const previousProposalReview=previousProposalSummary(session);
  if(previousProposalReview&&!previousProposalReview.complete)addFinding(findings,byEntity,'foundation','foundation',{code:'PREVIOUS_PROPOSAL_REVIEW_REQUIRED',classification:'blocking',message:'Reconcilie as revisões históricas com a proposta vigente. O acervo anterior não prova aprendizado incorporado.'});

  opts.onPhase?.('intellectual_evaluation');
  const rubric=operationalEntityRubric(proposal, { contextMaxBytes: opts.contextMaxBytes });
  if(proposal.qualityProfile==='v5_operational_entities_v1')for(const issue of rubric.findings)addFinding(findings,byEntity,issue.entityId,issue.entityKind,{code:issue.code,classification:issue.blocking?'blocking':'warning',message:issue.message});
  else for(const issue of rubric.findings.filter(f=>f.code==='V552_COMPETENCY_DELIVERY_STARVED'))addFinding(findings,byEntity,issue.entityId,issue.entityKind,{code:issue.code,classification:issue.blocking?'blocking':'warning',message:issue.message});
  const blockingCount = findings.filter(f => f.classification === 'blocking').length;
  const warningCount = findings.filter(f => f.classification === 'warning').length;
  const acceptableGapCount = findings.filter(f => f.classification === 'acceptable_gap').length;
  const revisions = proposal.revisions ?? [];
  const coverage=semanticReviewCoverage(proposal);
  const pendingIds = Array.isArray(coverage.pendingIds) ? coverage.pendingIds : (Array.isArray(coverage.missing) ? coverage.missing : []);

  // M4: Separate 6 quality dimensions unequivocally so structural completeness never masks blocking invalidity
  const referentialCodes = new Set([
    'OWNERSHIP_WRITE_CONFLICT', 'GHOST_OWNER_REFERENCE', 'OWNERSHIP_ROOT_CATCHALL',
    'OWNERSHIP_PATH_TRAVERSAL', 'OWNERSHIP_SYMLINK_REJECTED', 'OWNERSHIP_SCOPE_INVALID',
    'UNKNOWN_SYSTEM_REF', 'ORPHAN_RELATION', 'INCONSISTENT_DEPENDENCIES',
    'MISSING_SKILL_REF', 'MISSING_DOSSIER_REF', 'INVALID_CHECKER_REFERENCE', 'UNREGISTERED_CHECKER',
    'NONEXISTENT_PATH', 'V4_SYSTEM_WITHOUT_OWNER','UNSAFE_FOUNDATION_REFERENCE','DUPLICATE_OR_INVALID_ENTITY_ID'
  ]);
  const referentialFindings = findings.filter(f => referentialCodes.has(f.code));
  const referentialBlockers = referentialFindings.filter(f => f.classification === 'blocking');

  opts.onPhase?.('routing_simulation');
  let routingEval = null;
  const hasBuilders = specialists.some(s => ['builder', 'specialist', 'constructor'].includes(s.role));
  if (hasBuilders) {
    try {
      routingEval = simulateFoundationRouting(proposal);
    } catch {
      routingEval = null;
    }
  }

  const eligibleForApproval = blockingCount === 0 && coverage.complete;
  const qualityState = blockingCount > 0
    ? 'invalid_proposal'
    : !coverage.complete
      ? 'semantic_review_incomplete'
      : session.approval
        ? 'approved_for_materialization'
        : 'ready_for_approval';

  const qualityDimensions = {
    structuralCompleteness: {
      passed: rubric.structuralQuality?.passed ?? (rubric.blockingCount === 0),
      weightedScore: rubric.weightedScore,
      passingThreshold: rubric.passingThreshold,
      blockingCount: rubric.blockingCount,
      warningCount: rubric.warningCount,
      note: 'Mede apenas completude estrutural das entidades; uma proposta estruturalmente completa pode continuar inválida.'
    },
    intellectualDepth: {
      compositeScore10: rubric.intellectualAssessment?.compositeScore10 ?? 0,
      specificityScore10: rubric.intellectualAssessment?.specificityScore10 ?? 0,
      depthScore10: rubric.intellectualAssessment?.depthScore10 ?? 0,
      actionabilityScore10: rubric.intellectualAssessment?.actionabilityScore10 ?? 0,
      coherenceScore10: rubric.intellectualAssessment?.coherenceScore10 ?? 0,
      findingsCount: rubric.intellectualAssessment?.findings?.length ?? 0,
      automatedIndicatorsOnly: true,
      certifiesIntellectualQuality: false,
      requiresHumanReview: true
    },
    referentialIntegrity: {
      passed: referentialBlockers.length === 0,
      blockingCount: referentialBlockers.length,
      warningCount: referentialFindings.filter(f => f.classification === 'warning').length,
      ghostOwnerCount: findings.filter(f => f.code === 'GHOST_OWNER_REFERENCE').length,
      ownershipConflictCount: findings.filter(f => f.code === 'OWNERSHIP_WRITE_CONFLICT').length
    },
    behavioralPrecision: {
      evaluated: Boolean(routingEval),
      passed: routingEval ? routingEval.passed : null,
      unambiguousAccuracy: routingEval?.unambiguousAccuracy ?? null,
      escalationAccuracy: routingEval?.escalationAccuracy ?? null,
      ambiguityRate: routingEval?.ambiguityRate ?? null,
      runtimeProof: 'not_inferred',
      note: 'Simulação estática de roteamento; não comprova compilação nem execução em runtime.'
    },
    semanticCoverage: {
      complete: coverage.complete,
      requiredCount: coverage.requiredCount,
      reviewedCount: coverage.reviewedCount,
      pendingCount: pendingIds.length,
      limitedCount: coverage.limited?.length ?? 0,
      staleCount: findings.filter(f => f.code === 'STALE_SEMANTIC_EVIDENCE').length
    },
    operationalCompetencyDelivery: {
      passed: rubric.operationalDelivery?.passed ?? true,
      simulatedCount: rubric.operationalDelivery?.simulatedCount ?? 0,
      starvedCount: rubric.operationalDelivery?.starvedCount ?? 0,
      zeroDeliveryCount: rubric.operationalDelivery?.zeroDeliveryCount ?? 0,
      effectiveUtilization: 'not_proven_until_mission_run',
      simulations: (rubric.operationalDelivery?.simulations ?? []).map(sim => ({
        specialistId: sim.specialistId,
        missionPath: sim.missionPath,
        packHash: sim.packHash,
        bytesUsed: sim.bytesUsed,
        existencePassed: sim.stages.existence.passed,
        resolutionPassed: sim.stages.resolution.passed,
        pertinencePassed: sim.stages.pertinence.passed,
        deliveryPassed: sim.stages.delivery.passed,
        deliveredIds: sim.retrievalProof.competencyIds,
        indispensableOmitted: sim.stages.delivery.indispensableOmitted
      }))
    },
    approvalEligibility: {
      eligible: eligibleForApproval,
      readyToMaterialize: eligibleForApproval && Boolean(session.approval),
      state: qualityState,
      totalBlockers: blockingCount,
      headline: blockingCount > 0
        ? `Proposta INVÁLIDA para aprovação (${blockingCount} bloqueio(s) determinístico(s)), independente da pontuação estrutural (${rubric.weightedScore}/100).`
        : !coverage.complete
          ? `Revisão semântica pendente (${pendingIds.length} entidade(s)); ainda não elegível para aprovação.`
          : 'Elegível para decisão humana local.'
    }
  };

  return {
    schemaVersion: 2,
    evaluatedAt: new Date().toISOString(),
    deterministicValidation: {
      passed: blockingCount === 0,
      blockingCount,
      warningCount,
      acceptableGapCount,
      findings
    },
    semanticReview: {
      status: coverage.complete && coverage.requiredCount>0 ? (coverage.limited.length?'reviewed_with_gaps':'reviewed') : coverage.requiredCount===0?'not_required':'pending_archmage_review',
      ...coverage,
      certifiesIntellectualQuality: false,
      note: 'Validação determinística verifica estrutura, referências, contratos e consistência; não certifica qualidade intelectual sem revisão semântica do Arquimago.',
      revisionCount: revisions.length,
      lastAuthor: revisions.at(-1)?.author ?? null
    },
    byEntity,
    commitProvenance,
    previousProposalReview,
    qualityDimensions,
    operationalRubric:{
      ...rubric,
      rubricPassed: rubric.rubricPassed && blockingCount === 0,
      approvalBlockedByDeterministicGates: blockingCount > 0,
      deterministicBlockersCount: blockingCount,
      overallStatus: qualityState,
      enforced:proposal.qualityProfile==='v5_operational_entities_v1'
    },
    foundationSummary: {
      eligibleForApproval,
      readyToMaterialize: eligibleForApproval && Boolean(session.approval),
      state: qualityState,
      blockingCount,
      warningCount,
      acceptableGapCount,
      headline: qualityDimensions.approvalEligibility.headline,
      gaps: findings.filter(f => f.classification === 'acceptable_gap')
    }
  };
}
