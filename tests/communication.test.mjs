import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { openStore } from '../apps/local-service/store.mjs';
import { openDelegations } from '../packages/project-kit/delegation/index.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

test('Stage 11 parallel tasks blocking isolation, defer, answer, single ack, close and council help', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-comm-'));
  const store = openStore(join(dir, 'events.sqlite'));
  const del = openDelegations(store.db);

  try {
    const projectId = 'project-1234567890abcdef';
    const base = { projectId, sessionId: 's1', runId: 'r1', agentDefinitionId: 'guild.archmage', source: 'agent' };

    store.append({ ...base, eventType: 'run.started', payload: { title: 'Parallel Tasks' } });
    store.append({
      ...base,
      eventType: 'plan.registered',
      payload: {
        version: 1,
        tasks: [
          { id: 't1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] },
          { id: 't2', weight: 1, milestones: [{ id: 'm2', fraction: 1 }] }
        ]
      }
    });

    // Block only t1; t2 remains unblocked
    store.append({
      ...base,
      taskId: 't1',
      eventType: 'question.opened',
      payload: {
        questionId: 'q1',
        context: 'Choose serialization strategy',
        blocking: true,
        planVersion: 1,
        impact: 'high',
        recommendation: 'Keep FormerlySerializedAs'
      }
    });

    let snap = store.replay(projectId);
    assert.deepEqual(snap.runs[0].blockedTasks, ['t1']);
    assert.equal(snap.runs[0].blockedTasks.includes('t2'), false);

    // Deferring keeps question pending/blocked without auto-approving
    store.append({
      ...base,
      taskId: 't1',
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'question.deferred',
      payload: { questionId: 'q1', reason: 'Checking prefab references first' }
    });
    assert.equal(store.replay(projectId).questions[0].state, 'deferred');

    // Answer deferred question -> awaiting_delivery
    const ans = store.append({
      ...base,
      taskId: 't1',
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'question.answered',
      payload: { questionId: 'q1', answer: 'Use FormerlySerializedAs' }
    });
    assert.equal(store.replay(projectId).questions[0].state, 'awaiting_delivery');

    // Wrong run/session/task ack rejected
    assert.throws(() => store.append({
      ...base,
      runId: 'wrong-run',
      taskId: 't1',
      eventType: 'question.acknowledged',
      payload: { questionId: 'q1', answerEventId: ans.event.eventId }
    }));

    // Authorized ack once unblocks t1; duplicate ack rejected
    store.append({
      ...base,
      taskId: 't1',
      eventType: 'question.acknowledged',
      payload: { questionId: 'q1', answerEventId: ans.event.eventId }
    });
    assert.throws(() => store.append({
      ...base,
      taskId: 't1',
      eventType: 'question.acknowledged',
      payload: { questionId: 'q1', answerEventId: ans.event.eventId }
    }));

    snap = store.replay(projectId);
    assert.equal(snap.questions[0].state, 'acknowledged');
    assert.deepEqual(snap.runs[0].blockedTasks, []);

    store.append({
      ...base,
      taskId: 't1',
      eventType: 'question.closed',
      payload: { questionId: 'q1', reason: 'Applied answer to implementation' }
    });
    assert.equal(store.replay(projectId).questions[0].state, 'closed');

    // Help request + council opinion does NOT spawn any extra worker in delegation queue
    store.append({
      ...base,
      taskId: 't2',
      eventType: 'help.requested',
      payload: {
        helpId: 'h1',
        problem: 'Verify asmdef dependency impact',
        requestType: 'opinion',
        suggestedSpecialist: 'mestra-arquitetura',
        risk: 'medium'
      }
    });
    store.append({
      ...base,
      taskId: 't2',
      agentDefinitionId: 'mestra-arquitetura',
      eventType: 'help.opinion_recorded',
      payload: {
        helpId: 'h1',
        author: 'mestra-arquitetura',
        recommendation: 'Keep Core isolated from UI assembly',
        divergence: 'None'
      },
      evidenceRefs: ['asmdef-check']
    });
    store.append({
      ...base,
      taskId: 't2',
      eventType: 'help.resolved',
      payload: {
        helpId: 'h1',
        author: 'guild.archmage',
        decision: 'follow_recommendation',
        reason: 'Prevents circular dependency'
      },
      evidenceRefs: ['council-record']
    });

    snap = store.replay(projectId);
    assert.equal(snap.helpRequests[0].state, 'resolved');
    assert.equal(snap.helpRequests[0].opinions.length, 1);
    assert.equal(del.listDelegations(projectId).length, 0, 'Help opinion must not spawn delegated workers');
    assert(snap.relations.some(r => r.type === 'opinion' && r.to === 'mestra-arquitetura'));

    // Stale question after plan replacement rejects answer
    store.append({
      ...base,
      taskId: 't2',
      eventType: 'question.opened',
      payload: { questionId: 'q2', context: 'Old v1 question', blocking: false, planVersion: 1 }
    });
    store.append({
      ...base,
      eventType: 'plan.registered',
      payload: { version: 2, tasks: [{ id: 't2', weight: 1, milestones: [{ id: 'm2', fraction: 1 }] }] }
    });
    assert.throws(() => store.append({
      ...base,
      taskId: 't2',
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'question.answered',
      payload: { questionId: 'q2', answer: 'Too late' }
    }), /stale/i);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('demo server forbids real user decisions and council resolutions', { timeout: 15000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-demo-'));
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise(r => s.close(r));

  const proc = spawn(process.execPath, ['apps/local-service/server.mjs', '--demo'], {
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  proc.stdout.on('data', d => { out += d; });
  proc.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    const token = readFileSync(join(data, 'demo-token'), 'utf8').trim();
    const url = 'http://127.0.0.1:' + port;

    const r1 = await fetch(url + '/api/decision?project=demo', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'question.answered', payload: { questionId: 'q1', answer: 'demo' } })
    });
    assert.equal(r1.status, 403);

    const r2 = await fetch(url + '/api/help/resolve?project=demo', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ helpId: 'h1', decision: 'ok', reason: 'demo' })
    });
    assert.equal(r2.status, 403);
  } finally {
    proc.kill();
    await once(proc, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
  }
});
