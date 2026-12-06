import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {startOrResumeFoundation,reviseFoundationProposal} from '../packages/project-kit/foundation/ritual.mjs';
import {runChecker} from '../packages/project-kit/checkers/runner.mjs';
import {BOUNDARY_FILE} from '../packages/project-kit/foundation/boundary-contracts.mjs';
import {semanticReviewCoverage} from '../packages/project-kit/foundation/semantic-review.mjs';
const write=(root,p,content)=>{mkdirSync(dirname(join(root,p)),{recursive:true});writeFileSync(join(root,p),content);};
test('Cross-layer boundary contract preserves source evidence, appears in dossiers/skills/preview and runs real bounded checker',async()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-boundary-')),data=mkdtempSync(join(tmpdir(),'ma-boundary-data-')),db=new DatabaseSync(join(data,'events.sqlite'));
 try{
 applyMigrations(db);
 for(const name of ['producer','consumer']){write(root,'src/'+name+'/dto.cs','namespace Fixture'+name+' {\n public class Envelope {\n public string PlayerId;\n }\n}');write(root,'src/'+name+'/service.cs','public class Service {}');write(root,'src/'+name+'/wire.json','{"PlayerId":"fixture"}');}
 const {session}=startOrResumeFoundation(db,data,'p',root);
 const contract={action:'add',id:'cross-envelope',name:'Player envelope',kind:'data_exchange',state:'observed_static',producer:{systemId:'producer',path:'src/producer/dto.cs',symbol:'Fixtureproducer.Envelope'},consumer:{systemId:'consumer',path:'src/consumer/dto.cs',symbol:'Fixtureconsumer.Envelope'},invariant:'Both fixture envelopes use a string PlayerId.',evidenceRefs:['src/producer/dto.cs','src/consumer/dto.cs'],verification:{kind:'json_fixture_shape',producerFixture:'src/producer/wire.json',consumerFixture:'src/consumer/wire.json',fields:[{name:'/PlayerId',type:'string'}],notes:'Only saved example JSON, no actual serializer execution.'}};
 const input={baseProposalHash:session.proposal.proposalHash,summary:'Explicit observed interface contract',evidenceRefs:contract.evidenceRefs,boundaryContractRefinements:[contract]};
 const dry=reviseFoundationProposal(db,'p',root,{...input,dryRun:true});assert(dry.preview.files.some(f=>f.relativePath===BOUNDARY_FILE));assert.equal(dry.proposal.proposedBoundaryContracts.length,1);assert(dry.proposal.proposedSkills.some(sk=>sk.requiredVerifications.includes('boundary-contract-static')));assert(dry.proposal.systemDossiers.some(d=>d.boundaryContracts?.length));
 const saved=reviseFoundationProposal(db,'p',root,input);const c=saved.proposal.proposedBoundaryContracts[0];assert.equal(c.verificationStatus,'not_executed');assert.equal(Object.keys(c.evidenceHashes).length,4);
 assert.throws(()=>reviseFoundationProposal(db,'p',root,{...input,baseProposalHash:saved.proposal.proposalHash,boundaryContractRefinements:[{...contract,id:'bad',consumer:{...contract.consumer,path:'../outside.cs'}}]}));
 write(root,BOUNDARY_FILE,JSON.stringify({schemaVersion:1,contracts:[c]}));
 const good=await runChecker(root,'boundary-contract-static');assert.equal(good.status,'passed',JSON.stringify(good));assert.equal(good.coverage.runtimeVerified,false);
 write(root,'src/consumer/wire.json','{"PlayerId":4}');const bad=await runChecker(root,'boundary-contract-static');assert.equal(bad.status,'failed');assert(bad.findings.some(f=>f.code==='BOUNDARY_JSON_SHAPE_MISMATCH'));
 const csharp={...c,verification:{kind:'csharp_field_signals',fields:[{name:'PlayerId',type:'string'}],notes:'Parser field signals, not runtime.'}};write(root,BOUNDARY_FILE,JSON.stringify({schemaVersion:1,contracts:[csharp]}));assert.equal((await runChecker(root,'boundary-contract-static')).status,'passed');
 write(root,'src/consumer/dto.cs','namespace Fixtureconsumer {\n public class Envelope {\n public int PlayerId;\n }\n}');assert.equal((await runChecker(root,'boundary-contract-static')).status,'failed');
 const coverage=semanticReviewCoverage({...saved.proposal,semanticReviewPolicy:'guided_entities_v1'});assert(coverage.missing.includes('boundary:cross-envelope'));assert(coverage.missing.some(x=>x.startsWith('skill:')));assert(coverage.missing.some(x=>x.startsWith('dossier:')));
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
