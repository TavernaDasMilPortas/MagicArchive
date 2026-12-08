import test from 'node:test';
import assert from 'node:assert/strict';
import { findChromiumBinary, runChromiumPortalBenchmark } from '../scripts/chromium-portal-benchmark.mjs';

const chromiumBin = findChromiumBinary();

test('M7 Chromium CDP: real browser rendering, zoom/pan/selection, <=4 concurrency, delayed jobs, resize and reconnect (60 FPS target)', {
  skip: !chromiumBin ? 'No real Chromium/Edge browser binary on host' : false
}, async () => {
  const result = await runChromiumPortalBenchmark();
  assert.equal(result.ok, true);
  assert.ok(result.fps >= 10, `Expected real Chromium FPS >= 10, got ${result.fps}`);
  assert.ok(result.maxFrameDeltaMs < 400, `Frame freeze detected: ${result.maxFrameDeltaMs}ms`);
  assert.ok(result.maxClickLatencyMs < 250, `Click latency too high: ${result.maxClickLatencyMs}ms`);
  assert.equal(result.scrollOverflows, 0);
  assert.ok(result.peakInFlight <= 4 && result.peakInFlight >= 1);
  assert.deepEqual(result.viewportsChecked, ['1440x900', '1024x768', '600x800', '390x844']);
});
