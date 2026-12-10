import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defs} from '../packages/mcp-server/definitions.mjs';
import {authorizeMutation,mutationRule,readRule,readInventory} from '../apps/local-service/services/http-authority.mjs';
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('N1: all declared MCP domain tools have one Core client case, and literal reads have admission rules',()=>{
 const client=source('packages/mcp-server/core-client.mjs');
 const cases=[...client.matchAll(/^\s*case '([^']+)':/gm)].map(m=>m[1]);
 assert.deepEqual([...cases].sort(),Object.keys(defs).sort());
 const server=source('apps/local-service/server.mjs');
 const paths=[...server.matchAll(/req\.method\s*===\s*['"]GET['"]\s*&&\s*u\.pathname\s*===\s*['"](\/api\/[^'"]+)['"]|u\.pathname\s*===\s*['"](\/api\/[^'"]+)['"]\s*&&\s*req\.method\s*===\s*['"]GET['"]/g)].map(m=>m[1]??m[2]);
 for(const path of paths)if(!['/api/companion/local-proof','/api/health/fast'].includes(path))assert(readRule(path),path);
 for(const {path,role} of readInventory().fixed){
  assert.equal(authorizeMutation({admin:true},'GET',path),null);
  if(role==='local_user')assert.throws(()=>authorizeMutation({admin:false,project:'p'},'GET',path),{code:'POLICY_DENIED'});
 }
 assert.throws(()=>authorizeMutation({admin:true},'GET','/api/unknown'),{code:'NOT_FOUND'});
 assert.equal(readRule('/api/v1/missions/mission-1/resume').role,'project_scoped');
 assert.equal(readRule('/api/v1/observatory').role,'project_scoped');
 assert.equal(mutationRule('POST','/api/v1/human-intents/decide').role,'local_user');
});
