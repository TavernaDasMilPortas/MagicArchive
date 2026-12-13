import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guideMission} from '../apps/local-service/services/archmage-guide.mjs';
import {defs} from '../packages/mcp-server/definitions.mjs';
const task={taskId:'a',state:'ready',work:{mode:'consultation'},criteria:[],runs:[],unmetPredecessors:[]};
function read(mod={},overrides={}){
 const g=guideMission({missionId:'m',revision:4,state:'executing',planHash:'v',planVersion:1,snapshotHash:'s',tasks:[{...task,...mod}],proposals:[],resources:[],recoveryResources:[],...overrides});
 assert.equal(g.executionAuthorized,false);
 if(g.action.tool)assert.ok(Object.hasOwn(defs,g.action.tool),g.action.tool);
 return g;
}
test('contract before start, reserve before handoff and never relaunch active execution',()=>{
 assert.equal(read({work:null},{state:'planned'}).action.phase,'contract');
 assert.equal(read({},{state:'planned'}).action.targetState,'executing');
 assert.equal(read({state:'reserved'}).action.phase,'recover');
 assert.equal(read().action.tool,'advance_expedition');
 assert.equal(read({state:'reserved',latestDelegationId:'d',latestDelegationState:'reserved'}).action.phase,'handoff');
 assert.equal(read({state:'reserved',latestDelegationId:'d',latestDelegationState:'running_declared'}).action.phase,'collect');
 assert.equal(read({},{recoveryResources:[{}]}).action.phase,'recover');
 assert.notEqual(read().digest,read({},{revision:5}).digest);
});
test('human assessment has no automatic result, closure requires validation',()=>{
 const t={state:'review_pending',criteria:[{id:'c',type:'human',status:'not_reviewed'}]};
 assert.equal(read(t).action.tool,null);
 assert.equal(read(t).action.humanRequired,true);
 assert.equal(read({...t,criteria:[{type:'technical',id:'c'}]}).action.tool,'check_mission_criterion');
 assert.equal(read({state:'accepted'},{state:'review',canValidate:true}).action.operationKind,'expedition.validate');
 assert.equal(read({state:'accepted'},{state:'validated'}).action.operationKind,'expedition.archive');
 assert.equal(read({},{state:'archived'}).action.tool,null);
});
