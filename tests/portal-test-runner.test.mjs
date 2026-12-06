import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readNUnitSummary,runUnityTests} from '../packages/portal-unity/test-runner.mjs';
const xml=(result='Passed',total=1)=>Buffer.from('<?xml version="1.0"?><test-run total="'+total+'" passed="'+(result==='Passed'?total:0)+'" failed="'+(result==='Failed'?total:0)+'" skipped="0" inconclusive="0" result="'+result+'"><test-suite>'+Array.from({length:total},()=>'<test-case result="'+result+'"/>').join('')+'</test-suite></test-run>');
test('P05: NUnit summary verifies counts and rejects incomplete and external entities',()=>{
 assert.deepEqual(readNUnitSummary(xml()),{total:1,passed:1,failed:0,skipped:0,inconclusive:0,verdict:'Passed'});
 assert.throws(()=>readNUnitSummary(Buffer.from(xml().toString().replace('total="1"','total="2"'))));
 assert.throws(()=>readNUnitSummary(Buffer.from(xml().toString().replace('</test-run>',''))));
 assert.throws(()=>readNUnitSummary(Buffer.from('<!DOCTYPE test-run [<!ENTITY x SYSTEM "file:///private">]>'+xml())));
});
test('P05: CLI test flags, mode and exit/report consistency; no simulated pass for empty, locked or missing reports',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-unity-tests-')),root=join(dir,'project'),reportPath=join(dir,'report.xml');
 try{
 mkdirSync(join(root,'ProjectSettings'),{recursive:true});mkdirSync(join(root,'Packages'));
 writeFileSync(join(root,'ProjectSettings/ProjectVersion.txt'),'m_EditorVersion: 6000.3.0f1');
 writeFileSync(join(root,'Packages/manifest.json'),JSON.stringify({dependencies:{'com.unity.test-framework':'1.4.0'}}));
 const opts={root,reportPath,mode:'PlayMode',timeoutSeconds:30};
 const probe=(_exe,args,o)=>{assert.equal(o.shell,false);return {status:0,stdout:args[0]==='--version'?'Unity CLI 1.3.0':'--mode <mode> --output <path> --editor-version <v> --timeout <s> --format <f>'}};
 let calls=0;
 const execute=async(args)=>{calls++;assert(args.includes('PlayMode'));assert(args.includes('6000.3.0f1'));assert(!args.includes('--allow-install'));assert(!args.includes('--'));writeFileSync(reportPath,xml());return {exitCode:0,stdout:JSON.stringify({command:'test',success:true,errors:[]}),stderr:'PRIVATE LOG'}};
 const result=await runUnityTests(opts,{probe,execute});assert.equal(result.status,'passed');assert(!JSON.stringify(result).includes('PRIVATE LOG'));
 assert.equal((await runUnityTests(opts,{probe,execute})).status,'not_executed');assert.equal(calls,1);rmSync(reportPath);
 const failed=await runUnityTests(opts,{probe,execute:async()=>{writeFileSync(reportPath,xml('Failed'));return {exitCode:8,stdout:JSON.stringify({command:'test',success:false,errors:[{code:'TESTS_FAILED'}]})}}});assert.equal(failed.status,'failed');rmSync(reportPath);
 const empty=await runUnityTests(opts,{probe,execute:async()=>{writeFileSync(reportPath,xml('Passed',0));return {exitCode:0,stdout:JSON.stringify({command:'test',success:true,errors:[]})}}});assert.equal(empty.status,'not_executed');rmSync(reportPath);
 assert.equal((await runUnityTests(opts,{probe,execute:async()=>({exitCode:0,stdout:'{}'})})).status,'infrastructure_error');
 assert.equal((await runUnityTests(opts,{probe,execute:async()=>({exitCode:14,uncertain:true})})).uncertain,true);
 mkdirSync(join(root,'Temp'));writeFileSync(join(root,'Temp/UnityLockfile'),'human');
 assert.equal((await runUnityTests(opts,{probe,execute})).status,'not_executed');assert.equal(calls,1);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
