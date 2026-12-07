import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openStore} from '../apps/local-service/store.mjs';
import {isProcessAlive} from '../scripts/service-lock.mjs';
import {preparePilot} from '../scripts/pilot.mjs';
import {validatePilotReceipt} from '../scripts/pilot-resume.mjs';
import {restorePilotWorkspace} from '../scripts/pilot-workspace-restore.mjs';
import {registerAppMcp,restoreAppMcp} from '../scripts/pilot-app-mcp.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
function distribution(root,commit){
 const files={'package.json':'{"version":"0.8.2"}','RELEASE_MANIFEST.json':JSON.stringify({schemaVersion:1,version:'0.8.2',buildMode:'candidate',publication:{state:'blocked'},trackedClean:true,sourceCommit:commit}),'apps/local-service/server.mjs':'fixture','apps/dashboard/dist/index.html':'fixture','packages/mcp-server/index.mjs':'fixture','packages/mcp-server/pilot-app-bridge.mjs':'fixture','scripts/pilot.mjs':'fixture'};
 for(const [p,v]of Object.entries(files)){mkdirSync(dirname(join(root,p)),{recursive:true});writeFileSync(join(root,p),v);}
 writeFileSync(join(root,'SHA256SUMS.txt'),Object.entries(files).map(([p,v])=>hash(v)+'  '+p).join('\n')+'\n');
}
test('Safe verified replacement creates new isolated pilot, preserves other servers and permits explicit rollback',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-reinstall-')),root=join(base,'project'),parent=join(base,'pilots'),oldCore=join(base,'old'),newCore=join(base,'new'),home=join(base,'home');
 try{
  mkdirSync(join(root,'.agents'),{recursive:true});mkdirSync(parent);mkdirSync(home);
  distribution(oldCore,'a'.repeat(40));distribution(newCore,'b'.repeat(40));
  const cfg=join(root,'.agents','mcp_config.json');writeFileSync(cfg,'{"mcpServers":{"other":{"command":"keep"}}}');
  const opts={projectRoot:root,dataParent:parent,confirmDisposable:true};
  const old=preparePilot({...opts,installRoot:oldCore});writeFileSync(join(old.data,'preserve.txt'),'old learning');
  assert.throws(()=>preparePilot({...opts,installRoot:newCore}),/already contains/);
  writeFileSync(join(old.data,'service.lock'),'{}');assert.throws(()=>preparePilot({...opts,installRoot:newCore,replaceVerifiedPilot:true}),/SERVICE_LOCK/);rmSync(join(old.data,'service.lock'));
  writeFileSync(join(old.data,'service.lock'),JSON.stringify({pid:process.pid}));assert.throws(()=>preparePilot({...opts,installRoot:newCore,replaceVerifiedPilot:true}),/SERVICE_LOCK/);rmSync(join(old.data,'service.lock'));
  const child=spawnSync(process.execPath,['-p','process.pid'],{encoding:'utf8'});assert.equal(child.status,0);const dead=Number(child.stdout.trim());assert.equal(isProcessAlive(dead),false);writeFileSync(join(old.data,'service.lock'),JSON.stringify({pid:dead}));
  const next=preparePilot({...opts,installRoot:newCore,replaceVerifiedPilot:true});assert(next.previousPilot.orphanRecovery.archived);assert(existsSync(next.previousPilot.orphanRecovery.archivePath));assert(!existsSync(join(old.data,'service.lock')));assert.notEqual(next.data,old.data);assert.equal(next.previousPilot.data,old.data);assert.equal(readFileSync(join(old.data,'preserve.txt'),'utf8'),'old learning');assert(existsSync(join(next.data,'workspace-mcp-before.json')));
  assert.equal(JSON.parse(readFileSync(cfg,'utf8')).mcpServers.other.command,'keep');
  const globalOpts={home,dataParent:parent,confirm:true};
  registerAppMcp({...globalOpts,installRoot:oldCore});const globalPath=join(home,'.gemini','config','mcp_config.json');
  const add=JSON.parse(readFileSync(globalPath,'utf8'));add.mcpServers.other={command:'keep-global'};writeFileSync(globalPath,JSON.stringify(add));
  assert.throws(()=>registerAppMcp({...globalOpts,installRoot:newCore}),/UPGRADE_OPT_IN/);
  const updated=registerAppMcp({...globalOpts,installRoot:newCore,upgradeVerified:true});assert.equal(updated.upgraded,true);assert.equal(JSON.parse(readFileSync(globalPath,'utf8')).mcpServers.other.command,'keep-global');
  restoreAppMcp(globalOpts);const restored=JSON.parse(readFileSync(globalPath,'utf8'));assert.equal(restored.mcpServers.other.command,'keep-global');assert.equal(restored.mcpServers['magicarchive-pilot'],undefined);
  const nextReceipt=join(next.data,'pilot-receipt.json');assert.throws(()=>restorePilotWorkspace(nextReceipt,{dataParent:parent,installRoot:newCore}),/OPT_IN/);
  assert.equal(restorePilotWorkspace(nextReceipt,{dataParent:parent,installRoot:newCore,confirm:true}).previousPilotRestored,true);
  assert.equal(validatePilotReceipt(join(old.data,'pilot-receipt.json'),{dataParent:parent,installRoot:oldCore}).config,old.config);
  assert(existsSync(next.config));
 }finally{rmSync(base,{recursive:true,force:true});}
});

test('Verified replacement transfers local archive then restores the previous workspace binding without touching old data',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-reinstall-acervo-')),root=join(base,'project'),parent=join(base,'pilots'),oldCore=join(base,'old'),newCore=join(base,'new');
 try{
  mkdirSync(root);mkdirSync(parent);distribution(oldCore,'a'.repeat(40));distribution(newCore,'b'.repeat(40));
  const opts={projectRoot:root,dataParent:parent,confirmDisposable:true};
  const old=preparePilot({...opts,installRoot:oldCore});
  const st=openStore(join(old.data,'events.sqlite'));
  st.db.prepare('INSERT INTO learning_curation_revisions VALUES(?,?,?,?,?)').run(old.projectId,'proposal',1,'hash','historic');st.close();
  mkdirSync(join(old.data,'artifacts'));writeFileSync(join(old.data,'artifacts','proof.txt'),'original');
  writeFileSync(join(old.data,'token'),'old-secret');
  const fresh=preparePilot({...opts,installRoot:newCore,replaceVerifiedPilot:true,transferAcervo:true});
  assert(fresh.continuity);assert.notEqual(fresh.data,old.data);
  assert(!existsSync(join(fresh.data,'token')));
  const report=JSON.parse(readFileSync(join(fresh.data,'continuity-report.json'),'utf8'));
  assert(report.learningProvidersVerified.some(x=>x.id==='learning_curation_revisions'&&x.rows===1));
  assert.equal(readFileSync(join(fresh.data,'artifacts','proof.txt'),'utf8'),'original');
  assert.equal(validatePilotReceipt(join(fresh.data,'pilot-receipt.json'),{dataParent:parent,installRoot:newCore}).projectId,old.projectId);
  restorePilotWorkspace(join(fresh.data,'pilot-receipt.json'),{dataParent:parent,installRoot:newCore,confirm:true});
  assert.equal(validatePilotReceipt(join(old.data,'pilot-receipt.json'),{dataParent:parent,installRoot:oldCore}).projectId,old.projectId);
  assert.equal(readFileSync(join(old.data,'token'),'utf8'),'old-secret');
 }finally{rmSync(base,{recursive:true,force:true})}
});
