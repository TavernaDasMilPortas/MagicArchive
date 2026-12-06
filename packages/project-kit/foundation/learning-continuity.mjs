import {existsSync,readdirSync,readFileSync,lstatSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {hash} from '../../domain/index.mjs';
import {isExcludedRelPath} from '../knowledge.mjs';
import {resolveSafeProjectPath} from '../safe-path.mjs';
import {databaseLearningInventory} from './learning-providers.mjs';

const ROOTS=['.agents','.agent','.claude/agents','.claude/skills','.cursor/rules','.github/instructions','.github/copilot-instructions.md','docs','AGENTS.md','CLAUDE.md','GEMINI.md','README.md','ProjectSettings/MagicArchiveRequiredReferences.json','ProjectSettings/ColmeiaRequiredReferences.json'];
const MAX_FILES=10000, MAX_BYTES=2*1024*1024, MAX_ARCHIVE=32*1024*1024, MAX_SCAN_BYTES=128*1024*1024;
function allowed(root,rel,ignore){
 return !isExcludedRelPath(rel,ignore) && !/(?:^|\/)(?:\.env[^/]*|mcp[_-]?config[^/]*|auth[^/]*\.json|[^/]*credentials[^/]*|[^/]*secrets?[^/]*|[^/]*tokens?[^/]*)(?:\/|$)/i.test(rel);
}
function exclusions(root){
 try{const p=resolveSafeProjectPath(root,'.magicarchiveignore').fullPath;return existsSync(p)?readFileSync(p,'utf8').split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')):[];}catch{return [];}
}
const EVENT_FILTER="(json_extract(body,'$.eventType') LIKE 'candidate.%' OR json_extract(body,'$.eventType') LIKE 'decree.%' OR json_extract(body,'$.eventType') LIKE 'dossier.%' OR json_extract(body,'$.eventType') LIKE 'incident.%' OR json_extract(body,'$.eventType') LIKE 'entity.%' OR json_extract(body,'$.eventType')='checker.completed')";
export function listLearningEvents(db,projectId,cursor=0,limit=20){
 if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid page');
 if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='events'").get())return {events:[],nextCursor:null};
 const rows=db.prepare("SELECT cursor,body FROM events WHERE project=? AND cursor>? AND "+EVENT_FILTER+" ORDER BY cursor LIMIT ?").all(projectId,cursor,limit+1);
 const events=rows.slice(0,limit).map(r=>{const e=JSON.parse(r.body);const payload=JSON.stringify(e.payload??{});return {cursor:r.cursor,eventType:e.eventType,agentDefinitionId:e.agentDefinitionId,evidenceRefs:e.evidenceRefs,receivedAt:e.receivedAt,payload:payload.slice(0,4000),truncated:payload.length>4000};});
 return {events,nextCursor:rows.length>limit?events.at(-1).cursor:null};
}
function eventWatermark(db,projectId){
 if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='events'").get())return {cursor:0,count:0};
 const r=db.prepare("SELECT COALESCE(MAX(cursor),0) AS cursor,COUNT(*) AS count FROM events WHERE project=? AND "+EVENT_FILTER).get(projectId);
 return {cursor:Number(r.cursor),count:Number(r.count)};
}
export function learningInventory(db,projectId,root){
 const entries=[],excluded=[],ignore=exclusions(root);let visited=0,totalBytes=0;
 function walk(rel){
   if(!allowed(root,rel,ignore)){excluded.push({path:rel,reason:'excluded'});return;}
   const path=resolveSafeProjectPath(root,rel).fullPath;
   if(!existsSync(path))return;
   if(++visited>MAX_FILES)throw Error('Learning inventory limit exceeded; no regeneration applied');
   const st=lstatSync(path);
   if(st.isDirectory()){for(const child of readdirSync(path,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){if(child.isSymbolicLink()){excluded.push({path:rel+'/'+child.name,reason:'symlink'});continue;}walk(rel+'/'+child.name);}return;}
   if(!st.isFile())return;
   if(!/\.(md|json|yaml|yml|txt|toml)$/i.test(rel)){excluded.push({path:rel,reason:'non-text artifact preserved in place'});return;}
   if(st.size>MAX_BYTES){excluded.push({path:rel,reason:'oversize preserved in place',bytes:st.size,mtime:st.mtimeMs});return;}
   if((totalBytes+=st.size)>MAX_SCAN_BYTES)throw Error('Learning byte budget exceeded; narrow exclusions before regenerating. No prior knowledge will be replaced.');
   entries.push({path:rel,hash:hash(readFileSync(path)),bytes:st.size});
 }
 for(const rel of ROOTS)walk(rel);
 const events=eventWatermark(db,projectId);
 const database=databaseLearningInventory(db,projectId);
 return {entries,excluded,events,database,digest:hash(JSON.stringify({entries,excluded,events,database})),scope:ROOTS};
}
export function readLearningArtifact(root,inventory,path,offset=0){
 const e=inventory.entries.find(x=>x.path===path);if(!e)throw Error('Artifact is not in the learning inventory');
 const bytes=readFileSync(resolveSafeProjectPath(root,path).fullPath);if(hash(bytes)!==e.hash)throw Error('Learning artifact changed; regenerate preview');
 const content=bytes.toString('utf8');if(!Number.isSafeInteger(offset)||offset<0||offset>content.length)throw Error('Invalid offset');
 return {path,hash:e.hash,content:content.slice(offset,offset+12000),nextOffset:offset+12000<content.length?offset+12000:null};
}
export function learningChanges(plan){return plan.entityPlan.filter(e=>e.baseHash!==null&&e.baseHash!==e.nextHash);}
export function validateLearningReviews(plan,records){
 const changes=new Map(learningChanges(plan).map(e=>[e.relativePath,e]));const seen=new Set();
 const entries=new Map(plan.learningInventory.entries.map(e=>[e.path,e.hash]));
 return (records??[]).map(r=>{
   const c=changes.get(r.path);if(!c||seen.has(r.path)||r.baseHash!==c.baseHash||r.nextHash!==c.nextHash)throw Error('Review must match exact before/after hashes: '+r.path);
   if(!['integrated','superseded','preserve'].includes(r.disposition)||typeof r.summary!=='string'||!r.summary.trim())throw Error('Learning review needs disposition and reason');
   const consulted=Array.isArray(r.consulted)?r.consulted:[];
   if(r.disposition!=='preserve'&&(!consulted.some(x=>x.path===r.path&&x.hash===r.baseHash)||!consulted.every(x=>entries.get(x.path)===x.hash)))throw Error('Review must reference the previous artifact and valid consulted hashes');
   if(r.disposition==='superseded'&&!(typeof r.evidence==='string'&&r.evidence.trim()))throw Error('Superseded learning requires explicit evidence and rationale');
   seen.add(r.path);return {path:r.path,baseHash:r.baseHash,nextHash:r.nextHash,disposition:r.disposition,summary:r.summary,consulted,evidence:r.evidence??null};
 });
}
function ensureArchives(db){db.exec('CREATE TABLE IF NOT EXISTS foundation_learning_archives (project_id TEXT NOT NULL, archive_id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(project_id,archive_id))');}
export function archiveLearning(db,projectId,root,prior,plan,replacements){
 ensureArchives(db);const artifacts=[];let total=0;
 for(const path of replacements){
   const item=plan.entityPlan.find(e=>e.relativePath===path);if(!item?.baseHash)continue;
   const src=resolveSafeProjectPath(root,path).fullPath;const st=statSync(src);
   if(!plan.learningInventory.entries.some(e=>e.path===path&&e.hash===item.baseHash)||st.size>MAX_BYTES||(total+=st.size)>MAX_ARCHIVE)throw Error('Cannot safely archive prior knowledge: '+path);
   const bytes=readFileSync(src);if(hash(bytes)!==item.baseHash)throw Error('Learning artifact changed: '+path);
   artifacts.push({path,hash:item.baseHash,bytes:bytes.toString('base64')});
 }
 const body={schemaVersion:1,archiveId:plan.planId,at:new Date().toISOString(),previousSession:prior,inventory:plan.learningInventory,reviews:plan.learningReviews??[],artifacts};
 db.prepare('INSERT OR IGNORE INTO foundation_learning_archives(project_id,archive_id,body) VALUES(?,?,?)').run(projectId,plan.planId,JSON.stringify(body));
 return {archiveId:plan.planId,archivedFiles:artifacts.length};
}
export function listLearningArchives(db,projectId){
 ensureArchives(db);return db.prepare('SELECT archive_id,body FROM foundation_learning_archives WHERE project_id=? ORDER BY rowid DESC').all(projectId).map(r=>{const b=JSON.parse(r.body);return {archiveId:r.archive_id,at:b.at,files:b.artifacts.map(a=>({path:a.path,hash:a.hash})),reviews:b.reviews};});
}
export function readLearningArchive(db,projectId,archiveId,path,offset=0){
 ensureArchives(db);const row=db.prepare('SELECT body FROM foundation_learning_archives WHERE project_id=? AND archive_id=?').get(projectId,archiveId);if(!row)throw Error('Unknown learning archive');
 const b=JSON.parse(row.body);const a=b.artifacts.find(x=>x.path===path);
 if(!a&&path!=='@previous-proposal')throw Error('Artifact not archived');
 const content=a?Buffer.from(a.bytes,'base64').toString('utf8'):JSON.stringify(b.previousSession?.proposal??null,null,2);
 if(!Number.isSafeInteger(offset)||offset<0||offset>content.length)throw Error('Invalid offset');
 return {path,hash:a?.hash??hash(content),content:content.slice(offset,offset+12000),nextOffset:offset+12000<content.length?offset+12000:null};
}
