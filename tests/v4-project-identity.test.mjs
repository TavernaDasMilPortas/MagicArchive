import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {migrateV33} from '../apps/local-service/migration-v33.mjs';
import {openPortableProjectIdentities,readPortableProjectIdentity,PROJECT_IDENTITY_PATH} from '../packages/project-kit/project-identity.mjs';
test('portable UUID survives clone but never automatically grants access or reassigns a local project',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'ma-id-')),a=join(tmp,'a'),b=join(tmp,'b');mkdirSync(a);mkdirSync(join(b,'docs/magicarchive'),{recursive:true});const db=new DatabaseSync(':memory:');
 try{
 migrateV33(db);const service=openPortableProjectIdentities(db);
 assert.equal(service.inspect('a',a).state,'uninitialized');
 assert.throws(()=>service.initialize('a',a),/confirmation/);
 const first=service.initialize('a',a,{confirm:true});assert.equal(first.state,'bound');
 assert.throws(()=>service.initialize('a',a,{confirm:true}),/Existing binding/);
 copyFileSync(join(a,PROJECT_IDENTITY_PATH),join(b,PROJECT_IDENTITY_PATH));
 assert.equal(readPortableProjectIdentity(b).projectUuid,first.identity.projectUuid);
 assert.equal(service.inspect('b',b).state,'duplicate_local_identity');
 assert.throws(()=>service.adopt('b',b,{confirm:true,expectedIdentityHash:first.identity.identityHash}),/duplicate/);
 const otherDb=new DatabaseSync(':memory:');try{migrateV33(otherDb);const other=openPortableProjectIdentities(otherDb);assert.equal(other.inspect('different-local-id',b).state,'unbound');assert.throws(()=>other.adopt('different-local-id',b,{confirm:true,expectedIdentityHash:'stale'}),/Inspect/);assert.equal(other.adopt('different-local-id',b,{confirm:true,expectedIdentityHash:first.identity.identityHash}).sharedAuthority,'not_connected');}finally{otherDb.close();}
 writeFileSync(join(b,PROJECT_IDENTITY_PATH),JSON.stringify({...first.identity,token:'must-not-accept'}));assert.throws(()=>readPortableProjectIdentity(b),/malformed/);
 }finally{db.close();rmSync(tmp,{recursive:true,force:true});}
});
