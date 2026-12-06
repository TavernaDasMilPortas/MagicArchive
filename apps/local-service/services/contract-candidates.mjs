import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {normalizeCandidate,evaluateContractFixtures} from '../../../packages/project-kit/checkers/contract-candidates.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openContractCandidates(db){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Contract review requires local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 function row(p,id,version){if(!Number.isSafeInteger(version)||version<1)fail('INVALID_INPUT','Explicit positive version required');const r=db.prepare('SELECT * FROM contract_candidate_versions WHERE project_id=? AND contract_id=? AND version=?').get(p,identifier(id),version);if(!r)fail('NOT_FOUND','Contract version not found',404);return r}
 function view(r){const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.contractId!==r.contract_id||b.version!==r.version)fail('INTEGRITY_FAILED','Contract candidate changed',422);return {...b,contractHash:r.body_hash,activationAuthorized:false}}
 function stage(ctx,input){
  const p=user(ctx);assertShape(input,['contractId','expectedVersion','document','reason'],['contractId','expectedVersion','document','reason']);const id=identifier(input.contractId);assertRevision(input.expectedVersion);
  const document=normalizeCandidate(input.document),reason=shortText(input.reason,1000);
  if(Buffer.byteLength(JSON.stringify(document))>128*1024)fail('INVALID_INPUT','Contract byte budget exceeded');
  const requestHash=digest({document,reason});
  return tx(()=>{ensureProjectScope(db,p);const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM contract_candidate_versions WHERE project_id=? AND contract_id=?').get(p,id).v;
   if(latest!==input.expectedVersion){if(latest===input.expectedVersion+1){const old=view(row(p,id,latest));if(old.requestHash===requestHash)return old}fail('REVISION_CONFLICT','Contract version changed',409,true)}
   if(db.prepare('SELECT COUNT(*) AS n FROM contract_candidate_versions WHERE project_id=?').get(p).n>=200)fail('CAPACITY_EXCEEDED','Contract version limit reached',409);
   const body={contractId:id,version:latest+1,document,reason,requestHash,parentHash:latest?row(p,id,latest).body_hash:null,state:'candidate_review_only'};
   db.prepare('INSERT INTO contract_candidate_versions VALUES(?,?,?,?,?)').run(p,id,body.version,JSON.stringify(body),digest(body));return view(row(p,id,body.version));
  });
 }
 function evaluate(ctx,input){
  const p=user(ctx);assertShape(input,['contractId','version','expectedHash','cases']);const r=row(p,input.contractId,input.version),c=view(r);
  if(hashValue(input.expectedHash)!==c.contractHash)fail('REVISION_CONFLICT','Contract hash changed',409);
  if(Buffer.byteLength(JSON.stringify(input.cases))>512*1024)fail('INVALID_INPUT','Fixture byte budget exceeded');
  const result=evaluateContractFixtures(c.document,input.cases),body={contractId:c.contractId,version:c.version,contractHash:c.contractHash,...result};
  const evaluationId=digest(body);
  return tx(()=>{const old=db.prepare('SELECT body FROM contract_fixture_evaluations WHERE project_id=? AND contract_id=? AND version=? AND evaluation_id=?').get(p,c.contractId,c.version,evaluationId);
   if(old){const stored=JSON.parse(old.body);if(digest(stored)!==evaluationId)fail('INTEGRITY_FAILED','Evaluation changed',422);return {...stored,evaluationId}}
   if(db.prepare('SELECT COUNT(*) AS n FROM contract_fixture_evaluations WHERE project_id=?').get(p).n>=500)fail('CAPACITY_EXCEEDED','Fixture evaluation limit reached',409);
   db.prepare('INSERT INTO contract_fixture_evaluations VALUES(?,?,?,?,?)').run(p,c.contractId,c.version,evaluationId,JSON.stringify(body));return {...body,evaluationId};
  });
 }
 function read(ctx,id,version){return view(row(user(ctx),id,version))}
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT * FROM contract_candidate_versions WHERE project_id=? ORDER BY contract_id,version DESC LIMIT 200').all(p).map(r=>{const {document,...rest}=view(r);return {...rest,contractCount:document.contracts.length}}),activationAuthorized:false}}
 return {stage,evaluate,read,list};
}
