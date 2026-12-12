import { readFileSync, readdirSync, existsSync, realpathSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { enqueue } from './queue.mjs';
import {bindingPath,readCompanionBinding} from './companion-binding.mjs';

const safeId = v => (typeof v === 'string' && /^[a-zA-Z0-9][\w.:-]{0,127}$/.test(v) ? v : undefined);
const canonical = p => {
  try {
    const v = realpathSync.native(p);
    return process.platform === 'win32' ? v.toLowerCase() : v;
  } catch {
    return null;
  }
};

export function eventFromHook(raw, conf) {
  const hook = raw.hookEventName;
  const sid = safeId(raw.conversationId);
  if (!sid) return null;
  if (hook === 'PreInvocation' || hook === 'PostInvocation') {
    const invocationNum = Number.isSafeInteger(raw.invocationNum) && raw.invocationNum >= 0 ? raw.invocationNum : null;
    const modelName = safeId(raw.modelName) ?? null;
    const eventId = invocationNum === null
      ? randomUUID()
      : createHash('sha256').update(JSON.stringify([conf.projectId, sid, hook, invocationNum])).digest('hex');
    return {
      schemaVersion: 1,
      eventId,
      eventType: 'host.invocation_observation',
      projectId: conf.projectId,
      sessionId: sid,
      runId: 'unattributed',
      agentDefinitionId: 'unattributed',
      source: 'hook',
      origin: 'antigravity_hook',
      occurredAt: new Date().toISOString(),
      payload: { hook, invocationNum, modelName }
    };
  }
  const toolId = safeId(raw.toolCall?.id);
  const toolName = safeId(raw.toolCall?.name);
  const type = hook === 'SessionStart'
    ? 'session.started'
    : hook === 'PreToolUse'
    ? 'tool.started'
    : hook === 'PostToolUse'
    ? (raw.error ? 'tool.failed' : 'tool.finished')
    : hook === 'Stop'
    ? 'checkpoint.host_stopped'
    : null;
  if (!type) return null;
  const eventId = createHash('sha256').update(JSON.stringify([conf.projectId, sid, hook, toolId ?? null, raw.stepIdx ?? null, hook === 'Stop' ? randomUUID() : null])).digest('hex');
  return {
    schemaVersion: 1,
    eventId,
    eventType: type,
    projectId: conf.projectId,
    sessionId: sid,
    runId: 'unattributed',
    agentDefinitionId: 'unattributed',
    source: 'hook',
    origin: 'antigravity_hook',
    occurredAt: new Date().toISOString(),
    payload: {
      hook,
      toolId,
      toolName,
      stepIndex: Number.isInteger(raw.stepIdx) ? raw.stepIdx : undefined,
      correlation: 'conversation-only'
    }
  };
}

export function resolveProject(raw, data) {
  const dir = join(data, 'projects');
  if (!existsSync(dir)) return null;
  const ws = new Set((Array.isArray(raw.workspacePaths) ? raw.workspacePaths : []).map(canonical).filter(Boolean));
  const matches = readdirSync(dir)
    .filter(n => /^project-[a-f0-9]{16}\.json$/.test(n))
    .flatMap(n => {
      try {
        const c = JSON.parse(readFileSync(join(dir, n), 'utf8'));
        return ws.has(canonical(c.root)) && c.projectId === n.slice(0, -5) ? [c] : [];
      } catch {
        return [];
      }
    });
  return matches.length === 1 ? matches[0] : null;
}

export function observe(raw, data, expectedProjectId) {
  const conf = resolveProject(raw, data);
  if (expectedProjectId && conf?.projectId !== expectedProjectId) return false;
  if (!conf) return false;
  const event = eventFromHook(raw, conf);
  if (!event) return false;
  if (event.eventType === 'host.invocation_observation') {
    // Explicit opt-in is mirrored to a small config file by Core. Unknown or unreadable = no collection.
    try {
      const p = JSON.parse(readFileSync(join(data, 'telemetry-consent', conf.projectId + '.json'), 'utf8'));
      if (p.enabled !== true) return false;
    } catch {
      return false;
    }
  }
  enqueue(join(data, 'queue'), event);
  return true;
}

function readBoundJson(path) {
  const st = lstatSync(path);
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 262144) throw Error('Invalid observer binding file');
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

export function resolveObserverBinding(path, raw) {
  const b = readBoundJson(path);
  if (b.schemaVersion !== 1 || !/^project-[a-f0-9]{16}$/.test(b.projectId ?? '') || !canonical(b.root) || !canonical(b.data) || !canonical(b.config)) {
    throw Error('Observer binding invalid');
  }
  const roots = (Array.isArray(raw.workspacePaths) ? raw.workspacePaths : []).map(canonical);
  if (!roots.includes(canonical(b.root))) throw Error('Observer workspace mismatch');
  const config = readBoundJson(b.config);
  const receipt = readBoundJson(join(b.data, 'pilot-receipt.json'));
  const grant = readBoundJson(join(b.data, 'app-persistent-grant.json'));
  const current = readBoundJson(join(b.root, '.agents', 'mcp_config.json')).mcpServers?.magicarchive;
  if (
    config.pilot !== true ||
    config.projectId !== b.projectId ||
    canonical(config.root) !== canonical(b.root) ||
    canonical(config.data) !== canonical(b.data) ||
    config.sourceCommit !== b.sourceCommit ||
    receipt.projectId !== b.projectId ||
    canonical(receipt.config) !== canonical(b.config) ||
    receipt.package?.sourceCommit !== b.sourceCommit ||
    grant.projectId !== b.projectId ||
    grant.sourceCommit !== b.sourceCommit ||
    grant.credentialFingerprint !== createHash('sha256').update('persistent-app-v1:' + config.token).digest('hex') ||
    canonical(current?.env?.MAGICARCHIVE_CONFIG) !== canonical(b.config)
  ) {
    throw Error('Observer authorization stale');
  }
  return { data: b.data, projectId: b.projectId };
}

export function resolveObserverDataDir(raw, env = process.env) {
  const explicit = env.MAGICARCHIVE_DATA || env.MAGICARCHIVE_PLUGIN_DATA;
  if (explicit && existsSync(explicit)) return explicit;
  const candidate = process.platform === 'win32'
    ? (env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'MagicArchive', 'data') : null)
    : join(homedir(), '.local', 'share', 'magicarchive', 'data');
  if (candidate && existsSync(candidate) && resolveProject(raw, candidate)) {
    return candidate;
  }
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  let raw = {};
  try {
    raw = JSON.parse(readFileSync(0, 'utf8') || '{}');
    const binding = join(dirname(fileURLToPath(import.meta.url)), 'observer-binding.json');
    if (existsSync(binding)) {
      const b = resolveObserverBinding(binding, raw);
      observe(raw, b.data, b.projectId);
    } else if (existsSync(bindingPath)) {
      observe(raw, readCompanionBinding().dataDir);
    } else {
      const dataDir = resolveObserverDataDir(raw);
      if (dataDir) observe(raw, dataDir);
    }
  } catch {
    console.error('MagicArchive observer: event not collected');
  }
  process.stdout.write(JSON.stringify(raw.hookEventName === 'PreToolUse' ? { decision: 'allow' } : {}) + '\n');
}
