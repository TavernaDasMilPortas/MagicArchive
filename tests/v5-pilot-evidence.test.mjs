
import test from 'node:test';
import assert from 'node:assert/strict';
import {digest} from '../packages/domain/commands.mjs';
import {buildPilotEvidence} from '../apps/local-service/services/pilot-evidence.mjs';
test('pilot evidence contains exact mission/curation/tool links but never invents causality or copies private text',()=>{
 const p='project-0123456789abcdef',h='a'.repeat(64),other='b'.repeat(64),missionRecords=['one','two'].map(missionId=>({mission:{projectId:p,missionId,state:'review',objective:'SECRET_CANARY',plan:{version:1,hash:h,tasks:[]}},results:[]}));
 const c={projectId:p,proposalId:h,recordHash:h,revision:2,state:'tool_linked',source:{missionId:'one'},proposal:{destination:'forge',reason:'SECRET_CANARY'},trace:{sourceCurrent:true,candidate:{kind:'forge_tool',id:'tool',version:1,hash:h,state:'staged_review_only'}}};
 const use={projectId:p,useId:'use',missionId:'two',toolId:'tool',toolVersion:1,packageHash:h,useHash:other,state:'completed',result:{status:'observed',output:'SECRET_CANARY',evidence:{environmentHash:h}}};
 const report=buildPilotEvidence({projectId:p,missionRecords,curation:[c],uses:[use,{...use,projectId:'foreign',useId:'bad'}],status:{stage:'composition',session:{proposal:{proposalHash:h},private:'SECRET_CANARY'}}});
 assert.equal(report.curation[0].observedUseReceipts.length,1);assert.equal(report.toolUses.length,1);assert.equal(report.estimatedTokenSavings,null);assert.equal(report.causalityEstablished,false);assert(!JSON.stringify(report).includes('SECRET_CANARY'));const {reportHash,...body}=report;assert.equal(reportHash,digest(body));
 assert.throws(()=>buildPilotEvidence({projectId:p,missionRecords:[missionRecords[0],missionRecords[0]]}),{code:'INVALID_INPUT'});
 assert.throws(()=>buildPilotEvidence({projectId:p,missionRecords:[missionRecords[0],{...missionRecords[1],mission:{...missionRecords[1].mission,projectId:'foreign'}}]}),{code:'INVALID_INPUT'});
});
