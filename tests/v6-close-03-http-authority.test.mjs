import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {authenticateHttpPrincipal,authorizeMutation,mutationRule,mutationInventory} from '../apps/local-service/services/http-authority.mjs';
test('CLOSE-03: duplicate project tokens and admin collisions never authenticate',()=>{
 const admin='a'.repeat(64),token='b'.repeat(64),a={projectId:'p',token},b={projectId:'q',token};
 assert.deepEqual(authenticateHttpPrincipal('Bearer '+admin,admin,[a]),{admin:true});
 assert.deepEqual(authenticateHttpPrincipal('Bearer '+token,admin,[a]),{admin:false,project:'p'});
 assert.equal(authenticateHttpPrincipal('Bearer '+token,admin,[a,b]),null);
 assert.equal(authenticateHttpPrincipal('Bearer '+admin,admin,[{...a,token:admin}]),null);
 assert.equal(authenticateHttpPrincipal('Bearer unknown',admin,[a]),null);
});
test('CLOSE-02/05: explicit HTTP mutation inventory denies unknown routes and project tokens at creator-only boundaries',()=>{
 const a={admin:false,project:'p'},u={admin:true};
 for(const r of mutationInventory().fixed){
  const i=r.route.indexOf(' '),method=r.route.slice(0,i),path=r.route.slice(i+1);
  assert.equal(authorizeMutation(u,method,path).role,r.role);
  if(r.role==='local_user')assert.throws(()=>authorizeMutation(a,method,path),{code:'POLICY_DENIED'});
  else assert.equal(authorizeMutation(a,method,path).role,'project_scoped');
 }
 for(const path of ['/api/v1/missions/m/task-acceptance','/api/v1/missions/m/validate','/api/v1/questions/q/answers','/api/v1/council/c/resolve','/api/v1/operations/o/reconcile'])assert.throws(()=>authorizeMutation(a,'POST',path),{code:'POLICY_DENIED'});
 for(const path of ['/api/v1/missions/m/plans','/api/v1/missions/m/transitions','/api/v1/questions/q/ack'])assert.equal(authorizeMutation(a,'POST',path).role,'project_scoped');
 assert.throws(()=>authorizeMutation(u,'POST','/api/v1/new-unsafe-route'),{code:'NOT_FOUND'});
 assert.throws(()=>authorizeMutation(u,'PUT','/api/v1/missions'),{code:'NOT_FOUND'});
 const source=readFileSync(new URL('../apps/local-service/server.mjs',import.meta.url),'utf8');
 const literals=[...source.matchAll(/req\\.method\\s*===\\s*['"]POST['"]\\s*&&\\s*u\\.pathname\\s*===\\s*['"]([^'"]+)['"]|u\\.pathname\\s*===\\s*['"]([^'"]+)['"]\\s*&&\\s*req\\.method\\s*===\\s*['"]POST['"]/g)].map(m=>m[1]??m[2]);
 for(const path of literals)assert(mutationRule('POST',path),'Unregistered literal mutation: '+path);
});
