import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { verifyAtlas } from '../packages/pixel-assets/verify-atlas.mjs';
import { CHAMBERS, buildChamberLayout } from '../apps/dashboard/src/world/layout.ts';
import { deriveMageVisualState, animationBobOffset } from '../apps/dashboard/src/world/animation.ts';

test('pixel atlas manifest, PNG dimensions and SHA-256 verify cleanly', () => {
  const res = verifyAtlas();
  assert.equal(res.ok, true);
  assert.equal(res.cells, 14);
});

test('8-chamber modular layout scales cleanly for 1, 10, 50 and 100 definitions with zero overlap', () => {
  assert.equal(CHAMBERS.length, 8);
  for (const count of [1, 10, 50, 100]) {
    const catalog = Array.from({ length: count }, (_, i) => ({
      id: `builder-${i}`,
      role: 'builder',
      title: `Artífice ${i}`
    }));
    const layoutA = buildChamberLayout('project-1234567890abcdef', 'workshops', catalog, []);
    const layoutB = buildChamberLayout('project-1234567890abcdef', 'workshops', catalog, []);
    assert.equal(layoutA.stations.length, count);
    assert.deepEqual(layoutA, layoutB, 'Layout must be deterministic across reloads');

    // Verify no two stations overlap
    for (let i = 0; i < layoutA.stations.length; i++) {
      for (let j = i + 1; j < layoutA.stations.length; j++) {
        const a = layoutA.stations[i];
        const b = layoutA.stations[j];
        const overlaps = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
        assert.equal(overlaps, false, `Overlap detected at count=${count} between ${a.agentId} and ${b.agentId}`);
      }
    }
  }
});

test('animation state machine derives from domain state and respects reduced motion', () => {
  const run = {
    id: 'r1',
    sessionId: 's1',
    agent: 'guild.archmage',
    state: 'working',
    progress: { percent: 0, coverage: 0, leaves: [] }
  };
  assert.equal(deriveMageVisualState(undefined, []), 'idle');
  assert.equal(deriveMageVisualState(run, [], 'buscar_conhecimento'), 'reading');
  assert.equal(deriveMageVisualState(run, [], 'executar_verificador'), 'reviewing');
  assert.equal(deriveMageVisualState(run, [{ questionId: 'q1', runId: 'r1', sessionId: 's1', state: 'open' }]), 'waiting');
  assert.equal(deriveMageVisualState({ ...run, state: 'failed' }, []), 'error');
  assert.equal(animationBobOffset('reading', 2, true), 0);
  assert.equal(animationBobOffset('reading', 2, false), 1);
});

test('dashboard production bundle contains no external CDN URLs and serves index.html', () => {
  assert(existsSync('apps/dashboard/dist/index.html'));
  assert(existsSync('apps/dashboard/dist/atlas.png'));
  const html = readFileSync('apps/dashboard/dist/index.html', 'utf8');
  assert(!/https?:\/\//i.test(html), 'Production HTML must not reference external CDNs');
});
