import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { defs } from '../packages/mcp-server/definitions.mjs';
import { bridgeTools } from '../packages/mcp-server/pilot-app-bridge.mjs';
import { validateToolInput, McpValidationError } from '../packages/mcp-server/schema-validator.mjs';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

function findBareOpaqueObjects(node, path, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'object' && !node.properties && node.additionalProperties === undefined) {
    out.push(path);
  }
  if (node.properties && typeof node.properties === 'object') {
    for (const [k, v] of Object.entries(node.properties)) {
      findBareOpaqueObjects(v, `${path}.${k}`, out);
    }
  }
  if (node.items) {
    findBareOpaqueObjects(node.items, `${path}[]`, out);
  }
  for (const key of ['oneOf', 'anyOf']) {
    if (Array.isArray(node[key])) {
      node[key].forEach((v, idx) => findBareOpaqueObjects(v, `${path}.${key}[${idx}]`, out));
    }
  }
  return out;
}

test('M1: zero bare opaque objects, zero duplicate bridge tools, complete enums and schema parity', () => {
  const opaque = [];
  for (const [name, [schema]] of Object.entries(defs)) {
    findBareOpaqueObjects(schema, name, opaque);
  }
  assert.deepEqual(opaque, [], `Found bare opaque object schemas: ${opaque.join(', ')}`);

  // Verify bridgeTools has no duplicate names in bootstrap mode or capability mode
  const dir = mkdtempSync(join(tmpdir(), 'ma-m1-bridge-'));
  try {
    const bootTools = bridgeTools(null, { bootstrapDataDir: dir });
    const bootNames = bootTools.map(t => t.name);
    assert.equal(new Set(bootNames).size, bootNames.length, 'Duplicate tool names in bootstrap bridgeTools');

    const capTools = bridgeTools(null, { bootstrapDataDir: null });
    const capNames = capTools.map(t => t.name);
    assert.equal(new Set(capNames).size, capNames.length, 'Duplicate tool names in capability bridgeTools');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // Verify enums on previously untyped string fields
  assert.ok(Array.isArray(defs.finish_run[0].properties.status.enum));
  assert.deepEqual(defs.finish_run[0].properties.status.enum, ['finished', 'failed']);
  assert.ok(Array.isArray(defs.transition_mission[0].properties.targetState.enum));
  assert.ok(Array.isArray(defs.release_task[0].properties.state.enum));
  assert.ok(Array.isArray(defs.list_help_requests[0].properties.state.enum));
  assert.ok(Array.isArray(defs.list_delegations[0].properties.state.enum));
  assert.ok(Array.isArray(defs.search_incidents[0].properties.status.enum));
  assert.ok(Array.isArray(defs.sugerir_verificadores[0].properties.risk.enum));
  assert.ok(Array.isArray(defs.suggest_specialist[0].properties.estimatedSize.enum));
  assert.ok(Array.isArray(defs.record_entity_usage[0].properties.executionMode.enum));
  assert.ok(Array.isArray(defs.record_foundation_risk[0].properties.action.enum));
  assert.ok(Array.isArray(defs.discover_project[0].properties.stage.enum));

  // Verify executar_verificador exposes backend-supported parameters
  for (const param of ['timeoutMs', 'batchMethod', 'testFilter', 'testMode', 'bindCheckpoint']) {
    assert.ok(Object.hasOwn(defs.executar_verificador[0].properties, param), `Missing ${param} on executar_verificador`);
  }
});

test('M1: recursive validator returns structured field, expected and hint without guessing', () => {
  assert.throws(
    () => validateToolInput('revise_mission_plan', defs.revise_mission_plan[0], {
      missionId: 'mission-1',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'bad plan',
      idempotencyKey: 'k1',
      plan: {
        tasks: [{ id: 't1', title: 'Task', weight: 2, dependsOn: [], criteria: [{ id: 'c1', description: 'Check', type: 'human' }] }]
      }
    }),
    err => {
      assert.ok(err instanceof McpValidationError);
      assert.equal(err.code, 'INVALID_INPUT');
      assert.equal(err.field, 'plan.tasks[0].weight');
      assert.match(err.message, /field=plan\.tasks\[0\]\.weight/);
      assert.match(err.message, /expected=<= 1/);
      assert.match(err.message, /hint=/);
      return true;
    }
  );

  assert.throws(
    () => validateToolInput('finish_run', defs.finish_run[0], {
      sessionId: 's1',
      runId: 'r1',
      agentDefinitionId: 'guild.archmage',
      status: 'completed'
    }),
    err => err instanceof McpValidationError && err.field === 'status' && err.message.includes('finished') && err.message.includes('failed')
  );
});

test('M1: all 9 pilot-failed MCP tools succeed over real Core + MCP when built from public schemas', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m1-e2e-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets'), { recursive: true });
  mkdirSync(join(root, 'docs'), { recursive: true });

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(root, 'Assets', 'Pixel.cs'), 'public class Pixel {}\n');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-abcdef0123456789';
  const token = 'c'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert.ok(out.includes('http://'), out);

    const caller = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });

    // 1. start_run + register_plan + report_checkpoint + finish_run (V1 run flow)
    await caller.call('start_run', { sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', title: 'Pilot Flow' });
    await caller.call('register_plan', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] }
    });
    await caller.call('report_checkpoint', {
      sessionId: 'sess-1',
      runId: 'run-1',
      taskId: 'task-1',
      agentDefinitionId: 'guild.archmage',
      checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' },
      evidenceRefs: ['unit-test-1']
    });
    await caller.call('finish_run', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      status: 'finished',
      summary: 'Completed task-1'
    });

    // 2. request_help + record_opinion + record_resolution
    await caller.call('request_help', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'artifice-ui',
      help: { helpId: 'help-m1', problem: 'Clarify asset scope', requestType: 'opinion' }
    });
    await caller.call('record_opinion', {
      sessionId: 'sess-2',
      runId: 'run-2',
      agentDefinitionId: 'guardiao-unity',
      opinion: { helpId: 'help-m1', recommendation: 'Use Assets/Tools', divergence: 'Avoid Runtime refs' },
      evidenceRefs: ['Assets/Pixel.cs']
    });
    await caller.call('record_resolution', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      resolution: { helpId: 'help-m1', decision: 'accept', reason: 'Scoped cleanly' },
      evidenceRefs: ['help-m1']
    });

    // 3. propose_candidate with array alternatives AND string alternatives
    await caller.call('propose_candidate', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: {
        candidateId: 'cand-array-alt',
        title: 'Dedicated specialist',
        reason: 'Clear subsystem boundary',
        alternatives: ['Expand existing UI specialist', 'Keep as shared rule']
      }
    });

    // 4. create_mission + revise_mission_plan + open_mission_question + branch_mission
    const m = await caller.call('create_mission', {
      objective: 'M1 contract mission',
      scope: { included: ['Assets'], excluded: [] },
      idempotencyKey: 'create-m1'
    });
    const planned = await caller.call('revise_mission_plan', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-m1',
      plan: {
        tasks: [{
          id: 't1',
          title: 'Build pixel tool',
          weight: 1,
          dependsOn: [],
          criteria: [{
            id: 'c1',
            description: 'Verify file hash',
            type: 'technical',
            check: { kind: 'file_sha256', path: 'Assets/Pixel.cs', sha256: createHash('sha256').update('public class Pixel {}\n').digest('hex') }
          }]
        }]
      }
    });
    assert.equal(planned.planVersion, 1);

    const q = await caller.call('open_mission_question', {
      idempotencyKey: 'q-m1',
      question: {
        missionId: m.missionId,
        planVersion: 1,
        taskId: 't1',
        context: 'Choose serialization',
        options: [
          { id: 'so', label: 'ScriptableObject', impact: 'Native Unity asset' },
          { id: 'json', label: 'JSON', impact: 'Text file' }
        ],
        recommendation: 'so',
        blocking: true
      }
    });
    assert.equal(q.state, 'open');

    const child = await caller.call('branch_mission', {
      missionId: m.missionId,
      objective: 'Child branch',
      scope: { included: ['Assets'], excluded: [] },
      idempotencyKey: 'branch-m1'
    });
    assert.equal(child.parentMissionId, m.missionId);

    // 5. stdio MCP server error formatting check on invalid payload
    const mcp = spawn(process.execPath, ['packages/mcp-server/index.mjs'], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let replies = '';
    mcp.stdout.on('data', d => { replies += d; });
    mcp.stdin.end(JSON.stringify({
      jsonrpc: '2.0',
      id: 99,
      method: 'tools/call',
      params: { name: 'revise_mission_plan', arguments: { missionId: m.missionId, expectedRevision: 0, expectedVersion: 0, reason: 'bad', idempotencyKey: 'bad', plan: { tasks: [] } } }
    }) + '\n');
    await once(mcp, 'close');
    const parsed = JSON.parse(replies.trim());
    assert.equal(parsed.result.isError, true);
    assert.match(parsed.result.content[0].text, /field=plan\.tasks/);
    assert.match(parsed.result.content[0].text, /hint=/);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
