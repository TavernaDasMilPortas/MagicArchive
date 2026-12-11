// Browser integration against a real built local service and real Git fixture.
// No Antigravity, Unity Editor, model invocation or final acceptance is claimed.
import assert from 'node:assert/strict';
import {diagnosePilot} from './pilot-diagnose.mjs';
import {exerciseNativePortal} from './ci-native-portal-smoke.mjs';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
const {chromium}=await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
const dir=mkdtempSync(join(tmpdir(),'ma-browser-')),data=join(dir,'data'),root=join(dir,'project');
const sha=x=>createHash('sha256').update(x).digest('hex'),delay=ms=>new Promise(r=>setTimeout(r,ms));
let child,browser;
try{
 mkdirSync(join(data,'projects'),{recursive:true});mkdirSync(join(root,'src'),{recursive:true});writeFileSync(join(root,'src/main.ts'),'export const value = 1;\n');
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8',timeout:5000});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 git('init');git('config','user.name','CI fixture');git('config','user.email','ci@example.invalid');git('config','core.autocrlf','false');git('add','.');git('commit','-m','fixture baseline');
 writeFileSync(join(root,'src/other.ts'),'export class FixtureConsumer {}\n');git('add','.');git('commit','-m','second synthetic source');
 const baseline=git('rev-parse','HEAD');
 const listener=createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const base='http://127.0.0.1:'+port,p='project-0123456789abcdef',agent='b'.repeat(64),config=join(data,'projects',p+'.json');
 writeFileSync(config,JSON.stringify({projectId:p,root,data,port,token:agent,pilot:true,allowUnityBatchmode:false}));
 const env={...process.env,MAGICARCHIVE_DATA:data,MAGICARCHIVE_CONFIG:config,MAGICARCHIVE_PORT:String(port)};
 child=spawn(process.execPath,['apps/local-service/server.mjs'],{env,stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',x=>{if(output.length<10000)output+=x});child.stderr.on('data',x=>{if(output.length<10000)output+=x});
 for(let i=0;i<100&&!output.includes('http://');i++){if(child.exitCode!==null)throw Error('Core exited before browser test');await delay(100)}
 assert(output.includes('http://'),'Core never reached local listen');
 const admin=readFileSync(join(data,'token'),'utf8').trim();
 async function api(path,token=admin,body){
  const res=await fetch(base+path+(path.includes('?')?'&':'?')+'project='+p,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  const payload=await res.json();return {status:res.status,payload};
 }
 function mcp(name,args){
  const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})+'\n';
  const proc=spawnSync(process.execPath,[resolve('packages/mcp-server/index.mjs')],{cwd:root,env,input,encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024});
  assert.equal(proc.status,0,'MCP process failed');
  const r=JSON.parse(proc.stdout.trim());assert(!r.error&&!r.result.isError,'MCP call failed: '+name);
  return JSON.parse(r.result.content[0].text);
 }
 // A global or wrong-workspace MCP process must never expose project content.
 const unbound=(messages,extra={})=>spawnSync(process.execPath,[resolve('packages/mcp-server/index.mjs')],{cwd:dir,env:{...env,...extra},input:messages.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n',encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024}).stdout.trim().split('\n').map(line=>JSON.parse(line));
 const probe=unbound([{id:1,method:'tools/list'},{id:2,method:'tools/call',params:{name:'get_foundation_status',arguments:{}}},{id:3,method:'tools/call',params:{name:'propose_foundation',arguments:{}}}]);
 assert.equal(probe[0].result.tools.length,3);assert.equal(JSON.parse(probe[1].result.content[0].text).scope,'diagnostic_only');assert(!JSON.stringify(probe[1]).includes(p));assert.equal(probe[2].result.isError,true);
 const expired=unbound([{id:1,method:'tools/list'}],{MAGICARCHIVE_DIAGNOSTIC_UNTIL:String(Date.now()-1000)});assert(expired[0].error);
 const diagnostic=await diagnosePilot(config);assert.equal(diagnostic.passed,true,'stdio initialize/list/three Core calls');assert.equal(diagnostic.hostDiscovery,'not_tested');
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'}),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
 await page.goto(base+'/#'+admin);await page.waitForFunction(project=>document.querySelector('#project-select')?.value===project,p,{timeout:15000});
 const nav=page.getByRole('navigation',{name:'Inventário Arcano de Ferramentas'});
 const open=async label=>{const b=nav.getByRole('button',{name:new RegExp('^'+label)});await b.click();await page.getByRole('dialog').waitFor({state:'visible'});assert.equal(await b.getAttribute('aria-expanded'),'true');return page.getByRole('dialog')};
 const close=async()=>{await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'})};
 for(const label of ['Entidades','Fundação','Corresp\\.','Missões','Grimórios','Grande Biblioteca','Scriptorium','Academia','Guardiões','Crônica','Diagnóstico']){
  const panel=await open(label);assert(await panel.getByRole('heading',{level:2}).count()===1,'Drawer title missing');await close();
 }
 // The catalog separates definitions from observed execution and scene decor.
 let entityPanel=await open('Entidades');
 await entityPanel.getByLabel('Composição da biblioteca').waitFor();
 await entityPanel.getByRole('region',{name:'Catálogo de definições'}).waitFor();
 await entityPanel.getByLabel('Filtrar entidades').fill('nonexistent-fixture-name');
 await entityPanel.getByText('Nenhuma entidade corresponde aos filtros atuais.').waitFor();
 await close();
 // Foundation must explain why an incomplete proposal cannot be installed.
 const foundationPanel=await open('Fundação');
 await foundationPanel.getByRole('button',{name:'Iniciar Fundação',exact:true}).click();
 await foundationPanel.getByText('Delimitação guiada',{exact:true}).waitFor();
 const guide=mcp('get_foundation_guidance',{});
 mcp('submit_foundation_guidance',{guidanceId:guide.guidanceId,expectedGuidanceHash:guide.guidanceHash,inventoryHash:guide.inventoryHash??guide.inventory?.inventoryHash,rootScopes:[{path:'src',classification:'authored_candidate',reason:'Fixture project sources',evidenceRefs:['src/main.ts'],systemName:'Fixture Core'}],focusPaths:['src'],summary:'Scope fixture source'});
 const scoped=mcp('get_foundation_guidance',{});
 const prepared=mcp('prepare_foundation_guild_plan',{guidanceId:scoped.guidanceId,expectedGuidanceHash:scoped.guidanceHash});
 const planning=prepared.guildPlanning;
 mcp('submit_foundation_guild_plan',{guidanceId:prepared.guidanceId,expectedGuidanceHash:prepared.guidanceHash,discoveryDigest:planning.discoveryDigest,groups:planning.systems.map((sys,i)=>({id:'artifice-fixture-owner-'+i,name:'Responsável '+sys.name,systemIds:[sys.id],justification:'Responsável por '+sys.rootPath+' conforme os arquivos observados',evidenceRefs:[sys.observedPaths[0]]}))});
 await foundationPanel.getByRole('button',{name:'Compor proposta guiada'}).click();
 const approveButton=foundationPanel.getByRole('button',{name:/Aprovar Proposta/});await approveButton.waitFor({state:'visible'});assert.equal(await approveButton.isDisabled(),true);
 await foundationPanel.getByRole('navigation',{name:'Seções da Fundação'}).getByRole('button',{name:'Guilda e revisão'}).click();
 await foundationPanel.getByLabel('Buscar entidade').fill('nonexistent-fixture-review');
 await foundationPanel.getByText('Nenhuma entidade corresponde aos filtros.').waitFor();
 await foundationPanel.getByLabel('Buscar entidade').fill('');
 await foundationPanel.getByLabel('Estado da revisão').selectOption('pending');
 const compactStatus=mcp('get_foundation_status',{});
 assert.equal(compactStatus.view,'compact_summary');
 const pending=mcp('get_foundation_status',{full:true}).session;
 const rejected=await api('/api/foundation/revise',agent,{baseProposalHash:pending.proposal.proposalHash,summary:'invalid synthetic revision',evidenceRefs:['src/main.ts'],systemRefinements:[{action:'upsert',system:{id:'bad'}}]});assert.equal(rejected.status,400);assert.equal(rejected.payload.code,'REVISION_SCHEMA_INVALID');
 const review={baseProposalHash:pending.proposal.proposalHash,summary:'Synthetic browser fixture review',evidenceRefs:['src/main.ts'],semanticReviews:pending.qualityReport.semanticReview.requiredEntities.map(entity=>({entityId:entity.entityId,status:'limited',summary:'Synthetic static fixture inspected',evidenceRefs:['src/main.ts'],scenarios:['Preserve source during preview'],gaps:['Host runtime unavailable in this fixture']}))};
 async function revisionJob(revision){const queued=mcp('queue_foundation_revision',{requestKey:randomUUID(),revision});for(let i=0;i<80;i++){const result=mcp('get_foundation_revision_job',{jobId:queued.jobId,includeResult:true});if(result.state==='completed')return result;assert(['queued','running'].includes(result.state),JSON.stringify(result.error));await delay(150);}throw Error('Revision job did not complete');}
 const dry=await revisionJob({...review,dryRun:true});assert.equal(dry.result.dryRun,true);assert.equal(mcp('get_foundation_status',{full:true}).session.proposal.proposalVersion,pending.proposal.proposalVersion);
 await revisionJob(review);
 const reviewed=mcp('get_foundation_status',{full:true}).session;
 assert.equal(reviewed.qualityReport.semanticReview.complete,true);
 // Review coverage alone must not bypass the new operational profile. Resolve
 // fixture skill findings with real source locations, then review affected entities.
 const blockers=reviewed.qualityReport.operationalRubric?.findings?.filter(x=>x.blocking)??[];
 if(blockers.length){
  assert.equal(reviewed.qualityReport.foundationSummary.eligibleForApproval,false);
  assert(blockers.every(x=>x.code==='V5_DISTINCT_OPERATIONAL_SCENARIOS'),'Unexpected fixture rubric blockers: '+JSON.stringify(blockers));
  const ids=[...new Set(blockers.map(x=>x.entityId))];
  await revisionJob({baseProposalHash:reviewed.proposal.proposalHash,summary:'Provide distinct source-backed fixture scenarios',evidenceRefs:['src/main.ts','src/other.ts'],skillRefinements:ids.map(id=>({id,concreteScenarios:[{situation:'Change exported value in src/main.ts',validAction:'Inspect exported value and its imports; verify expected value using a focused test.',invalidAction:'Change the export without checking consumers.'},{situation:'Modify FixtureConsumer in src/other.ts',validAction:'Inspect class declaration and usages; verify construction and compilation.',invalidAction:'Assert runtime correctness without running tests.'}]}))});
  const refined=mcp('get_foundation_status',{full:true}).session;
  assert.equal(refined.qualityReport.operationalRubric.blockingCount,0);
  await revisionJob({baseProposalHash:refined.proposal.proposalHash,summary:'Review updated fixture entities',evidenceRefs:['src/main.ts','src/other.ts'],semanticReviews:refined.qualityReport.semanticReview.requiredEntities.map(entity=>({entityId:entity.entityId,status:'limited',summary:'Synthetic fixture source inspected',evidenceRefs:['src/main.ts'],scenarios:['Verify source contracts'],gaps:['Runtime unavailable']}))});
 }
 await foundationPanel.getByText('Revisão persistente',{exact:true}).waitFor();
 await approveButton.waitFor({state:'visible'});
 await foundationPanel.getByText('Confira o resumo das consequências e aprove somente se estiver de acordo.',{exact:true}).waitFor({state:'visible',timeout:15000});
 const consequencesCheckbox=foundationPanel.getByRole('checkbox',{name:/Confirmo que examinei os diffs/});
 await consequencesCheckbox.and(foundationPanel.locator('input:enabled')).waitFor({state:'visible',timeout:15000});
 assert.equal(await consequencesCheckbox.isEnabled(),true);
 assert.equal(await approveButton.isDisabled(),true,'Aprovar Proposta must stay disabled before explicit consequences confirmation');
 await consequencesCheckbox.check();
 await approveButton.and(foundationPanel.locator('button:enabled')).waitFor({state:'visible',timeout:15000});
 assert.equal(await approveButton.isEnabled(),true,'Aprovar Proposta must enable after explicit consequences confirmation');
 await consequencesCheckbox.uncheck();
 assert.equal(await approveButton.isDisabled(),true,'Aprovar Proposta must return to disabled when confirmation is unchecked');
 await close();
 // The live V6 shell opens the operational Desk by default. Exercise that
 // real navigation before testing the optional visual Library controls.
 const viewSwitch=page.getByRole('group',{name:'Visualização principal'});
 const desk=viewSwitch.getByRole('button',{name:'Mesa do Arquimago',exact:true});
 const library=viewSwitch.getByRole('button',{name:'Biblioteca visual',exact:true});
 await page.getByRole('region',{name:'Mesa do Arquimago'}).waitFor({state:'visible'});
 assert.equal(await desk.getAttribute('aria-pressed'),'true');
 await library.click();
 assert.equal(await library.getAttribute('aria-pressed'),'true');
 await page.locator('.world-canvas').waitFor({state:'visible'});
 for(const viewport of [{width:1440,height:900},{width:800,height:700},{width:390,height:844}]){
 await page.setViewportSize(viewport);await page.getByRole('button',{name:'Ajustar Tudo',exact:true}).click();
 const labels=page.getByRole('button',{name:'Rótulos',exact:true});const previous=await labels.getAttribute('aria-pressed');await labels.click();assert.notEqual(await labels.getAttribute('aria-pressed'),previous);await labels.click();
 const canvas=await page.locator('.world-canvas').boundingBox(),dock=await nav.boundingBox();assert(canvas&&dock&&canvas.y+canvas.height<=dock.y+1,'Tool dock must not cover canvas');
 if(process.env.MA_SCREENSHOT_DIR){mkdirSync(process.env.MA_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:join(process.env.MA_SCREENSHOT_DIR,'library-'+viewport.width+'.png')});}
 const ui=await open('Fundação');await ui.getByRole('navigation',{name:'Seções da Fundação'}).waitFor();const bounds=await ui.locator('.drawer-panel').boundingBox();assert(bounds&&bounds.width<=viewport.width+1&&bounds.height<=viewport.height+1);
 if(process.env.MA_SCREENSHOT_DIR)await page.screenshot({path:join(process.env.MA_SCREENSHOT_DIR,'foundation-'+viewport.width+'.png')});await close();
 }
 await page.setViewportSize({width:1440,height:900});
 await desk.click();
 await page.getByRole('region',{name:'Mesa do Arquimago'}).waitFor({state:'visible'});
 assert.equal(await desk.getAttribute('aria-pressed'),'true');
 // A real mission from the UI is read and planned over actual stdio MCP.
 let panel=await open('Missões');
 await panel.getByText('Criar missão',{exact:true}).click();await panel.getByLabel('Objetivo',{exact:true}).fill('Browser fixture mission');
 await panel.getByLabel('Escopo incluído (um caminho relativo por linha)').fill('src');
 await panel.getByRole('button',{name:'Criar marco'}).click();await panel.getByText('Browser fixture mission',{exact:true}).first().waitFor({state:'visible'});
 const listed=await api('/api/v1/missions');assert.equal(listed.status,200);const mission=listed.payload.items.find(m=>m.objective==='Browser fixture mission');assert(mission);
 const plan=mcp('revise_mission_plan',{missionId:mission.missionId,expectedRevision:mission.revision,expectedVersion:0,reason:'CI integration fixture',idempotencyKey:randomUUID(),plan:{tasks:[{id:'one',title:'Verify fixture',weight:1,dependsOn:[],criteria:[{id:'exact',description:'Exact baseline bytes',type:'technical',check:{kind:'file_sha256',path:'src/main.ts',sha256:sha('export const value = 1;\n')}}]}]}});
 assert.equal(plan.plan.baseline.commit,baseline);
 const strategy=mcp('plan_orchestration',{missionId:mission.missionId});assert.equal(strategy.executionAuthorized,false);
 assert.equal((await api('/api/v1/worktrees',agent)).status,403);
 assert.equal((await api('/api/v1/tool-forge/uses',agent)).status,403);
 assert.equal((await api('/api/v1/controlled-experiments',agent)).status,403);
 assert.equal((await api('/api/v1/global-guild/adoptions',agent)).status,403);
 // UI creates a real managed worktree and invokes Core observation.
 const chamber=panel.locator('section.entry').filter({has:page.getByText('Câmara · worktrees e integração',{exact:true})});
 await chamber.getByRole('button',{name:'Atualizar worktrees'}).click();
 const select=chamber.getByLabel('Missão planejada');
 await select.locator('option').filter({hasText:'Browser fixture mission'}).waitFor({state:'attached'});
 await select.selectOption(mission.missionId);
 await chamber.getByRole('button',{name:'Criar worktree limpa'}).click();
 await chamber.getByRole('button',{name:'Observar critérios fixos'}).waitFor({state:'visible',timeout:20000});
 await chamber.getByRole('button',{name:'Observar critérios fixos'}).click();
 await chamber.getByText('one · exact: matched',{exact:true}).waitFor({state:'visible'});
 assert.equal(git('rev-parse','HEAD'),baseline);assert.equal(git('status','--porcelain'),'');
 await close();await page.reload();await page.waitForFunction(project=>document.querySelector('#project-select')?.value===project,p,{timeout:15000});
 panel=await open('Missões');await panel.getByText('Browser fixture mission',{exact:true}).first().waitFor({state:'visible'});
 const resumed=mcp('resume_mission',{missionId:mission.missionId});assert.equal(resumed.mission.missionId,mission.missionId);
 assert.equal(resumed.mission.plan.hash,plan.plan.hash);assert.equal(resumed.baselineChanged,false);
 await close();
 // New panels are real local-user views, not static buttons.
 panel=await open('Academia');await panel.getByText('Academia · experimentos controlados',{exact:true}).waitFor({state:'visible'});await close();
 panel=await open('Guardiões');await panel.getByText('Forja · pedidos de uso em missão',{exact:true}).waitFor({state:'visible'});await close();
 panel=await open('Grande Biblioteca');await panel.getByText('Grande Biblioteca · aprovação e adoção de resumos',{exact:true}).waitFor({state:'visible'});await close();
 await exerciseNativePortal(context,{projectId:p,port,mcp,screenshotDir:process.env.MA_SCREENSHOT_DIR,decideIntent:async action=>{
   const {intent}=mcp('get_current_task_intent',{missionId:mission.missionId,taskId:'one'});
   assert(intent);
   if(action==='inspect')return intent;
   const local=await api('/api/v1/human-intents?decisionPreview=1&intentId='+encodeURIComponent(intent.intentId));assert.equal(local.status,200);
   const decision={intentId:intent.intentId,expectedRevision:intent.revision,previewHash:intent.previewHash,decisionNonce:local.payload.decisionNonce,decision:'approve'};
   const denied=await api('/api/v1/human-intents/decide',agent,decision);assert.equal(denied.status,403);
   const accepted=await api('/api/v1/human-intents/decide',admin,decision);assert.equal(accepted.status,200,JSON.stringify(accepted.payload));
   return accepted.payload;
 } });
 const pilotReport=await api('/api/v1/pilot/evidence');assert.equal(pilotReport.status,200);assert.equal(pilotReport.payload.projectId,p);assert.equal(pilotReport.payload.foundation.readyToMaterialize,false);assert.equal(pilotReport.payload.hostDiscovery,'not_tested');assert.equal((await api('/api/v1/pilot/evidence',agent)).status,403);
 // Disposable fixture reconciliation, approval, and separate materialization flow.
 mkdirSync(join(root,'docs/magicarchive'),{recursive:true});
 writeFileSync(join(root,'docs/magicarchive/architecture-map.json'),JSON.stringify({custom:'keep-me',systems:[]},null,2)+'\n');
 const reconPanel=await open('Fundação');
 await reconPanel.getByText('Reconciliação de Conflitos e Artefatos Existentes',{exact:true}).waitFor({state:'visible',timeout:15000});
 await reconPanel.getByText('1 conflito(s) bloqueante(s)',{exact:true}).waitFor({state:'visible',timeout:15000});
 const reconApproveBtn=reconPanel.getByRole('button',{name:/Aprovar Proposta/});
 const reconConsequencesCheckbox=reconPanel.getByRole('checkbox',{name:/Confirmo que examinei os diffs/});
 assert.equal(await reconConsequencesCheckbox.isDisabled(),true);
 assert.equal(await reconApproveBtn.isDisabled(),true);
 await reconPanel.getByRole('radio',{name:/Preservar existente/}).check();
 await reconPanel.getByText('Sem conflitos bloqueantes',{exact:true}).waitFor({state:'visible',timeout:15000});
 assert.equal(await reconApproveBtn.isDisabled(),true,'Aprovar Proposta must stay disabled until consequences are confirmed');
 await reconConsequencesCheckbox.and(reconPanel.locator('input:enabled')).waitFor({state:'visible',timeout:15000});
 await reconConsequencesCheckbox.check();
 await reconApproveBtn.and(reconPanel.locator('button:enabled')).waitFor({state:'visible',timeout:15000});
 assert.equal(await reconApproveBtn.isEnabled(),true);
 await reconApproveBtn.click();
 await reconPanel.getByText('2. Materialização Separada na Academia',{exact:true}).waitFor({state:'visible',timeout:15000});
 const materializeBtn=reconPanel.getByRole('button',{name:'Materializar na Academia',exact:true});
 await materializeBtn.waitFor({state:'visible'});
 assert.equal(await materializeBtn.isDisabled(),true,'Materializar na Academia must stay disabled before separate confirmation');
 const materializeCheckbox=reconPanel.getByRole('checkbox',{name:/Confirmo separadamente a escrita em disco/});
 await materializeCheckbox.check();
 assert.equal(await materializeBtn.isEnabled(),true);
 await materializeBtn.click();
 await reconPanel.getByText('Recibo de Materialização',{exact:true}).waitFor({state:'visible',timeout:15000});
 assert.equal(JSON.parse(readFileSync(join(root,'docs/magicarchive/architecture-map.json'),'utf8')).custom,'keep-me');
 await close();
 assert.equal(errors.length,0,'Uncaught browser error: '+errors.join('; '));
 console.log('Browser + Core + MCP + Git fixture integration passed; host/Unity/Consagracao not executed.');
}finally{
 if(browser)await browser.close();
 if(child&&child.exitCode===null){const done=once(child,'close');child.kill();await done}
 rmSync(dir,{recursive:true,force:true});
}
