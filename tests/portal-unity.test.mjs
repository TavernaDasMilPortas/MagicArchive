import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspectUnityAssets} from '../packages/portal-unity/inspect.mjs';
import {validateBridgeReport,runUnityBatchBridge} from '../packages/project-kit/checkers/unity-bridge.mjs';
test('static Unity inspection distinguishes null, local, external, ambiguous and budget limits',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-portal-'));
 try{mkdirSync(join(root,'Assets'));const guid='a'.repeat(32),external='b'.repeat(32);
 writeFileSync(join(root,'Assets/a.cs.meta'),'guid: '+guid+'\n');
 writeFileSync(join(root,'Assets/scene.unity'),'%YAML 1.1\n--- !u!114 &1\nMonoBehaviour:\n  m_Script: {fileID: 0}\n--- !u!114 &2\nMonoBehaviour:\n  m_Script: {fileID: 11500000, guid: '+guid+', type: 3}\n--- !u!114 &3\nMonoBehaviour:\n  m_Script: {fileID: 11500000, guid: '+external+', type: 3}\n');
 const result=inspectUnityAssets(root);assert.deepEqual(result.references.map(x=>x.status),['null_script_pointer','local_guid_observed','unresolved_external_or_missing']);assert.equal(result.editorVerified,false);
 writeFileSync(join(root,'Assets/b.cs.meta'),'guid: '+guid+'\n');assert.equal(inspectUnityAssets(root).duplicates.length,1);assert.equal(inspectUnityAssets(root,{maxFiles:1}).coverage,'partial');
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('Unity fallback rejects stale report identity and cannot claim test execution',async()=>{
 const expected={nonce:'n',checkerId:'c',revision:'r',fingerprint:'f',exitCode:0};
 const report={...expected,schemaVersion:2,status:'passed'};
 assert.equal(validateBridgeReport(report,expected),true);
 for(const key of ['nonce','checkerId','revision','fingerprint','schemaVersion','exitCode'])assert.equal(validateBridgeReport({...report,[key]:'other'},expected),false);
 assert.equal(validateBridgeReport({...report,status:'failed'},expected),false);
 const result=await runUnityBatchBridge('.',{batchMethod:'MagicArchive.Editor.MagicArchiveBatchRunner.RunSelectedTests',testMode:'EditMode'});assert.equal(result.status,'not_executed');
});
