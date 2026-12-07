import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGenealogy} from '../packages/project-kit/academy/genealogy.mjs';
const node=(entityId,version,hash,parents=[])=>({entityId,version,snapshotHash:hash.repeat(64),kind:'skill',role:'builder',state:'registered_review_only',parents});
const ref=n=>({entityId:n.entityId,version:n.version,snapshotHash:n.snapshotHash});
test('genealogy is deterministic across order, preserves merge/split and never inherits metrics',()=>{
 const a=node('a',1,'a'),b=node('b',1,'b'),c=node('c',1,'c',[ref(a),ref(b)]),d=node('d',1,'d',[ref(c)]);
 const g=buildGenealogy([a,b,c,d]);assert.equal(g.edges.length,3);assert.equal(g.nodes.find(x=>x.entityId==='d').depth,2);assert.equal(g.graphHash,buildGenealogy([d,c,b,a]).graphHash);assert(g.nodes.every(n=>n.competenceInherited===false));assert.equal(g.promotionAuthorized,false);
 assert.throws(()=>buildGenealogy([a,c]),/ancestry/);
 a.parents=[ref(d)];assert.throws(()=>buildGenealogy([a,b,c,d]),/cycle/);
});
