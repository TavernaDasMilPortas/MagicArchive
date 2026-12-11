import test from 'node:test';
import assert from 'node:assert/strict';
import {openArcaneLibrary} from '../apps/local-service/services/arcane-library.mjs';

test('N7.A.07: mission context excludes contracts with foreign or incomplete endpoint scope',()=>{
 const ctx={kind:'project_agent',projectId:'p',principalId:'agent:p'};
 const document={id:'contracts',path:'docs/magicarchive/boundary-contracts.json',title:'Boundary contracts',version:1,hash:'a'.repeat(64),paths:['Assets/A']};
 const contract=(id,consumer)=>({id,name:id,invariant:'Contract invariant',producer:{path:'Assets/A/Producer.cs'},consumer:{path:consumer}});
 const contracts=[contract('allowed','Assets/A/Consumer.cs'),contract('foreign','Assets/B/Private.cs'),contract('unknown',null),contract('traversal','Assets/A/../B/Private.cs')];
 const lib=openArcaneLibrary({
  rootFor:()=>'/fixture',catalogFor:()=>({agents:[],spells:[]}),
  history:{libraryRecords:()=>[]},curation:{libraryRecords:()=>[]},forge:{libraryRecords:()=>[]},
  guardiansFor:()=>[],arsenal:{},knowledge:{catalog:()=>({items:[document],truncated:false}),readExact:()=>({content:JSON.stringify({contracts}),truncated:false})},
  missionFor:()=>({missionId:'m',scope:['Assets/A']}),scopeAllows:(scope,p)=>scope.some(a=>p===a||p.startsWith(a+'/'))
 });
 const res=lib.context(ctx,{missionId:'m',paths:['Assets/A'],maxBytes:24576,maxEntries:12});
 const ids=res.entries.filter(e=>e.category==='contracts').map(e=>e.id);
 assert(ids.includes('allowed'));
 for(const id of ['foreign','unknown','traversal'])assert(!ids.includes(id),id);
 assert.equal(res.excluded.filter(e=>e.reason==='associated_scope_unverified').length,3);
 assert(!res.entries.some(e=>e.id==='contracts'));
 assert(!JSON.stringify(res.entries).includes('Assets/B/Private.cs'));
 assert.equal(res.executionAuthorized,false);
});
