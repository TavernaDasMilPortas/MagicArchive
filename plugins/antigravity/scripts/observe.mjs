import {readFileSync,readdirSync,existsSync,realpathSync} from 'node:fs';import {homedir} from 'node:os';import {resolve,join} from 'node:path';import {createHash,randomUUID} from 'node:crypto';import {fileURLToPath} from 'node:url';import {enqueue} from './queue.mjs';
const safeId=v=>typeof v==='string'&&/^[a-zA-Z0-9][\w.:-]{0,127}$/.test(v)?v:undefined;
const canonical=p=>{try{const v=realpathSync(p);return process.platform==='win32'?v.toLowerCase():v}catch{return null}};
export function eventFromHook(raw,conf){
 const hook=raw.hookEventName;const sid=safeId(raw.conversationId);if(!sid)return null;
 if(hook==='PreInvocation'||hook==='PostInvocation'){
  const invocationNum=Number.isSafeInteger(raw.invocationNum)&&raw.invocationNum>=0?raw.invocationNum:null;
  const modelName=safeId(raw.modelName)??null;
  const eventId=invocationNum===null?randomUUID():createHash('sha256').update(JSON.stringify([conf.projectId,sid,hook,invocationNum])).digest('hex');
  return {schemaVersion:1,eventId,eventType:'host.invocation_observation',projectId:conf.projectId,sessionId:sid,runId:'unattributed',agentDefinitionId:'unattributed',source:'hook',occurredAt:new Date().toISOString(),payload:{hook,invocationNum,modelName}};
 }
 const toolId=safeId(raw.toolCall?.id),toolName=safeId(raw.toolCall?.name);
 const type=hook==='SessionStart'?'session.started':hook==='PreToolUse'?'tool.started':hook==='PostToolUse'?(raw.error?'tool.failed':'tool.finished'):hook==='Stop'?'checkpoint.host_stopped':null;
 if(!type)return null;
 const eventId=createHash('sha256').update(JSON.stringify([conf.projectId,sid,hook,toolId??null,raw.stepIdx??null,hook==='Stop'?randomUUID():null])).digest('hex');
 return {schemaVersion:1,eventId,eventType:type,projectId:conf.projectId,sessionId:sid,runId:'unattributed',agentDefinitionId:'unattributed',source:'hook',occurredAt:new Date().toISOString(),payload:{hook,toolId,toolName,stepIndex:Number.isInteger(raw.stepIdx)?raw.stepIdx:undefined,correlation:'conversation-only'}};
}
export function resolveProject(raw,data){
 const dir=join(data,'projects');if(!existsSync(dir))return null;
 const ws=new Set((Array.isArray(raw.workspacePaths)?raw.workspacePaths:[]).map(canonical).filter(Boolean));
 const matches=readdirSync(dir).filter(n=>/^project-[a-f0-9]{16}\.json$/.test(n)).flatMap(n=>{try{const c=JSON.parse(readFileSync(join(dir,n),'utf8'));return ws.has(canonical(c.root))&&c.projectId===n.slice(0,-5)?[c]:[]}catch{return []}});
 return matches.length===1?matches[0]:null;
}
export function observe(raw,data){const conf=resolveProject(raw,data);if(!conf)return false;const event=eventFromHook(raw,conf);if(!event)return false;if(event.eventType==='host.invocation_observation'){
 // Explicit opt-in is mirrored to a small config file by Core. Unknown or unreadable = no collection.
 try{const p=JSON.parse(readFileSync(join(data,'telemetry-consent',conf.projectId+'.json'),'utf8'));if(p.enabled!==true)return false;}catch{return false;}
 }enqueue(join(data,'queue'),event);return true}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){let raw={};try{raw=JSON.parse(readFileSync(0,'utf8')||'{}');const data=process.env.MAGICARCHIVE_DATA??join(process.env.LOCALAPPDATA??homedir(),'MagicArchive');observe(raw,data)}catch(e){console.error('MagicArchive observer: event not collected')}process.stdout.write(JSON.stringify(raw.hookEventName==='PreToolUse'?{decision:'allow'}:{})+'\n')}
