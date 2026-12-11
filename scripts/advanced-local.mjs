// Trusted local desktop only. No arbitrary HTTP route, command, token or URL
// is accepted from an MCP App. Existing Core services keep all contextual gates.
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readLiveServiceLock} from './service-lock.mjs';
import {computeRuntimeFingerprint} from './setup-runtime.mjs';
import {verifyLocalPilotCore} from './pilot-workspace-autostart.mjs';
import {digest} from '../packages/domain/commands.mjs';

const runtime=realpathSync.native(fileURLToPath(new URL('..',import.meta.url)));
const actions=[];
const read=(group,id,title,path,fields='')=>actions.push({group,id,title,path,method:'GET',fields:parseFields(fields)});
const post=(group,id,title,path,fields='',fixed={})=>actions.push({group,id,title,path,method:'POST',fields:parseFields(fields),fixed});
function parseFields(s){return s.split(' ').filter(Boolean).map(x=>{const [key,type='text']=x.split(':');return {key:key.replace(/\?$/,''),type,optional:key.endsWith('?')};});}

read('Codex','codex.list','Consultar todas as preferências','/api/v1/codex','includeDisabled?:bool');
read('Codex','codex.history','Consultar histórico de preferência','/api/v1/codex/history/{preferenceId}','preferenceId:id');
post('Codex','codex.put','Registrar preferência ou revisão','/api/v1/codex','preferenceId:id expectedRevision:int type:enum=rule,preference,hypothesis,context_decision subject:id text:text state:enum=active,disabled');
post('Codex','codex.remove','Remover preferência e histórico ativo','/api/v1/codex/remove','preferenceId:id expectedRevision:int',{confirm:true});
read('Scriptorium','research.list','Consultar fila e reservas locais','/api/v1/research');
read('Scriptorium','research.read','Consultar pesquisa e fontes relatadas','/api/v1/research/{researchId}','researchId:id');
post('Scriptorium','research.enqueue','Propor pesquisa','/api/v1/research','researchId:id question:text impact:int units:int validUntil:text');
post('Scriptorium','research.budget','Configurar reservas locais (não quota do provedor)','/api/v1/research/budget','expectedRevision:int maxReserved:int');
post('Scriptorium','research.transition','Revisar transição de pesquisa','/api/v1/research/transition','researchId:id expectedRevision:int action:text sources?:json');
read('Guilda Global','guild.list','Consultar versões e compatibilidade','/api/v1/global-guild');
read('Guilda Global','guild.approved','Consultar resumos aprovados','/api/v1/global-guild/approved');
read('Guilda Global','guild.adoptions','Consultar adoções do projeto','/api/v1/global-guild/adoptions');
read('Guilda Global','guild.version','Inspecionar versão','/api/v1/global-guild/version','globalId:id version:int');
read('Guilda Global','guild.origin','Inspecionar origem autorizada','/api/v1/global-guild/origin','globalId:id version:int');
post('Guilda Global','guild.stage','Preparar versão generalizada','/api/v1/global-guild','globalId:id expectedVersion:int source:json scope:json title:text competencies:json summary:text license:text reviewedGeneralization:bool');
post('Guilda Global','guild.approve','Aprovar resumo consultivo','/api/v1/global-guild/approve-summary','globalId:id version:int expectedGlobalHash:hash expectedRevision:int trialId:id',{confirmPrivacyLicenseAndGeneralization:true});
post('Guilda Global','guild.revoke','Revogar resumo','/api/v1/global-guild/revoke-summary','globalId:id version:int expectedRevision:int expectedApprovalHash:hash');
post('Guilda Global','guild.adopt','Adotar resumo consultivo','/api/v1/global-guild/adopt-summary','globalId:id version:int expectedGlobalHash:hash expectedApprovalHash:hash expectedRevision:int',{confirmLocalUse:true});
post('Guilda Global','guild.revokeAdoption','Revogar adoção','/api/v1/global-guild/revoke-adoption','globalId:id version:int expectedRevision:int expectedRecordHash:hash');
post('Guilda Global','guild.adapt','Registrar adaptação local','/api/v1/global-guild/adapt','aliasId:id expectedRevision:int globalId:id globalVersion:int expectedGlobalHash:hash localEntityId:id localVersion:int expectedLocalHash:hash reason:text');
read('Câmara','chamber.list','Consultar câmaras','/api/v1/chambers');
read('Câmara','chamber.read','Inspecionar câmara','/api/v1/chambers/read','chamberId:id');
post('Câmara','chamber.prepare','Preparar duas alternativas','/api/v1/chambers','chamberId:id missionId:id planVersion:int planHash:hash alternatives:json allowDirtySource:bool');
post('Câmara','chamber.action','Materializar, observar, comparar ou cancelar','/api/v1/chambers/action','chamberId:id expectedRevision:int action:enum=materialize,observe,compare,cancel alternativeId?:id');
read('Experimentos','controlled.list','Consultar experimentos controlados','/api/v1/controlled-experiments');
read('Experimentos','controlled.read','Inspecionar experimento controlado','/api/v1/controlled-experiments/read','experimentId:id');
post('Experimentos','controlled.prepare','Preparar experimento controlado','/api/v1/controlled-experiments','experimentId:id missionId:id planVersion:int planHash:hash kind:enum=skill,product skill:json objective:text protocol:text permissionProfile:text hostVersion:text');
post('Experimentos','controlled.action','Avançar experimento controlado','/api/v1/controlled-experiments/action','experimentId:id expectedRevision:int action:enum=materialize,start,record,compare,cancel arm?:text sessionId?:text confirmProtocol?:bool');
read('Experimentos','experiment.list','Consultar experimentos de avaliação','/api/v1/experiments');
read('Experimentos','experiment.read','Inspecionar experimento de avaliação','/api/v1/experiments/read','experimentId:id');
post('Experimentos','experiment.prepare','Preparar comparação limitada','/api/v1/experiments','experimentId:id objective:text baselineTrialId:id candidateTrialIds:json maxComparisons:int');
post('Experimentos','experiment.action','Comparar ou cancelar','/api/v1/experiments/action','experimentId:id expectedRevision:int action:enum=compare,cancel candidateTrialId?:id');
read('Worktrees','worktree.list','Consultar recursos geridos','/api/v1/worktrees');
read('Worktrees','worktree.read','Inspecionar recurso','/api/v1/worktrees/read','resourceId:id');
post('Worktrees','worktree.create','Criar worktree gerida','/api/v1/worktrees','resourceId:id missionId:id planVersion:int planHash:hash allowDirtySource:bool');
post('Worktrees','worktree.observe','Observar critérios fixos','/api/v1/worktrees/observe','resourceId:id expectedManifestHash:hash');
post('Worktrees','worktree.integration','Preparar integração de commits confiáveis','/api/v1/worktrees/integration','resourceId:id missionId:id planVersion:int planHash:hash contributions:json',{confirmTrustedCommits:true});
post('Worktrees','worktree.publish','Criar somente branch local de revisão','/api/v1/worktrees/integration/review-branch','resourceId:id expectedRevision:int expectedManifestHash:hash expectedObservationHash:hash',{confirmCreateLocalReviewBranch:true});
post('Worktrees','worktree.tests','Executar testes Unity de código committed confiável','/api/v1/worktrees/unity-tests','resourceId:id expectedRevision:int expectedManifestHash:hash mode:enum=EditMode,PlayMode timeoutSeconds:int',{confirmTrustedCommittedCode:true});
post('Worktrees','worktree.remove','Remover apenas worktree limpa e própria','/api/v1/worktrees/remove','resourceId:id expectedRevision:int expectedManifestHash:hash');
read('Contratos','contract.list','Consultar candidatos a contrato','/api/v1/contracts');
read('Contratos','contract.read','Inspecionar documento versionado','/api/v1/contracts/version','contractId:id version:int');
post('Contratos','contract.stage','Preparar candidato de contrato','/api/v1/contracts','contractId:id expectedVersion:int document:json reason:text');
post('Contratos','contract.evaluate','Avaliar candidato sem ativação','/api/v1/contracts/evaluate','contractId:id version:int expectedHash:hash cases:json');
read('Melhorias do Core','improvement.list','Consultar propostas do Core','/api/v1/core-improvements');
read('Melhorias do Core','improvement.read','Inspecionar proposta','/api/v1/core-improvements/read','proposalId:id');
post('Melhorias do Core','improvement.propose','Preparar proposta de melhoria','/api/v1/core-improvements','proposalId:id researchId:id branch:text baseCommit:text tipCommit:text objective:text riskReview:text');
post('Melhorias do Core','improvement.review','Registrar revisão de melhoria','/api/v1/core-improvements/review','proposalId:id expectedRevision:int expectedHash:hash decision:enum=recommend_independent_review,reject reason:text');
read('Identidade e dispositivos','identity.read','Consultar identidade portátil','/api/v1/project-identity');
post('Identidade e dispositivos','identity.initialize','Criar identidade portátil','/api/v1/project-identity','',{action:'initialize',confirm:true});
post('Identidade e dispositivos','identity.adopt','Adotar identidade versionada','/api/v1/project-identity','expectedIdentityHash:hash',{action:'adopt',confirm:true});
read('Identidade e dispositivos','shared.read','Consultar dispositivos e autoridade','/api/v1/shared-authority');
post('Identidade e dispositivos','shared.test','Testar autoridade pareada','/api/v1/shared-authority','',{action:'test'});
post('Identidade e dispositivos','shared.issue','Emitir descritor privado de pareamento','/api/v1/shared-authority','label:text permission:text',{action:'issue',confirm:true});
post('Identidade e dispositivos','shared.import','Importar descritor privado (cole JSON local)','/api/v1/shared-authority','descriptor:json',{action:'import',confirm:true});
post('Identidade e dispositivos','shared.revoke','Revogar dispositivo autorizado','/api/v1/shared-authority','deviceId:id expectedRevision:int',{action:'revoke',confirm:true});
read('Evidências','pilot.evidence','Gerar recibo do piloto','/api/v1/pilot/evidence','missionOne?:id missionTwo?:id');
read('Evidências','events.export','Exportar eventos sanitizados do projeto','/api/export','cursor?:int limit?:int');
read('Operações','operations.list','Consultar operações','/api/v1/operations','cursor?:id limit?:int');
read('Operações','operations.read','Inspecionar operação','/api/v1/operations/{operationId}','operationId:id');
post('Operações','operations.cancel','Cancelar operação elegível','/api/v1/operations/{operationId}/cancel','operationId:id expectedRevision:int');
post('Operações','operations.reconcile','Reconciliar somente leitura interrompida','/api/v1/operations/{operationId}/reconcile','operationId:id expectedRevision:int reason:text');

export function advancedCatalog(){return actions.map(({path,fixed,...a})=>({...a,confirmationFields:fixed??{},effect:a.method==='POST'?'canonical_local_user_request':'canonical_read'}));}
function safeFile(path,max){const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>max)throw Error('UNSAFE_LOCAL_AUTHORITY_FILE');return readFileSync(path,'utf8');}
function shape(a,values){
 if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).some(k=>!a.fields.some(f=>f.key===k)))throw Error('INVALID_ADVANCED_FIELDS');
 const out={};
 for(const f of a.fields){const v=values[f.key];if(v===undefined&&f.optional)continue;if(v===undefined)throw Error('Campo obrigatório: '+f.key);
  if(f.type==='int'&&(!Number.isSafeInteger(v)||v<0)||f.type==='bool'&&typeof v!=='boolean'||f.type==='id'&&(typeof v!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(v))||f.type==='hash'&&(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))||f.type==='text'&&(typeof v!=='string'||!v.trim()||v.length>12000)||f.type.startsWith('enum=')&&!f.type.slice(5).split(',').includes(v))throw Error('Campo inválido: '+f.key);
  out[f.key]=v;
 }
 return out;
}
export function prepareAdvanced({projectId,action,values}){
 if(!/^project-[a-f0-9]{16}$/.test(projectId??''))throw Error('INVALID_PROJECT');
 const a=actions.find(a=>a.id===action);if(!a)throw Error('INVALID_ADVANCED_ACTION');
 const fields=shape(a,values);
 let path=a.path.replace(/\{([a-zA-Z]+)\}/g,(_,key)=>{const v=fields[key];delete fields[key];return encodeURIComponent(v);});
 const q=new URLSearchParams({project:projectId});
 if(a.method==='GET'){for(const [k,v] of Object.entries(fields))q.set(k,String(v));}
 const body=a.method==='POST'?{...fields,...a.fixed}:null;
 const binding={projectId,action,method:a.method,path:path+'?'+q,body};
 return {binding,previewHash:digest(binding),title:a.title,mutation:a.method==='POST'};
}
export async function runAdvanced({dataDir,projectId,action,values,expectedPreviewHash,localConfirmed=false}){
 const prepared=prepareAdvanced({projectId,action,values});
 if(prepared.mutation&&(localConfirmed!==true||expectedPreviewHash!==prepared.previewHash))throw Error('EXACT_LOCAL_CONFIRMATION_REQUIRED');
 const data=realpathSync.native(resolve(dataDir)),cfg=JSON.parse(safeFile(join(data,'projects',projectId+'.json'),65536));
 const lock=readLiveServiceLock(data);
 if(cfg.projectId!==projectId||lock?.status!=='live'||lock.demo||!Number.isInteger(lock.port)||lock.port<1||lock.port>65535||(cfg.port??47831)!==lock.port)throw Error('CORE_IDENTITY_UNVERIFIED');
 if(!await verifyLocalPilotCore({...cfg,port:lock.port,sourceCommit:cfg.sourceCommit??'activated'},lock))throw Error('CORE_IDENTITY_UNVERIFIED');
 const token=safeFile(join(data,'token'),256).trim();if(!/^[a-f0-9]{64}$/.test(token))throw Error('LOCAL_AUTHORITY_UNAVAILABLE');
 const base='http://127.0.0.1:'+lock.port,headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const health=await fetch(base+'/api/health/fast',{headers,redirect:'error',signal:AbortSignal.timeout(5000)}).then(x=>x.json());
 if(!health.ok||health.identityVerified!==true||health.bootId!==lock.bootId||health.runtimeFingerprint!==computeRuntimeFingerprint(runtime)||realpathSync.native(health.installRoot)!==runtime)throw Error('CORE_IDENTITY_UNVERIFIED');
 const b=prepared.binding;
 const response=await fetch(base+b.path,{headers,method:b.method,redirect:'error',signal:AbortSignal.timeout(360000),...(b.body?{body:JSON.stringify(b.body)}:{})});
 const result=await response.json();return {ok:response.ok,status:response.status,action,projectId,previewHash:prepared.previewHash,result};
}
// No standalone command-line entry point for privileged calls. Setup imports
// this module only through its local graphical broker.
