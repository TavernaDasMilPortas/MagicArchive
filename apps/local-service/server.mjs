import {companionProof} from '../../scripts/pilot-workspace-autostart.mjs';
import {openFoundationJobs} from './services/foundation-jobs.mjs';
import {readDeviceEpoch} from '../../packages/adapter-antigravity/shared-epoch.mjs';
import {openSharedAuthority,readSharedListenerConfig,createSharedListener} from './services/shared-authority.mjs';
import {sharedPeerExists,readSharedPeer,importSharedPeer,requestShared} from '../../packages/adapter-antigravity/shared-client.mjs';
import {openPortableProjectIdentities} from '../../packages/project-kit/project-identity.mjs';
import {openFoundationGuidance} from '../../packages/project-kit/foundation/guidance.mjs';
import {proposeIncrementalEvolution,listIncrementalEvolutions,applyIncrementalEvolution,rejectIncrementalEvolution,previewIncrementalEvolution,rollbackIncrementalEvolution} from '../../packages/project-kit/foundation/incremental-evolution.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import {authenticateHttpPrincipal,authorizeMutation} from './services/http-authority.mjs';
import {openHumanIntents} from './services/human-intents.mjs';
import {openFoundationWorkbench,verifyFoundationMaterializedBytes} from './services/foundation-workbench.mjs';
import {expeditionDesk} from './services/expedition-desk.mjs';
import {openExpeditionControl} from './services/expedition-control.mjs';
import {openExpeditionContributions} from './services/expedition-contributions.mjs';
import {openExpedition} from './services/expedition.mjs';
import {openNativeExecution} from './services/native-execution.mjs';
import {openAgentProjections} from './services/agent-projections.mjs';
import {buildArcaneDesk} from './services/arcane-desk.mjs';
import {authorizeFoundationJob} from './services/foundation-job-authority.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import {openOperations} from './services/operations.mjs';
import {openMissions} from './services/missions.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion,openPolicyApprovals} from './services/policy.mjs';
import {openTemporaryMages} from './services/temporary-mages.mjs';
import {openDagCoordination} from './services/dag-coordination.mjs';
import {openCouncil} from './services/council.mjs';
import {openManagedWorktrees} from './services/managed-worktrees.mjs';
import {openControlledExperiments} from './services/controlled-experiments.mjs';
import {openChamber} from './services/chamber.mjs';
import {openObservatory} from './services/observatory.mjs';
import {openAssistedQuota,recommendTask} from './services/assisted-quota.mjs';
import {openEvaluations} from './services/evaluations.mjs';
import {openAlchemist} from './services/alchemist.mjs';
import {openLearning} from './services/learning.mjs';
import {openContinuousImprovement} from './services/continuous-improvement.mjs';
import {openLearningCuration} from './services/learning-curation.mjs';
import {openAcademySuccessors} from './services/academy-successors.mjs';
import {buildPilotEvidence} from './services/pilot-evidence.mjs';
import {openContractCandidates} from './services/contract-candidates.mjs';
import {openEntityHistory} from './services/entity-history.mjs';
import {openPromotionGate} from './services/promotion-gate.mjs';
import {openGraduationProjection} from './services/graduation-projection.mjs';
import {openAcademyActivation} from './services/academy-activation.mjs';
import {openEntityEvolution} from './services/entity-evolution.mjs';
import {openGlobalGuild} from './services/global-guild.mjs';
import {openForgeMissionUse} from './services/forge-mission-use.mjs';
import {openForgeTrials} from './services/forge-trials.mjs';
import {openLearningWorkbench} from './services/learning-workbench.mjs';
import {openNativeDiagnostics} from './services/native-diagnostics.mjs';
import {openOperationalSettings} from './services/operational-settings.mjs';
import {openNativeObservatory} from './services/native-observatory.mjs';
import {openChronicle} from './services/chronicle.mjs';
import {openArcaneLibrary} from './services/arcane-library.mjs';
import {openArsenal} from './services/arsenal.mjs';
import {openToolForge} from './services/tool-forge.mjs';
import {openCreatorCodex} from '../../packages/creator-codex/index.mjs';
import {openScriptorium} from '../../packages/scriptorium/index.mjs';
import {openCoreImprovements} from './services/core-improvements.mjs';
import {captureMissionBaseline} from './services/mission-baseline.mjs';
import {workspaceInspection} from './services/workspace-inspection.mjs';
import {CommandError,assertShape,digest} from '../../packages/domain/commands.mjs';
import {incident} from '../../packages/project-kit/knowledge.mjs';
import {recordDossierReview} from '../../packages/project-kit/dossier-review.mjs';
import { drain, queueStats } from '../../packages/adapter-antigravity/queue.mjs';
import {createAntigravityAdapter} from '../../packages/adapter-antigravity/adapter.mjs';
import {classifyArtifactKind,buildAgentDefinition,buildAgentProjection} from '../../packages/domain/mages.mjs';
import { id, hash } from '../../packages/domain/index.mjs';
import { assertAgentIngress, assertHookIngress } from '../../packages/domain/authority.mjs';
import { loadCatalog } from '../../packages/project-kit/importer.mjs';
import { stale, searchIncidents, fingerprintAssociatedPaths } from '../../packages/project-kit/knowledge.mjs';
import { openKnowledge, suggestedCheckers } from '../../packages/project-kit/index-cache.mjs';
import { listCheckers, suggestCheckersWithReasons, getChecker } from '../../packages/project-kit/checkers/registry.mjs';
import { runChecker } from '../../packages/project-kit/checkers/runner.mjs';
import { registerUnityBridgeCheckers } from '../../packages/project-kit/checkers/unity-bridge.mjs';
import { prepareCandidate, getCandidateDiff, installCandidate, rollbackCandidate, listAcademyJournal } from '../../packages/project-kit/academy/staging.mjs';
import {planStrategy,guardMissionLease} from '../../packages/project-kit/delegation/strategy.mjs';
import { suggestSpecialist, openDelegations } from '../../packages/project-kit/delegation/index.mjs';
import { openMetrics } from '../../packages/project-kit/metrics/index.mjs';
import { buildHonestObservatoryReport } from '../../packages/project-kit/metrics/honest-observatory.mjs';
import {inspectUnityAssets} from '../../packages/portal-unity/inspect.mjs';
import {openPortalCapabilities} from './services/portal-capabilities.mjs';
import {scopeAllows} from '../../packages/domain/missions.mjs';
import {analyzeImpact,rankSpecialists,impactPaths} from '../../packages/project-kit/context/impact.mjs';
import {buildContextPack,verifyContextPack} from '../../packages/project-kit/context/select.mjs';
import { discoverProject, getDiscoveryStage } from '../../packages/project-kit/foundation/discovery.mjs';
import {
  getFoundationStatus,
  getFoundationSummary,
  getFoundationSection,
  getFoundationEntityDetail,
  getFoundationDiff,
  startOrResumeFoundation,
  buildFoundationPreview,
  readFoundationPreviewArtifact,
  reviseFoundationProposal,
  recoverFoundationSession,
  readPreviousFoundationReview,
  submitPreviousFoundationReview,
  approveFoundationProposal,
  decideFoundationProposal,
  materializeFoundation,
  confirmFoundationActivation,
  recoverPendingFoundationJournals
} from '../../packages/project-kit/foundation/ritual.mjs';
import { buildCompactQualityProjection } from '../../packages/project-kit/foundation/compact-views.mjs';
import { readFoundationTelemetrySummary } from '../../packages/project-kit/foundation/cache-telemetry.mjs';
import { openRiskRegistry } from '../../packages/project-kit/foundation/risk-registry.mjs';
import { simulateFoundationRouting } from '../../packages/project-kit/foundation/routing-simulator.mjs';
import { openProjectActivations } from './services/project-activation.mjs';
import { resolveWorkspaceProjectId, getProjectActivationSummary, provisionActivatedProjectConfig } from '../../scripts/project-bootstrap.mjs';
import { evaluateFoundationQuality } from '../../packages/project-kit/foundation/quality-gates.mjs';
import { semanticReviewCoverage } from '../../packages/project-kit/foundation/semantic-review.mjs';
import { planFoundationRegeneration, applyFoundationRegeneration, reviseRegenerationPlan, getRegenerationPlan, readRegenerationLearning, reviewRegenerationLearning } from '../../packages/project-kit/foundation/regeneration.mjs';
import { listLearningArchives, readLearningArchive, listLearningEvents } from '../../packages/project-kit/foundation/learning-continuity.mjs';
import { evaluateReconnaissance } from '../../packages/project-kit/foundation/reconnaissance.mjs';
import {maintenanceState,maintenanceHealth} from '../../scripts/maintenance.mjs';
import { acquireServiceLock, isProcessAlive, readLiveServiceLock } from '../../scripts/service-lock.mjs';
import { checkUpdates, beginUpdate, updateStatus, setUpdateStatus, installedVersion, updateEligibility, isUpdateActive } from '../../scripts/auto-update.mjs';

registerUnityBridgeCheckers();

const demo = process.argv.includes('--demo');
const data = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive');
mkdirSync(data, { recursive: true });
const port = Number(process.env.MAGICARCHIVE_PORT ?? (demo ? 47832 : 47831));
const installRoot=fileURLToPath(new URL('../..',import.meta.url));
import {openPortalLocalWindow} from '../../scripts/portal-local-window.mjs';
import { computeRuntimeFingerprint } from '../../scripts/setup-runtime.mjs';
import { readBuildIdentity } from '../../packages/diagnostics/build-identity.mjs';
import { openLocalAuthSessions, parseSessionCookie } from './services/local-auth-session.mjs';
import { openNativeInteractionSystem } from '../../packages/native-interaction/index.mjs';
import { openProjectReconciliation } from './services/project-reconciliation.mjs';
import {
  inspectCustomAgents,
  probeHostAgentDiscovery,
  reconcileActiveCustomAgents
} from '../../packages/adapter-antigravity/agent-reconciler.mjs';
import {
  detectEffectiveCapacity,
  planExecutionWaves
} from '../../packages/adapter-antigravity/adaptive-executor.mjs';
import { findAgyExecutable as findAgyForCapacity } from '../../packages/adapter-antigravity/cli-transport.mjs';
import {
  exportPortableLibrary,
  reconcilePortableLibrary,
  resolveGitSyncPolicy
} from '../../packages/project-kit/portability/git-library-sync.mjs';
import {
  authorizeUnityOperation,
  inspectUnityEnvironment
} from '../../packages/portal-unity/rc6-unity-coordinator.mjs';
import { inspectForgeOperationalStatus } from '../../packages/tool-forge/rc6-forge-status.mjs';
import { openRc6MissionFlow } from './services/rc6-mission-flow.mjs';
const currentVersion=installedVersion(installRoot);
const runtimeFingerprint=computeRuntimeFingerprint(installRoot);
const buildIdentity=readBuildIdentity(installRoot,{runtimeFingerprint});
const bootJob=updateStatus(data);
const bootMaintenance=maintenanceState(data);
function assertSetupRuntimeReady(){
 const journal=join(data,'setup-journal.json');
 if(!existsSync(journal))return;
 let state;try{state=JSON.parse(readFileSync(journal,'utf8').replace(/^\uFEFF/,'')).state}catch{throw Error('Setup journal unreadable; inspect local maintenance before starting Core')}
 if(!['runtime_ready','completed','partial','rolled_back'].includes(state))throw Error('Setup runtime writes or recovery pending; use the local maintenance center');
}
assertSetupRuntimeReady();
if(existsSync(join(data,'library-import-recovery.json')))throw Error('Library import recovery is pending; reconcile offline before starting the Core');
if(existsSync(join(data,'restore-recovery.json')))throw Error('Restore recovery is pending; do not open the active database until reconciled');
if(existsSync(join(data,'updates','update.lock'))&&(demo||!bootJob?.id||bootMaintenance.jobId!==bootJob.id||process.env.MAGICARCHIVE_UPDATE_BOOT!==bootJob.id))throw Error('MagicArchive update or recovery is pending; inspect the updater status before restarting.');
// Own the data directory before opening/migrating SQLite or creating tokens.
const lockHandle = acquireServiceLock(data, { demo, port });
try{assertSetupRuntimeReady();}catch(e){lockHandle.release();throw e;}
if(existsSync(join(data,'library-import-recovery.json'))){lockHandle.release();throw Error('Library import recovery is pending; reconcile offline before starting the Core');}
const cleanupLock = () => lockHandle.release();
process.on('exit', cleanupLock);
const tokenPath = join(data, demo ? 'demo-token' : 'token');
if (!existsSync(tokenPath)) writeFileSync(tokenPath, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
const token = readFileSync(tokenPath, 'utf8').trim();

const store = openStore(join(data, demo ? 'demo.sqlite' : 'events.sqlite'), { demo });
const nativeInteractions = openNativeInteractionSystem(store.db);
const foundationGuidance=openFoundationGuidance(store.db);
const portableIdentities=openPortableProjectIdentities(store.db);
const delegations = openDelegations(store.db,{budget:p=>operationalSettings.budget(p)});
const dagCoordination=openDagCoordination(store.db);
// No native transport or capability is fabricated. The real Core can now
// issue durable, lease-bound cooperative handoffs without starting an AI.
const antigravityAdapter=createAntigravityAdapter({db:store.db,mode:'antigravity_host'});
const metrics = openMetrics(store.db);
const observatory=openObservatory(store.db,data);
const assistedQuota=openAssistedQuota(store.db);
const evaluations=openEvaluations(store.db,data);
const alchemist=openAlchemist(store.db,{evaluations});
const learning=openLearning(store.db);
const contractCandidates=openContractCandidates(store.db);
const toolForge=openToolForge(store.db);
const forgeTrials=openForgeTrials(store.db,{forge:toolForge,configFor:pid=>configs().find(c=>c.projectId===pid)?.forgeSandbox});
const codex=openCreatorCodex(store.db);
const scriptorium=openScriptorium(store.db);
const coreImprovements=openCoreImprovements(store.db,{installRoot,scriptorium});
const knowledgeIndex = openKnowledge(join(data, demo ? 'demo-knowledge.sqlite' : 'knowledge.sqlite'));
const startupHealth=bootMaintenance.frozen?maintenanceHealth(store.db):null;
if(startupHealth&&(!startupHealth.integrity||startupHealth.foreignKeys!==0))throw Error('Maintenance database integrity check failed');

const selWorldLayout = store.db.prepare('SELECT version, seed, revision, body, updated_at FROM world_layouts WHERE project_id = ?');
const upsertWorldLayout = store.db.prepare(
  'INSERT INTO world_layouts(project_id, version, seed, revision, body, updated_at) VALUES(?, ?, ?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET version=excluded.version, seed=excluded.seed, revision=excluded.revision, body=excluded.body, updated_at=excluded.updated_at'
);
const selMaxEventCursor = store.db.prepare('SELECT COALESCE(MAX(cursor), 0) AS c FROM events WHERE project = ?');
const upsertWorldLayoutHistory = store.db.prepare(
  'INSERT INTO world_layout_history(project_id, revision, seed, cursor_at, body, saved_at) VALUES(?, ?, ?, ?, ?, ?) ON CONFLICT(project_id, revision) DO UPDATE SET seed=excluded.seed, cursor_at=excluded.cursor_at, body=excluded.body, saved_at=excluded.saved_at'
);
const selWorldLayoutHistoryThrough = store.db.prepare(
  'SELECT revision, seed, cursor_at, body, saved_at FROM world_layout_history WHERE project_id = ? AND cursor_at <= ? ORDER BY cursor_at DESC, revision DESC LIMIT 1'
);

const folder = fileURLToPath(new URL('../dashboard/', import.meta.url));
const distFolder = join(folder, 'dist');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};
const catalog = JSON.parse(readFileSync(new URL('../../packages/project-kit/catalog.json', import.meta.url), 'utf8'));

if (demo && !store.projects().length) {
  const base = { projectId: 'demo', sessionId: 'demo-session', runId: 'demo-run', agentDefinitionId: 'guild.archmage', source: 'demo' };
  for (const e of [
    { eventType: 'run.started', payload: { title: 'Catalogar grimórios' } },
    { eventType: 'plan.registered', payload: { version: 1, title: 'Catalogar grimórios', tasks: [{ id: 'catalog', title: 'Catalogar', weight: 5, milestones: [{ id: 'scan', fraction: 0.6 }, { id: 'review', fraction: 0.4 }] }, { id: 'tests', title: 'Testar', weight: 3, milestones: [{ id: 'test', fraction: 1 }] }, { id: 'docs', title: 'Documentar', weight: 2, milestones: [{ id: 'docs', fraction: 1 }] }] } },
    { eventType: 'checkpoint.reported', taskId: 'catalog', payload: { planVersion: 1, milestoneId: 'scan', status: 'completed', demoValidated: true }, evidenceRefs: ['synthetic:catalog'] },
    { eventType: 'checkpoint.reported', taskId: 'docs', payload: { planVersion: 1, milestoneId: 'docs', status: 'completed', demoValidated: true }, evidenceRefs: ['synthetic:docs'] },
    { eventType: 'question.opened', payload: { questionId: 'q1', context: 'Exemplo: revisar documentação?', blocking: false, planVersion: 1 } }
  ]) store.append({ ...base, ...e });
}

const streams = new Set();
const json = (res, status, v) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(v));
};
function configs() {
  const dir = join(data, 'projects');
  if (demo || !existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(n => /^project-[a-f0-9]{16}\.json$/.test(n))
    .flatMap(n => {
      try {
        const c = JSON.parse(readFileSync(join(dir, n), 'utf8'));
        return c.projectId === n.slice(0, -5) && typeof c.root === 'string' ? [c] : [];
      } catch {
        return [];
      }
    });
}

const localAuthSessions = openLocalAuthSessions();
const auth = req => {
  const bearer = authenticateHttpPrincipal(req.headers.authorization, token, configs());
  if (bearer) return { ...bearer, authSource: 'bearer' };
  const sid = parseSessionCookie(req.headers.cookie);
  const sess = sid ? localAuthSessions.authenticateSession(sid) : null;
  if (!sess) return null;
  let csrfBlocked = false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') csrfBlocked = true;
  }
  return { ...sess, authSource: 'cookie', csrfBlocked };
};

const origins = new Set(['http://127.0.0.1:' + port, 'http://localhost:' + port]);
const hosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);

function publish(event) {
  const a = event.source === 'checker' ? store.appendTrustedReceipt(event) : event.source === 'user' ? store.appendUserDecision(event) : store.append(event);
  if (!a.duplicate) {
    for (const s of streams) {
      if (s.project === event.projectId) {
        s.res.write('id: ' + a.cursor + '\ndata: ' + JSON.stringify({ cursor: a.cursor, ...a.event }) + '\n\n');
      }
    }
  }
  return a;
}

async function body(req) {
  let size = 0;
  const parts = [];
  for await (const c of req) {
    size += c.length;
    if (size > 256000) throw Error('Request too large');
    parts.push(c);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

const USER_ONLY_EVENTS = new Set([
  'candidate.approved',
  'candidate.installed',
  'candidate.activated',
  'candidate.rejected',
  'candidate.retired',
  'candidate.rolled_back'
]);

const SECRET_KEY_RE = /(?:token|secret|password|authorization|apikey|api_key|credential|bearer)/i;
function redactValue(v) {
  if (Array.isArray(v)) return v.map(redactValue);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = SECRET_KEY_RE.test(k) ? '[REDACTED]' : redactValue(val);
    return out;
  }
  if (typeof v === 'string' && /Bearer\s+[A-Za-z0-9._-]{16,}/i.test(v)) {
    return v.replace(/Bearer\s+[A-Za-z0-9._-]{16,}/gi, 'Bearer [REDACTED]');
  }
  return v;
}

let activeRequests=0,closingForUpdate=false,shutdownStarted=false;
const operations=openOperations(store.db,{handlers:{'workspace.inspect':workspaceInspection(pid=>configs().find(c=>c.projectId===pid)?.root,{protectedRoots:[data,installRoot]})},isPaused:()=>closingForUpdate||maintenanceState(data).frozen,onEvent:e=>{for(const stream of streams)if(stream.project===e.projectId)stream.res.write('id: '+e.cursor+'\ndata: '+JSON.stringify(e)+'\n\n')}});
const rootFor=pid=>configs().find(c=>c.projectId===pid)?.root;
const operationalSettings=openOperationalSettings(store.db,{metrics,observatory,legacyWorkersFor:p=>configs().find(c=>c.projectId===p)?.nativeParallelWorkers,missionFor:(ctx,id)=>missions.read(ctx,id),catalogFor:p=>canonicalCatalog(rootFor(p),p).agents});
const foundationJobs=openFoundationJobs(store.db,{dbFile:join(data,demo?'demo.sqlite':'events.sqlite'),rootFor,isPaused:()=>closingForUpdate||maintenanceState(data).frozen});
const riskRegistry=openRiskRegistry(store.db);
const projectActivations=openProjectActivations(store.db,{dataDir:data});
const projectReconciliation=openProjectReconciliation({rootFor,configFor:pid=>configs().find(c=>c.projectId===pid),catalogFor:(root,pid)=>canonicalCatalog(root,pid),foundationStatusFor:pid=>getFoundationStatus(store.db,pid,{recover:false}),portableIdentities,operationalSettings,nativeInteractions,knowledgeIndex});
if(!demo&&!bootMaintenance.frozen)foundationJobs.recoverInterrupted();
if(!demo)setInterval(()=>{foundationJobs.workOnce().catch(()=>{/* durable row recovered on next boot */});},250).unref();
const missionInspection=workspaceInspection(rootFor,{protectedRoots:[data,installRoot]});
const entityHistory=openEntityHistory(store.db,data,{inspection:missionInspection,rootFor});
const entityEvolution=openEntityEvolution(store.db,{history:entityHistory,evaluations});
const promotionGate=openPromotionGate(store.db,{history:entityHistory,evaluations,curationFor:(ctx,id)=>learningCuration.read(ctx,id),worktrees:{observePromotionVariant:(...args)=>managedWorktrees.observePromotionVariant(...args),create:(...args)=>managedWorktrees.create(...args),applyPromotionVariant:(...args)=>managedWorktrees.applyPromotionVariant(...args),observePromotionBundle:(...args)=>managedWorktrees.observePromotionBundle(...args),applyPromotionBundle:(...args)=>managedWorktrees.applyPromotionBundle(...args)},missions:{read:(...args)=>missions.read(...args)}});
const globalGuild=openGlobalGuild(store.db,{entityHistory,rootFor,evaluations});
const portalCapabilities=openPortalCapabilities(store.db,{rootFor});
const policyApprovals=openPolicyApprovals(store.db);
const missions=openMissions(store.db,{preflight:(ctx,m)=>{
 // Pre-activation manual installations still use the cooperative contract at reserve_task.
 // A plugin activation or a single managed task requires the full Expedition preflight.
 if(m.plan.tasks.every(t=>!t.work)&&projectActivations.getActivation(ctx.projectId).status==='unregistered')return;
 expedition.preflight(ctx,m);
},settingsFor:p=>({...operationalSettings.current(p),budget:operationalSettings.budget(p)}),unsettledCompensations:(...args)=>dagCoordination.unsettled(...args),expeditionArtifact:(...args)=>managedWorktrees.expeditionArtifact(...args),expeditionFile:(...args)=>managedWorktrees.expeditionFile(...args),expeditionReadFile:(...args)=>managedWorktrees.expeditionReadFile(...args),expeditionUnity:(...args)=>managedWorktrees.expeditionUnity(...args),expeditionGuardian:(...args)=>managedWorktrees.expeditionGuardian(...args),expeditionFinal:(...args)=>managedWorktrees.expeditionFinal(...args),taskAuthorityFor:(ctx,input)=>policyApprovals.taskAuthority(ctx,input),catalogFor:pid=>canonicalCatalog(rootFor(pid),pid).agents,baselineFor:(pid,opts)=>captureMissionBaseline(rootFor(pid),opts),inspectFile:(pid,path)=>{const ctx={projectId:pid};return missionInspection.run(missionInspection.validate({paths:[path]}),{...ctx,binding:missionInspection.bind(ctx)}).files[0]},isPaused:()=>closingForUpdate||maintenanceState(data).frozen,onEvent:e=>{for(const stream of streams)if(stream.project===e.projectId)stream.res.write('id: '+e.cursor+'\ndata: '+JSON.stringify(e)+'\n\n')}});
const rc6MissionFlow=openRc6MissionFlow({missions,nativeInteractions,projectReconciliation,operationalSettings,rootFor,catalogFor:(root,pid)=>canonicalCatalog(root,pid),configFor:pid=>configs().find(c=>c.projectId===pid),dataDir:data});
// Council decisions are advisory; they never replace acceptance gates.
function councilEvidence(ctx,request,refs=null){
  if(!request.missionId||!request.planHash)return [];
  const current=missions.resume(ctx,request.missionId),m=current.mission;
  if(!m.plan||m.planVersion!==request.planVersion||m.plan.hash!==request.planHash||current.baselineChanged||['archived','validated'].includes(m.state))return [];
  const rows=store.db.prepare("SELECT evidence_id,task_id,criterion_id,accepted,body FROM mission_criterion_results WHERE project_id=? AND mission_id=? AND plan_version=? ORDER BY rowid DESC LIMIT 500").all(ctx.projectId,m.missionId,m.planVersion);
  const available=new Set(),seen=new Set();
  for(const row of rows){
   const key=row.task_id+':'+row.criterion_id;
   if(seen.has(key))continue;seen.add(key);
   if(request.taskId&&row.task_id!==request.taskId)continue;
   const receipt=store.db.prepare("SELECT kind,provenance,body,baseline_digest,artifact_hash FROM evidence WHERE scope_id=? AND evidence_id=?").get(m.scopeId,row.evidence_id);
   if(!receipt||receipt.kind!=='criterion_check'||receipt.provenance!=='core_file_sha256_v1')continue;
   try{
    const b=JSON.parse(receipt.body);
    const criterion=m.plan.tasks.find(t=>t.id===row.task_id)?.criteria.find(c=>c.id===row.criterion_id),result=JSON.parse(row.body);
    if(criterion?.type!=='technical'||criterion.check?.kind!=='file_sha256')continue;
    if(b.evidenceId===row.evidence_id&&b.scopeId===m.scopeId&&b.planHash===m.plan.hash&&b.planVersion===m.planVersion&&b.missionId===m.missionId&&b.taskId===row.task_id&&b.criterionId===row.criterion_id&&b.criterionHash===digest(criterion)&&b.baselineDigest===digest(m.plan.baseline)&&receipt.baseline_digest===b.baselineDigest&&receipt.artifact_hash===b.observedSha256&&b.issuer==='core-file-sha256-v1'&&b.trustClass==='deterministic_exact_file'&&b.coverage?.complete===true&&b.coverage?.path===criterion.check.path&&['passed','failed'].includes(b.status)&&Boolean(row.accepted)===result.accepted&&(b.observedSha256===criterion.check.sha256)===(b.status==='passed')&&Boolean(row.accepted)===(b.status==='passed'))available.add(row.evidence_id);
   }catch{}
  }
  const latestManual=new Map();
  for(const item of m.manualEvidence??[])if(item.planVersion===m.planVersion)latestManual.set(item.taskId+':'+item.criterionId,item);
  for(const item of latestManual.values())if((!request.taskId||item.taskId===request.taskId)&&item.actor==='local-user'){
   const ev=store.db.prepare("SELECT kind,provenance,artifact_hash,baseline_digest,body FROM evidence WHERE scope_id=? AND evidence_id=?").get(m.scopeId,item.evidenceId);
   try{if(ev?.kind==='human_homologation'&&ev.provenance==='local_user_manual_homologation'&&ev.artifact_hash===digest(item)&&ev.baseline_digest===(m.plan.baseline?.dirtyDigest??'0'.repeat(64))&&digest(JSON.parse(ev.body))===digest(item)&&m.plan.tasks.find(t=>t.id===item.taskId)?.criteria.some(c=>c.id===item.criterionId&&c.type==='human'))available.add(item.evidenceId);}catch{}
  }
  return refs===null?[...available]:refs.filter(ref=>available.has(ref));
}
const council=openCouncil(store.db,{
 validateMission:(ctx,input)=>{
  if(!input.missionId)throw new CommandError('INVALID_INPUT','Council request requires a current mission',400);
  const m=missions.read(ctx,input.missionId);
  if(!m.plan||['archived','validated'].includes(m.state))throw new CommandError('INVALID_TRANSITION','Council requires a live mission plan',422);
  if(input.taskId&&!m.plan.tasks.some(t=>t.id===input.taskId))throw new CommandError('INVALID_INPUT','Council task is outside current mission plan',400);
  return m;
 },
 resolveEvidence:councilEvidence,
 verifyNativeReview:(ctx,request,dispatchId)=>nativeExecution.verifyReview(ctx,request,dispatchId)
});
const temporaryMages=openTemporaryMages(store.db,{missions,rootFor,catalogFor:p=>loadCatalog(rootFor(p),{projectId:p}).agents,resolveEvidence:councilEvidence});
// Merge durable permanent definitions into the same catalog consumed by
// planning, handoff, and the authorized portal. Never shadow disk definitions.
function canonicalCatalog(root,pid){
 const base=loadCatalog(root,{projectId:pid});
 if(!pid||!root)return base;
 const additions=temporaryMages.permanentDefinitions({projectId:pid,kind:'project_agent',principalId:'agent:'+pid});
 const seen=new Set(base.agents.flatMap(e=>[e.id,...(e.aliases??[])]).map(x=>x.toLowerCase()));
 const agents=base.agents.map(e=>e.id==='guild.archmage'||e.aliases?.includes('guild.archmage')?{...e,primaryCustomAgent:{name:'magicarchive-archmage',artifact:'plugins/antigravity/agents/magicarchive-archmage.md',modelSelection:'host_inherit',mainAgent:true,subagent:false,hostDiscoveryStatus:'not_verified',fallback:'primary_agent_role'}}:e),conflicts=[...(base.conflicts??[])];
 for(const a of additions){
  if(seen.has(a.id.toLowerCase())){conflicts.push({type:'ascension_collision',agentId:a.id});continue;}
  seen.add(a.id.toLowerCase());
  const definition=buildAgentDefinition(a,{projectId:pid});
  agents.push({...a,hash:definition.definitionHash,definition,projection:buildAgentProjection(definition,a),hostAvailability:'registered_not_confirmed_in_host'});
 }
 return {...base,agents,conflicts};
}
const agentProjections=openAgentProjections({rootFor,catalogFor:p=>canonicalCatalog(rootFor(p),p).agents,dataDir:data});
const nativeExecution=openNativeExecution(store.db,{missions,policyApprovals,rootFor,catalogFor:p=>canonicalCatalog(rootFor(p),p).agents,inspection:missionInspection,dataDir:data,temporaryMages,parallelWorkersFor:pid=>operationalSettings.workers(pid),modelFor:(p,mid,tid,sid,explicit)=>operationalSettings.selection(p,mid,tid,sid,explicit),guardManaged:(ctx,mid,did)=>expedition.guardManaged(ctx,mid,did),onManagedCompleted:(ctx,binding,id)=>expedition.finishManagedAttempt(ctx,binding.missionId,binding.delegationId,'native:'+id),councilFor:(ctx,id)=>council.readRequest(ctx,id),reviewEvidenceFor:councilEvidence,onReviewCompleted:(ctx,input)=>council.recordNativeReview(ctx,input)});
if(!demo&&!bootMaintenance.frozen)nativeExecution.recoverInterrupted();
const expedition=openExpedition(store.db,{missions,delegations,policyApprovals,rootFor,catalogFor:p=>canonicalCatalog(rootFor(p),p).agents,temporaryMages,council,dagCoordination,dependencyBaseFor:(...args)=>managedWorktrees.expeditionDependencyBase(...args),dependencyRootFor:(...args)=>managedWorktrees.expeditionDependencyRoot(...args)});
const managedWorktrees=openManagedWorktrees(store.db,data,{rootFor,missions,unityReadinessFor:ctx=>portalCapabilities.readiness(ctx),unityPathFor:pid=>configs().find(c=>c.projectId===pid)?.unityPath??null,allowUnityTests:pid=>configs().find(c=>c.projectId===pid)?.allowUnityBatchmode===true});
const expeditionContributions=openExpeditionContributions(store.db,{expedition,worktrees:managedWorktrees,rootFor,missions,policyApprovals});
const expeditionControl=openExpeditionControl(store.db,{expedition,missions,delegations,worktrees:managedWorktrees,dagCoordination,portalCapabilities});
const foundationWorkbench=openFoundationWorkbench(store.db,{rootFor,guidance:foundationGuidance,jobs:foundationJobs,inspection:missionInspection});

const forgeMissionUse=openForgeMissionUse(store.db,{forge:toolForge,trials:forgeTrials,missions,configFor:pid=>configs().find(c=>c.projectId===pid)?.forgeSandbox});
const arsenal=openArsenal(store.db,{forge:toolForge,uses:forgeMissionUse,otherSandboxBusy:()=>forgeTrials.hasUnsettled(),configFor:pid=>configs().find(c=>c.projectId===pid)?.forgeSandbox});
const learningCuration=openLearningCuration(store.db,{learning,history:entityHistory,forge:toolForge,forgeUses:forgeMissionUse,promotionGate});
const continuousImprovement=openContinuousImprovement(store.db,{learning,rootFor});
const graduationProjection=openGraduationProjection({history:entityHistory,promotionGate});
const academyActivation=openAcademyActivation({data,rootFor,history:entityHistory,inspection:missionInspection,candidatesFor:p=>store.replay(p).candidates});
const nativeObservatory=openNativeObservatory(store.db,{store,metrics,observatory,nativeExecution});
const chronicle=openChronicle(store.db,{store,history:entityHistory,curation:learningCuration,foundationFor:p=>getFoundationStatus(store.db,p,{recover:false}),evolutionFor:p=>{const v=listIncrementalEvolutions(store.db,p,{});return Array.isArray(v)?{items:v}:{...v,truncated:v.nextOffset!==null}}});
const arcaneLibrary=openArcaneLibrary({rootFor,catalogFor:p=>canonicalCatalog(rootFor(p),p),history:entityHistory,curation:learningCuration,forge:toolForge,arsenal,knowledge:knowledgeIndex,guardiansFor:()=>listCheckers(),temporaryFor:ctx=>temporaryMages.listForDesk(ctx,{limit:60}),contractCandidatesFor:ctx=>contractCandidates.list(ctx),missionFor:(ctx,id)=>missions.read(ctx,id),scopeAllows});
const academySuccessors=openAcademySuccessors({data,history:entityHistory,curation:learningCuration,rootFor,catalogFor:p=>canonicalCatalog(rootFor(p),p).agents,inspection:missionInspection});

function prepareSuccessor(project,input){const ctx={projectId:project,kind:'local_user',principalId:'local-user'};      // Prepare and archive before submitting the lifecycle event. All effects
      // are review-only; a different pending candidate must be resolved first.
      const {expectedPreviewHash,...request}=input??{};
      const preview=academySuccessors.preview(ctx,request);
      if(preview.previewHash!==expectedPreviewHash)throw new CommandError('REVISION_CONFLICT','Exact fresh successor preview required',409);
      const current=store.replay(project).candidates.find(c=>c.candidateId===preview.parent.entityId);
      const expectedVersion=preview.candidateVersion;
      if(current?.version===expectedVersion&&(current.packageHash!==preview.packageHash||current.experienceProposalId!==preview.proposalId))throw new CommandError('REVISION_CONFLICT','Different lifecycle candidate already occupies this version',409);
      if(current&&current.version!==expectedVersion&&(!['activated','rejected','install_failed','rolled_back'].includes(current.state)||(Number.isSafeInteger(current.version)&&current.version>expectedVersion)||(current.lastActivation&&(current.lastActivation.version>=expectedVersion||current.lastActivation.packageHash===preview.packageHash))))throw new CommandError('REVISION_CONFLICT','Resolve the previous candidate before preparing a successor',409);
      const result=academySuccessors.prepare(ctx,input);
      if(current?.version===result.archive.version){
        if(current.packageHash!==result.archive.packageHash)throw new CommandError('REVISION_CONFLICT','Different lifecycle candidate exists for this version',409);
        return {...result,lifecycle:{state:current.state,version:current.version,revision:current.revision,replayed:true}};
      }
      const event=publish({eventId:'academy-successor-'+digest({project,entityId:result.archive.entityId,version:result.archive.version,packageHash:result.archive.packageHash}).slice(0,48),projectId:project,eventType:'candidate.proposed',source:'user',agentDefinitionId:'local-user',payload:result.proposalPayload,evidenceRefs:['academy-archive:'+result.archive.snapshotHash,'learning-curation:'+result.archive.reviewContext.recordHash]});
      return {...result,lifecycle:{state:'proposed',cursor:event.cursor,replayed:event.duplicate===true}};
}
function installAcademy(project,a){const conf={root:rootFor(project)};if(!conf.root||foundationJobs.hasActive(project))throw new CommandError('REVISION_CONFLICT','Workspace or Foundation busy',409);      const cid = id(a.candidateId, 'candidateId');
      const s = store.replay(project);
      const cand = s.candidates.find(c => c.candidateId === cid);
      if (!cand) throw Error('Unknown candidate: must be proposed, reviewed and approved before install');
      if (cand.state !== 'approved') throw Error('Candidate must be approved before install');
      if (!cand.approvedHash) throw Error('Approved candidate has no recorded packageHash');
      if (a.expectedHash && a.expectedHash !== cand.approvedHash) {
        throw Error('Client expectedHash does not match approved candidate packageHash');
      }
      if((cand.successorOf||cand.curatedSuccessor)&&(a.expectedCandidateRevision!==cand.revision||a.version!==cand.version||a.expectedHash!==cand.approvedHash))throw new CommandError('REVISION_CONFLICT','Successor install requires exact revision, version and approved hash',409);
      const staged=getCandidateDiff(data,project,conf.root,cid,a.version??cand.version??undefined);
      if(!staged.integrityOk||staged.computedHash!==cand.approvedHash)throw new CommandError('REVISION_CONFLICT','Staged package differs from approved hash',409);
      requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'candidate.install',targetPaths:staged.diff.map(f=>f.relativePath),targetHash:cand.approvedHash});
      const replacesExisting=Boolean(cand.successorOf||cand.curatedSuccessor)||staged.diff.some(f=>f.action==='modify');
      const gateProof=promotionGate.requireInstall({projectId:project,kind:'local_user',principalId:'local-user'},{candidateId:cid,packageHash:cand.approvedHash,gateId:a.gateId,gateHash:a.gateHash,replacesExisting});
      if((cand.successorOf||cand.curatedSuccessor)&&(!gateProof||gateProof.version!==cand.version))throw new CommandError('POLICY_DENIED','Successor requires exact behavioral promotion gate',403);
      if(gateProof&&a.overwriteConflicts===true)throw new CommandError('POLICY_DENIED','Behavioral gate never permits forced overwrite',403);
      const op = installCandidate(data, project, conf.root, cid, {
        version: gateProof?.version??staged.manifest.version,
        promotionGate:gateProof,
        expectedHash: cand.approvedHash,
        overwriteConflicts: a.overwriteConflicts === true,
        actor: 'local-user'
      });
      publish({
        eventId: randomUUID(),
        projectId: project,
        eventType: 'candidate.installed',
        source: 'user',
        sessionId: a.sessionId ?? 'academy',
        runId: a.runId ?? op.operationId,
        agentDefinitionId: 'local-user',
        payload: { candidateId: cid, packageHash: op.packageHash, operationId: op.operationId, version: op.version, ...((cand.successorOf||cand.curatedSuccessor)?{expectedCandidateRevision:cand.revision}:{}), ...(gateProof?{promotionGate:gateProof}:{}) },
        evidenceRefs: ['academy-journal:' + op.operationId]
      });
      return op;
}
function rollbackAcademy(project,a){const conf={root:rootFor(project)};if(!conf.root||foundationJobs.hasActive(project))throw new CommandError('REVISION_CONFLICT','Workspace or Foundation busy',409);        const target=listAcademyJournal(data,project).find(op=>op.type==='install'&&op.operationId===a.operationId);
        if(!target)throw new CommandError('NOT_FOUND','Install operation not found in project',404);
        requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'candidate.rollback',targetPaths:(target.files??[]).map(f=>f.relativePath),targetHash:target.packageHash});
        if(a.force===true)throw new CommandError('POLICY_DENIED','Forced rollback cannot overwrite post-install customizations; resolve conflicts explicitly',403);
        const current=store.replay(project).candidates.find(c=>c.candidateId===target.candidateId);
        if(target.promotionGate?.snapshotHash&&(!current||current.installedRecord?.operationId!==target.operationId||current.version!==target.version||current.packageHash!==target.packageHash||a.expectedCandidateRevision!==current.revision||a.expectedHash!==target.packageHash))throw new CommandError('REVISION_CONFLICT','Exact currently installed successor revision and hash required for rollback',409);
        const rb = rollbackCandidate(data, project, conf.root, id(a.operationId, 'operationId'), {
          reason: a.reason,
          force: a.force === true,
          actor: 'local-user'
        });
        const s = store.replay(project);
        const cand = s.candidates.find(c => c.candidateId === rb.candidateId);
        if (cand && ['installed', 'activated'].includes(cand.state)) {
          publish({
            eventId: randomUUID(),
            projectId: project,
            eventType: 'candidate.rolled_back',
            source: 'user',
            sessionId: a.sessionId ?? 'academy',
            runId: a.runId ?? rb.operationId,
            agentDefinitionId: 'local-user',
            payload: { candidateId: rb.candidateId, operationId: rb.operationId, targetOperationId: rb.targetOperationId, reason: rb.reason, ...((cand.successorOf||cand.curatedSuccessor)?{expectedCandidateRevision:cand.revision,version:cand.version,packageHash:cand.packageHash}:{}) },
            evidenceRefs: ['academy-journal:' + rb.operationId]
          });
        }
        return rb;
}
function approveCandidate(project,a){const c=store.replay(project).candidates.find(c=>c.candidateId===a.candidateId);if(!c||c.state!=='reviewed'||c.decision!=='recommend_approve'||c.revision!==a.expectedCandidateRevision||c.version!==a.version||c.packageHash!==a.packageHash)throw new CommandError('REVISION_CONFLICT','Current reviewed candidate required',409);
 const d=getCandidateDiff(data,project,rootFor(project),c.candidateId,c.version);if(!d.integrityOk||d.computedHash!==c.packageHash)throw new CommandError('INTEGRITY_FAILED','Staged package changed',422);
 const ctx={projectId:project,kind:'local_user',principalId:'local-user'};const proof=promotionGate.requireInstall(ctx,{candidateId:c.candidateId,packageHash:c.packageHash,gateId:a.gateId,gateHash:a.gateHash,replacesExisting:Boolean(c.successorOf||c.curatedSuccessor)||d.diff.some(f=>f.action==='modify')});requireCoreAction(ctx,{operationKind:'candidate.promote',targetHash:c.packageHash,targetPaths:d.diff.map(f=>f.relativePath)});
 publish({eventId:randomUUID(),projectId:project,eventType:'candidate.approved',source:'user',agentDefinitionId:'local-user',payload:{candidateId:c.candidateId,version:c.version,packageHash:c.packageHash,expectedCandidateRevision:c.revision,reason:a.reason},evidenceRefs:[proof?'promotion-gate:'+proof.receiptHash:'staged-package:'+c.packageHash]});return {state:'approved',candidateId:c.candidateId};}
function activateCandidate(project,a){const ctx={projectId:project,kind:'local_user',principalId:'local-user'};academyActivation.requireInstalled(ctx,a);publish({eventId:randomUUID(),projectId:project,eventType:'candidate.activated',source:'user',agentDefinitionId:'local-user',payload:{candidateId:a.candidateId,version:a.version,packageHash:a.packageHash,expectedCandidateRevision:a.expectedCandidateRevision,hostDefinitionId:a.hostDefinitionId,reason:a.reason},evidenceRefs:['human-observation:'+digest(a.evidence)]});return {state:'human_discovery_report_recorded',hostInvocationVerified:false};}
const nativeDiagnostics=openNativeDiagnostics(store.db,{data,installRoot,dbFile:join(data,demo?'demo.sqlite':'events.sqlite'),rootFor,store,operations,foundationJobs,nativeExecution,dagCoordination,foundationFor:p=>getFoundationStatus(store.db,p,{recover:false}),activationFor:(p,r)=>projectActivations.getActivation(p,r),identityFor:(p,r)=>portableIdentities.inspect(p,r),unityFor:ctx=>portalCapabilities.readiness(ctx),queueFor:computeHookDiagnostics,maintenanceFor:()=>maintenanceState(data),lockFor:()=>readLiveServiceLock(data),settingsFor:ctx=>operationalSettings.read(ctx),academyFor:p=>listAcademyJournal(data,p),projectionsFor:ctx=>agentProjections.list(ctx),arsenal,sharedFor:p=>sharedPeerExists(data,p),versionFor:()=>currentVersion});
const learningWorkbench=openLearningWorkbench(store.db,{diagnostics:nativeDiagnostics,settings:operationalSettings,curation:learningCuration,history:entityHistory,gate:promotionGate,activation:academyActivation,successors:academySuccessors,evaluations,forge:toolForge,trials:forgeTrials,uses:forgeMissionUse,arsenal,candidatesFor:p=>store.replay(p).candidates,prepareSuccessor,installAcademy,rollbackAcademy,approveCandidate,activateCandidate,rootFor,diffFor:(p,id,v)=>getCandidateDiff(data,p,rootFor(p),id,v),blocked:(p,op)=>closingForUpdate||maintenanceState(data).frozen||foundationJobs.hasActive(p)||(['forge.trial','forge.use.execute','forge.promote'].includes(op)&&(forgeTrials.hasUnsettled()||forgeMissionUse.hasUnsettled()||arsenal.hasUnsettled()))});
if(!demo&&!bootMaintenance.frozen){arsenal.recoverInterrupted();learningWorkbench.recoverInterrupted();}
const humanIntents=openHumanIntents(store.db,{missions,policyApprovals,temporaryMages,council,agentProjections,nativeExecution,expeditionContributions,expeditionControl,foundationWorkbench,learningWorkbench});

const chamber=openChamber(store.db,{missions,worktrees:managedWorktrees});
const controlledExperiments=openControlledExperiments(store.db,{missions,worktrees:managedWorktrees,entityHistory});
if(!demo&&!bootMaintenance.frozen)operations.recoverInterrupted();
let operationWorkerBusy=false;
if(!demo)setInterval(async()=>{if(operationWorkerBusy)return;operationWorkerBusy=true;try{await operations.workOnce()}catch{/* Durable running operation is recovered on next boot; no blind retry. */}finally{operationWorkerBusy=false}},250).unref();
function activeMissions(){
 return nativeDiagnostics.hasActive() || nativeExecution.hasActive() || foundationJobs.hasActive() || missions.hasActive() || operations.hasUnsettled() || managedWorktrees.hasUnsettled() || forgeTrials.hasUnsettled() || forgeMissionUse.hasUnsettled() || arsenal.hasUnsettled() || learningWorkbench.hasUnsettled() || store.projects().some(p=>store.replay(p).runs.some(r=>['working','blocked'].includes(r.state)))
  || Boolean(readLiveServiceLock(data,{demo:true})) || queueStats(join(data,'queue')).pending>0 || queueStats(join(data,'queue')).retrying>0
  || configs().some(c=>['materialization','rollback_incomplete'].includes(getFoundationStatus(store.db,c.projectId).stage));
}
// Explicit installer stop can preserve durable review/blocked/awaiting-user
// state and queued hook bytes. Never waive live work or uncertain effects.
function installerStopBlockers(){
 const blockers=[];
 const add=(condition,code)=>{if(condition)blockers.push(code);};
 add(sharedListener||sharedConfig||configs().some(c=>sharedPeerExists(data,c.projectId)),'shared_authority');
 add(nativeDiagnostics.hasActive(),'native_diagnostics');
 add(nativeExecution.hasActive(),'native_execution_or_recovery');
 add(foundationJobs.isWorkerBusy()||foundationJobs.hasActive(),'foundation_job');
 add(!!store.db.prepare("SELECT 1 FROM missions WHERE state='executing' LIMIT 1").get(),'executing_mission');
 add(!!store.db.prepare("SELECT 1 FROM delegations WHERE json_extract(body,'$.state') IN ('reserved','running_declared','waiting') LIMIT 1").get(),'unsettled_delegation');
 add(store.projects().some(p=>store.replay(p).runs.some(r=>r.state==='working')),'working_run');
 add(operations.hasUnsettled(),'operation_or_recovery');
 add(managedWorktrees.hasUnsettled(),'worktree_or_recovery');
 add(forgeTrials.hasUnsettled()||forgeMissionUse.hasUnsettled()||arsenal.hasUnsettled(),'forge_or_arsenal_recovery');
 add(learningWorkbench.hasUnsettled(),'learning_effect');
 add(Boolean(readLiveServiceLock(data,{demo:true})),'demo_core');
 add(configs().some(c=>['materialization','rollback_incomplete'].includes(getFoundationStatus(store.db,c.projectId).stage)),'foundation_materialization');
 add(isUpdateActive(updateStatus(data)),'update_active');
 add(operationWorkerBusy,'operation_worker');
 add(activeRequests!==1,'concurrent_request');
 return blockers;
}
function computeHookDiagnostics(projectId) {
  const qs = demo ? { pending: 0, retrying: 0, failed: 0, totalBytes: 0 } : queueStats(join(data, 'queue'));
  let hookCount = 0;
  let correlatedCount = 0;
  let lastHookAt = null;
  try {
    const row = store.db.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN json_extract(body,'$.missionId') IS NOT NULL OR json_extract(body,'$.payload.correlatedMissionId') IS NOT NULL THEN 1 ELSE 0 END) AS corr, MAX(json_extract(body,'$.receivedAt')) AS lastAt FROM events WHERE project=? AND json_extract(body,'$.source')='hook'").get(projectId);
    hookCount = Number(row?.n ?? 0);
    correlatedCount = Number(row?.corr ?? 0);
    lastHookAt = row?.lastAt ?? null;
  } catch { /* fallback if table unavailable */ }
  let consentEnabled = null;
  try {
    const p = join(data, 'telemetry-consent', `${projectId}.json`);
    if (existsSync(p)) consentEnabled = JSON.parse(readFileSync(p, 'utf8')).enabled === true;
  } catch { /* ignore */ }
  return {
    status: hookCount > 0 ? 'active' : 'no_events_observed',
    eventsObserved: hookCount,
    correlatedEventsCount: correlatedCount,
    uncorrelatedEventsCount: Math.max(0, hookCount - correlatedCount),
    lastHookEventAt: lastHookAt,
    queuePending: qs.pending,
    queueRetrying: qs.retrying,
    queueFailed: qs.failed,
    invocationTelemetryConsent: consentEnabled
  };
}
const sharedAuthority=openSharedAuthority(store.db,{epochFor:()=>readDeviceEpoch(data),identityFor:p=>rootFor(p)&&!sharedPeerExists(data,p)?portableIdentities.inspect(p,rootFor(p)):null,missions,learning,foundationFor:p=>{const st=getFoundationStatus(store.db,p);return {stage:st.stage,sessionId:st.session?.sessionId??null,proposalHash:st.session?.proposal?.proposalHash??null,mode:'authority_summary'};},isPaused:()=>closingForUpdate||maintenanceState(data).frozen});
let sharedListener=null,sharedConfig=null,sharedState='disabled';
const server = createServer(async (req, res) => {
 activeRequests++;
 if(shutdownStarted){try{return json(res,503,{error:'Core encerrando; nenhuma nova operação aceita'});}finally{activeRequests--;}}
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  try {
    if (!hosts.has(req.headers.host) || (req.headers.origin && !origins.has(req.headers.origin))) {
      return json(res, 403, { error: 'Invalid origin/host' });
    }
    const u = new URL(req.url, 'http://127.0.0.1:' + port);
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/atlas.png' || u.pathname.startsWith('/assets/') || u.pathname.startsWith('/atlases/'))) {
      const relPath = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
      const activeRoot = existsSync(join(distFolder, 'index.html')) ? distFolder : folder;
      const target = resolve(activeRoot, relPath);
      if (!target.startsWith(resolve(activeRoot) + sep) && target !== resolve(activeRoot)) {
        return json(res, 403, { error: 'Forbidden' });
      }
      let fallback = target;
      if (!existsSync(fallback) && u.pathname === '/atlas.png') fallback = join(folder, 'atlas.png');
      if (!existsSync(fallback) && u.pathname.startsWith('/atlases/')) fallback = resolve(join(folder, 'public'), relPath);
      if (!existsSync(fallback)) return json(res, 404, { error: 'Missing asset' });
      const ext = extname(fallback).toLowerCase();
      res.writeHead(200, {
        'Content-Type': mimeTypes[ext] ?? 'application/octet-stream',
        'Cache-Control': u.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store'
      });
      return res.end(readFileSync(fallback));
    }

    if(req.method==='GET'&&u.pathname==='/api/companion/local-proof'){
      const nonce=u.searchParams.get('nonce'),projectId=u.searchParams.get('project');
      if(demo||!/^[a-f0-9]{64}$/.test(nonce??'')||!/^project-[a-f0-9]{16}$/.test(projectId??''))return json(res,404,{error:'Proof unavailable'});
      const c=configs().find(x=>x.projectId===projectId&&(x.port??47831)===port&&/^[a-f0-9]{64}$/.test(x.token??''));
      if(!c)return json(res,404,{error:'Proof unavailable'});
      return json(res,200,{proof:companionProof(c.token,{nonce,projectId,sourceCommit:c.sourceCommit??'activated',port,bootId:lockHandle.owner.bootId})});
    }
    if (req.method === 'GET' && u.pathname === '/auth/exchange') {
      const ticket = u.searchParams.get('ticket') ?? '';
      const session = localAuthSessions.exchangeLaunchTicket(ticket);
      if (!session) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ error: 'Launch ticket invalid, expired, or already used' }));
      }
      const location =
        session.surface === 'confirm-interaction' && session.activeProjectId && session.pendingInteractionId
          ? `/confirm-interaction?project=${encodeURIComponent(session.activeProjectId)}&interactionId=${encodeURIComponent(session.pendingInteractionId)}`
          : session.activeProjectId
            ? `/?project=${encodeURIComponent(session.activeProjectId)}`
            : '/';
      res.writeHead(303, {
        'Set-Cookie': `ma_session=${session.sessionId}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800`,
        'Cache-Control': 'no-store',
        'Location': location
      });
      return res.end();
    }
    if (req.method === 'GET' && u.pathname === '/confirm-interaction.js') {
      const script = [
        'const root = document.getElementById("confirm-root");',
        'const cfg = root ? { projectId: root.dataset.project || "", interactionId: root.dataset.interaction || "", rev: Number(root.dataset.revision || "1"), hash: root.dataset.hash || "" } : null;',
        'const statusEl = document.getElementById("confirm-status");',
        'const setStatus = (txt, ok) => { if (statusEl) { statusEl.textContent = txt; statusEl.style.color = ok ? "#4ade80" : "#fca5a5"; } };',
        'async function sendAuth(decision) {',
        '  if (!cfg || !cfg.projectId || !cfg.interactionId) return;',
        '  document.querySelectorAll("button[data-decision]").forEach(b => b.disabled = true);',
        '  try {',
        '    const r = await fetch(`/api/v1/interactions/${encodeURIComponent(cfg.interactionId)}/authorize?project=${encodeURIComponent(cfg.projectId)}`, {',
        '      method: "POST",',
        '      credentials: "same-origin",',
        '      headers: { "Content-Type": "application/json" },',
        '      body: JSON.stringify({ decision, expectedRevision: cfg.rev, expectedProposalHash: cfg.hash })',
        '    });',
        '    const j = await r.json().catch(() => ({}));',
        '    if (!r.ok) { setStatus("Falha: " + (j.error?.message || j.error || r.status), false); return; }',
        '    setStatus(decision === "approved" ? "Autorização local confirmada com sucesso. Você já pode fechar esta aba e retornar ao Antigravity." : "Solicitação recusada localmente.", true);',
        '  } catch (e) {',
        '    setStatus("Erro de rede: " + (e && e.message ? e.message : String(e)), false);',
        '  }',
        '}',
        'document.querySelectorAll("button[data-decision]").forEach(btn => {',
        '  btn.addEventListener("click", () => { void sendAuth(btn.getAttribute("data-decision")); });',
        '});'
      ].join('\n');
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(script);
    }
    if (req.method === 'GET' && u.pathname === '/confirm-interaction') {
      const authUser = auth(req);
      if (!authUser?.admin) {
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end('Autenticação local necessária. Abra usando o link autenticado gerado pelo MagicArchive.');
      }
      const qProject = u.searchParams.get('project') || authUser.activeProjectId || '';
      const qInteraction = u.searchParams.get('interactionId') || '';
      if (!/^project-[a-f0-9]{16}$/.test(qProject) || !/^int-[a-f0-9]{16}$/.test(qInteraction)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end('Parâmetros de projeto ou interação inválidos.');
      }
      const item = nativeInteractions.getInteraction({ projectId: qProject, kind: 'local_user', principalId: 'local-user' }, qInteraction);
      const escHtml = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
      const alreadyDone = ['approved', 'rejected', 'consumed', 'cancelled', 'expired'].includes(item.state);
      const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>MagicArchive · Confirmação Local</title></head><body style="font-family:system-ui,-apple-system,sans-serif;background:#12101c;color:#f4ece0;margin:0;padding:32px;display:flex;justify-content:center;"><main id="confirm-root" data-project="${escHtml(qProject)}" data-interaction="${escHtml(item.interactionId)}" data-revision="${escHtml(item.proposalRevision)}" data-hash="${escHtml(item.proposalHash)}" style="max-width:560px;width:100%;background:#1a1728;border:1px solid #393052;border-radius:12px;padding:24px;"><h1 style="margin:0 0 8px;color:#dcb56b;font-size:20px;">Confirmação Local Autenticada</h1><p style="margin:0 0 16px;color:#b8aecb;font-size:13px;">Projeto: ${escHtml(qProject)} · Tipo: ${escHtml(item.kind)} · Risco: ${escHtml(item.riskTier)} · Estado: ${escHtml(item.state)}</p><h2 style="margin:0 0 8px;font-size:16px;">${escHtml(item.title)}</h2><p style="margin:0 0 20px;line-height:1.5;">${escHtml(item.message)}</p><div style="display:flex;gap:12px;"><button type="button" data-decision="approved" ${alreadyDone ? 'disabled' : ''} style="background:#dcb56b;color:#17121e;border:none;border-radius:8px;padding:10px 18px;font-weight:700;cursor:pointer;">Confirmar Autorização Local</button><button type="button" data-decision="rejected" ${alreadyDone ? 'disabled' : ''} style="background:#3a1d28;color:#fca5a5;border:1px solid #7f1d1d;border-radius:8px;padding:10px 18px;font-weight:700;cursor:pointer;">Recusar</button></div><p id="confirm-status" style="margin:18px 0 0;font-size:13px;color:#b8aecb;">${alreadyDone ? 'Esta interação já foi finalizada no Core.' : 'Revise e clique para confirmar ou recusar diretamente com sua sessão local autenticada.'}</p></main><script src="/confirm-interaction.js"></script></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }
    if(req.method==='GET'&&u.pathname==='/api/health/fast'){
      const actorFast=auth(req);
      const workerBusy=foundationJobs.isWorkerBusy()||operationWorkerBusy;
      if(!actorFast){
        return json(res,200,{ok:true,status:workerBusy?'busy':'ready',coreBusy:workerBusy,identityVerified:false,state:'identity_unverified'});
      }
      return json(res,200,{ok:true,status:workerBusy?'busy':'ready',coreBusy:workerBusy,operationWorkerBusy,foundationWorkerBusy:foundationJobs.isWorkerBusy(),identityVerified:true,bootId:lockHandle.owner.bootId,version:currentVersion,buildIdentity,installRoot,runtimeFingerprint,schemaVersion:store.schemaVersion(),activeRequests});
    }
    const actor = auth(req);
    if (!actor) return json(res, 401, { error: 'Unauthorized' });
    if (actor.csrfBlocked) return json(res, 403, { error: 'Cross-site request rejected' });
    authorizeMutation(actor,req.method,u.pathname);

    const maintenance=maintenanceState(data);
    if(!demo&&(closingForUpdate||maintenance.frozen)&&!(['/api/status','/api/update/status'].includes(u.pathname)&&req.method==='GET'))return json(res,503,{error:'Maintenance epoch: service mutations and cache-producing reads paused'});
    if(req.method==='POST'&&u.pathname==='/api/service/stop'){
      if(!actor.admin||demo)return json(res,403,{error:'Local user authority required'});
      const rawBody = await body(req);
      const isInstallerUpgrade = rawBody?.reason === 'installer_upgrade';
      const a = isInstallerUpgrade
        ? assertShape(rawBody, ['expectedBootId', 'reason'])
        : assertShape(rawBody, ['expectedBootId', 'projectId']);
      const identityOk = a.expectedBootId === lockHandle.owner.bootId &&
        (isInstallerUpgrade || configs().some(c => c.pilot === true && c.projectId === a.projectId));
      if (!identityOk) return json(res, 409, { error: 'Core identity or pilot mismatch', code: 'CORE_IDENTITY_MISMATCH' });
      const blockers=installerStopBlockers();
      // Preserve the stricter legacy pilot and automatic-update policies.
      if(!isInstallerUpgrade&&activeMissions()&&!blockers.length)blockers.push('unsettled_pilot_work');
      if(blockers.length)return json(res,409,{error:'Core has active work or uncertain effects; no shutdown performed',code:'CORE_BUSY',blockers,retryable:blockers.every(b=>['concurrent_request','operation_worker'].includes(b))});
      // Synchronous fence before sending the receipt; no newly admitted work.
      closingForUpdate = true;
      res.setHeader('Connection', 'close');
      res.once('finish', () => beginShutdown(isInstallerUpgrade ? 'installer_upgrade' : 'local_user'));
      return json(res, 202, {
        accepted: true,
        projectId: a.projectId ?? null,
        bootId: lockHandle.owner.bootId,
        reason: isInstallerUpgrade ? 'installer_upgrade' : 'local_user',
        mode: 'cooperative_drain',
        durablePendingPreserved: isInstallerUpgrade
      });
    }
    if(u.pathname.startsWith('/api/update/')){
      if(!actor.admin||demo)return json(res,403,{error:'Atualização requer administrador local em modo real'});
      if(req.method==='GET'&&u.pathname==='/api/update/status')return json(res,200,{version:currentVersion,job:updateStatus(data),reason:updateEligibility(installRoot,data),activeMissions:maintenance.frozen?true:activeMissions()});
      if(req.method==='GET'&&u.pathname==='/api/update/check')return json(res,200,await checkUpdates(installRoot,data,u.searchParams.get('channel')??'stable'));
      if(req.method==='POST'&&u.pathname==='/api/update/apply'){
        const a=await body(req);return json(res,202,{job:await beginUpdate({target:installRoot,data,port,channel:a.channel,expectedTag:a.tag,activeMissions})});
      }
      return json(res,404,{error:'Unknown update action'});
    }
    if(!demo&&req.method!=='GET'&&(closingForUpdate||['stopping','backing_up','installing','restarting'].includes(updateStatus(data)?.phase)))return json(res,503,{error:'Atualização em curso; tente novamente após reconexão'});
    if (req.method === 'GET' && u.pathname === '/api/status') {
      const statusProject = actor.admin ? (configs()[0]?.projectId ?? 'default') : actor.project;
      const hookDiag = computeHookDiagnostics(statusProject);
      return json(res, 200, {
        demo,
        version:currentVersion,
        buildIdentity,
        capabilities:{apiVersions:[1],eventReadVersions:[1,2],eventWriteVersions:[1],schemaVersion:store.schemaVersion(),features:['durable_missions','mission_questions','exact_file_criterion'],minCompanion:null,hostDiscovery:'not_tested',promotion:'blocked_pending_independent_review',hookDiagnostics:hookDiag},
        maintenance:{protocol:1,...maintenance,health:startupHealth},
        projectLabels:Object.fromEntries(configs().filter(c=>actor.admin||c.projectId===actor.project).map(c=>[c.projectId,{name:typeof c.displayName==='string'&&c.displayName.trim()?c.displayName.slice(0,120):basename(c.root),source:typeof c.displayName==='string'&&c.displayName.trim()?'configuration':'folder_fallback'}])),
        projects: actor.admin ? [...new Set([...store.projects(), ...configs().map(c => c.projectId)])] : [actor.project],
        catalog,
        coverage: 'MCP declarations and unverified hook mapping; no internal thoughts'
      });
    }
    if (req.method === 'POST' && u.pathname === '/api/auth/launch-ticket') {
      if (!actor.admin || actor.authSource !== 'bearer') {
        return json(res, 403, { error: 'Local administrator Bearer authority required to issue launch ticket' });
      }
      const a = assertShape(await body(req), ['projectId', 'accountId', 'surface', 'interactionId'], []);
      const requestedProject = a.projectId ?? null;
      if (requestedProject !== null && !configs().some(c => c.projectId === requestedProject)) {
        return json(res, 404, { error: 'Project not registered locally' });
      }
      const issued = localAuthSessions.issueLaunchTicket({
        projectId: requestedProject,
        accountId: a.accountId ?? 'local-default',
        surface: a.surface ?? 'legacy-dashboard',
        interactionId: a.interactionId ?? null
      });
      res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        ticketId: issued.ticketId,
        exchangePath: `/auth/exchange?ticket=${issued.ticketId}`,
        expiresAt: issued.expiresAt,
        projectId: issued.projectId,
        accountId: issued.accountId,
        surface: issued.surface
      }));
    }
    if (req.method === 'GET' && u.pathname === '/api/auth/session') {
      if (!actor.admin) {
        return json(res, 403, { error: 'Local user authority required' });
      }
      return json(res, 200, {
        authenticated: true,
        admin: true,
        authMode: actor.authSource === 'cookie' ? 'local_session_cookie' : 'bearer',
        accountId: actor.accountId ?? 'local-default',
        activeProjectId: actor.activeProjectId ?? null,
        expiresAt: actor.expiresAt ?? null,
        projects: configs().map(c => ({
          projectId: c.projectId,
          label: typeof c.displayName === 'string' && c.displayName.trim() ? c.displayName.slice(0, 120) : basename(c.root)
        })),
        buildIdentity
      });
    }
    if (req.method === 'POST' && u.pathname === '/api/auth/select-project') {
      if (!actor.admin || actor.authSource !== 'cookie' || !actor.sessionId) {
        return json(res, 403, { error: 'Active local session cookie required to switch active session project' });
      }
      const a = assertShape(await body(req), ['projectId', 'accountId'], []);
      const requestedProject = a.projectId ?? null;
      if (requestedProject !== null && !configs().some(c => c.projectId === requestedProject)) {
        return json(res, 404, { error: 'Project not registered locally' });
      }
      const updated = localAuthSessions.selectProject(actor.sessionId, {
        projectId: requestedProject,
        accountId: a.accountId ?? null
      });
      if (!updated) return json(res, 401, { error: 'Session expired' });
      return json(res, 200, {
        authenticated: true,
        admin: true,
        authMode: 'local_session_cookie',
        accountId: updated.accountId,
        activeProjectId: updated.activeProjectId,
        expiresAt: updated.expiresAt,
        buildIdentity
      });
    }
    if (req.method === 'POST' && u.pathname === '/api/auth/logout') {
      if (actor.authSource === 'cookie' && actor.sessionId) {
        localAuthSessions.revokeSession(actor.sessionId);
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': 'ma_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
      });
      return res.end(JSON.stringify({ ok: true, loggedOut: true }));
    }

    if (req.method === 'POST' && u.pathname === '/api/events') {
      const e = await body(req);
      if (!actor.admin && e.projectId !== actor.project) return json(res, 403, { error: 'Project mismatch' });
      if(!demo&&sharedPeerExists(data,e.projectId))return json(res,409,{error:'Shared authority required; no local event ingestion'});
      if (!demo) {
        try { assertAgentIngress(e); }
        catch { return json(res, 403, { error: 'Event not permitted at agent ingress' }); }
      }
      if (!demo && e.eventType === 'candidate.proposed' && e.payload?.candidateId) {
        if (e.payload.packageHash !== undefined && e.payload.packageHash !== null && !/^[a-f0-9]{64}$/i.test(String(e.payload.packageHash))) {
          return json(res, 400, { error: 'packageHash inválido: informe um digest SHA-256 de 64 caracteres hexadecimais ou omita o campo para recuperar automaticamente do staging.' });
        }
        const eConf = configs().find(c => c.projectId === e.projectId);
        const previous=store.replay(e.projectId).candidates.find(c=>c.candidateId===e.payload.candidateId);
        let verifiedStaging=false;
        delete e.payload.curatedSuccessor;
        if (eConf) {
          let staged = null;
          try { staged = getCandidateDiff(data, e.projectId, eConf.root, e.payload.candidateId, e.payload.version); }
          catch { /* No staged package yet; allow proposal without staging or let lifecycle validate */ }
          if (staged) {
            if (!staged.integrityOk) {
              return json(res, 409, { error: 'Falha de integridade no pacote em staging; execute prepare_candidate novamente antes de propor.' });
            }
            if (e.payload.packageHash && String(e.payload.packageHash).toLowerCase() !== staged.computedHash.toLowerCase()) {
              return json(res, 409, { error: `packageHash proposto (${e.payload.packageHash}) diverge do pacote em staging (${staged.computedHash}). Omita packageHash para preenchimento automático ou execute prepare_candidate novamente.` });
            }
            e.payload.packageHash=staged.computedHash;
            e.payload.version=staged.manifest.version;
            const archiveRow=store.db.prepare('SELECT 1 FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?').get(e.projectId,e.payload.candidateId,e.payload.version);
            if(archiveRow){
              const ctx={projectId:e.projectId,kind:'project_agent',principalId:'agent:'+e.projectId};
              const archived=entityHistory.read(ctx,e.payload.candidateId,e.payload.version);
              if(archived.reviewContext){
                const source=learningCuration.read(ctx,archived.reviewContext.proposalId);
                if(e.payload.experienceProposalId!==source.proposalId||source.state!=='candidate_linked'||source.candidate?.snapshotHash!==archived.snapshotHash||source.candidate?.packageHash!==staged.computedHash||source.candidate?.linkedFromRecordHash!==archived.reviewContext.recordHash)throw new CommandError('REVISION_CONFLICT','Curated successor requires the exact linked Academy source and archive',409);
                e.payload.targetKind=archived.kind;
                e.payload.curatedSuccessor=true;
              }
            }
            verifiedStaging=true;
          }
        }
        if(previous?.lastActivation&&!verifiedStaging)return json(res,409,{error:'Successor requires an intact staged package with a higher version.'});
      }
      return json(res, 200, publish(e));
    }

    if (req.method === 'POST' && u.pathname === '/api/validate') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Manual validation requires local user token' });
      const e = await body(req);
      if(sharedPeerExists(data,e.projectId))return json(res,409,{error:'Validation must run at the authority'});
      if (!Array.isArray(e.evidenceRefs) || !e.evidenceRefs.length) throw Error('Evidence required');
      return json(res, 200, publish({ ...e, eventType: 'checkpoint.reported', source: 'user' }));
    }

    const project = id(u.searchParams.get('project') ?? (demo ? 'demo' : 'default'));
    if (!actor.admin && project !== actor.project) return json(res,403,u.pathname.startsWith('/api/v1/')?{error:{code:'SCOPE_DENIED',message:'Project mismatch',retryable:false},requestId:randomUUID()}:{error:'Project mismatch'});
    const conf = configs().find(c => c.projectId === project);
    if(!actor.admin&&!conf)return json(res,403,{error:'Project registration unavailable',code:'SCOPE_DENIED'});
    if(!demo&&conf&&sharedPeerExists(data,project)&&((req.method!=='GET'&&!['/api/v1/shared-authority','/api/v1/project-identity','/api/knowledge/search','/api/knowledge/context'].includes(u.pathname))||/^\/api\/v1\/(?:missions|questions|learning|orchestration|council)(?:\/|$)/.test(u.pathname)||/^\/api\/foundation(?:\/|$)/.test(u.pathname)))return json(res,409,{error:'Shared project: use the paired MCP authority; no independent local mission or Foundation state',code:'SHARED_AUTHORITY_REQUIRED'});

    if(req.method==='POST'&&u.pathname==='/api/v1/portal/local-window'){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Trusted local creator required'});
      const a=assertShape(await body(req),['section','intentId','action','proposalHash'],['section']);
      if(!['maintenance','transfer','advanced','intent','consent'].includes(a.section))return json(res,400,{error:'Unsupported local window'});
      if(a.section==='intent'){
        const ctx={projectId:project,kind:'local_user',principalId:'local-user'},intent=humanIntents.read(ctx,a.intentId);
        if(intent.projectId!==project||intent.state!=='pending')return json(res,409,{error:'Intent no longer pending'});
      }
      if(a.section!=='intent'&&a.intentId!==undefined||a.section!=='consent'&&(a.action!==undefined||a.proposalHash!==undefined))return json(res,400,{error:'Unexpected window parameters'});
      const gui=await openPortalLocalWindow({installRoot,dataDir:data,projectId:project,section:a.section,intentId:a.intentId??null,rootPath:conf.root,action:a.action??null,proposalHash:a.proposalHash??null});
      return json(res,200,{projectId:project,section:a.section,...gui,operationPerformed:false,scope:'local_confirmation_only'});
    }
    if(req.method==='POST'&&u.pathname==='/api/v1/portal/extras-action'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:'project_agent',principalId:'agent:'+project};
      const a=assertShape(await body(req),['action','payload']),p=a.payload;
      const paths=v=>{if(!Array.isArray(v)||!v.length||v.length>32||v.some(x=>typeof x!=='string'||!x.trim()||x.length>1024))throw new CommandError('INVALID_INPUT','Bounded relative paths required');return v};
      switch(a.action){
        case 'researchRead':assertShape(p,['researchId']);return json(res,200,scriptorium.read(ctx,p.researchId));
        case 'researchRequest':return json(res,201,scriptorium.enqueue(ctx,p));
        case 'operationRead':assertShape(p,['operationId']);return json(res,200,operations.getOperation(ctx,p.operationId));
        case 'operationInspect':assertShape(p,['paths','idempotencyKey']);return json(res,202,operations.submitOperation(ctx,{kind:'workspace.inspect',input:{paths:paths(p.paths)}},p.idempotencyKey));
        case 'operationCancel':assertShape(p,['operationId','expectedRevision']);return json(res,200,operations.cancelOperation(ctx,p.operationId,p.expectedRevision));
        case 'checkerSuggest':assertShape(p,['paths','detailed','risk','closing'],['paths']);return json(res,200,suggestCheckersWithReasons(paths(p.paths),{risk:p.risk,closing:p.closing===true,projectRoot:conf.root}));
        case 'checkerRun':{
          assertShape(p,['id','scope','timeoutMs'],['id']);const def=getChecker(p.id);
          if(def.sideEffects!=='read-only')return json(res,403,{error:'Only static read-only checker is available in this surface'});
          const scope=p.scope===undefined?[]:paths(p.scope);
          if(p.timeoutMs!==undefined&&(!Number.isInteger(p.timeoutMs)||p.timeoutMs<500||p.timeoutMs>180000))return json(res,400,{error:'Invalid checker timeout'});
          const result=await runChecker(conf.root,def.checkerId,{projectId:project,scope,timeoutMs:p.timeoutMs,authorizedByUserConfig:false,allowEditorSideEffects:false});
          publish({eventId:randomUUID(),projectId:project,eventType:'checker.completed',sessionId:'checker',runId:result.executionId,agentDefinitionId:'guild.guardian',source:'checker',payload:result,evidenceRefs:result.evidenceRefs});
          return json(res,200,{...result,checkpointValidated:false,validationReason:'Standalone observation; no checkpoint bound'});
        }
        default:return json(res,400,{error:'Unsupported extras action'});
      }
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/portal/extras'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const section=u.searchParams.get('section'),cursor=u.searchParams.get('cursor');
      let result;
      switch(section){
        case 'codex': result=codex.list(ctx,{includeDisabled:false,limit:100});break;
        case 'research': result=scriptorium.list(ctx);break;
        case 'operations': result=operations.listOperations(ctx,{cursor,limit:30});break;
        case 'checkers': result={items:listCheckers().map(x=>({id:x.checkerId,name:x.name??x.checkerId,description:x.description??null,kind:x.category??null,sideEffects:x.sideEffects,requiredCapabilities:x.requiredCapabilities,allowedRoots:x.allowedRoots})),executionAuthorized:false};break;
        case 'genealogy': result=entityHistory.genealogy(ctx);break;
        case 'incidents': {const rows=store.db.prepare("SELECT cursor,body FROM events WHERE project=? AND cursor>? AND json_extract(body,'$.eventType') LIKE 'incident.%' ORDER BY cursor LIMIT 31").all(project,cursor&&/^\d+$/.test(cursor)?Number(cursor):0);result={items:rows.slice(0,30).map(r=>{const b=JSON.parse(r.body);return {cursor:r.cursor,eventType:b.eventType,eventId:b.eventId,receivedAt:b.receivedAt,provenance:b.provenance??'reported',evidenceRefs:b.evidenceRefs??[]};}),nextCursor:rows.length>30?String(rows[29].cursor):null};break;}
        default: return json(res,400,{error:'Unsupported extras section'});
      }
      // Source records remain project scoped; no private admin-only data or token is returned.
      return json(res,200,{contractVersion:1,projectId:project,section,scope:'read_only',result,executionAuthorized:false});
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/portal/desk'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local authorized project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const query=u.searchParams.get('q')??'',cursor=u.searchParams.get('cursor');
      if(query.length>160||(cursor!==null&&!/^[a-zA-Z0-9._:-]{1,128}$/.test(cursor)))throw new CommandError('INVALID_INPUT','Invalid desk query or cursor',400);
      return json(res,200,buildArcaneDesk(ctx,{
        missions:cursor=>missions.list(ctx,{cursor,limit:25}),
        resume:mid=>{const v=missions.resume(ctx,mid);return {...v,humanIntents:humanIntents.currentSummaries(ctx,v)}},
        missionAttention:mid=>{const m=missions.read(ctx,mid);return {questions:missions.questions(ctx,mid,{limit:30}),intents:humanIntents.pendingForMission(ctx,m)}},
        council:()=>council.listRequests(ctx,{limit:30}),
        learning:()=>learningCuration.list(ctx,{limit:30}),
        catalog:()=>canonicalCatalog(conf.root,project),
        temporaryMages:()=>temporaryMages.listForDesk(ctx),
        domainIntents:()=>humanIntents.pendingDomain(ctx),
        learningAttention:()=>learningWorkbench.attention(ctx),
        projections:()=>agentProjections.list(ctx),
        nativeRuns:()=>nativeExecution.list(ctx),
        tools:()=>toolForge.list(ctx),
        foundation:()=>getFoundationStatus(store.db,project),
        unity:()=>portalCapabilities.read(ctx),
        guardians:()=>listCheckers(),
        knowledge:q=>knowledgeIndex.search(project,conf.root,q,20)
      },{cursor,query:query.trim()}));
    }
    if (u.pathname === '/api/v1/interactions' || u.pathname.startsWith('/api/v1/interactions/')) {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for native interactions', 403);
      }
      const ctx = {
        projectId: project,
        kind: actor.admin ? 'local_user' : 'project_agent',
        principalId: actor.admin ? 'local-user' : 'agent:' + project
      };
      if (req.method === 'GET' && u.pathname === '/api/v1/interactions') {
        const missionId = u.searchParams.get('missionId') || null;
        return json(res, 200, { projectId: project, items: nativeInteractions.listInteractions(ctx, { missionId }) });
      }
      if (req.method === 'GET' && u.pathname === '/api/v1/interactions/hydrate') {
        const missionId = u.searchParams.get('missionId') || null;
        return json(res, 200, nativeInteractions.hydrateSession(ctx, { missionId }));
      }
      if (req.method === 'POST' && u.pathname === '/api/v1/interactions') {
        const created = nativeInteractions.createInteraction(ctx, await body(req));
        return json(res, created.created ? 201 : 200, created);
      }
      const auditMatch = u.pathname.match(/^\/api\/v1\/interactions\/([^/]+)\/audit$/);
      if (req.method === 'GET' && auditMatch) {
        return json(res, 200, nativeInteractions.getAuditTrail(ctx, decodeURIComponent(auditMatch[1])));
      }
      const getMatch = u.pathname.match(/^\/api\/v1\/interactions\/([^/]+)$/);
      if (req.method === 'GET' && getMatch) {
        return json(res, 200, nativeInteractions.getInteraction(ctx, decodeURIComponent(getMatch[1])));
      }
      const actionMatch = u.pathname.match(/^\/api\/v1\/interactions\/([^/]+)\/(submit|authorize|consume|cancel)$/);
      if (req.method === 'POST' && actionMatch) {
        const iid = decodeURIComponent(actionMatch[1]);
        const action = actionMatch[2];
        const payload = await body(req);
        if (action === 'submit') {
          return json(res, 200, nativeInteractions.submitUiDecision(ctx, iid, payload));
        }
        if (action === 'authorize') {
          if (!actor.admin) return json(res, 403, { error: 'Local user authority required' });
          return json(res, 200, nativeInteractions.authorizeInteraction(ctx, iid, payload));
        }
        if (action === 'consume') {
          return json(res, 200, nativeInteractions.consumeInteraction(ctx, iid, payload));
        }
        if (action === 'cancel') {
          return json(res, 200, nativeInteractions.cancelInteraction(ctx, iid, payload));
        }
      }
      return json(res, 404, { error: 'Interaction route not found' });
    }
    if (u.pathname === '/api/v1/reconciliation/status' && req.method === 'GET') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for project reconciliation', 403);
      }
      const ctx = {
        projectId: project,
        kind: actor.admin ? 'local_user' : 'project_agent',
        principalId: actor.admin ? 'local-user' : 'agent:' + project
      };
      return json(res, 200, projectReconciliation.inspectProjectReadiness(ctx));
    }
    if (u.pathname === '/api/v1/reconciliation/run' && req.method === 'POST') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for project reconciliation', 403);
      }
      const ctx = {
        projectId: project,
        kind: actor.admin ? 'local_user' : 'project_agent',
        principalId: actor.admin ? 'local-user' : 'agent:' + project
      };
      const payload = await body(req);
      return json(res, 200, projectReconciliation.reconcileProject(ctx, payload ?? {}));
    }
    if (u.pathname === '/api/v1/agents/status' && req.method === 'GET') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for agent inspection', 403);
      }
      const catalog = canonicalCatalog(conf.root, project);
      const projectIds = (catalog.agents ?? [])
        .filter(a => a && typeof a.id === 'string' && a.origin !== 'general' && a.layer !== 'general')
        .map(a => a.id);
      const hostDiscovery =
        u.searchParams.get('probe') === '1'
          ? await probeHostAgentDiscovery({ root: conf.root, agentIds: projectIds })
          : null;
      return json(
        res,
        200,
        inspectCustomAgents({
          root: conf.root,
          dataDir: data,
          projectId: project,
          catalog,
          hostDiscovery
        })
      );
    }
    if (u.pathname === '/api/v1/agents/reconcile' && req.method === 'POST') {
      if (demo || !conf || sharedPeerExists(data, project) || !actor.admin) {
        throw new CommandError('POLICY_DENIED', 'Local creator authority required to reconcile Custom Agents', 403);
      }
      const payload = (await body(req)) ?? {};
      const catalog = canonicalCatalog(conf.root, project);
      return json(
        res,
        200,
        reconcileActiveCustomAgents({
          root: conf.root,
          dataDir: data,
          projectId: project,
          catalog,
          confirm: payload.confirm === true,
          projectToHostAgentsDir: payload.projectToHostAgentsDir !== false,
          preserveCustomizations: payload.preserveCustomizations !== false
        })
      );
    }
    if (u.pathname === '/api/v1/orchestration/capacity' && req.method === 'GET') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for orchestration capacity', 403);
      }
      const ctx = {
        projectId: project,
        kind: actor.admin ? 'local_user' : 'project_agent',
        principalId: actor.admin ? 'local-user' : 'agent:' + project
      };
      const opSettings = operationalSettings.read(ctx)?.settings ?? {};
      const dispatches = nativeExecution.list(ctx)?.items ?? [];
      const history = dispatches.map(d => {
        const started = d.receipt?.startedAt ? Date.parse(d.receipt.startedAt) : NaN;
        const ended = d.receipt?.finishedAt ? Date.parse(d.receipt.finishedAt) : NaN;
        return {
          status: d.state,
          verified: d.hostExecutionVerified === true,
          ...(Number.isSafeInteger(started) && Number.isSafeInteger(ended) ? { start: started, end: ended } : {})
        };
      });
      const probe = u.searchParams.get('probe') === '1';
      const bin = probe ? findAgyForCapacity() : null;
      const hostProbe = probe
        ? { available: Boolean(bin), hostMaximum: bin ? null : 1, reason: bin ? 'agy_cli_present' : 'agy_cli_not_found' }
        : null;
      return json(res, 200, detectEffectiveCapacity({ settings: opSettings, history, hostProbe }));
    }
    if (u.pathname === '/api/v1/orchestration/plan-waves' && req.method === 'POST') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for wave planning', 403);
      }
      const payload = (await body(req)) ?? {};
      return json(
        res,
        200,
        planExecutionWaves({
          tasks: payload.tasks ?? [],
          mode: payload.mode ?? 'hybrid',
          effectiveWorkers: payload.effectiveWorkers ?? 1
        })
      );
    }
    if((req.method==='GET'&&u.pathname==='/api/v1/diagnostics/report')||(req.method==='POST'&&u.pathname==='/api/v1/diagnostics/probe')){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local registered project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      return json(res,200,req.method==='GET'?nativeDiagnostics.read(ctx):await nativeDiagnostics.probe(ctx,await body(req)));
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/settings/operational'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local registered project required',403);
      return json(res,200,operationalSettings.read({projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project}));
    }
    if(req.method==='POST'&&u.pathname==='/api/v1/observatory/report'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local registered project required',403);
      return json(res,200,nativeObservatory.read({projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},await body(req)));
    }
    if(req.method==='POST'&&['/api/v1/chronicle/list','/api/v1/chronicle/replay','/api/v1/chronicle/records'].includes(u.pathname)){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local registered project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},a=await body(req),action=u.pathname.split('/').at(-1);
      return json(res,200,action==='list'?chronicle.list(ctx,a):action==='replay'?chronicle.replay(ctx,a):chronicle.records(ctx,a));
    }
    if(req.method==='POST'&&['/api/v1/library/catalog','/api/v1/library/detail','/api/v1/library/search','/api/v1/library/document','/api/v1/library/context'].includes(u.pathname)){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local registered project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},a=await body(req);
      const action=u.pathname.split('/').at(-1),result=action==='catalog'?arcaneLibrary.list(ctx,a):action==='detail'?arcaneLibrary.exact(ctx,a):action==='search'?arcaneLibrary.search(ctx,a):action==='document'?arcaneLibrary.document(ctx,a):arcaneLibrary.context(ctx,a);
      if(action==='document'||action==='context')metrics.recordContextBytes(project,action==='document'?'knowledge_read':'system_context',action==='document'?result.document.bytesReturned:result.bytesUsed,result.missionId??null,'library:'+ (result.packHash??result.recordHash));
      return json(res,200,result);
    }
    if (u.pathname === '/api/v1/library/git-sync/status' && req.method === 'GET') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for Git library sync status', 403);
      }
      const manifestPath = join(conf.root, 'docs', 'magicarchive', 'library', 'manifest.json');
      const manifestExists = existsSync(manifestPath);
      const manifest = manifestExists ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
      const policy = resolveGitSyncPolicy({
        config: conf,
        isNewProject: !manifestExists && u.searchParams.get('isNewProject') === '1'
      });
      return json(res, 200, { projectId: project, policy, manifestExists, manifest });
    }
    if (u.pathname === '/api/v1/library/git-sync/export' && req.method === 'POST') {
      if (demo || !conf || sharedPeerExists(data, project) || !actor.admin) {
        throw new CommandError('POLICY_DENIED', 'Local creator authority required to export portable library', 403);
      }
      const payload = (await body(req)) ?? {};
      const policy =
        payload.policy ??
        resolveGitSyncPolicy({
          config: payload.config ?? conf,
          isNewProject: Boolean(payload.isNewProject)
        });
      return json(
        res,
        200,
        exportPortableLibrary({
          root: conf.root,
          dataDir: data,
          projectId: project,
          portableId: payload.portableId ?? conf.portableId ?? null,
          libraryData: payload.libraryData ?? {},
          policy,
          confirmMigration: payload.confirmMigration === true,
          computerId: payload.computerId ?? 'local'
        })
      );
    }
    if (u.pathname === '/api/v1/library/git-sync/reconcile' && req.method === 'POST') {
      if (demo || !conf || sharedPeerExists(data, project) || !actor.admin) {
        throw new CommandError('POLICY_DENIED', 'Local creator authority required to reconcile portable library', 403);
      }
      const payload = (await body(req)) ?? {};
      return json(
        res,
        200,
        reconcilePortableLibrary({
          root: conf.root,
          localData: payload.localData ?? {},
          baseHashes: payload.baseHashes ?? {}
        })
      );
    }
    if (u.pathname === '/api/v1/unity/status' && req.method === 'GET') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for Unity inspection', 403);
      }
      return json(res, 200, inspectUnityEnvironment({ root: conf.root }));
    }
    if (u.pathname === '/api/v1/unity/authorize-operation' && req.method === 'POST') {
      if (demo || !conf || sharedPeerExists(data, project) || !actor.admin) {
        throw new CommandError('POLICY_DENIED', 'Local creator authority required to authorize Unity operations', 403);
      }
      const payload = (await body(req)) ?? {};
      return json(
        res,
        200,
        authorizeUnityOperation({
          root: conf.root,
          operation: payload.operation,
          targetProjectPath: payload.targetProjectPath ?? conf.root,
          runningInstances: Array.isArray(payload.runningInstances) ? payload.runningInstances : [],
          confirm: payload.confirm === true
        })
      );
    }
    if (u.pathname === '/api/v1/forge/status' && req.method === 'GET') {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for Forge inspection', 403);
      }
      const ctx = {
        projectId: project,
        kind: actor.admin ? 'local_user' : 'project_agent',
        principalId: actor.admin ? 'local-user' : 'agent:' + project
      };
      const listed = toolForge.list(ctx);
      return json(
        res,
        200,
        inspectForgeOperationalStatus({ root: conf.root, stagedTools: listed?.items ?? [] })
      );
    }
    if (
      [
        '/api/v1/rc6/missions/natural-start',
        '/api/v1/rc6/missions/homologation',
        '/api/v1/rc6/missions/resume',
        '/api/v1/rc6/missions/archive'
      ].includes(u.pathname) &&
      req.method === 'POST'
    ) {
      if (demo || !conf || sharedPeerExists(data, project)) {
        throw new CommandError('POLICY_DENIED', 'Local registered project required for unified RC6 mission flow', 403);
      }
      const ctx = {
        projectId: project,
        kind: actor.admin ? 'local_user' : 'project_agent',
        principalId: actor.admin ? 'local-user' : 'agent:' + project
      };
      const payload = (await body(req)) ?? {};
      if (u.pathname === '/api/v1/rc6/missions/natural-start') {
        return json(res, 200, rc6MissionFlow.startNaturalMission(ctx, payload));
      }
      if (u.pathname === '/api/v1/rc6/missions/homologation') {
        return json(res, 200, rc6MissionFlow.presentHomologation(ctx, payload));
      }
      if (u.pathname === '/api/v1/rc6/missions/resume') {
        return json(res, 200, rc6MissionFlow.resumeOrAdjustMission(ctx, payload));
      }
      return json(res, 200, rc6MissionFlow.archiveAndSyncMission(ctx, payload));
    }
    if(u.pathname==='/api/v1/learning-workbench'&&req.method==='GET'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      return json(res,200,learningWorkbench.read(ctx,{section:u.searchParams.get('section')??'academy',offset:Number(u.searchParams.get('offset')??0),limit:Number(u.searchParams.get('limit')??15)}));
    }
    if(u.pathname==='/api/v1/learning-workbench/detail'&&req.method==='POST'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};return json(res,200,learningWorkbench.detail(ctx,await body(req)));
    }
    if(u.pathname==='/api/v1/human-intents/apply-learning'&&req.method==='POST'){
      if(demo||!conf||!actor.admin||sharedPeerExists(data,project)||closingForUpdate||maintenanceState(data).frozen)throw new CommandError('POLICY_DENIED','Active creator authority required',403);
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'},a=assertShape(await body(req),['intentId','privateInput'],['intentId']);return json(res,200,await learningWorkbench.apply(ctx,humanIntents.read(ctx,a.intentId),a.privateInput??null));
    }
    if(u.pathname==='/api/v1/human-intents/apply-foundation'&&req.method==='POST'){
      if(demo||!conf||!actor.admin||sharedPeerExists(data,project)||closingForUpdate||maintenanceState(data).frozen)throw new CommandError('POLICY_DENIED','Active creator authority required',403);
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'},a=assertShape(await body(req),['intentId']);return json(res,200,foundationWorkbench.apply(ctx,humanIntents.read(ctx,a.intentId)));
    }
    if(u.pathname==='/api/foundation/workbench'&&req.method==='GET'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Registered local project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};return json(res,200,foundationWorkbench.read(ctx,{offset:Number(u.searchParams.get('offset')??0),limit:Number(u.searchParams.get('limit')??20)}));
    }
    if(u.pathname==='/api/v1/human-intents/apply-contribution'&&req.method==='POST'){
      if(demo||!conf||!actor.admin||sharedPeerExists(data,project)||closingForUpdate||maintenanceState(data).frozen)throw new CommandError('POLICY_DENIED','Active local creator authority required',403);
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'},a=assertShape(await body(req),['intentId']);
      const intent=humanIntents.read(ctx,a.intentId);
      return json(res,200,await (intent.preview.operationKind==='expedition.integration'?expeditionContributions.applyIntegration(ctx,intent):intent.preview.operationKind==='expedition.contribution'?expeditionContributions.apply(ctx,intent):expeditionControl.apply(ctx,intent)));
    }
    if(u.pathname==='/api/v1/human-intents/apply-native'&&req.method==='POST'){
      if(demo||!conf||!actor.admin||sharedPeerExists(data,project)||closingForUpdate||maintenanceState(data).frozen)throw new CommandError('POLICY_DENIED','Active local creator authority required',403);
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'},a=assertShape(await body(req),['intentId']);
      const intent=humanIntents.read(ctx,a.intentId);
      return json(res,200,intent.preview.operationKind==='native.run'?nativeExecution.start(ctx,intent):intent.preview.operationKind==='native.cancel'?nativeExecution.cancel(ctx,intent):nativeExecution.reconcile(ctx,intent));
    }
    if(u.pathname==='/api/v1/human-intents/apply-projection'&&req.method==='POST'){
      if(demo||!conf||!actor.admin||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Local creator authority required',403);
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'},a=assertShape(await body(req),['intentId']);
      const intent=humanIntents.read(ctx,a.intentId);
      const result=agentProjections.apply(ctx,intent);
      const {files,...meta}=result;
      return json(res,200,{...meta,files:files.map(({priorContent,...f})=>f),executionAuthorized:false});
    }
    if(u.pathname==='/api/v1/human-intents'||u.pathname==='/api/v1/human-intents/decide'){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Registered local project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(req.method==='POST'&&u.pathname.endsWith('/decide'))return json(res,200,humanIntents.decide(ctx,await body(req)));
      if(u.pathname.endsWith('/decide'))return json(res,404,{error:'Not found'});
      if(req.method==='GET'){
        if(u.searchParams.get('decisionPreview')==='1'){const intent=humanIntents.readForDecision(ctx,u.searchParams.get('intentId'));
          const related=[];
          if(intent.decisionAllowed&&['mage.projection.install','expedition.archive'].includes(intent.preview.operationKind)&&operationalSettings.current(ctx.projectId).settings.autonomy!=='supervised'){
           for(const item of humanIntents.pendingDomain(ctx).items){
            if(item.intentId!==intent.intentId&&item.decisionAllowed&&item.preview.operationKind===intent.preview.operationKind&&item.preview.targetId!==intent.preview.targetId)
             related.push(humanIntents.readForDecision(ctx,item.intentId));
           }
          }
          return json(res,200,{...intent,related,...((intent.preview.operationKind.startsWith('forge.')||intent.preview.operationKind==='academy.suite.prepare')?{privateReview:learningWorkbench.privateReview(ctx,intent)}:{})});}
        if(u.searchParams.has('missionId')&&u.searchParams.has('taskId'))return json(res,200,{intent:humanIntents.current(ctx,u.searchParams.get('missionId'),u.searchParams.get('taskId'))});
        const intent=humanIntents.read(ctx,u.searchParams.get('intentId'));
        return json(res,200,{...intent,...((intent.preview.operationKind.startsWith('diagnostics.')||intent.preview.operationKind.startsWith('settings.')||intent.preview.operationKind.startsWith('academy.')||intent.preview.operationKind.startsWith('forge.'))?{effect:learningWorkbench.effect(ctx,intent)}:intent.preview.operationKind.startsWith('foundation.')?{effect:foundationWorkbench.effect(ctx,intent)}:intent.preview.operationKind.startsWith('native.')?{effect:nativeExecution.effect(ctx,intent)}:intent.preview.operationKind.startsWith('mage.projection.')?{effect:agentProjections.effect(ctx,intent)}:['expedition.contribution','expedition.integration'].includes(intent.preview.operationKind)?{effect:expeditionContributions.effect(ctx,intent)}:intent.preview.operationKind.startsWith('expedition.')?{effect:expeditionControl.effect(ctx,intent)}:{})});
      }
      if(req.method==='POST')return json(res,201,humanIntents.request(ctx,await body(req)));
      return json(res,405,{error:'Method not allowed'});
    }
    if(u.pathname==='/api/v1/policy/task-authorizations'||u.pathname==='/api/v1/policy/task-authorizations/revoke'){
      if(demo||!conf||!actor.admin||sharedPeerExists(data,project))return json(res,403,{error:'Local creator authority required'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='POST'&&u.pathname.endsWith('/revoke')){
        const a=assertShape(await body(req),['approvalId','expectedRevision','reason']);
        const old=policyApprovals.read(ctx,a.approvalId);
        if(old.operationKind!=='delegation.reserve'||!old.missionId||!old.taskBinding)throw new CommandError('POLICY_DENIED','Only task approvals can be revoked on this route',403);
        return json(res,200,policyApprovals.revoke(ctx,a));
      }
      if(u.pathname.endsWith('/revoke'))return json(res,404,{error:'Not found'});
      const a=req.method==='POST'?assertShape(await body(req),['missionId','planVersion','planHash','taskId','reason','expectedCurrentApprovalId']):{missionId:u.searchParams.get('missionId'),taskId:u.searchParams.get('taskId')};
      const m=missions.read(ctx,a.missionId);
      if(!m.plan||!m.plan.tasks.some(t=>t.id===a.taskId)||['archived','validated'].includes(m.state))throw new CommandError('INVALID_TRANSITION','Current open mission task required',422);
      const binding={missionId:m.missionId,planVersion:m.planVersion,planHash:m.plan.hash,taskId:a.taskId};
      if(req.method==='GET')return json(res,200,policyApprovals.taskAuthority(ctx,binding));
      if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
      if(a.planVersion!==binding.planVersion||a.planHash!==binding.planHash)throw new CommandError('REVISION_CONFLICT','Current plan changed',409);
      return json(res,201,policyApprovals.grantTask(ctx,{...binding,reason:a.reason,expectedCurrentApprovalId:a.expectedCurrentApprovalId}));
    }
    if(u.pathname==='/api/v1/council'||u.pathname.startsWith('/api/v1/council/')){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(req.method==='GET'&&u.pathname==='/api/v1/council'){
        const missionId=u.searchParams.get('missionId');
        if(missionId)missions.read(ctx,missionId);
        return json(res,200,council.listRequests(ctx,{missionId,limit:Number(u.searchParams.get('limit')??100)}));
      }
      if(req.method==='POST'&&u.pathname==='/api/v1/council'){
        const a=await body(req);
        if(!a.requestId)throw new CommandError('INVALID_INPUT','Stable requestId required for recoverable submission',400);
        return json(res,201,council.openRequest(ctx,a));
      }
      const match=u.pathname.match(/^\/api\/v1\/council\/([a-zA-Z0-9._:-]{1,128})(?:\/(opinion|resolve|appeal|evidence))?$/);
      if(match){
        const [,requestId,action]=match;
        if(req.method==='GET'&&!action)return json(res,200,council.readRequest(ctx,requestId));
        if(req.method==='GET'&&action==='evidence'){
          const r=council.readRequest(ctx,requestId);
          return json(res,200,{requestId,revision:r.revision,refs:councilEvidence(ctx,r),acceptanceAuthorized:false});
        }
        if(req.method==='POST'&&action){
          const a=await body(req);
          if(Object.hasOwn(a,'requestId'))throw new CommandError('INVALID_INPUT','Use request ID from route',400);
          if(!Number.isSafeInteger(a.expectedRevision))throw new CommandError('INVALID_INPUT','Expected revision required',400);
          if(action==='opinion')return json(res,200,council.submitOpinion(ctx,{...a,requestId}));
          if(action==='resolve')return json(res,200,council.resolveRequest(ctx,{...a,requestId}));
          if(action==='appeal')return json(res,200,council.appealDecision(ctx,{...a,requestId}));
        }
      }
      return json(res,404,{error:'Council route not found'});
    }
    if(u.pathname==='/api/v1/temporary-mages'||u.pathname.startsWith('/api/v1/temporary-mages/')){
      if(demo||!conf||sharedPeerExists(data,project))return json(res,403,{error:'Registered local-authority real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(req.method==='GET'&&u.pathname==='/api/v1/temporary-mages'){
        const missionId=u.searchParams.get('missionId');if(!missionId)throw new CommandError('INVALID_INPUT','Mission ID required',400);
        missions.read(ctx,missionId);return json(res,200,{items:temporaryMages.list(ctx,{missionId}),executionAuthorized:false});
      }
      if(req.method==='POST'&&u.pathname==='/api/v1/temporary-mages')return json(res,201,temporaryMages.spawn(ctx,await body(req)));
      if(req.method==='POST'){
        const a=await body(req);
        if(u.pathname==='/api/v1/temporary-mages/experience')return json(res,201,temporaryMages.recordExperience(ctx,a));
        if(u.pathname==='/api/v1/temporary-mages/archive')return json(res,200,temporaryMages.archive(ctx,a));
        if(u.pathname==='/api/v1/temporary-mages/ascension/propose')return json(res,201,temporaryMages.proposeAscension(ctx,a));
        if(u.pathname==='/api/v1/temporary-mages/ascension/approve')return json(res,200,temporaryMages.approveAscension(ctx,a));
      }
      return json(res,404,{error:'Temporary mage route not found'});
    }
    if(u.pathname==='/api/v1/questions'||u.pathname.startsWith('/api/v1/questions/')){
      if(demo||!conf)return json(res,403,{error:{code:'SCOPE_DENIED',message:'Registered real project required',retryable:false},requestId:randomUUID()});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},key=req.headers['idempotency-key'];
      if(u.pathname==='/api/v1/questions'&&req.method==='POST')return json(res,201,missions.openQuestion(ctx,await body(req),key));
      if(u.pathname==='/api/v1/questions'&&req.method==='GET')return json(res,200,missions.questions(ctx,u.searchParams.get('missionId'),{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));
      const match=u.pathname.match(/^\/api\/v1\/questions\/([a-zA-Z0-9._:-]{1,128})\/(answers|ack)$/);
      if(match&&req.method==='POST'){
       const a=await body(req);return json(res,200,match[2]==='answers'?missions.answerQuestion(ctx,match[1],a,key):missions.acknowledgeQuestion(ctx,match[1],a,key));
      }
      return json(res,404,{error:{code:'NOT_FOUND',message:'Question route not found',retryable:false},requestId:randomUUID()});
    }
    if(u.pathname==='/api/v1/expedition'||u.pathname.startsWith('/api/v1/expedition/')){
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Registered local project required',403);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(req.method==='GET'&&u.pathname==='/api/v1/expedition/desk')return json(res,200,expeditionDesk(ctx,u.searchParams.get('missionId'),{missions,expedition,contributions:expeditionContributions,worktrees:managedWorktrees,portalCapabilities,db:store.db,brief:u.searchParams.get('brief')==='1'}));
      if(req.method==='GET'&&u.pathname==='/api/v1/expedition/integration')return json(res,200,expeditionContributions.integrationPreview(ctx,u.searchParams.get('missionId')));
      if(req.method==='GET'&&u.pathname==='/api/v1/expedition')return json(res,200,expedition.inspect(ctx,u.searchParams.get('missionId')));
      if(req.method==='POST'){
       if(closingForUpdate||maintenanceState(data).frozen)throw new CommandError('RECOVERY_REQUIRED','Maintenance active',503);
       const a=await body(req),{missionId,...input}=a;
       if(u.pathname==='/api/v1/expedition/roslyn')return json(res,200,managedWorktrees.inspectExpeditionRoslyn(ctx,{missionId,...input}));
       if(u.pathname==='/api/v1/expedition/compare')return json(res,200,chamber.compareExpedition(ctx,{missionId,...input}));
       if(u.pathname==='/api/v1/expedition/contribution')return json(res,201,expeditionContributions.stage(ctx,missionId,input));
       if(u.pathname==='/api/v1/expedition/advance')return json(res,201,expedition.reserve(ctx,missionId,input));
       if(u.pathname==='/api/v1/expedition/checkpoint')return json(res,200,expedition.checkpoint(ctx,missionId,input,req.headers['idempotency-key']));
       if(u.pathname==='/api/v1/expedition/release')return json(res,200,expedition.release(ctx,missionId,input));
       if(u.pathname==='/api/v1/expedition/escalate')return json(res,201,expedition.escalation(ctx,missionId,input));
      }
      return json(res,404,{error:'Unknown expedition operation'});
    }
    if(u.pathname==='/api/v1/missions'||u.pathname.startsWith('/api/v1/missions/')){
      if(demo||!conf)return json(res,403,{error:{code:'SCOPE_DENIED',message:'Registered real project required',retryable:false},requestId:randomUUID()});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},key=req.headers['idempotency-key'];
      if(u.pathname==='/api/v1/missions'&&req.method==='POST')return json(res,201,missions.create(ctx,await body(req),key));
      if(u.pathname==='/api/v1/missions'&&req.method==='GET')return json(res,200,missions.list(ctx,{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));
      const match=u.pathname.match(/^\/api\/v1\/missions\/([a-zA-Z0-9._:-]{1,128})(?:\/(plans|bindings|branches|transitions|resume|diagnose|criteria|manual-evidence|task-acceptance|validate|results|strategy|handoff|compensations))?$/);
      if(match){
       const [,mid,action]=match;
       if(req.method==='GET'){
        if(!action)return json(res,200,missions.read(ctx,mid));
        if(action==='resume'){const resumed=missions.resume(ctx,mid);return json(res,200,{...resumed,humanIntents:humanIntents.currentSummaries(ctx,resumed)});}
        if(action==='diagnose')return json(res,200,missions.diagnose(ctx,mid));
        if(action==='handoff')return json(res,200,missions.prepareHandoff(ctx,mid));
        if(action==='results')return json(res,200,{items:missions.results(ctx,mid)});
        if(action==='compensations')return json(res,200,{items:dagCoordination.listCompensations(ctx,mid,{missions})});
        if(action==='strategy')return json(res,200,missions.strategyHistory(ctx,mid,{cursor:Number(u.searchParams.get('cursor')??0),limit:Number(u.searchParams.get('limit')??50)}));
       }
       if(req.method==='POST'){
        const a=await body(req);
        if(action==='plans')return json(res,200,missions.revise(ctx,mid,a,key));
        if(action==='strategy')return json(res,201,missions.recordStrategy(ctx,mid,a,key));
        if(action==='handoff')return json(res,201,missions.recordHandoff(ctx,mid,a,key));
        if(action==='bindings')return json(res,200,missions.bind(ctx,mid,a,key));
        if(action==='branches')return json(res,201,missions.create(ctx,a,key,mid));
        if(action==='transitions')return json(res,200,missions.transition(ctx,mid,a,key));
        if(action==='criteria')return json(res,200,missions.checkCriterion(ctx,mid,a,key));
        if(action==='manual-evidence')return json(res,201,missions.recordManualEvidence(ctx,mid,a,key));
        if(action==='task-acceptance')return json(res,201,missions.acceptTask(ctx,mid,a,key));
        if(action==='validate')return json(res,200,missions.validate(ctx,mid,a,key));
        if(action==='compensations')return json(res,200,dagCoordination.releaseReservation(ctx,mid,a,{missions,delegations}));
       }
      }
      return json(res,404,{error:{code:'NOT_FOUND',message:'Mission route not found',retryable:false},requestId:randomUUID()});
    }
    if(u.pathname.startsWith('/api/v1/operations')){
      if(demo||!conf)return json(res,403,{error:{code:'SCOPE_DENIED',message:'Registered real project required',retryable:false},requestId:randomUUID()});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(u.pathname==='/api/v1/operations'&&req.method==='POST')return json(res,202,operations.submitOperation(ctx,await body(req),req.headers['idempotency-key']));
      if(u.pathname==='/api/v1/operations'&&req.method==='GET')return json(res,200,operations.listOperations(ctx,{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));
      const match=u.pathname.match(/^\/api\/v1\/operations\/([a-zA-Z0-9._:-]{1,128})(\/cancel|\/reconcile)?$/);
      if(match&&req.method==='GET'&&!match[2])return json(res,200,operations.getOperation(ctx,match[1]));
      if(match&&req.method==='POST'&&match[2]==='/cancel'){const a=assertShape(await body(req),['expectedRevision']);return json(res,200,operations.cancelOperation(ctx,match[1],a.expectedRevision))}
      if(match&&req.method==='POST'&&match[2]==='/reconcile'){const a=assertShape(await body(req),['expectedRevision','reason']);return json(res,200,operations.reconcileReadOnly(ctx,match[1],a.expectedRevision,a.reason))}
      return json(res,404,{error:{code:'NOT_FOUND',message:'Operation route not found',retryable:false},requestId:randomUUID()});
    }

    if (req.method === 'POST' && u.pathname === '/api/decision') {
      if (demo || !actor.admin) return json(res, 403, { error: 'User decision required' });
      const x = await body(req);
      const s = store.replay(project);
      const allowed = ['question.answered', 'question.deferred', 'question.closed', 'question.dismissed', 'candidate.reviewed', 'candidate.approved', 'candidate.rejected', 'candidate.activated', 'candidate.retired', 'candidate.deferred', 'candidate.consolidated', 'decree.changed'];
      if (!allowed.includes(x.eventType)) throw Error('Unknown decision');
      let q;
      if (x.eventType.startsWith('question.')) {
        q = s.questions.find(q => q.questionId === x.payload?.questionId);
        if (!q) throw Error('Unknown question');
      }
      if(x.eventType.startsWith('candidate.')){
        const cand=s.candidates.find(c=>c.candidateId===x.payload?.candidateId);
        if((cand?.successorOf||cand?.curatedSuccessor)&&(x.payload.expectedCandidateRevision!==cand.revision||x.payload.version!==cand.version||x.payload.packageHash!==cand.packageHash))throw new CommandError('REVISION_CONFLICT','Atualize a candidata e confirme a versão e hash exatos.',409);
      }
      if(x.eventType==='candidate.activated'&&conf){
        const cand=s.candidates.find(c=>c.candidateId===x.payload?.candidateId);
        if(cand?.curatedSuccessor||cand?.promotionGate?.snapshotHash)academyActivation.requireInstalled({projectId:project,kind:'local_user',principalId:'local-user'},x.payload);
      }
      if (x.eventType === 'candidate.approved' && conf && x.payload?.candidateId) {
        const cand = s.candidates.find(c => c.candidateId === x.payload.candidateId);
        let staged = null;
        try { staged = getCandidateDiff(data, project, conf.root, x.payload.candidateId, x.payload.version ?? cand?.version); }
        catch { /* No staged package on disk */ }
        if (staged) {
          if (!staged.integrityOk) {
            return json(res, 409, { error: 'Integridade do pacote em staging falhou; prepare novamente o candidato antes de aprovar.' });
          }
          if (!x.payload.packageHash) {
            x.payload.packageHash = staged.computedHash;
          }
          if (cand?.packageHash && staged.computedHash !== cand.packageHash) {
            return json(res, 409, { error: `O hash do pacote em staging (${staged.computedHash.slice(0, 16)}…) difere do hash proposto (${cand.packageHash.slice(0, 16)}…). Rejeite e reapresente o candidato com o pacote atual.` });
          }
        }
      }
      return json(res, 200, publish({
        eventId: x.eventId ?? randomUUID(),
        projectId: project,
        eventType: x.eventType,
        source: 'user',
        sessionId: q?.sessionId,
        runId: q?.runId,
        taskId: q?.taskId,
        agentDefinitionId: 'local-user',
        payload: x.payload,
        evidenceRefs: x.evidenceRefs ?? []
      }));
    }

    if (req.method === 'POST' && u.pathname === '/api/help/resolve') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Council resolution requires local user token' });
      const a = await body(req);
      const s = store.replay(project);
      const hr = (s.helpRequests ?? []).find(x => x.helpId === a.helpId);
      if (!hr) throw Error('Unknown help request');
      return json(res, 200, publish({
        eventId: randomUUID(),
        projectId: project,
        eventType: 'help.resolved',
        source: 'user',
        sessionId: hr.sessionId,
        runId: hr.runId,
        taskId: hr.taskId,
        agentDefinitionId: 'local-user',
        payload: { helpId: a.helpId, decision: a.decision, reason: a.reason, author: 'local-user' },
        evidenceRefs: a.evidenceRefs ?? []
      }));
    }

    if (req.method === 'GET' && u.pathname === '/api/catalog') return json(res, 200, canonicalCatalog(conf?.root,project));

    if (req.method === 'GET' && u.pathname === '/api/diagnostics') {
      const s = store.replay(project);
      const qs = demo ? { pending: 0, retrying: 0, failed: 0, totalBytes: 0 } : queueStats(join(data, 'queue'));
      return json(res, 200, {
        service: true,
        demo,
        project,
        registered: !!conf,
        correlation: s.correlation,
        lastEvent: s.lastEvent,
        queueFailed: qs.failed,
        queue: qs,
        hostAcceptance: 'manual evidence required'
      });
    }

    if (req.method === 'POST' && u.pathname === '/api/academy/prepare') {
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const cat = canonicalCatalog(conf.root,project);
      return json(res, 200, prepareCandidate(data, project, conf.root, a, cat));
    }

    if (req.method === 'GET' && u.pathname === '/api/academy/diff') {
      if (!conf) throw Error('Project not registered');
      const cid = id(u.searchParams.get('candidateId'), 'candidateId');
      const ver = u.searchParams.has('version') ? Number(u.searchParams.get('version')) : undefined;
      return json(res, 200, getCandidateDiff(data, project, conf.root, cid, ver));
    }

    if (req.method === 'GET' && u.pathname === '/api/academy/journal') {
      return json(res, 200, listAcademyJournal(data, project));
    }

    if (req.method === 'POST' && u.pathname === '/api/academy/install') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Transactional install requires local user token' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      return json(res,200,installAcademy(project,a));
    }

    if (req.method === 'POST' && u.pathname === '/api/academy/rollback') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Rollback requires local user token' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      try{return json(res,200,rollbackAcademy(project,a));}catch(err){if(err?.code==='ROLLBACK_CONFLICT')return json(res,409,{error:err.message,code:err.code,conflicts:err.conflicts});throw err;}
    }

    if(req.method==='GET'&&u.pathname==='/api/v1/orchestration'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const mid=u.searchParams.get('missionId');
      return json(res,200,missions.previewPlanning(ctx,mid));
    }
    if (req.method === 'GET' && u.pathname === '/api/delegations') {
      return json(res, 200, delegations.listDelegations(project, { state: u.searchParams.get('state') ?? undefined, missionId: u.searchParams.get('missionId') ?? undefined }));
    }
    if (req.method === 'POST' && u.pathname === '/api/delegations/suggest') {
      const a = await body(req);
      return json(res, 200, suggestSpecialist(canonicalCatalog(conf?.root,project), a));
    }
    if (req.method === 'POST' && u.pathname === '/api/delegations/reserve') {
      if (demo) return json(res, 403, { error: 'Demo cannot reserve real workspace leases' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      // Risk is derived from the actual cooperative WRITE scope, not the
      // caller's risk label or claimed reviewer. Durable writes still have
      // the existing stronger independent-review gate below.
      const writePaths=a.writeScope??a.paths??[];
      if(!Array.isArray(writePaths)||writePaths.length>100||writePaths.some(p=>typeof p!=='string'))throw new CommandError('INVALID_INPUT','Invalid delegation write scope',400);
      let planBinding={},taskAuthority=null;
      const durable=a.missionId?store.db.prepare('SELECT project_id FROM missions WHERE mission_id=?').get(a.missionId):null;
      if(durable){
        if(durable.project_id!==project)throw new CommandError('SCOPE_DENIED','Mission belongs to another project',403);
        const resume=missions.resume(ctx,a.missionId);
        guardMissionLease(resume,a,planStrategy(resume,missions.results(ctx,a.missionId),resume.leaseReconciliation));
        planBinding={missionId:resume.mission.missionId,planVersion:resume.mission.planVersion,targetHash:resume.mission.plan.hash};
        taskAuthority=policyApprovals.guardTaskAuthority(ctx,{missionId:planBinding.missionId,planVersion:planBinding.planVersion,planHash:planBinding.targetHash,taskId:a.taskId});
      }
      const policyReceipt={...requireCoreAction(ctx,{operationKind:'delegation.reserve',targetPaths:writePaths,...planBinding}),taskAuthority};
      const isTemporary=typeof a.specialistId==='string'&&(a.specialistId.startsWith('temp-')||Boolean(store.db.prepare('SELECT 1 FROM temporary_mages WHERE project_id=? AND temporary_id=?').get(project,a.specialistId)));
      if(isTemporary&&!durable)throw new CommandError('POLICY_DENIED','Temporary definitions require a durable mission',403);
      const beforePersist=record=>{
        if(isTemporary)return temporaryMages.bindReservation(ctx,record);
        return undefined;
      };
      return json(res, 200, delegations.reserveTask(conf.root, { ...a, projectId: project, risk:['R3','R4'].includes(policyReceipt.computedRisk)?'high':a.risk },{policyReceipt,beforePersist}));
    }
    if(req.method==='POST'&&u.pathname==='/api/v1/delegation-handoff'){
      if(demo||!conf||sharedPeerExists(data,project))return json(res,403,{error:'Registered local-authority real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const a=assertShape(await body(req),['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']);
      const mid=id(a.missionId,'missionId'),did=id(a.delegationId,'delegationId'),session=id(a.sessionId,'sessionId'),run=id(a.runId,'runId');
      const resume=missions.resume(ctx,mid),m=resume.mission;
      if(m.state!=='executing'||!m.plan||resume.baselineChanged||m.revision!==a.expectedMissionRevision||m.plan.hash!==a.expectedPlanHash)throw new CommandError('REVISION_CONFLICT','Live executing mission and exact plan required',409);
      const row=store.db.prepare('SELECT * FROM delegations WHERE project_id=? AND mission_id=? AND delegation_id=?').get(project,mid,did);
      if(!row)throw new CommandError('NOT_FOUND','Mission reservation not found',404);
      const d=JSON.parse(row.body);
      if(d.projectId!==project||d.missionId!==mid||d.delegationId!==did||d.taskId!==row.task_id||d.specialistId!==row.specialist_id||d.state!==row.state||d.planVersion!==row.plan_version)throw new CommandError('INTEGRITY_FAILED','Reservation binding changed',422);
      if(d.planVersion!==m.planVersion||d.leaseId!==a.leaseId||d.fencingEpoch!==a.fencingEpoch||d.revision!==a.expectedRevision||!['reserved','running_declared','waiting'].includes(d.state)||!Number.isFinite(d.leaseExpiresAt)||d.leaseExpiresAt<=Date.now())throw new CommandError('REVISION_CONFLICT','Current live reservation required',409);
      const task=m.plan.tasks.find(t=>t.id===d.taskId);
      const managed=d.managedBinding?.kind==='expedition_task_contract'?expedition.guardManaged(ctx,mid,did):null;
      if(!task||resume.acceptedTaskIds.includes(d.taskId)||task.dependsOn.some(x=>!resume.acceptedTaskIds.includes(x))||resume.blockingTaskIds.includes(d.taskId)||!Array.isArray(d.writeScope)||(d.writeScope.length!==0&&!managed))throw new CommandError('POLICY_DENIED','Task blocked or write execution not authorized',403);
      if(!store.db.prepare("SELECT 1 FROM session_bindings WHERE project_id=? AND mission_id=? AND session_id=? AND state='active' AND is_primary=1").get(project,mid,session)||!store.db.prepare('SELECT 1 FROM mission_run_links WHERE project_id=? AND mission_id=? AND session_id=? AND run_id=?').get(project,mid,session,run)||(d.parentRunId&&d.parentRunId!==run))throw new CommandError('SCOPE_DENIED','Explicit current mission/session/run binding required',403);
      if(d.policyReceipt?.policyDigest!==corePolicyDigest||d.policyReceipt?.policyVersion!==corePolicyVersion||d.policyReceipt?.missionId!==mid||d.policyReceipt?.planVersion!==m.planVersion||d.policyReceipt?.targetHash!==m.plan.hash)throw new CommandError('POLICY_DENIED','Reservation has no current plan-bound policy receipt; release and reserve again',403);
      requireCoreAction(ctx,{operationKind:'delegation.reserve',targetPaths:managed?[]:d.writeScope,missionId:mid,planVersion:m.planVersion,targetHash:m.plan.hash});
      policyApprovals.guardTaskAuthority(ctx,{missionId:mid,planVersion:m.planVersion,planHash:m.plan.hash,taskId:d.taskId},d.policyReceipt.taskAuthority??{});
      const isTemporary=Boolean(d.temporaryMage)||d.specialistId.startsWith('temp-');
      let artifactKind,definitionHash;
      if(isTemporary){temporaryMages.guardLiveReservation(ctx,d);artifactKind='agent_definition';definitionHash=digest(d.temporaryMage);}
      else{
        const entry=canonicalCatalog(conf.root,project).agents.find(x=>x.id===d.specialistId&&(x.state??'active')==='active');
        if(!entry)throw new CommandError('NOT_FOUND','Active canonical specialist required',404);
        artifactKind=classifyArtifactKind(entry);definitionHash=digest({id:entry.id,version:entry.version,hash:entry.hash??null,artifactKind});
      }
      if(artifactKind==='service_checker')throw new CommandError('POLICY_DENIED','Use the checker service rather than a mage handoff',403);
      if(managed?.work.mode==='direct')return json(res,200,{accepted:true,executionMode:'primary_agent_role',hostDispatched:false,executionAuthorized:false,writeAuthorized:false,instructions:'The current primary Archmage coordinates this task. Do not launch a second Archmage.'});
      const targetKind=artifactKind==='skill_only'?'skill_reference':artifactKind==='universal_protocol'?'single_execution':'custom_agent';
      const binding={projectId:project,missionId:mid,planVersion:m.planVersion,planHash:m.plan.hash,delegationId:did,leaseId:d.leaseId,fencingEpoch:d.fencingEpoch,sessionId:session,runId:run,taskId:d.taskId,specialistId:d.specialistId,definitionHash};
      const dispatchId='dsp-'+digest({project,delegationId:did,leaseId:d.leaseId}).slice(0,40);
      const dispatch=antigravityAdapter.dispatch({projectId:project,dispatchId,missionId:mid,runId:run,taskId:d.taskId,specialistId:d.specialistId,targetKind,promptDigest:digest(binding),allowCooperativeFallback:true});
      // A cooperative handoff binds observations to a prepared task context,
      // never to a running native instance. No inference from hooks.
      const observationBinding=dispatch.accepted?antigravityAdapter.bindSessionRun({projectId:project,sessionId:session,missionId:mid,runId:run,taskId:d.taskId}):null;
      let nativeRequest=null;
      if(artifactKind==='agent_definition')try{const prepared=nativeExecution.prepare(ctx,did);nativeRequest={operationKind:'native.run',targetId:did,targetRevision:d.revision,previewHash:digest(prepared.binding),requiresLocalConfirmation:true,executionMode:'isolated_readonly_cli'};}catch{/* cooperative fallback remains available */}
      return json(res,200,{...dispatch,binding,observationBinding,nativeRequest,artifactKind,hostDispatched:false,hostAcknowledged:false,executionAuthorized:false,writeAuthorized:false,instructions:'Use the current mission and reserved read scope for cooperative guidance. No agent has been launched; do not declare execution or acceptance from this receipt.'});
    }
    // Re-check live policy, task blockers and baseline on every continuation,
    // not merely when a cooperative reservation is first created.
    function guardCurrentDelegation(ctx,d){
      const durable=store.db.prepare('SELECT project_id FROM missions WHERE mission_id=?').get(d.missionId);
      if(durable){
        if(durable.project_id!==ctx.projectId)throw new CommandError('SCOPE_DENIED','Mission belongs to another project',403);
        const resume=missions.resume(ctx,d.missionId),m=resume.mission;
        if(m.state!=='executing'||m.planVersion!==d.planVersion||!m.plan)throw new CommandError('REVISION_CONFLICT','Current executing plan required',409);
        if(resume.baselineChanged)throw new CommandError('STALE_BASELINE','Workspace changed; release or reconcile lease before replanning',409);
        const task=m.plan.tasks.find(t=>t.id===d.taskId);
        if(!task||resume.acceptedTaskIds.includes(d.taskId)||task.dependsOn.some(x=>!resume.acceptedTaskIds.includes(x))||resume.blockingTaskIds.includes(d.taskId))throw new CommandError('POLICY_DENIED','Task or predecessor acceptance blocks continuation',403);
        const receipt=d.policyReceipt;
        if(receipt?.policyDigest!==corePolicyDigest||receipt?.policyVersion!==corePolicyVersion||receipt?.missionId!==m.missionId||receipt?.planVersion!==m.planVersion||receipt?.targetHash!==m.plan.hash)throw new CommandError('POLICY_DENIED','Current plan-bound policy receipt required',403);
        if(d.managedBinding?.kind==='expedition_task_contract')expedition.guardManaged(ctx,m.missionId,d.delegationId);
        requireCoreAction(ctx,{operationKind:'delegation.reserve',targetPaths:d.managedBinding?.kind==='expedition_task_contract'?[]:d.writeScope,missionId:m.missionId,planVersion:m.planVersion,targetHash:m.plan.hash});
        policyApprovals.guardTaskAuthority(ctx,{missionId:m.missionId,planVersion:m.planVersion,planHash:m.plan.hash,taskId:d.taskId},receipt.taskAuthority??{});
      }
      if(d.temporaryMage||d.specialistId.startsWith('temp-'))temporaryMages.guardLiveReservation(ctx,d);
    }
    if (req.method === 'POST' && u.pathname === '/api/delegations/renew') {
      const a = await body(req);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const guardLive=d=>guardCurrentDelegation(ctx,d);
      return json(res, 200, delegations.renewLease(project, a.delegationId, a.leaseId, { fencingEpoch: a.fencingEpoch, expectedRevision: a.expectedRevision, guardLive }));
    }
    if (req.method === 'POST' && u.pathname === '/api/delegations/release') {
      const a = await body(req);
      return json(res, 200, delegations.releaseTask(project, a.delegationId, a.leaseId, { state: a.state, reason: a.reason, fencingEpoch: a.fencingEpoch, expectedRevision: a.expectedRevision }));
    }
    if (req.method === 'POST' && u.pathname === '/api/delegations/result') {
      const a = await body(req);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const guardLive=d=>guardCurrentDelegation(ctx,d);
      return json(res, 200, delegations.recordTaskResult(project, a.delegationId, a,{guardLive}));
    }

    if (req.method === 'GET' && u.pathname === '/api/knowledge') {
      return json(res, 200, conf ? { results: knowledgeIndex.search(project, conf.root, u.searchParams.get('q') ?? '', 12), dossiers: stale(conf.root).dossiers } : { results: [], dossiers: [] });
    }
    if (req.method === 'POST' && u.pathname === '/api/knowledge/search') {
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      return json(res, 200, knowledgeIndex.search(project, conf.root, a.query, a.limit, { types: a.types, paths: a.paths, system: a.system, status: a.status, scope: a.scope, includeRetired: a.includeRetired === true }));
    }
    if (req.method === 'GET' && u.pathname === '/api/knowledge/read') {
      if (!conf) throw Error('Project not registered');
      const doc = knowledgeIndex.read(project, conf.root, u.searchParams.get('id'), u.searchParams.get('version'), { section: u.searchParams.get('section') ?? undefined, maxBytes: u.searchParams.get('maxBytes') ? Number(u.searchParams.get('maxBytes')) : undefined });
      metrics.recordContextBytes(project, 'knowledge_read', doc.bytesReturned ?? 0, null, `knowledge:${doc.id}:${doc.section ?? 'full'}`);
      return json(res, 200, doc);
    }
    if (req.method === 'POST' && u.pathname === '/api/knowledge/context') {
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const ctx = knowledgeIndex.getSystemContext(project, conf.root, a);
      metrics.recordContextBytes(project, 'system_context', ctx.bytesUsed ?? 0, null, `sysctx:${a.system ?? ''}:${(a.paths ?? []).join(',')}`);
      return json(res, 200, ctx);
    }
    if (req.method === 'POST' && u.pathname === '/api/knowledge/reindex') {
      if (!conf) throw Error('Project not registered');
      return json(res, 200, knowledgeIndex.refresh(project, conf.root, true));
    }
    // Legacy Companion facade: move project writes behind the same auth/maintenance gate.
    // These remain declared reviews, not technical acceptance receipts.
    if(req.method==='POST'&&u.pathname==='/api/incidents/report'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const a=assertShape(await body(req),['sessionId','runId','taskId','agentDefinitionId','incident'],['incident']);
      if(!a.incident||typeof a.incident!=='object'||Array.isArray(a.incident))throw Error('Invalid incident');
      for(const k of ['sessionId','runId','taskId','agentDefinitionId'])if(a[k]!=null)id(a[k],k);
      const record=incident(conf.root,a.incident);
      publish({eventType:'incident.reported',source:'agent',projectId:project,sessionId:a.sessionId,runId:a.runId,taskId:a.taskId,agentDefinitionId:a.agentDefinitionId,payload:record});
      return json(res,200,record);
    }
    if(req.method==='POST'&&u.pathname==='/api/dossiers/review'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const a=assertShape(await body(req),['sessionId','runId','taskId','agentDefinitionId','id','evidenceRefs'],['agentDefinitionId','id','evidenceRefs']);
      for(const k of ['sessionId','runId','taskId','agentDefinitionId','id'])if(a[k]!=null)id(a[k],k);
      const record=recordDossierReview(conf.root,a.id,a.evidenceRefs,a.agentDefinitionId);
      publish({eventType:'dossier.reviewed',source:'agent',projectId:project,sessionId:a.sessionId,runId:a.runId,taskId:a.taskId,agentDefinitionId:a.agentDefinitionId,payload:record,evidenceRefs:a.evidenceRefs});
      return json(res,200,record);
    }

    if (req.method === 'GET' && u.pathname === '/api/incidents/search') {
      if (!conf) throw Error('Project not registered');
      return json(res, 200, searchIncidents(conf.root, u.searchParams.get('q') ?? '', { status: u.searchParams.get('status') ?? undefined, dossier: u.searchParams.get('dossier') ?? undefined }));
    }

    if (req.method === 'GET' && u.pathname === '/api/checkers') return json(res, 200, { checkers: listCheckers() });
    if (req.method === 'POST' && u.pathname === '/api/checkers/suggest') {
      const a = await body(req);
      const paths = Array.isArray(a.paths) ? a.paths.filter(p => typeof p === 'string') : [];
      if (a.detailed === false) return json(res, 200, suggestedCheckers(paths));
      return json(res, 200, suggestCheckersWithReasons(paths, { risk: a.risk, closing: a.closing === true, projectRoot: conf?.root ?? null }));
    }
    if (req.method === 'POST' && u.pathname === '/api/checkers/run') {
      if (demo) return json(res, 403, { error: 'Demo cannot run real project checkers' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const def = getChecker(a.id);
      const scope = Array.isArray(a.scope) ? a.scope : [];
      const fpScope = scope.length ? scope : def.allowedRoots;
      const preFingerprint = fingerprintAssociatedPaths(conf.root, fpScope);

      // Unity Editor execution path and authorization come ONLY from persisted project config (never MCP client payload)
      const authorizedByUserConfig = Boolean(actor.admin && conf.unityPath && conf.allowUnityBatchmode === true);
      const result = await runChecker(conf.root, a.id, {
        projectId: project,
        scope,
        timeoutMs: a.timeoutMs,
        unityPath: conf.unityPath ?? null,
        authorizedByUserConfig,
        allowEditorSideEffects: conf.allowUnityBatchmode === true,
        batchMethod: a.batchMethod,
        testFilter: a.testFilter,
        testMode: a.testMode
      });
      const postFingerprint = fingerprintAssociatedPaths(conf.root, fpScope);

      publish({
        eventId: randomUUID(),
        projectId: project,
        eventType: 'checker.completed',
        sessionId: a.sessionId ?? 'checker',
        runId: a.runId ?? result.executionId,
        taskId: a.taskId,
        agentDefinitionId: a.agentDefinitionId ?? 'guild.guardian',
        source: 'checker',
        payload: result,
        evidenceRefs: result.evidenceRefs
      });

      let checkpointValidated = false;
      let validationReason = null;
      if (a.bindCheckpoint) {
        const bc = a.bindCheckpoint;
        if (result.status !== 'passed') {
          validationReason = 'Checker status is ' + result.status;
        } else if (preFingerprint !== postFingerprint || postFingerprint !== result.fingerprint) {
          validationReason = 'Workspace fingerprint changed during checker execution';
        } else if (bc.expectedFingerprint && bc.expectedFingerprint !== result.fingerprint) {
          validationReason = 'Workspace fingerprint changed since plan/check baseline';
        } else if (bc.expectedCheckerId && bc.expectedCheckerId !== result.checkerId) {
          validationReason = `Checkpoint contract requires checker ${bc.expectedCheckerId}, got ${result.checkerId}`;
        } else if (bc.expectedCheckerVersion !== undefined && bc.expectedCheckerVersion !== result.checkerVersion) {
          validationReason = `Checkpoint contract requires checker v${bc.expectedCheckerVersion}, got v${result.checkerVersion}`;
        } else if (Array.isArray(bc.expectedScope) && bc.expectedScope.length && !bc.expectedScope.every(reqPath => result.scope.includes(reqPath))) {
          validationReason = 'Checker scope does not satisfy checkpoint contract scope';
        } else {
          const snap = store.replay(project);
          const run = snap.runs.find(r => r.sessionId === bc.sessionId && r.id === bc.runId);
          const task = run?.plan?.tasks.find(t => t.id === bc.taskId);
          if (!run?.plan || run.plan.version !== bc.planVersion || !task?.milestones.some(m => m.id === bc.milestoneId)) {
            validationReason = 'Checkpoint target does not match current plan';
          } else {
            publish({
              eventId: randomUUID(),
              projectId: project,
              eventType: 'checkpoint.reported',
              sessionId: bc.sessionId,
              runId: bc.runId,
              taskId: bc.taskId,
              agentDefinitionId: a.agentDefinitionId ?? 'guild.guardian',
              source: 'checker',
              payload: {
                planVersion: bc.planVersion,
                milestoneId: bc.milestoneId,
                status: 'completed',
                checkerExecutionId: result.executionId,
                checkerId: result.checkerId,
                checkerVersion: result.checkerVersion,
                fingerprint: result.fingerprint
              },
              evidenceRefs: result.evidenceRefs
            });
            checkpointValidated = true;
          }
        }
      }
      return json(res, 200, { ...result, checkpointValidated, validationReason });
    }

    if(u.pathname==='/api/v1/tool-forge'||u.pathname.startsWith('/api/v1/tool-forge/')){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(u.pathname==='/api/v1/tool-forge/search'&&req.method==='GET')return json(res,200,arsenal.search(ctx,{query:u.searchParams.get('query'),limit:Number(u.searchParams.get('limit')??20)}));
      if(u.pathname==='/api/v1/tool-forge/arsenal-status'&&req.method==='GET')return json(res,200,arsenal.status(ctx,{toolId:u.searchParams.get('toolId'),version:Number(u.searchParams.get('version'))}));
      if(u.pathname==='/api/v1/tool-forge/arsenal-preview'&&req.method==='POST')return json(res,200,arsenal.preview(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/arsenal-promote'&&req.method==='POST'){if(forgeTrials.hasUnsettled()||forgeMissionUse.hasUnsettled())throw new CommandError('RECOVERY_REQUIRED','Unsettled sandbox operation',409);return json(res,200,await arsenal.promote(ctx,await body(req)));}
      if(u.pathname==='/api/v1/tool-forge'&&req.method==='GET')return json(res,200,toolForge.list(ctx));
      if(u.pathname==='/api/v1/tool-forge'&&req.method==='POST')return json(res,201,toolForge.stage(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/version'&&req.method==='GET')return json(res,200,toolForge.read(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version'))));
      if(u.pathname==='/api/v1/tool-forge/disposition'&&req.method==='POST')return json(res,200,toolForge.setDisposition(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/history'&&req.method==='GET')return json(res,200,toolForge.history(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version'))));
      if(u.pathname==='/api/v1/tool-forge/reserved-suite'&&req.method==='POST')return json(res,201,forgeTrials.prepare(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/trial'&&req.method==='POST'){const input=await body(req);if(forgeMissionUse.hasUnsettled()||arsenal.hasUnsettled())return json(res,409,{error:'Sandbox execution active or uncertain'});return json(res,201,await forgeTrials.run(ctx,input));}
      if(u.pathname==='/api/v1/tool-forge/uses'&&req.method==='GET')return json(res,200,forgeMissionUse.list(ctx));
      if(u.pathname==='/api/v1/tool-forge/use'&&req.method==='POST')return json(res,201,forgeMissionUse.propose(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/use'&&req.method==='GET')return json(res,200,forgeMissionUse.read(ctx,u.searchParams.get('useId')));
      if(u.pathname==='/api/v1/tool-forge/use/review'&&req.method==='POST')return json(res,200,forgeMissionUse.review(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/use/execute'&&req.method==='POST'){const input=await body(req);if(arsenal.hasUnsettled())throw new CommandError('RECOVERY_REQUIRED','Unsettled Arsenal probe',409);return json(res,200,await forgeMissionUse.execute(ctx,input));}
      if(u.pathname==='/api/v1/tool-forge/arsenal-review'&&req.method==='POST')return json(res,200,forgeMissionUse.recommendArsenalPromotion(ctx,await body(req)));
      if(u.pathname==='/api/v1/tool-forge/reuse'&&req.method==='GET')return json(res,200,forgeMissionUse.reuse(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version')),u.searchParams.get('packageHash')));
      if(u.pathname==='/api/v1/tool-forge/trial'&&req.method==='GET')return json(res,200,forgeTrials.read(ctx,u.searchParams.get('trialId')));
      if(u.pathname==='/api/v1/tool-forge/trials'&&req.method==='GET')return json(res,200,forgeTrials.list(ctx));
      if(u.pathname==='/api/v1/tool-forge/source'&&req.method==='GET')return json(res,200,toolForge.source(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version')),u.searchParams.get('path')));
      return json(res,404,{error:'Tool Forge route not found; execution unavailable'});
    }
    if(u.pathname==='/api/v1/core-improvements'||u.pathname.startsWith('/api/v1/core-improvements/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Core improvement review requires local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/core-improvements')return json(res,200,coreImprovements.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/core-improvements')return json(res,201,coreImprovements.propose(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/core-improvements/review')return json(res,200,coreImprovements.review(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/core-improvements/read')return json(res,200,coreImprovements.read(ctx,u.searchParams.get('proposalId')));
      return json(res,404,{error:'Core mutation unavailable'});
    }
    if(u.pathname==='/api/v1/research'||u.pathname.startsWith('/api/v1/research/')){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(u.pathname==='/api/v1/research'&&req.method==='GET')return json(res,200,scriptorium.list(ctx));
      if(u.pathname==='/api/v1/research'&&req.method==='POST')return json(res,201,scriptorium.enqueue(ctx,await body(req)));
      if(u.pathname==='/api/v1/research/budget'&&req.method==='POST')return json(res,200,scriptorium.configure(ctx,await body(req)));
      if(u.pathname==='/api/v1/research/transition'&&req.method==='POST')return json(res,200,scriptorium.transition(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname.startsWith('/api/v1/research/'))return json(res,200,scriptorium.read(ctx,u.pathname.slice('/api/v1/research/'.length)));
      return json(res,404,{error:'Research route not found'});
    }
    if(u.pathname==='/api/v1/codex'||u.pathname.startsWith('/api/v1/codex/')){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(u.pathname==='/api/v1/codex'&&req.method==='GET')return json(res,200,codex.list(ctx,{includeDisabled:u.searchParams.get('includeDisabled')==='true'}));
      if(u.pathname==='/api/v1/codex'&&req.method==='POST')return json(res,200,codex.put(ctx,await body(req)));
      if(u.pathname==='/api/v1/codex/remove'&&req.method==='POST')return json(res,200,codex.remove(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname.startsWith('/api/v1/codex/history/'))return json(res,200,codex.history(ctx,u.pathname.slice('/api/v1/codex/history/'.length)));
      return json(res,404,{error:'Codex route not found'});
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/pilot/evidence'){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Pilot evidence export requires local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      const a=u.searchParams.get('missionOne'),b=u.searchParams.get('missionTwo');
      if(Boolean(a)!==Boolean(b)||a&&a===b)throw new CommandError('INVALID_INPUT','Select two distinct missions or omit both',400);
      const missionRecords=a?[a,b].map(mid=>({mission:missions.read(ctx,mid),results:missions.results(ctx,mid)})):[];
      const status=getFoundationStatus(store.db,project);
      const quality=status.session?evaluateFoundationQuality(conf.root,status.session):null;
      const preview=status.session?buildFoundationPreview(conf.root,status.session):null;
      const curation=[];let curationTruncated=false,uses=[],usesTruncated=false;
      if(a){
        const page=learningCuration.list(ctx,{limit:100});curationTruncated=page.nextOffset!==null;
        for(const c of page.items.filter(c=>[a,b].includes(c.source?.missionId)).slice(0,100)){
          let trace=null;try{trace=learningCuration.trace(ctx,c.proposalId)}catch{}
          curation.push({...c,trace});
        }
        const all=forgeMissionUse.list(ctx).items;usesTruncated=all.length>=200;uses=all.filter(u=>[a,b].includes(u.missionId));
      }
      return json(res,200,buildPilotEvidence({projectId:project,sourceCommit:conf.sourceCommit,coreVersion:currentVersion,schemaVersion:store.schemaVersion(),status,quality,preview,guidance:foundationGuidance.get(project),missionRecords,curation,curationTruncated,uses,usesTruncated}));
    }
    if(req.method==='POST'&&['/api/v1/academy/successor/preview','/api/v1/academy/successor/prepare'].includes(u.pathname)){
      if(demo||!conf||!actor.admin)throw new CommandError('POLICY_DENIED','Registered creator authority required',403);
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'},input=await body(req);
      if(u.pathname.endsWith('/preview'))return json(res,200,academySuccessors.preview(ctx,input));
      return json(res,200,prepareSuccessor(project,input));
    }
    if(u.pathname==='/api/v1/learning/curation'||u.pathname.startsWith('/api/v1/learning/curation/')){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation')return json(res,200,learningCuration.list(ctx,{limit:Number(u.searchParams.get('limit')??50),offset:Number(u.searchParams.get('offset')??0),missionId:u.searchParams.get('missionId')||undefined,targetKind:u.searchParams.get('targetKind')||undefined,state:u.searchParams.get('state')||undefined}));
      if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation/trace')return json(res,200,learningCuration.trace(ctx,u.searchParams.get('proposalId')));
      if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation/read')return json(res,200,learningCuration.read(ctx,u.searchParams.get('proposalId')));
      if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation')return json(res,201,learningCuration.capture(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/review')return json(res,200,learningCuration.review(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/link-tool')return json(res,200,learningCuration.linkTool(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/link')return json(res,200,learningCuration.linkCandidate(ctx,await body(req)));
      return json(res,404,{error:'Curation route not found'});
    }
    if(req.method==='POST'&&u.pathname==='/api/v1/learning/continuous-signals/propose'){
      if(demo||!conf||!actor.admin)return json(res,403,{error:{code:'POLICY_DENIED',message:'Preparing a recurrence-based evolution requires the local creator and a registered real project',retryable:false},requestId:randomUUID()});
      const input=await body(req);
      const result=continuousImprovement.proposeRecurrenceEvolution({projectId:project,kind:'local_user',principalId:'local-user'},input);
      return json(res,result.replayed?200:201,result);
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/learning/continuous-signals'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      return json(res,200,continuousImprovement.collectSignals(ctx));
    }
    if(req.method==='GET'&&['/api/v1/learning','/api/v1/learning/recurrence','/api/v1/learning/classify'].includes(u.pathname)){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const opts={missionId:u.searchParams.get('missionId')??undefined,limit:Number(u.searchParams.get('limit')??50),cursor:Number(u.searchParams.get('cursor')??0)};
      return json(res,200,u.pathname.endsWith('/recurrence')?learning.recurrence(ctx):u.pathname.endsWith('/classify')?learning.classify(ctx,opts):learning.list(ctx,opts));
    }
    if(u.pathname==='/api/v1/global-guild/summary'&&req.method==='GET'){
      if(demo||!conf)return json(res,403,{error:'Registered project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      return json(res,200,globalGuild.readSummary(ctx,u.searchParams.get('globalId'),Number(u.searchParams.get('version'))));
    }
    if(u.pathname==='/api/v1/global-guild'||u.pathname.startsWith('/api/v1/global-guild/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Global library review requires local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/global-guild')return json(res,200,globalGuild.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/global-guild')return json(res,201,globalGuild.stage(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/adoptions')return json(res,200,globalGuild.listAdoptions(ctx));
      if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/approved')return json(res,200,globalGuild.listApproved(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/approve-summary')return json(res,201,globalGuild.approveSummary(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/revoke-summary')return json(res,200,globalGuild.revokeSummary(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/adopt-summary')return json(res,201,globalGuild.adoptSummary(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/revoke-adoption')return json(res,200,globalGuild.revokeAdoption(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/adapt')return json(res,201,globalGuild.adapt(ctx,await body(req)));
      const gid=u.searchParams.get('globalId'),v=Number(u.searchParams.get('version'));
      if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/version')return json(res,200,globalGuild.read(ctx,gid,v));
      if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/origin')return json(res,200,globalGuild.readOrigin(ctx,gid,v));
      return json(res,404,{error:'Global promotion unavailable'});
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/academy/activation'){
      if(demo||!conf||!actor.admin)throw new CommandError('POLICY_DENIED','Creator review required',403);
      return json(res,200,academyActivation.read({projectId:project,kind:'local_user',principalId:'local-user'},u.searchParams.get('entityId')));
    }
    if(req.method==='GET'&&u.pathname==='/api/v1/academy/graduation'){
      if(demo||!conf||!actor.admin)throw new CommandError('POLICY_DENIED','Creator review required',403);
      return json(res,200,graduationProjection.read({projectId:project,kind:'local_user',principalId:'local-user'},{gateId:u.searchParams.get('gateId'),expectedGateHash:u.searchParams.get('expectedGateHash')}));
    }
    if(u.pathname==='/api/v1/promotion-gates'||u.pathname.startsWith('/api/v1/promotion-gates/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Promotion gate requires local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/promotion-gates')return json(res,200,promotionGate.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates')return json(res,201,promotionGate.prepare(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/review')return json(res,200,promotionGate.review(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/prepare-variants')return json(res,200,promotionGate.prepareVariants(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/preregister')return json(res,200,promotionGate.preregister(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/record-behavior')return json(res,200,promotionGate.recordBehavior(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/review-behavior')return json(res,200,promotionGate.reviewBehavior(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/promotion-gates/read')return json(res,200,promotionGate.read(ctx,u.searchParams.get('gateId')));
      return json(res,404,{error:'Promotion gate route not found'});
    }
    if(u.pathname==='/api/v1/entity-evolution'||u.pathname.startsWith('/api/v1/entity-evolution/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Structural evolution requires local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/entity-evolution')return json(res,200,entityEvolution.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/entity-evolution')return json(res,201,entityEvolution.propose(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/entity-evolution/review')return json(res,200,entityEvolution.review(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/entity-evolution/read')return json(res,200,entityEvolution.read(ctx,u.searchParams.get('proposalId')));
      return json(res,404,{error:'Evolution route not found'});
    }
    if(u.pathname==='/api/v1/entity-history'||u.pathname.startsWith('/api/v1/entity-history/')){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const eid=u.searchParams.get('entityId'),v=Number(u.searchParams.get('version'));
      if(req.method==='GET'&&u.pathname==='/api/v1/entity-history')return json(res,200,entityHistory.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/entity-history')return json(res,201,entityHistory.register(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/baseline-preview')return json(res,200,entityHistory.baselinePreview(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/capture-baseline')return json(res,201,entityHistory.captureBaseline(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/genealogy')return json(res,200,entityHistory.genealogy(ctx));
      if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/version')return json(res,200,entityHistory.read(ctx,eid,v));
      if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/source')return json(res,200,entityHistory.source(ctx,eid,v,u.searchParams.get('path')));
      if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/restore-preview')return json(res,200,entityHistory.restorePreview(ctx,await body(req)));
      return json(res,404,{error:'Entity history route not found; restore execution unavailable'});
    }
    if(u.pathname==='/api/v1/controlled-experiments'||u.pathname.startsWith('/api/v1/controlled-experiments/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Controlled experiments require local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/controlled-experiments')return json(res,200,controlledExperiments.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/controlled-experiments')return json(res,201,controlledExperiments.prepare(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/controlled-experiments/action')return json(res,200,controlledExperiments.action(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/controlled-experiments/read')return json(res,200,controlledExperiments.read(ctx,u.searchParams.get('experimentId')));
      return json(res,404,{error:'Controlled experiment route not found'});
    }
    if(u.pathname==='/api/v1/chambers'||u.pathname.startsWith('/api/v1/chambers/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Chamber requires local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/chambers')return json(res,200,chamber.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/chambers')return json(res,201,chamber.prepare(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/chambers/action')return json(res,200,chamber.action(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/chambers/read')return json(res,200,chamber.read(ctx,u.searchParams.get('chamberId')));
      return json(res,404,{error:'Chamber route not found'});
    }
    if(u.pathname==='/api/v1/worktrees'||u.pathname.startsWith('/api/v1/worktrees/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Managed worktree effects require local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/worktrees')return json(res,200,managedWorktrees.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/worktrees')return json(res,201,managedWorktrees.create(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/observe')return json(res,200,managedWorktrees.observe(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/integration')return json(res,201,managedWorktrees.createIntegration(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/integration/review-branch')return json(res,201,managedWorktrees.publishIntegrationReview(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/unity-tests')return json(res,200,await managedWorktrees.testUnity(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/remove')return json(res,200,managedWorktrees.remove(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/worktrees/read')return json(res,200,managedWorktrees.read(ctx,u.searchParams.get('resourceId')));
      return json(res,404,{error:'Worktree route not found'});
    }
    if(u.pathname==='/api/v1/experiments'||u.pathname.startsWith('/api/v1/experiments/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Experiments require local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/experiments')return json(res,200,alchemist.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/experiments')return json(res,201,alchemist.prepare(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/experiments/action')return json(res,200,alchemist.act(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/experiments/read')return json(res,200,alchemist.read(ctx,u.searchParams.get('experimentId')));
      return json(res,404,{error:'Experiment route not found'});
    }
    if(u.pathname==='/api/v1/evaluations'||u.pathname.startsWith('/api/v1/evaluations/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Evaluation suites require local user; heldout data not exposed to MCP'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/evaluations')return json(res,200,evaluations.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/suites')return json(res,201,evaluations.prepare(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/trials')return json(res,201,evaluations.trial(ctx,await body(req)));
       if(req.method==='GET'&&u.pathname==='/api/v1/evaluations/trial')return json(res,200,evaluations.read(ctx,u.searchParams.get('id')));
      if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/competence')return json(res,200,evaluations.competenceEvidence(ctx,await body(req)));
      if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/compare')return json(res,200,evaluations.compare(ctx,await body(req)));
       if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/reproduce')return json(res,200,evaluations.reproduce(ctx,await body(req)));
       if(req.method==='GET'&&u.pathname==='/api/v1/evaluations/reproduction')return json(res,200,evaluations.readReproduction(ctx,u.searchParams.get('id')));
      return json(res,404,{error:'Evaluation route not found'});
    }
    if(u.pathname==='/api/v1/observatory/quota'){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Account observations require local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET')return json(res,200,assistedQuota.list(ctx));
      if(req.method==='POST')return json(res,201,assistedQuota.record(ctx,await body(req)));
      if(req.method==='DELETE')return json(res,200,assistedQuota.purge(ctx));
      return json(res,404,{error:'Quota route not found'});
    }
    if(u.pathname==='/api/v1/observatory/recommend'&&req.method==='POST'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      return json(res,200,recommendTask(await body(req)));
    }
    if(u.pathname==='/api/v1/observatory'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      if(req.method==='GET')return json(res,200,observatory.summary(project));
      if(!actor.admin)return json(res,403,{error:'Local user required'});
      if(req.method==='POST'){const a=assertShape(await body(req),['enabled']);return json(res,200,observatory.setConsent(project,a.enabled))}
      if(req.method==='DELETE')return json(res,200,observatory.purge(project));
    }
    if (req.method === 'GET' && u.pathname === '/api/metrics/settings') {
      return json(res, 200, { projectId: project, optIn: metrics.getOptIn(project) });
    }
    if (req.method === 'POST' && u.pathname === '/api/metrics/settings') {
      if (!actor.admin) return json(res, 403, { error: 'Metrics opt-in settings require local user token' });
      const a = assertShape(await body(req),['optIn']);if(typeof a.optIn!=='boolean')throw new CommandError('INVALID_INPUT','Explicit boolean consent required',400);
      return json(res, 200, metrics.setOptIn(project,a.optIn));
    }
    if (req.method === 'DELETE' && u.pathname === '/api/metrics/telemetry') {
      if (!actor.admin) return json(res, 403, { error: 'Purging telemetry requires local user token' });
      return json(res, 200, metrics.purgeTelemetry(project));
    }
    if (req.method === 'GET' && u.pathname === '/api/metrics') {
      const events = [];
      let c = 0;
      for (;;) {
        const b = store.list(project, c, 1000);
        if (!b.length) break;
        events.push(...b);
        c = b.at(-1).cursor;
      }
      const incidents = conf ? searchIncidents(conf.root, '').items : [];
      const optInParam = u.searchParams.has('optIn') ? u.searchParams.get('optIn') !== 'false' : undefined;
      const summary = metrics.computeMetrics(project, { events, delegations: delegations.listDelegations(project), incidents, hookDiagnostics: computeHookDiagnostics(project), optIn: optInParam });
      // Additive response: older consumers retain their fields. Never send
      // account quota snapshots to project agents or infer host verification.
      const observation = !demo && conf ? observatory.summary(project) : null;
      const observatoryReport = buildHonestObservatoryReport({
        metricsSummary: summary,
        observatorySummary: observation
      });
      return json(res, 200, { ...summary, observatoryReport });
    }
    if (req.method === 'POST' && u.pathname === '/api/metrics/outcome') {
      const a = await body(req);
      return json(res, 200, metrics.recordOutcome(project, { ...a, actor: actor.admin ? 'local-user' : 'agent' }));
    }

    if(u.pathname==='/api/v1/shared-authority'){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Local user authorization required'});
      if(req.method==='GET'){
        const peer=readSharedPeer(data,project,conf.root);
        return json(res,200,{listener:sharedState,endpoint:sharedConfig?.endpoint??null,identity:portableIdentities.inspect(project,conf.root),devices:sharedAuthority.list(project),peer:peer?{deviceId:peer.deviceId,projectUuid:peer.projectUuid,permission:peer.permission,endpoint:peer.endpoint}:null});
      }
      if(req.method==='POST'){
        const a=await body(req);
        if(a.action==='import') {
          if(activeMissions())return json(res,409,{error:'Finish or suspend active local missions before pairing'});
          if(portableIdentities.inspect(project,conf.root).state!=='bound')return json(res,409,{error:'Adopt portable identity before pairing'});
          if(sharedAuthority.list(project).some(d=>!d.revokedAt))return json(res,409,{error:'Revoke authority devices before joining another authority'});
          return json(res,200,importSharedPeer(data,project,conf.root,a.descriptor,{confirm:a.confirm}));
        }
        if(a.action==='revoke')return json(res,200,sharedAuthority.revoke(project,a));
        if(a.action==='issue'){
          if(sharedState!=='listening'||sharedPeerExists(data,project))return json(res,409,{error:'Local shared authority is not available'});
          return json(res,200,sharedAuthority.issue(project,{...a,endpoint:sharedConfig.endpoint,certificate:sharedConfig.certificate}));
        }
        if(a.action==='test'){
          const peer=readSharedPeer(data,project,conf.root);if(!peer)return json(res,409,{error:'No shared peer'});
          return json(res,200,await requestShared(peer,'get_companion_capabilities'));
        }
      }
      return json(res,405,{error:'Unsupported action'});
    }
    if(u.pathname==='/api/v1/project-identity'){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Portable identity requires a registered project and local user'});
      if(req.method==='GET')return json(res,200,portableIdentities.inspect(project,conf.root));
      if(req.method==='POST'){
        const a=await body(req);
        if(!a||a.confirm!==true||!['initialize','adopt'].includes(a.action))return json(res,400,{error:'Explicit local confirmation and identity action required'});
        return json(res,200,a.action==='initialize'?portableIdentities.initialize(project,conf.root,a):portableIdentities.adopt(project,conf.root,a));
      }
      return json(res,405,{error:'Unsupported identity action'});
    }
    if(req.method==='GET'&&u.pathname==='/api/foundation/progress'){
      const st=getFoundationStatus(store.db,project),g=demo?null:foundationGuidance.get(project);
      return json(res,200,{projectId:project,stage:st.stage,sessionId:st.session?.sessionId??null,proposalHash:st.session?.proposal?.proposalHash??null,guidance:g,revisionJob:demo?null:foundationJobs.latest(project)});
    }
    if(req.method==='POST'&&['/api/foundation/approve','/api/foundation/materialize'].includes(u.pathname)){
      const g=foundationGuidance.get(project);
      if(g.exists&&g.state!=='composed')return json(res,409,{error:'Complete the pending guided scope before approving or materializing',code:'GUIDANCE_IN_PROGRESS'});
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/status') {
      const viewMode = u.searchParams.get('view') === 'compact' ? 'compact' : 'full';
      if (viewMode === 'compact') {
        const summary = getFoundationStatus(store.db, project, { ...(conf ? { dataDir: data, root: conf.root } : {}), view: 'compact',recover:false });
        return json(res, 200, { ...summary, latestJob: demo ? null : (foundationJobs.latestJob(project) ?? foundationJobs.latest(project)) });
      }
      const st = getFoundationStatus(store.db, project, conf ? { dataDir: data, root: conf.root,recover:false } : {});
      return json(res, 200, {...st,guidance:demo?null:foundationGuidance.get(project),revisionJob:demo?null:foundationJobs.latest(project)});
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/section') {
      return json(res, 200, getFoundationSection(store.db, project, {
        section: u.searchParams.get('section'),
        cursor: u.searchParams.get('cursor'),
        limit: u.searchParams.get('limit') ?? 20,
        maxBytes: u.searchParams.get('maxBytes') ?? 24000,
        expectedVersionHash: u.searchParams.get('versionHash')
      }));
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/entity') {
      return json(res, 200, getFoundationEntityDetail(store.db, project, {
        entityId: u.searchParams.get('entityId'),
        entityKind: u.searchParams.get('entityKind'),
        maxBytes: Number(u.searchParams.get('maxBytes') ?? 24000)
      }));
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/diff') {
      return json(res, 200, getFoundationDiff(store.db, project, {
        cursor: Number(u.searchParams.get('cursor') ?? 0),
        limit: Number(u.searchParams.get('limit') ?? 20)
      }));
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/telemetry') {
      return json(res, 200, readFoundationTelemetrySummary(store.db, project, { limit: Number(u.searchParams.get('limit') ?? 50) }));
    }
    // The two job APIs and direct revision/recovery APIs share the same
    // privilege boundary. Worker payload flags are not creator authority.
    function guardFoundationJob(input,options={}){
      return authorizeFoundationJob({projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},input,getFoundationStatus(store.db,project).session,options);
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/recover-session') {
      if (demo || !conf) return json(res, 403, { error: 'Registered real project required' });
      const a = await body(req);
      const dryRun = a?.dryRun === true;
      const expectedProposalHash = a?.expectedProposalHash ?? null;
      const dryRunReceiptId = a?.dryRunReceiptId ?? null;
      const summaryText = typeof a?.summary === 'string' ? a.summary : undefined;
      const invalidateApproval = a?.invalidateApproval === true;
      const allowMaterialized = a?.allowMaterialized === true;
      const payload = {
        ...(summaryText !== undefined ? { summary: summaryText } : {}),
        ...(invalidateApproval ? { invalidateApproval: true } : {}),
        ...(allowMaterialized ? { allowMaterialized: true } : {})
      };
      const requestKey = typeof a?.requestKey === 'string' && a.requestKey.trim()
        ? a.requestKey.trim()
        : `rec-${hash(JSON.stringify({ expectedProposalHash, dryRun, dryRunReceiptId, payload })).slice(0, 24)}`;
      const jobInput={
        jobKind: 'recovery',
        requestKey,
        payload,
        dryRun,
        expectedProposalHash,
        ...(dryRunReceiptId ? { dryRunReceiptId } : {})
      };
      const job=foundationJobs.submitJob(project,jobInput,guardFoundationJob(jobInput));
      return json(res, 202, {
        queued: true,
        async: true,
        jobId: job.jobId,
        state: job.state,
        phase: job.phase,
        dryRun: job.dryRun,
        requestKey: job.requestKey,
        job,
        nextAction: 'Poll get_foundation_job with jobId (includeResult:true when succeeded/failed)'
      });
    }

    if (req.method === 'POST' && u.pathname === '/api/foundation/simulate-routing') {
      if (demo || !conf) return json(res, 403, { error: 'Registered real project required' });
      const st = getFoundationStatus(store.db, project);
      if (!st.session?.proposal) return json(res, 404, { error: 'Foundation proposal not found' });
      const a = await body(req);
      return json(res, 200, simulateFoundationRouting(st.session.proposal, a.cases ?? null));
    }
    if (u.pathname === '/api/foundation/risks') {
      if (demo || !conf) return json(res, 403, { error: 'Registered real project required' });
      if (req.method === 'GET') {
        if (u.searchParams.get('report') === 'true') return json(res, 200, riskRegistry.sanitizedReport(project));
        return json(res, 200, riskRegistry.listRisks(project, {
          state: u.searchParams.get('state') || null,
          severity: u.searchParams.get('severity') || null,
          limit: Number(u.searchParams.get('limit') ?? 50),
          offset: Number(u.searchParams.get('offset') ?? 0)
        }));
      }
      if (req.method === 'POST') {
        const a = await body(req);
        if (a.seedFromProposal === true) {
          const st = getFoundationStatus(store.db, project);
          return json(res, 200, { seeded: riskRegistry.seedFromProposal(project, st.session?.proposal) });
        }
        if (a.action === 'transition' && a.riskId) {
          return json(res, 200, riskRegistry.recordReportedRisk({projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},a,true));
        }
        return json(res, 201, riskRegistry.recordReportedRisk({projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},a));
      }
      if (req.method === 'PATCH') {
        const a = await body(req);
        return json(res, 200, riskRegistry.recordReportedRisk({projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project},a,true));
      }
      return json(res, 405, { error: 'Method not allowed' });
    }
    if (u.pathname === '/api/activation/status') {
      if (demo) return json(res, 200, { projectId: project, status: 'unregistered', resumeHint: 'Modo demonstração não ativa projetos reais.' });
      const reqRoot = conf?.root ?? u.searchParams.get('workspaceRoot') ?? null;
      const pid = reqRoot && !conf ? resolveWorkspaceProjectId(data,reqRoot) : project;
      if (!conf && !reqRoot) return json(res, 200, { projectId: project, status: 'unregistered', resumeHint: 'Registre ou autorize o projeto localmente para iniciar.' });
      const summary=getProjectActivationSummary(data,{...(conf?{}:{workspaceRoot:reqRoot}),expectedProjectId:pid,port});
      return json(res,200,{...summary,rootPath:summary.rootPath??reqRoot});
    }
    if (req.method === 'POST' && u.pathname === '/api/activation/request') {
      if (demo) return json(res, 403, { error: 'Modo demonstração não ativa projetos reais' });
      const a = await body(req);
      const targetRoot = conf?.root ?? a.workspaceRoot;
      if (!targetRoot) return json(res, 403, { error: 'Registered project or explicit workspaceRoot required' });
      const pid = conf ? project : resolveWorkspaceProjectId(data,targetRoot);
      if (!actor.admin && conf && pid !== actor.project) return json(res, 403, { error: 'Project mismatch' });
      const reqRes = projectActivations.beginConsentRequest(pid, targetRoot, {
        ttlSeconds: a.ttlSeconds ?? 900,
        action: a.action ?? null,
        proposalHash: a.proposalHash ?? null,
        previewHash: a.previewHash ?? null,
        pluginVersion: a.pluginVersion ?? null,
        corePort: port
      });
      // Never return raw consentNonce over non-admin channels if requested by agent; local admin UI receives nonce to bind approval.
      if (!actor.admin) {
        const { consentNonce: _hidden, ...publicView } = reqRes;
        return json(res, 200, publicView);
      }
      return json(res, 200, reqRes);
    }
    if (req.method === 'POST' && u.pathname === '/api/activation/confirm') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Local user authority required to confirm consent' });
      const a = await body(req);
      const targetRoot = conf?.root ?? a.workspaceRoot;
      if (!targetRoot) return json(res, 400, { error: 'Registered project or explicit workspaceRoot required' });
      const pid = conf ? project : resolveWorkspaceProjectId(data,targetRoot);
      try {
        const confirmed = projectActivations.confirmConsentLocal(pid, targetRoot, {
          consentNonce: a.consentNonce,
          actor: 'local_user',
          adminSecret: token,
          expectedProposalHash: a.expectedProposalHash ?? null,
          expectedPreviewHash: a.expectedPreviewHash ?? null,
          pluginVersion: a.pluginVersion ?? null,
          corePort: port
        });
        if (!conf) {
          provisionActivatedProjectConfig({ dataDir: data, projectId: pid, rootPath: targetRoot, port });
        }
        return json(res, 200, confirmed);
      } catch (err) {
        const statusCode =
          err.code === 'CONSENT_NONCE_REPLAYED' || err.code === 'CONSENT_PROPOSAL_STALE' ? 409
            : err.code === 'CONSENT_ACTOR_FORBIDDEN' || err.code === 'CONSENT_ADMIN_SECRET_INVALID' ? 403
            : 400;
        return json(res, statusCode, { error: err.message, code: err.code ?? 'CONSENT_FAILED' });
      }
    }
    if (u.pathname === '/api/foundation/jobs' || u.pathname === '/api/foundation/jobs/cancel') {
      if (demo || !conf) return json(res, 403, { error: 'Registered real project required' });
      if (req.method === 'GET' && u.pathname === '/api/foundation/jobs') {
        const jobId = u.searchParams.get('jobId');
        if (jobId) return json(res, 200, foundationJobs.getJob(project, jobId, u.searchParams.get('includeResult') === 'true'));
        return json(res, 200, foundationJobs.listJobs(project, { cursor: Number(u.searchParams.get('cursor') ?? 0), limit: Number(u.searchParams.get('limit') ?? 20), jobKind: u.searchParams.get('jobKind') }));
      }
      if (req.method === 'POST') {
        const a = await body(req);
        if (u.pathname.endsWith('/cancel')) return json(res, 200, foundationJobs.cancelJob(project, a.jobId));
        return json(res, 202, foundationJobs.submitJob(project, a,guardFoundationJob(a)));
      }
      return json(res, 404, { error: 'Foundation job action unavailable' });
    }
    if(u.pathname==='/api/foundation/revision-jobs'||u.pathname==='/api/foundation/revision-jobs/cancel'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      if(req.method==='GET'&&u.pathname==='/api/foundation/revision-jobs')return json(res,200,foundationJobs.get(project,u.searchParams.get('jobId'),u.searchParams.get('includeResult')==='true'));
      if(req.method==='POST'){const a=await body(req);if(u.pathname.endsWith('/cancel'))return json(res,200,foundationJobs.cancel(project,a.jobId));return json(res,202,foundationJobs.submit(project,a,guardFoundationJob(a,{legacy:true})));}
      return json(res,404,{error:'Revision job action unavailable'});
    }
    if(req.method==='POST'&&['/api/foundation/guidance','/api/foundation/guidance/plan','/api/foundation/guidance/investigate','/api/foundation/guidance/guild/prepare','/api/foundation/guidance/guild/submit','/api/foundation/propose','/api/foundation/revise','/api/foundation/approve','/api/foundation/decision','/api/foundation/materialize','/api/foundation/activate','/api/foundation/regenerate/plan','/api/foundation/regenerate/apply','/api/foundation/regenerate/review-learning','/api/foundation/previous-review'].includes(u.pathname)&&foundationJobs.hasActive(project))return json(res,409,{error:'A Foundation revision job is queued or running; inspect its receipt before changing the proposal',code:'FOUNDATION_JOB_ACTIVE'});
    if(['/api/foundation/guidance','/api/foundation/guidance/plan','/api/foundation/guidance/investigate','/api/foundation/guidance/guild/prepare','/api/foundation/guidance/guild/submit'].includes(u.pathname)){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      if(req.method==='GET'&&u.pathname==='/api/foundation/guidance')return json(res,200,foundationGuidance.get(project,{compact:u.searchParams.get('compact')==='true',cursor:u.searchParams.get('cursor'),limit:u.searchParams.get('limit'),maxBytes:u.searchParams.get('maxBytes')}));
      if(req.method==='POST'){const a=await body(req);const action=u.pathname.endsWith('/investigate')?'advanceInvestigation':u.pathname.endsWith('/prepare')?'prepareGuild':u.pathname.endsWith('/submit')?'submitGuild':u.pathname.endsWith('/plan')?'submit':'begin';if(action==='begin'&&getFoundationStatus(store.db,project).session?.requiresV5Recomposition&&a.refresh===true&&!actor.admin)return json(res,403,{error:'Starting a new guided Foundation from a migrated reviewed proposal requires local user authorization'});if(action==='begin'&&getFoundationStatus(store.db,project).session?.requiresV5Recomposition&&!foundationGuidance.get(project).exists&&!actor.admin)return json(res,403,{error:'Migrated proposal requires local user authorization'});return json(res,200,foundationGuidance[action](project,conf.root,a));}
      return json(res,404,{error:'Guidance action unavailable'});
    }
    const previewSelectionForSession=(session)=>{
      if(session?.stage==='approval'&&session.approval?.proposalHash===session.proposal?.proposalHash){
        const sel={};
        if(Array.isArray(session.approval.approvedSpecialists))sel.approvedSpecialists=session.approval.approvedSpecialists;
        if(Array.isArray(session.approval.approvedDossiers))sel.approvedDossiers=session.approval.approvedDossiers;
        if(Array.isArray(session.approval.approvedDecrees))sel.approvedDecrees=session.approval.approvedDecrees;
        if(session.approval.reconciliationDecisions&&typeof session.approval.reconciliationDecisions==='object'&&!Array.isArray(session.approval.reconciliationDecisions)){
          sel.reconciliationDecisions=session.approval.reconciliationDecisions;
        }
        return sel;
      }
      return {};
    };
    const previewSelectionFromBody=(a)=>{
      const sel={};
      if(Array.isArray(a?.approvedSpecialists))sel.approvedSpecialists=a.approvedSpecialists;
      if(Array.isArray(a?.approvedDossiers))sel.approvedDossiers=a.approvedDossiers;
      if(Array.isArray(a?.approvedDecrees))sel.approvedDecrees=a.approvedDecrees;
      if(a?.reconciliationDecisions&&typeof a.reconciliationDecisions==='object'&&!Array.isArray(a.reconciliationDecisions)){
        sel.reconciliationDecisions=a.reconciliationDecisions;
      }
      return sel;
    };
    if(req.method==='GET'&&u.pathname==='/api/foundation/preview/artifact'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const st=getFoundationStatus(store.db,project);
      if(!st.session)return json(res,404,{error:'Foundation session not found'});
      return json(res,200,readFoundationPreviewArtifact(conf.root,st.session,{path:u.searchParams.get('path'),expectedProposalHash:u.searchParams.get('expectedProposalHash'),expectedPreviewHash:u.searchParams.get('expectedPreviewHash'),offset:Number(u.searchParams.get('offset')??0),limit:Number(u.searchParams.get('limit')??12000),selection:previewSelectionForSession(st.session),db:store.db}));
    }
    if(req.method==='POST'&&u.pathname==='/api/foundation/preview/artifact'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const st=getFoundationStatus(store.db,project);
      if(!st.session)return json(res,404,{error:'Foundation session not found'});
      const a=await body(req);
      const sel=previewSelectionFromBody(a);
      return json(res,200,readFoundationPreviewArtifact(conf.root,st.session,{path:a.path,expectedProposalHash:a.expectedProposalHash,expectedPreviewHash:a.expectedPreviewHash,offset:Number(a.offset??0),limit:Number(a.limit??12000),selection:Object.keys(sel).length?sel:previewSelectionForSession(st.session),db:store.db}));
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/preview') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot preview project foundation' });
      if (!conf) throw Error('Project not registered');
      const st = getFoundationStatus(store.db, project, { dataDir: data, root: conf.root,recover:false });
      if (!st.session) return json(res, 404, { error: 'Foundation session not found' });
      return json(res, 200, buildFoundationPreview(conf.root, st.session, previewSelectionForSession(st.session), null, { db: store.db }));
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/preview') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot preview project foundation' });
      if (!conf) throw Error('Project not registered');
      const st = getFoundationStatus(store.db, project, { dataDir: data, root: conf.root,recover:false });
      if (!st.session) return json(res, 404, { error: 'Foundation session not found' });
      const a = await body(req);
      const sel = previewSelectionFromBody(a);
      return json(res, 200, buildFoundationPreview(conf.root, st.session, Object.keys(sel).length ? sel : previewSelectionForSession(st.session), null, { db: store.db }));
    }
    if(u.pathname==='/api/v1/unity/capabilities'||u.pathname==='/api/v1/unity/plan'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      if(u.pathname.endsWith('/capabilities')&&req.method==='GET')return json(res,200,portalCapabilities.read(ctx));
      if(u.pathname.endsWith('/capabilities')&&req.method==='POST')return json(res,201,portalCapabilities.capture(ctx,await body(req)));
      if(u.pathname.endsWith('/plan')&&req.method==='POST')return json(res,200,portalCapabilities.plan(ctx,await body(req)));
      return json(res,404,{error:'Portal execution unavailable'});
    }
    if(req.method==='POST'&&u.pathname==='/api/v1/unity/inspect'){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const a=assertShape(await body(req),['maxFiles','maxBytes'],[]);
      return json(res,200,inspectUnityAssets(conf.root,a));
    }
    if(u.pathname==='/api/v1/contracts'||u.pathname.startsWith('/api/v1/contracts/')){
      if(demo||!conf||!actor.admin)return json(res,403,{error:'Contract candidates require local user'});
      const ctx={projectId:project,kind:'local_user',principalId:'local-user'};
      if(req.method==='GET'&&u.pathname==='/api/v1/contracts')return json(res,200,contractCandidates.list(ctx));
      if(req.method==='POST'&&u.pathname==='/api/v1/contracts')return json(res,201,contractCandidates.stage(ctx,await body(req)));
      if(req.method==='GET'&&u.pathname==='/api/v1/contracts/version')return json(res,200,contractCandidates.read(ctx,u.searchParams.get('contractId'),Number(u.searchParams.get('version'))));
      if(req.method==='POST'&&u.pathname==='/api/v1/contracts/evaluate')return json(res,200,contractCandidates.evaluate(ctx,await body(req)));
      return json(res,404,{error:'Contract activation unavailable'});
    }
    if(req.method==='POST'&&['/api/v1/oracle','/api/v1/context-pack','/api/v1/context-pack/verify'].includes(u.pathname)){
      if(demo||!conf)return json(res,403,{error:'Registered real project required'});
      const verify=u.pathname==='/api/v1/context-pack/verify';
      const allowedFields=verify
        ? ['paths','missionId','maxBytes','expectedPackHash','specialistId','prompt','competencyIds','proposalHash','continuation']
        : ['paths','missionId','maxBytes','specialistId','prompt','competencyIds','proposalHash','continuation'];
      const a=assertShape(await body(req),allowedFields,verify?['paths','expectedPackHash']:['paths']);
      if(verify&&(typeof a.expectedPackHash!=='string'||! /^[a-f0-9]{64}$/.test(a.expectedPackHash)))throw new CommandError('INVALID_INPUT','Expected a SHA-256 context pack hash',400);
      const ctx={projectId:project,kind:actor.admin?'local_user':'project_agent',principalId:actor.admin?'local-user':'agent:'+project};
      const mission=a.missionId?missions.read(ctx,a.missionId):null;
      const requestedPaths=impactPaths(a.paths);
      if(mission&&requestedPaths.some(p=>!scopeAllows(mission.scope,p)))throw new CommandError('SCOPE_DENIED','Requested path outside mission scope',403);

      // Recompute from server-owned workspace, not a graph submitted by an agent.
      const report=discoverProject(conf.root,{cacheFile:join(data,'foundation-cache',id(project)+'.json')});

      // Strict isolation between materialized project entities and inspected future foundation proposal (never mix!)
      let effectiveCatalog;
      let dossiers = [];
      let activeContracts = [];
      let reusedDefs = [];
      let entitySource;

      if (typeof a.proposalHash === 'string' && a.proposalHash.trim()) {
        const st = getFoundationStatus(store.db, project);
        const prop = st?.session?.proposal;
        if (!prop || prop.proposalHash !== a.proposalHash.trim()) {
          throw new CommandError('PROPOSAL_HASH_MISMATCH', 'Inspected proposalHash does not match the persisted foundation session proposal', 409);
        }
        const proposalAgents = (prop.proposedSpecialists ?? []).filter(
          sp => !['superseded', 'historical'].includes(sp.lifecycleState) && sp.routingEligible !== false
        );
        effectiveCatalog = { agents: proposalAgents };
        dossiers = prop.systemDossiers ?? prop.knowledgeModel?.dossiers ?? [];
        activeContracts = (prop.proposedBoundaryContracts ?? prop.knowledgeModel?.boundaryContracts ?? []).map(c => ({
          ...c,
          sourceStatus: 'proposed_not_materialized'
        }));
        reusedDefs = (prop.reusedDefinitions ?? prop.knowledgeModel?.reusedDefinitions ?? []).filter(
          r => String(r.id ?? '').toLowerCase().startsWith('sentinela-')
        );
        entitySource = {
          mode: 'foundation_proposal',
          proposalHash: prop.proposalHash,
          mixedWithMaterialized: false,
          dossiersCount: dossiers.length,
          activeContractsCount: activeContracts.length,
          sentinelsCount: reusedDefs.length
        };
      } else {
        effectiveCatalog = canonicalCatalog(conf.root,project);
        reusedDefs = (effectiveCatalog.agents ?? []).filter(ag => String(ag.id ?? '').toLowerCase().startsWith('sentinela-'));
        try {
          const boundaryPath = join(conf.root, 'docs', 'magicarchive', 'boundary-contracts.json');
          if (existsSync(boundaryPath)) {
            const parsedBoundary = JSON.parse(readFileSync(boundaryPath, 'utf8'));
            if (Array.isArray(parsedBoundary?.contracts)) {
              activeContracts = parsedBoundary.contracts;
            }
          }
        } catch {
          activeContracts = [];
        }
        try {
          const dossiersDir = join(conf.root, 'docs', 'magicarchive', 'dossiers');
          if (existsSync(dossiersDir)) {
            for (const sys of report.systems ?? []) {
              const slug = String(sys.id ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
              const dosPath = join(dossiersDir, `${slug}.md`);
              if (existsSync(dosPath)) {
                const rawDos = readFileSync(dosPath, 'utf8').slice(0, 2000);
                dossiers.push({
                  systemId: sys.id,
                  dossierPath: `docs/magicarchive/dossiers/${slug}.md`,
                  summary: rawDos.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#')).slice(0, 3).join(' ').slice(0, 400),
                  responsibilities: [],
                  entryPoints: (sys.sampleFiles ?? []).slice(0, 6),
                  dependencies: sys.dependencies ?? []
                });
              }
            }
          }
        } catch {
          dossiers = [];
        }
        entitySource = {
          mode: 'materialized',
          proposalHash: null,
          mixedWithMaterialized: false,
          dossiersCount: dossiers.length,
          activeContractsCount: activeContracts.length,
          sentinelsCount: reusedDefs.length
        };
      }

      const impact=analyzeImpact(report,requestedPaths),ranking=rankSpecialists(effectiveCatalog,impact);
      if(u.pathname==='/api/v1/oracle')return json(res,200,{impact,ranking,entitySource});
      const creator=codex.list(ctx,{limit:200});
      if(creator.truncated)throw new CommandError('INSUFFICIENT_EVIDENCE','Creator context exceeds bounded inventory; review Codex before packing',422);
      const selectedSpec = a.specialistId
        ? (effectiveCatalog.agents ?? []).find(ag => ag.id === a.specialistId) ?? null
        : (ranking.candidates?.[0] ? (effectiveCatalog.agents ?? []).find(ag => ag.id === ranking.candidates[0].id) ?? null : null);
      const pack=buildContextPack({
        report,
        impact,
        mission,
        activeContracts,
        creatorContext:creator.items,
        maxBytes:a.maxBytes??24000,
        projectId:project,
        proposalHash:entitySource.proposalHash??null,
        specialist:selectedSpec,
        prompt:a.prompt??'',
        competencyIds:Array.isArray(a.competencyIds)?a.competencyIds:null,
        reusedDefinitions:reusedDefs,
        dossiers,
        continuation:a.continuation&&typeof a.continuation==='object'?a.continuation:null
      });
      if(verify)return json(res,200,verifyContextPack(pack,a.expectedPackHash));
      metrics.recordContextBytes(project,'context_pack',pack.bytesUsed,mission?.missionId??null,`pack:${pack.packHash}`);
      return json(res,200,{impact,ranking,pack,entitySource,creatorConflicts:creator.possibleConflicts,contractActivation:entitySource.mode==='foundation_proposal'?'proposal_inspection_not_activated':activeContracts.length?'materialized_boundary_contracts_loaded':'not_available_pending_independent_review'});
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/discover') {
      if (demo) return json(res, 403, { error: 'Demo mode uses synthetic data; discovery disabled' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const cacheFile = join(data, 'foundation-cache', id(project, 'projectId') + '.json');
      const report = discoverProject(conf.root, {
        maxFiles: a.maxFiles,
        focusPaths:a.focusPaths,rootScopes:a.rootScopes,inventoryOnly:a.inventoryOnly===true,page:a.page,pageSize:a.pageSize,
        maxBytesPerFile: a.maxBytesPerFile,
        maxTotalReadBytes: a.maxTotalReadBytes,
        useCache: a.useCache !== false,
        cacheFile
      });
      metrics.recordContextBytes(project, 'foundation_discover', report.metrics.contextBytesRead);
      return json(
        res,
        200,
        a.stage&&a.inventoryOnly!==true
          ? { stage: a.stage, slice: getDiscoveryStage(report, a.stage, { page: a.page, pageSize: a.pageSize }), completeness: report.completeness, metrics: report.metrics }
          : report
      );
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/propose') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot run project foundation' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const cacheFile = join(data, 'foundation-cache', id(project, 'projectId') + '.json');
      if(a.guidanceId||a.guidanceHash){
        if(Object.keys(a).some(k=>!['guidanceId','guidanceHash'].includes(k)))throw Error('Guided composition uses persisted scope and budget only');
        const plan=foundationGuidance.resolvePlan(project,conf.root,a);
        if(plan.resumed)return json(res,200,{resumed:true,session:plan.session});
        const prior=getFoundationStatus(store.db,project).session;
        if(prior?.approval||prior?.stage==='approval'||prior?.materialization)return json(res,409,{error:'Approved or materialized Foundation requires reviewed regeneration or recovery',code:'REVISION_CONFLICT'});
        const result=startOrResumeFoundation(store.db,data,project,conf.root,{...plan.opts,cacheFile,recover:false});
        metrics.recordContextBytes(project,'foundation_propose',result.session.observableCosts.discoveryBytesRead);
        return json(res,200,result);
      }
      if(foundationGuidance.get(project).exists&&foundationGuidance.get(project).state!=='composed')throw Error('Guidance in progress; submit scope plan and use its ID/hash');
      if(a.force===true){const prior=getFoundationStatus(store.db,project).session;if(prior?.approval||prior?.stage==='approval')return json(res,409,{error:'Approved Foundation cannot be replaced by force discovery; use reviewed regeneration or recovery',code:'REVISION_CONFLICT'});if(prior?.materialization)return json(res,409,{error:'Use a regeneração com continuidade de aprendizado para uma biblioteca já fundada'});if(prior?.proposal?.revisions?.length)return json(res,409,{error:'Preserve accepted semantic revisions; use continuity-aware regeneration instead of force'});}
      const resFound = startOrResumeFoundation(store.db, data, project, conf.root, {
        forceRediscover: a.force === true,
        recover:false,
        cacheFile,
        maxFiles: a.maxFiles,
        focusPaths:a.focusPaths,rootScopes:a.rootScopes,
        maxTotalReadBytes: a.maxTotalReadBytes
      });
      metrics.recordContextBytes(project, 'foundation_propose', resFound.session.observableCosts.discoveryBytesRead);
      return json(res, 200, resFound);
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/revise') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot revise project foundation' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      guardFoundationJob({revision:a},{legacy:true});
      const session = a.regenerationPlanId
        ? reviseRegenerationPlan(store.db,data,project,conf.root,a)
        : reviseFoundationProposal(store.db, project, conf.root, a);
      return json(res, 200, session);
    }
    if(req.method==='POST'&&u.pathname==='/api/foundation/decision'){
      if(demo||!actor.admin||!conf)return json(res,403,{error:'Foundation decision requires local user'});
      const a=assertShape(await body(req),['decision','reason','expectedProposalHash','expectedPreviewHash','expectedDecisionRevision']);
      return json(res,200,decideFoundationProposal(store.db,project,conf.root,a));
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/approve') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Foundation approval requires local user token' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const pending = getFoundationStatus(store.db,project).session;
      if (pending?.proposal && !semanticReviewCoverage(pending.proposal).complete) {
        return json(res,409,{error:'Revisão semântica do Arquimago necessária antes da aprovação.'});
      }
      const session = approveFoundationProposal(store.db, project, {
        approvedSpecialistIds: a.approvedSpecialistIds,
        approvedDossierIds: a.approvedDossierIds,
        approvedDecreeIds: a.approvedDecreeIds,
        reconciliationDecisions: a.reconciliationDecisions,
        expectedProposalHash: a.expectedProposalHash,
        expectedVersion: a.expectedVersion,
        expectedPreviewHash:a.expectedPreviewHash,
        expectedPreviousReviewHash:a.expectedPreviousReviewHash,
        note: a.note,
        actor: 'local-user'
      });
      return json(res, 200, session);
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/materialize') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Foundation materialization requires local user token' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const current=getFoundationStatus(store.db,project).session;
      if(!current?.approval||current.approval.proposalHash!==current.proposal?.proposalHash)throw new CommandError('POLICY_DENIED','Current reviewed Foundation approval required',403);
      if(a.expectedProposalHash!==undefined&&a.expectedProposalHash!==current.proposal.proposalHash)throw new CommandError('REVISION_CONFLICT','Foundation proposal changed',409);
      requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'foundation.materialize',targetHash:current.proposal.proposalHash});
      const session = materializeFoundation(store.db, data, project, conf.root, {
        approvedDocConflicts: a.approvedDocConflicts ?? {},
        reconciliationDecisions: a.reconciliationDecisions
      });
      return json(res, 200, session);
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/activate') {
      if (demo || !actor.admin || !conf) return json(res, 403, { error: 'Foundation activation requires registered project and local user token' });
      const a = await body(req);
      const current=getFoundationStatus(store.db,project).session;
      if(!current?.materialization||current.materialization.proposalHash!==current.proposal?.proposalHash)throw new CommandError('POLICY_DENIED','Current materialized Foundation required',403);
      if(a.expectedProposalHash!==undefined&&a.expectedProposalHash!==current.proposal.proposalHash)throw new CommandError('REVISION_CONFLICT','Foundation proposal changed',409);
      requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'foundation.activate',targetHash:current.proposal.proposalHash});
      verifyFoundationMaterializedBytes(current,missionInspection,{projectId:project,kind:'local_user',principalId:'local-user'});
      const session = confirmFoundationActivation(store.db, project, {
        confirmations: a.confirmations,
        confirmedHostIds: a.confirmedHostIds,
        evidence: a.evidence,
        hostType: a.hostType,
        note: a.note
      });
      return json(res, 200, session);
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/architecture-map') {
      const st = getFoundationStatus(store.db, project);
      if (st.session?.proposal?.architectureMap) {
        return json(res, 200, { available: true, ...st.session.proposal.architectureMap });
      }
      if (conf && existsSync(join(conf.root, 'docs', 'magicarchive', 'architecture-map.json'))) {
        return json(res, 200, { available: true, ...JSON.parse(readFileSync(join(conf.root, 'docs', 'magicarchive', 'architecture-map.json'), 'utf8')) });
      }
      return json(res, 200, { available: false, nodes: [], edges: [] });
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/quality') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot inspect project quality gates' });
      if (!conf) throw Error('Project not registered');
      const st = getFoundationStatus(store.db, project, { dataDir: data, root: conf.root,recover:false });
      if (!st.session) return json(res, 404, { error: 'Foundation session not found' });
      const wantsCompact = u.searchParams.get('compact') === 'true' && u.searchParams.get('full') !== 'true';
      const wantsRecompute = u.searchParams.get('recompute') === 'true' || !st.session.qualityReport;
      const report = wantsRecompute
        ? evaluateFoundationQuality(conf.root, st.session, { checkDiskDivergence: true })
        : st.session.qualityReport;
      if (wantsCompact) {
        return json(res, 200, buildCompactQualityProjection(report, {
          cursor: Number(u.searchParams.get('cursor') ?? 0),
          limit: Number(u.searchParams.get('limit') ?? 25)
        }));
      }
      return json(res, 200, report);
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/regenerate/learning') {
      if(demo||!conf)throw Error('Project required');
      return json(res,200,readRegenerationLearning(store.db,project,conf.root,u.searchParams.get('path'),Number(u.searchParams.get('offset')??0)));
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/review-learning') {
      if(demo||!conf)throw Error('Project required');
      return json(res,200,reviewRegenerationLearning(store.db,project,conf.root,await body(req)));
    }
    if(req.method==='GET'&&u.pathname==='/api/foundation/learning-events'){
      if(demo||!conf)throw Error('Project required');
      return json(res,200,listLearningEvents(store.db,project,Number(u.searchParams.get('cursor')??0),Number(u.searchParams.get('limit')??20)));
    }
    if(u.pathname==='/api/foundation/previous-review'){
      if(demo||!conf)throw Error('Project required');
      if(req.method==='GET')return json(res,200,readPreviousFoundationReview(store.db,project,Number(u.searchParams.get('offset')??0),Number(u.searchParams.get('limit')??20)));
      if(req.method==='POST')return json(res,200,submitPreviousFoundationReview(store.db,project,await body(req)));
    }
    if(req.method==='GET'&&u.pathname==='/api/foundation/learning-archives'){
      if(demo||!conf)throw Error('Project required');
      return json(res,200,{archives:listLearningArchives(store.db,project)});
    }
    if(req.method==='GET'&&u.pathname==='/api/foundation/learning-archive'){
      if(demo||!conf)throw Error('Project required');
      return json(res,200,readLearningArchive(store.db,project,u.searchParams.get('archiveId'),u.searchParams.get('path'),Number(u.searchParams.get('offset')??0)));
    }
    if (req.method === 'GET' && u.pathname === '/api/foundation/regenerate/plan') {
      return json(res,200,{plan:getRegenerationPlan(store.db,project,{compact:u.searchParams.get('compact')==='true',cursor:u.searchParams.get('cursor'),limit:u.searchParams.get('limit')})});
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/plan') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot plan foundation regeneration' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const cacheFile = join(data, 'foundation-cache', id(project, 'projectId') + '.json');
      const plan = planFoundationRegeneration(store.db, data, project, conf.root, { maxFiles:a.maxFiles, maxTotalReadBytes:a.maxTotalReadBytes, cacheFile });
      return json(res, 200, plan);
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/apply') {
      if (demo || !actor.admin) return json(res, 403, { error: 'Foundation regeneration apply requires local user token' });
      if (!conf) throw Error('Project not registered');
      const a = await body(req);
      const reviewed=getRegenerationPlan(store.db,project);
      if(!reviewed||reviewed.planId!==a.planId)throw new CommandError('REVISION_CONFLICT','Current regeneration preview required',409);
      requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'foundation.materialize',targetHash:reviewed.proposalHash,targetPaths:(reviewed.entityPlan??[]).map(e=>e.relativePath)});
      const result = applyFoundationRegeneration(store.db, data, project, conf.root, { planId:a.planId, conflictResolutions:a.conflictResolutions, requireSemanticReview:true, actor: 'local-user' });
      return json(res, 200, result);
    }
    if (u.pathname === '/api/foundation/evolution/propose' && req.method === 'POST') {
      if (demo || !conf) return json(res, 403, { error: 'Registered real project required' });
      const a = await body(req);
      return json(res, 201, proposeIncrementalEvolution(store.db, project, conf.root, a));
    }
    if (u.pathname === '/api/foundation/evolution/list' && req.method === 'GET') {
      if (demo || !conf) return json(res, 403, { error: 'Registered real project required' });
      return json(res, 200, listIncrementalEvolutions(store.db, project, {
        state: u.searchParams.get('state') || null,
        missionId: u.searchParams.get('missionId') || null,
        limit: Number(u.searchParams.get('limit') ?? 50),
        offset: Number(u.searchParams.get('offset') ?? 0)
      }));
    }
    if (u.pathname === '/api/foundation/evolution/preview' && req.method === 'POST') {
      if(demo||!conf||sharedPeerExists(data,project))throw new CommandError('POLICY_DENIED','Registered local project required',403);
      return json(res,200,previewIncrementalEvolution(store.db,project,conf.root,await body(req)));
    }
    if (u.pathname === '/api/foundation/evolution/rollback' && req.method === 'POST') {
      if(demo||!actor.admin||!conf||sharedPeerExists(data,project)||closingForUpdate||maintenanceState(data).frozen||foundationJobs.hasActive(project))throw new CommandError('POLICY_DENIED','Active creator authority required',403);
      const a=await body(req);requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'entity.materialize',targetHash:a.expectedHash});
      return json(res,200,rollbackIncrementalEvolution(store.db,project,conf.root,{...a,actor:'local-user'}));
    }
    if (u.pathname === '/api/foundation/evolution/apply' && req.method === 'POST') {
      if (demo || !actor.admin || !conf) return json(res, 403, { error: 'Incremental evolution materialization requires local user token' });
      const a = await body(req);
      if(foundationJobs.hasActive(project))throw new CommandError('REVISION_CONFLICT','Foundation job is active',409);
      requireCoreAction({projectId:project,kind:'local_user',principalId:'local-user'},{operationKind:'entity.materialize',targetHash:a.expectedHash});
      return json(res, 200, applyIncrementalEvolution(store.db, data, project, conf.root, {
        evolutionId: a.evolutionId,
        expectedHash: a.expectedHash,
        selectedStrategy: a.selectedStrategy ?? null,
        expectedPreviewHash:a.expectedPreviewHash??null,
        actor: 'local-user'
      }));
    }
    if (u.pathname === '/api/foundation/evolution/reject' && req.method === 'POST') {
      if (demo || !actor.admin || !conf) return json(res, 403, { error: 'Incremental evolution rejection requires local user token' });
      const a = await body(req);
      return json(res, 200, rejectIncrementalEvolution(store.db, project, {
        evolutionId: a.evolutionId,
        expectedHash: a.expectedHash,
        reason: a.reason,
        actor: 'local-user'
      }));
    }
    if (req.method === 'POST' && u.pathname === '/api/foundation/reconnaissance') {
      if (demo) return json(res, 403, { error: 'Demo mode cannot run reconnaissance' });
      if (!conf) throw Error('Project not registered');
      const st = getFoundationStatus(store.db, project);
      const rec = evaluateReconnaissance(conf.root, st.session);
      metrics.recordContextBytes(project, 'foundation_reconnaissance', rec.metrics.contextBytesRead);
      return json(res, 200, rec);
    }

    if (req.method === 'GET' && u.pathname === '/api/world/layout') {
      const throughParam = u.searchParams.get('through');
      if (throughParam !== null) {
        const through = Number(throughParam);
        if (!Number.isSafeInteger(through) || through < 0) throw Error('Invalid through cursor');
        const hist = selWorldLayoutHistoryThrough.get(project, through);
        if (hist) {
          return json(res, 200, {
            exists: true,
            historicalMatch: true,
            fallbackCurrent: false,
            cursorAt: hist.cursor_at,
            projectId: project,
            revision: hist.revision,
            seed: hist.seed,
            updatedAt: hist.saved_at,
            layout: JSON.parse(hist.body)
          });
        }
        const cur = selWorldLayout.get(project);
        if (!cur) return json(res, 200, { exists: false, historicalMatch: false, fallbackCurrent: false, projectId: project, layout: null });
        return json(res, 200, {
          exists: true,
          historicalMatch: false,
          fallbackCurrent: true,
          projectId: project,
          version: cur.version,
          seed: cur.seed,
          revision: cur.revision,
          updatedAt: cur.updated_at,
          layout: JSON.parse(cur.body)
        });
      }
      const row = selWorldLayout.get(project);
      if (!row) return json(res, 200, { exists: false, projectId: project, layout: null });
      return json(res, 200, { exists: true, projectId: project, version: row.version, seed: row.seed, revision: row.revision, updatedAt: row.updated_at, layout: JSON.parse(row.body) });
    }
    if (req.method === 'POST' && u.pathname === '/api/world/layout') {
      if (!actor.admin && !demo) return json(res, 403, { error: 'World layout updates require local user token' });
      const a = await body(req);
      const layout = a?.layout ?? a;
      if (
        !layout ||
        typeof layout !== 'object' ||
        !Number.isInteger(layout.seed) ||
        !Number.isInteger(layout.revision) ||
        !Array.isArray(layout.rooms)
      ) {
        throw Error('Invalid world layout payload');
      }
      if (layout.projectId !== undefined && layout.projectId !== project) {
        throw Error(`Layout projectId mismatch (${layout.projectId} vs ${project})`);
      }

      const nowIso = new Date().toISOString();
      const layoutSchemaVer = Number(layout.version ?? 1);
      const expectedRevision = a?.expectedRevision !== undefined && a?.expectedRevision !== null ? Number(a.expectedRevision) : undefined;
      const forceSeedReset = a?.forceSeedReset === true;

      store.db.exec('BEGIN IMMEDIATE');
      try {
        const existing = selWorldLayout.get(project);
        if (existing) {
          if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
            store.db.exec('ROLLBACK');
            return json(res, 409, {
              error: `Layout revision conflict: expected ${expectedRevision}, current is ${existing.revision}`,
              code: 'LAYOUT_REVISION_CONFLICT',
              expectedRevision,
              currentRevision: existing.revision,
              currentLayout: JSON.parse(existing.body)
            });
          }
          if (expectedRevision === undefined && !forceSeedReset && layout.revision < existing.revision) {
            store.db.exec('ROLLBACK');
            return json(res, 409, {
              error: `Stale layout revision rejected (${layout.revision} < ${existing.revision})`,
              code: 'LAYOUT_STALE_REVISION',
              currentRevision: existing.revision,
              currentLayout: JSON.parse(existing.body)
            });
          }
        }
        const serialized = JSON.stringify(layout);
        const curCursor = Number(selMaxEventCursor.get(project)?.c ?? 0);
        upsertWorldLayout.run(project, layoutSchemaVer, layout.seed, layout.revision, serialized, nowIso);
        upsertWorldLayoutHistory.run(project, layout.revision, layout.seed, curCursor, serialized, nowIso);
        store.db.exec('COMMIT');
        return json(res, 200, { saved: true, projectId: project, seed: layout.seed, revision: layout.revision, cursorAt: curCursor, updatedAt: nowIso });
      } catch (err) {
        try {
          store.db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    }

    if (req.method === 'GET' && u.pathname === '/api/export') {
      if (!actor.admin) return json(res, 403, { error: 'User export only' });
      const startCursor = Number(u.searchParams.get('cursor') ?? 0);
      const limit = Math.min(1000, Math.max(1, Number(u.searchParams.get('limit') ?? 500)));
      if (!Number.isSafeInteger(startCursor) || startCursor < 0) throw Error('Invalid cursor');
      const result = [];
      let cursor = startCursor;
      let hasMore = false;
      for (;;) {
        const batch = store.list(project, cursor, limit);
        if (!batch.length) break;
        for (const evt of batch) {
          result.push(redactValue(evt));
          cursor = evt.cursor;
          if (result.length >= 10000) {
            hasMore = true;
            break;
          }
        }
        if (hasMore || batch.length < limit) break;
      }
      return json(res, 200, { schemaVersion: 1, project, redacted: true, nextCursor: cursor, hasMore, events: result });
    }

    if (req.method === 'GET' && u.pathname === '/api/snapshot') {
      const through = u.searchParams.has('through') ? Number(u.searchParams.get('through')) : Infinity;
      if (through !== Infinity && (!Number.isSafeInteger(through) || through < 0)) throw Error('Invalid replay cursor');
      const snap = store.replay(project, through);
      if (through === Infinity) {
        const st = getFoundationStatus(store.db, project);
        if (st.session) {
          const evMap = new Map((snap.entityEvidence ?? []).map(e => [e.entityId, { ...e }]));
          const ensure = (entityId, ver, h, mode) => {
            if (!evMap.has(entityId) || (h && evMap.get(entityId).entityHash !== h) || (ver != null && evMap.get(entityId).entityVersion !== ver)) {
              evMap.set(entityId, {
                entityId,
                entityVersion: ver ?? 1,
                entityHash: h ?? null,
                executionMode: mode ?? null,
                proposed: false,
                approved: false,
                materialized: false,
                hostDiscovered: { confirmed: false, skillConfirmedInHost: false, subagentConfirmed: false, primaryAgentConfirmed: false, hostDefinitionId: null },
                usedInMission: { count: 0, runIds: [], lastUsedAt: null },
                outcomeReported: { count: 0, lastReportedAt: null },
                independentlyValidated: { count: 0, evidenceRefs: [], lastValidatedAt: null }
              });
            }
            return evMap.get(entityId);
          };
          for (const sp of st.session.proposal?.proposedSpecialists ?? []) {
            const installed = st.session.materialization?.materializedDefinitions?.find(d => d.id === sp.id);
            const ee = ensure(sp.id, installed?.version ?? st.session.proposal?.proposalVersion, installed?.packageHash ?? st.session.proposal?.proposalHash, sp.executionMode);
            ee.proposed = true;
            if ((st.session.approval?.approvedSpecialists ?? []).includes(sp.id)) ee.approved = true;
          }
          for (const md of st.session.materialization?.materializedDefinitions ?? []) {
            const ee = ensure(md.id, md.version, md.packageHash, md.targetKind);
            ee.proposed = true;
            ee.approved = true;
            ee.materialized = true;
          }
          for (const confItem of st.session.activation?.confirmations ?? []) {
            const ee = ensure(confItem.id, confItem.confirmedVersion, confItem.confirmedHash, confItem.hostType);
            ee.hostDiscovered = {
              confirmed: true,
              provenance:'local_user_reported',
              hostVerified:false,
              skillConfirmedInHost: Boolean(confItem.skillConfirmedInHost),
              subagentConfirmed: Boolean(confItem.subagentConfirmed),
              primaryAgentConfirmed: Boolean(confItem.primaryAgentConfirmed),
              hostDefinitionId: confItem.id
            };
          }
          const universalById = new Map((st.session.proposal?.universalCore ?? []).map(u => [u.id, u]));
          const specById = new Map((st.session.proposal?.proposedSpecialists ?? []).map(s => [s.id, s]));
          for (const ee of evMap.values()) {
            const proto = universalById.get(ee.entityId);
            if (proto || ee.entityId.startsWith('guild.')) {
              const isServiceRole = proto?.executionMode === 'service_checker_role' || ee.entityId === 'guild.guardian';
              ee.entityRole = isServiceRole ? 'universal_service_protocol' : 'universal_primary_protocol';
              ee.discoveryMechanism = proto?.hostAvailability ?? (isServiceRole ? 'local_service_allowlisted' : 'primary_agent_role');
              if (!ee.hostDiscovered?.confirmed) {
                ee.hostDiscovered = {
                  ...ee.hostDiscovered,
                  confirmed: null,
                  status: 'not_applicable_built_in_protocol',
                  note: 'Built-in universal protocol; never materialized as a host .agents/skills/ file.'
                };
              }
            } else {
              const sp = specById.get(ee.entityId);
              const isGuardianSkill = ee.entityId.startsWith('guardiao-') || sp?.role === 'checker';
              ee.entityRole = isGuardianSkill ? 'project_guardian_skill' : 'project_specialist_skill';
              ee.discoveryMechanism = 'host_skill_manifest';
              if (isGuardianSkill) ee.relatedProtocols = ['guild.guardian'];
            }
          }
          snap.entityEvidence = [...evMap.values()];
        }
        let curationPending = 0;
        let stagedEntities = 0;
        try {
          const expCount = store.db.prepare("SELECT COUNT(*) AS n FROM learning_experience_proposals WHERE project_id=? AND state IN ('awaiting_review','deferred')").get(project)?.n ?? 0;
          curationPending += expCount;
        } catch {}
        try {
          const v1Count = store.db.prepare("SELECT COUNT(*) AS n FROM (SELECT proposal_id, state, ROW_NUMBER() OVER (PARTITION BY proposal_id ORDER BY revision DESC) AS rn FROM learning_curation_revisions WHERE project_id=?) WHERE rn=1 AND state IN ('awaiting_review','deferred')").get(project)?.n ?? 0;
          curationPending += v1Count;
        } catch {}
        try {
          stagedEntities = store.db.prepare("SELECT COUNT(*) AS n FROM entity_versions WHERE project_id=? AND state='registered_review_only'").get(project)?.n ?? 0;
        } catch {}
        snap.academySummary = {
          candidates: snap.candidates.length,
          curationPending,
          stagedEntities,
          total: snap.candidates.length + curationPending + stagedEntities
        };
        if (conf && Array.isArray(snap.candidates) && snap.candidates.length) {
          snap.candidates = snap.candidates.map(cand => {
            try {
              const staged = getCandidateDiff(data, project, conf.root, cand.candidateId, cand.version);
              return {
                ...cand,
                stagingIntegrity: {
                  exists: true,
                  integrityOk: Boolean(staged.integrityOk),
                  computedHash: staged.computedHash ?? null,
                  matchesProposed: !cand.packageHash || staged.computedHash === cand.packageHash,
                  version: staged.manifest?.version ?? null,
                  conflictCount: (staged.diff ?? []).filter(d => d.conflict).length
                }
              };
            } catch {
              return { ...cand, stagingIntegrity: { exists: false, integrityOk: false, computedHash: null, matchesProposed: true, version: null, conflictCount: 0 } };
            }
          });
        }
      }
      return json(res, 200, snap);
    }

    if (req.method === 'GET' && u.pathname === '/api/history') {
      const c = Number(u.searchParams.get('cursor') ?? 0);
      if (!Number.isSafeInteger(c) || c < 0) throw Error('Invalid cursor');
      return json(res, 200, store.list(project, c, 100));
    }

    if (req.method === 'GET' && u.pathname === '/api/stream') {
      let c = Number(req.headers['last-event-id'] ?? u.searchParams.get('cursor') ?? 0);
      if (!Number.isSafeInteger(c) || c < 0) throw Error('Invalid cursor');
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(': connected\n\n');
      while (true) {
        const batch = store.list(project, c);
        if (!batch.length) break;
        for (const e of batch) {
          res.write('id: ' + e.cursor + '\ndata: ' + JSON.stringify(e) + '\n\n');
          c = e.cursor;
        }
      }
      const s = { project, res };
      streams.add(s);
      res.on('close', () => streams.delete(s));
      return;
    }

    return json(res, 404, { error: 'Not found' });
  } catch (e) {
    if (!res.headersSent) {if(e instanceof CommandError)json(res,e.status,{error:{code:e.code,message:e.message,retryable:e.retryable},requestId:randomUUID()});else if(e.code==='REVISION_SCHEMA_INVALID')json(res,400,{error:'Invalid foundation revision',code:e.code,details:e.details});else json(res, (['EVENT_ID_CONFLICT','PROPOSAL_CAS_CONFLICT','PROPOSAL_HASH_MISMATCH'].includes(e.code)||String(e.code??'').startsWith('GUIDANCE_')||String(e.code??'').startsWith('FOUNDATION_JOB_')) ? 409 : 400, { error: String(e.message).slice(0, 200),code:e.code });}
    else res.end();
  } finally { activeRequests--; }
});

setInterval(() => {
  for (const s of streams) s.res.write(': heartbeat\n\n');
}, 15000).unref();
if (!demo) setInterval(() => {
  if(!closingForUpdate&&!maintenanceState(data).frozen) {
    drain(join(data, 'queue'), event => {
      if (!configs().some(c => c.projectId === event.projectId)) throw Error('Unknown hook project');
      if(sharedPeerExists(data,event.projectId))throw Error('Shared peer hook ingestion paused; no local operational history');
      if(event.eventType==='host.invocation_observation')return observatory.ingest(event);
      assertHookIngress(event);
      // Mirror allowlisted native observer events into the adapter ledger.
      // The ledger is observational: never use this to accept a task, assert
      // an independent reviewer, or mark a Custom Agent as running.
      if(event.payload?.hook&&event.sessionId&&event.sessionId!=='unattributed'){
        const bound=antigravityAdapter.getBinding(event.projectId,event.sessionId);
        const current=bound&&store.db.prepare("SELECT 1 FROM session_bindings WHERE project_id=? AND session_id=? AND mission_id=? AND state='active' AND is_primary=1").get(event.projectId,event.sessionId,bound.mission_id);
        if(current)antigravityAdapter.ingestHook({projectId:event.projectId,sessionId:event.sessionId,eventId:event.eventId,hookEventName:event.payload.hook,occurredAt:event.occurredAt,stepIdx:event.payload.stepIndex,toolCall:{id:event.payload.toolId??null,name:event.payload.toolName??null},error:event.eventType==='tool.failed'},{requireCurrentBindingTime:true});
      }
      if (event.sessionId && event.sessionId !== 'unattributed') {
        const binding = store.db.prepare("SELECT mission_id FROM session_bindings WHERE project_id=? AND session_id=? AND is_primary=1 AND state='active' LIMIT 1").get(event.projectId, event.sessionId);
        if (binding?.mission_id) {
          event.missionId = binding.mission_id;
          const runLinks = store.db.prepare('SELECT run_id FROM mission_run_links WHERE project_id=? AND session_id=? AND mission_id=? LIMIT 2').all(event.projectId, event.sessionId, binding.mission_id);
          event.payload = {
            ...(event.payload ?? {}),
            correlatedMissionId: binding.mission_id,
            ...(runLinks.length === 1 ? { correlatedRunId: runLinks[0].run_id } : {}),
            correlation: runLinks.length === 1 ? 'session_and_run_bound' : 'session_binding_correlated'
          };
        }
      }
      return publish(event);
    });
  }
}, 750).unref();
if(!demo)setInterval(()=>{
 const job=updateStatus(data);if(closingForUpdate||job?.phase!=='ready')return;
 if(!isProcessAlive(job.workerPid)){setUpdateStatus(data,job,'recovery_required',{message:'Atualizador encerrou antes da troca. A instalação continua intacta; revise o lock.'});return;}
 if(activeMissions()){setUpdateStatus(data,job,'cancelled',{message:'Uma missão está ativa. Atualização cancelada sem modificar a instalação.'});return;}
 if(activeRequests!==0)return;
 closingForUpdate=true;
 setUpdateStatus(data,job,'stopping');
 beginShutdown('update');
},500).unref();

// Drain currently running workers and HTTP requests before releasing ownership.
function beginShutdown(reason){
 if(shutdownStarted)return;
 shutdownStarted=true;closingForUpdate=true;
 for(const stream of streams)stream.res.end();
 let localClosed=false,sharedClosed=!sharedListener;
 server.close(()=>{localClosed=true;});server.closeIdleConnections?.();
 if(sharedListener){sharedListener.close(()=>{sharedClosed=true;});sharedListener.closeIdleConnections?.();}
 const started=Date.now();
 const poll=setInterval(()=>{
   if(!localClosed||!sharedClosed||activeRequests!==0||operationWorkerBusy||foundationJobs.isWorkerBusy()){
     if(Date.now()-started>30000&&reason!=='update'){clearInterval(poll);console.error('Core drain exceeded 30s; interrupted jobs will require durable reconciliation on next start.');process.exit(1);}
     return;
   }
   clearInterval(poll);
   try{store.close();}catch(e){console.error('SQLite close failed: '+e.message);process.exit(1);return;}
   cleanupLock();process.exit(0);
 },100);
}
process.on('SIGINT',()=>beginShutdown('signal'));
process.on('SIGTERM',()=>beginShutdown('signal'));

server.listen(port, '127.0.0.1', () => {
  if (!demo && !process.env.MAGICARCHIVE_UPDATE_BOOT) {
    for (const c of configs()) {
      if(sharedPeerExists(data,c.projectId))continue;
      try {
        recoverPendingFoundationJournals(store.db, data, c.projectId, c.root);
      } catch {
        // recovery conflicts recorded on session
      }
    }
  }
  if(!demo)try{
    sharedConfig=readSharedListenerConfig(data);
    if(sharedConfig){
      sharedListener=createSharedListener(sharedAuthority,{...sharedConfig,onStart:()=>activeRequests++,onFinish:()=>activeRequests--});
      sharedListener.on('error',()=>{sharedState='error';});
      sharedListener.listen(sharedConfig.port,sharedConfig.bind,()=>{sharedState='listening';});
      sharedState='starting';
    }
  }catch{sharedState='error';}
  console.log('MagicArchive ' + (demo ? 'DEMO ' : '') + 'http://127.0.0.1:' + port + '/#' + token);
});
server.on('error', e => {
  cleanupLock();
  console.error(e.message);
  process.exitCode = 1;
});
