import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openMetrics } from '../packages/project-kit/metrics/index.mjs';

test('mechanical metrics separate execution vs waiting time and mark missing host tokens unavailable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-met-'));
  const m = openMetrics(join(dir, 'metrics.sqlite'));
  try {
    const projectId = 'project-1234567890abcdef';
    m.recordContextBytes(projectId, 'knowledge_read', 1024);
    m.recordContextBytes(projectId, 'system_context', 2048);
    m.recordOutcome(projectId, { runId: 'r1', useful: true });
    m.recordOutcome(projectId, { checkerExecutionId: 'chk-1', falsePositive: true });

    const events = [
      { eventType: 'run.started', sessionId: 's1', runId: 'r1', occurredAt: '2026-12-04T10:00:00.000Z' },
      { eventType: 'plan.registered', sessionId: 's1', runId: 'r1', payload: { version: 1 }, occurredAt: '2026-12-04T10:00:01.000Z' },
      { eventType: 'question.opened', sessionId: 's1', runId: 'r1', payload: { questionId: 'q1', blocking: true }, occurredAt: '2026-12-04T10:00:10.000Z' },
      { eventType: 'question.acknowledged', sessionId: 's1', runId: 'r1', payload: { questionId: 'q1' }, occurredAt: '2026-12-04T10:00:40.000Z' },
      { eventType: 'plan.registered', sessionId: 's1', runId: 'r1', payload: { version: 2 }, occurredAt: '2026-12-04T10:00:45.000Z' },
      { eventType: 'checker.completed', sessionId: 's1', runId: 'r1', payload: { status: 'failed' }, occurredAt: '2026-12-04T10:00:50.000Z' },
      { eventType: 'run.finished', sessionId: 's1', runId: 'r1', occurredAt: '2026-12-04T10:01:00.000Z' }
    ];

    const summary = m.computeMetrics(projectId, {
      events,
      delegations: [{ correctionCount: 1 }, { correctionCount: 2 }],
      incidents: [{ recurrenceCount: 1 }, { recurrenceCount: 3 }]
    });

    assert.equal(summary.waitingDurationMs, 30000);
    assert.equal(summary.executionDurationMs, 30000);
    assert.equal(summary.contextBytesReturned, 3072);
    assert.equal(summary.replanCount, 1);
    assert.equal(summary.delegationCount, 2);
    assert.equal(summary.correctionsTotal, 3);
    assert.equal(summary.usefulResultsCount, 1);
    assert.equal(summary.falsePositivesCount, 1);
    assert.equal(summary.checkerRuns, 1);
    assert.equal(summary.checkerFailures, 1);
    assert.equal(summary.recurringIncidentsCount, 1);
    assert.equal(summary.tokens.status, 'unavailable');

    // Opt-out respects setting
    assert.equal(m.computeMetrics(projectId, { events, optIn: false }).optIn, false);

    // Explicit host token counter is surfaced only when supplied
    m.recordOutcome(projectId, { runId: 'r1', hostTokens: 1500 });
    const withTokens = m.computeMetrics(projectId, { events });
    assert.equal(withTokens.tokens.status, 'reported_unverified');
    assert.equal(withTokens.tokens.total, 1500);
  } finally {
    m.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
