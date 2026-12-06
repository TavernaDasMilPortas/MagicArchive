import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {startOrResumeFoundation,reviseFoundationProposal,getFoundationStatus} from '../packages/project-kit/foundation/ritual.mjs';
import {applyModelRevision} from '../packages/project-kit/foundation/knowledge-model.mjs';
import {expandSplitParts} from '../packages/project-kit/foundation/split-partition.mjs';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
const write=(root,p,s)=>{const path=join(root,p);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,s);};
test('V3 guided inventory, exact source partition, external references and bounded revision on 15k entry fixture',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v3-project-')),data=mkdtempSync(join(tmpdir(),'ma-v3-data-')),db=new DatabaseSync(join(data,'events.sqlite'));
 try{
 applyMigrations(db);
 write(root,'ProjectSettings/ProjectVersion.txt','m_EditorVersion: 6000.3.6f1\n');
 write(root,'Packages/manifest.json','{"dependencies":{}}');
 for(let i=0;i<500;i++){const module=i<250?'Combat':'Progression';write(root,'Assets/Original/Scripts/'+module+'/Script'+i+'.cs','namespace Original.'+module+' { public class Script'+i+' {} }\n'+' '.repeat(1200));}
 for(let i=0;i<900;i++)write(root,'Assets/ImportedKit/Runtime/Lib'+i+'.cs','namespace Imported { public class Lib'+i+' {} }\n'+' '.repeat(5000));
 for(let i=0;i<13700;i++)write(root,'Assets/ImportedKit/Media/Group'+Math.floor(i/200)+'/Asset'+i+'.meta','fileFormatVersion: 2\n');
 write(root,'Assets/ImportedKit/Runtime/Imported.asmdef','{"name":"Imported","references":["UnknownExternalAssembly"]}');
 write(root,'Assets/ImportedKit/README.md','Imported third-party kit fixture.');
 write(root,'Backend/Services/Service.cs','namespace Backend { public class Service {} }');
 write(root,'Backend/Services/Handler.cs','namespace Backend { public class Handler {} }');
 write(root,'Headless/Models/Dto.cs','namespace Headless { public class Dto {} }');
 write(root,'Headless/Models/Result.cs','namespace Headless { public class Result {} }');
 const gameplay='Assets/Original/Scripts/Combat/Script0.cs',before=readFileSync(join(root,gameplay),'utf8');
 const inv=discoverProject(root,{inventoryOnly:true,pageSize:100});
 assert(inv.completeness.inventoryEntries>=15000);assert.equal(inv.metrics.contextBytesRead,0);assert.equal(inv.metrics.filesRead,0);
 assert(inv.groups.some(g=>g.rootPath==='Assets/Original'&&g.codeFiles===500));
 assert.throws(()=>discoverProject(root,{rootScopes:[{path:'../outside',classification:'external_dependency',reason:'x',evidenceRefs:[gameplay]}]}));
 const scopes=[
 {path:'Assets/ImportedKit',classification:'external_dependency',reason:'Fixture imported library',evidenceRefs:['Assets/ImportedKit/README.md']},
 {path:'Assets/Original/Scripts/Combat',classification:'authored_candidate',reason:'Combat module fixture',evidenceRefs:[gameplay],systemName:'Combat'},
 {path:'Assets/Original/Scripts/Progression',classification:'authored_candidate',reason:'Progression module fixture',evidenceRefs:['Assets/Original/Scripts/Progression/Script250.cs'],systemName:'Progression'}];
 const focusPaths=['Assets/Original/Scripts','Backend','Headless'];
 const {session}=startOrResumeFoundation(db,data,'v3-fixture',root,{rootScopes:scopes,focusPaths});
 const m=session.proposal.knowledgeModel;
 assert(m.systems.some(s=>s.name==='Combat'&&s.fileCount===250));assert(m.systems.some(s=>s.name==='Progression'&&s.fileCount===250));
 const vendor=m.systems.find(s=>s.rootPath==='Assets/ImportedKit');assert.equal(vendor.classification,'external_dependency');
 assert(!m.specialists.some(s=>(s.systems??[]).includes(vendor.id)));
 assert(m.dependencies.some(e=>e.to==='UnknownExternalAssembly'&&e.legacyKind==='asmdef_reference'&&e.resolution==='external_unresolved'));
 assert(!session.qualityReport.deterministicValidation.findings.some(f=>f.code==='ORPHAN_RELATION'));
 const sampled=session.discovery.inventory.files.filter(f=>f.path.startsWith('Assets/Original/'));
 assert(sampled.length>100);assert(session.discovery.metrics.contextBytesRead<=512000);
 const input={baseProposalHash:session.proposal.proposalHash,summary:'Record tested fixture architecture rationale',evidenceRefs:[gameplay],designDecisions:[{summary:'Keep combat and progression separate'}]};
 const dry=reviseFoundationProposal(db,'v3-fixture',root,{...input,dryRun:true});
 assert.equal(dry.revisionReceipt.status,'validated_not_persisted');assert.equal(dry.preview.previewHash,dry.revisionReceipt.previewHash);
 assert(Number.isFinite(dry.revisionReceipt.timings.totalMs));assert.equal(getFoundationStatus(db,'v3-fixture').session.proposal.proposalHash,input.baseProposalHash);
 const saved=reviseFoundationProposal(db,'v3-fixture',root,input);
 assert.equal(saved.revisionReceipt.status,'applied');assert.equal(saved.proposal.proposalVersion,2);
 assert.throws(()=>reviseFoundationProposal(db,'v3-fixture',root,input),/hash mismatch/i);
 assert.equal(readFileSync(join(root,gameplay),'utf8'),before);
 console.log('V3 scale fixture timings (ms): '+JSON.stringify({discovery:session.discovery.metrics.durationMs,dryRun:dry.revisionReceipt.timings,apply:saved.revisionReceipt.timings,sessionBytes:Buffer.byteLength(JSON.stringify(session)),gameplayFilesRead:sampled.length}));
 const source={files:['src/a/x.cs','src/b/y.cs','src/b/z.cs']},parts=[{systemId:'a',name:'A',rootPath:'src/a',pathPrefixes:['src/a']},{systemId:'b',name:'B',rootPath:'src/b',pathPrefixes:['src/b']}];
 assert.equal(expandSplitParts(source,parts)[1].files.length,2);
 assert.throws(()=>expandSplitParts(source,[parts[0],{...parts[1],pathPrefixes:['src']}]),/exactly once/);
 assert.throws(()=>expandSplitParts(source,[parts[0],{...parts[1],files:['src/b/y.cs'],pathPrefixes:[]}]),/unassigned/);
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
