import {readFileSync} from 'node:fs';import {join} from 'node:path';import {randomUUID} from 'node:crypto';import {enqueue} from './queue.mjs';
const conf=JSON.parse(readFileSync(process.env.MAGICARCHIVE_CONFIG,'utf8'));
const raw=JSON.parse(readFileSync(0,'utf8')||'{}');
const name=process.argv[2]??'unknown';const map={PreToolUse:'tool.started',PostToolUse:'tool.finished',PostToolUseFailure:'tool.failed',SessionStart:'session.started',SessionEnd:'session.ended'};
const eventType=map[name];if(eventType)enqueue(join(conf.data,'queue'),{eventId:randomUUID(),eventType,projectId:conf.projectId,sessionId:typeof raw.session_id==='string'&&/^[\w.:-]{1,128}$/.test(raw.session_id)?raw.session_id:'unattributed',source:'hook',payload:{hook:name,tool:typeof raw.tool_name==='string'?raw.tool_name.slice(0,100):undefined,correlation:'unverified'}});
