import test from 'node:test';
import assert from 'node:assert/strict';
import {boundaryInvestigationLeads} from '../packages/project-kit/foundation/guild-plan.mjs';
test('V4 boundary hints require observed source and target; ambiguous references never become contracts',()=>{
 const report={systems:[{id:'a',fileCount:2,files:['a/x.cs','a/y.cs']},{id:'b',fileCount:2,files:['b/dto.cs','b/service.cs']},{id:'external',classification:'external_dependency',fileCount:3,files:['vendor/file.cs']}],
 inventory:{files:[{path:'a/x.cs'},{path:'b/dto.cs'}]},evidenceIndex:{evidences:[{id:'e',type:'dependency_reference',path:'a/x.cs',details:{from:'a',to:'b',targetPath:'b/dto.cs'}}]},
 dependencyGraph:{edges:[{from:'a',to:'b',kind:'reference',confidence:'observed_structural',evidenceIds:['e'],symbolFrom:'Client',symbolTo:'Envelope'},{from:'b',to:'a',kind:'inferred_unconfirmed',confidence:'heuristic_unconfirmed',evidenceIds:['e']}]}};
 const leads=boundaryInvestigationLeads(report);assert.equal(leads.total,1);assert.equal(leads.items[0].state,'investigate_only');assert.equal(leads.items[0].runtimeVerified,false);
 report.inventory.files.pop();assert.equal(boundaryInvestigationLeads(report).total,0);
});
