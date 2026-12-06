import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openToolForge} from '../apps/local-service/services/tool-forge.mjs';
const file=(path,content)=>({path,content,sha256:createHash('sha256').update(content).digest('hex')});
const schema={type:'object',properties:{},required:[],additionalProperties:false};
const a=file('index.mjs','export const inspect=()=>({});'),b=file('test.mjs','export const testMarker=1;');
const request={expectedVersion:0,manifest:{toolId:'inspector',title:'Inspector',purpose:'Inspect data',runtime:'node',entrypoint:a.path,origin:'fixture',license:'MIT',dependencies:[],permissions:{readPaths:['Assets'],writePaths:[],network:false},risk:'R0',timeoutMs:1000,maxMemoryMiB:64,inputSchema:schema,outputSchema:schema,tests:[b.path]},files:[a,b]};
test('P09: immutable project-scoped tool staging verifies source and never grants execution',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-engineering-tool-'));let store=openStore(join(dir,'db'));
 const agent={kind:'project_agent',principalId:'agent:p',projectId:'p'},user={kind:'local_user',principalId:'local-user',projectId:'p'},other={...agent,projectId:'q'};
 try{
  let forge=openToolForge(store.db);const first=forge.stage(agent,request);
  assert.equal(first.version,1);assert.equal(first.executionAuthorized,false);assert.deepEqual(first.effectivePermissions,{readPaths:[],writePaths:[],network:false});
  assert.equal(forge.stage(agent,{...request,files:[b,a]}).packageHash,first.packageHash);
  assert.throws(()=>forge.stage(agent,{...request,files:[{...a,content:'tampered'},b]}),{code:'INTEGRITY_FAILED'});
  assert.throws(()=>forge.stage(agent,{...request,manifest:{...request.manifest,entrypoint:'../escape.mjs'}}),{code:'INVALID_INPUT'});
  assert.throws(()=>forge.stage(agent,{...request,manifest:{...request.manifest,dependencies:[{path:'missing.mjs',sha256:a.sha256}]}}),{code:'INTEGRITY_FAILED'});
  assert.throws(()=>forge.stage(agent,{...request,manifest:{...request.manifest,permissions:{readPaths:[],writePaths:[],network:true}}}),{code:'POLICY_DENIED'});
  assert.throws(()=>forge.stage(agent,{...request,manifest:{...request.manifest,title:'Changed'}}),{code:'REVISION_CONFLICT'});
  const second=forge.stage(agent,{...request,expectedVersion:1,manifest:{...request.manifest,title:'Changed'}});
  assert.equal(second.version,2);assert.notEqual(second.packageHash,first.packageHash);
  assert.equal(forge.list(other).items.length,0);assert.throws(()=>forge.read(other,'inspector',1),{code:'NOT_FOUND'});
  assert.throws(()=>forge.source(agent,'inspector',1,'index.mjs'),{code:'POLICY_DENIED'});
  assert.equal(forge.source(user,'inspector',1,'index.mjs').content,a.content);
  store.close();store=openStore(join(dir,'db'));forge=openToolForge(store.db);
  assert.equal(forge.read(agent,'inspector',1).packageHash,first.packageHash);
  store.db.prepare("UPDATE engineering_tool_versions SET package_hash=? WHERE project_id='p' AND version=1").run('0'.repeat(64));
  assert.throws(()=>forge.read(agent,'inspector',1),{code:'INTEGRITY_FAILED'});
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
