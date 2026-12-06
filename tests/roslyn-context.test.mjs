import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareRoslynContext,inspectRoslyn} from '../scripts/roslyn-inspect.mjs';
test('P07: bounded context respects asmdef, sources, references and missing coverage',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-roslyn-')),root=join(dir,'project');mkdirSync(join(root,'Assets'),{recursive:true});
 try{
  const p=join(root,'Assets/Test.cs');writeFileSync(p,'class Test {}');writeFileSync(join(root,'Assets/Test.asmdef'),'{"name":"Test"}');
  const manifest={schemaVersion:1,origin:'explicit_local_context',unityVersion:'6000.3.0f1',assemblyName:'Test',asmdef:'Assets/Test.asmdef',sources:['Assets/Test.cs'],references:[{root:'editor',path:'Managed/Missing.dll'}],defines:['UNITY_EDITOR'],languageVersion:'9.0',allowUnsafe:false,unsupportedOptions:false,omitted:0};
  const c=prepareRoslynContext({root,manifest});assert.equal(c.request.sources.length,1);assert.equal(c.evidence.gaps.length,1);assert.equal(c.verify(),true);
  assert.throws(()=>prepareRoslynContext({root,manifest:{...manifest,sources:['../secret.cs']}}));
  assert.throws(()=>prepareRoslynContext({root,manifest:{...manifest,assemblyName:'Other'}}));
  const workerPath=join(dir,'fixture-worker.dll');writeFileSync(workerPath,'fixture');
  const runner=(_exe,_args,opts)=>{assert.equal(opts.shell,false);const input=JSON.parse(opts.input);return {status:0,stdout:JSON.stringify({assemblyName:input.assemblyName,sourceCount:1,referenceCount:0,unityCompilationVerified:false,errorCount:0,truncated:false,unresolvedNameCount:0,types:[],edges:[]})}};
  assert.equal(inspectRoslyn({root,manifest,runner,workerPath}).status,'partial_semantic_analysis');
  const stale=inspectRoslyn({root,manifest,workerPath,runner:(...args)=>{const r=runner(...args);writeFileSync(p,'class Changed {}');return r}});
  assert.equal(stale.status,'not_executed');assert.equal(stale.reason,'context_changed_during_analysis');assert.equal(c.verify(),false);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
