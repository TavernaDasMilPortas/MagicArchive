import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { verifyAtlas } from '../packages/pixel-assets/verify-atlas.mjs';
import { CHAMBERS, buildChamberLayout } from '../apps/dashboard/src/world/layout.ts';
import { deriveMageVisualState, animationBobOffset, activeHighlightColor, glowPulseAlpha } from '../apps/dashboard/src/world/animation.ts';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  computeWheelZoomFactor,
  createInitialCamera,
  focusWorldPoint,
  panCameraByScreenDelta,
  screenToWorld,
  stepCamera,
  zoomAtScreenPoint
} from '../apps/dashboard/src/world/camera.ts';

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
  assert.equal(activeHighlightColor('idle', 'coordinator'), null);
  assert.equal(activeHighlightColor('writing', 'coordinator'), '#c9a6ff');
  assert.equal(activeHighlightColor('writing', 'artificer'), '#6be3b4');
  assert.equal(activeHighlightColor('waiting', 'builder'), '#f2b857');
  assert.equal(activeHighlightColor('error', 'checker'), '#ff6b7a');
  assert.equal(glowPulseAlpha(10, true), 0.85);
});

test('dashboard production bundle contains no external CDN URLs and serves index.html', () => {
  assert(existsSync('apps/dashboard/dist/index.html'));
  assert(existsSync('apps/dashboard/dist/atlas.png'));
  const html = readFileSync('apps/dashboard/dist/index.html', 'utf8');
  assert(!/https?:\/\//i.test(html), 'Production HTML must not reference external CDNs');
});

test('camera stepCamera preserves object identity when settled and converges when focusing', () => {
  const layout = {
    version: 1,
    seed: 1,
    revision: 1,
    bounds: { minX: 0, minY: 0, maxX: 39, maxY: 29, width: 40, height: 30 },
    rooms: [],
    portals: [],
    stations: [],
    restSlots: [],
    tiles: {},
    decor: []
  };
  const settled = createInitialCamera(layout, 960, 640);
  assert.strictEqual(stepCamera(settled, 0.016, false), settled);
  assert.strictEqual(stepCamera(settled, 0.016, true), settled);

  const focused = focusWorldPoint(settled, settled.centerX + 200, settled.centerY - 120, 2.2);
  let cur = focused;
  for (let i = 0; i < 60; i++) {
    cur = stepCamera(cur, 0.05, false);
  }
  assert.strictEqual(stepCamera(cur, 0.016, false), cur);
  assert.equal(cur.centerX, focused.targetCenterX);
  assert.equal(cur.centerY, focused.targetCenterY);
  assert.equal(cur.zoom, 2.2);
});

test('panCameraByScreenDelta scales by 1/zoom, cancels focus target and clamps to layout bounds', () => {
  const layout = {
    version: 1,
    seed: 1,
    revision: 1,
    bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20, width: 21, height: 21 },
    rooms: [],
    portals: [],
    stations: [],
    restSlots: [],
    tiles: {},
    decor: []
  };
  const cam = { ...createInitialCamera(layout, 800, 600), zoom: 2, targetZoom: 2 };
  const focused = focusWorldPoint(cam, cam.centerX + 400, cam.centerY + 400, 3.0);
  const panned = panCameraByScreenDelta(focused, 40, -20, layout);
  assert.equal(panned.centerX, focused.centerX - 20);
  assert.equal(panned.centerY, focused.centerY + 10);
  assert.equal(panned.targetCenterX, panned.centerX);
  assert.equal(panned.targetCenterY, panned.centerY);
  assert.equal(panned.targetZoom, panned.zoom);

  const clamped = panCameraByScreenDelta(cam, 1_000_000, -1_000_000, layout);
  assert(clamped.centerX >= -240 - 300 && clamped.centerX <= 21 * 16 + 300);
  assert(clamped.centerY <= 21 * 16 + 300);
});

test('zoomAtScreenPoint keeps cursor world anchor invariant across zoom in/out and respects zoom limits', () => {
  const cam = {
    centerX: 320,
    centerY: 240,
    zoom: 1.25,
    targetCenterX: 320,
    targetCenterY: 240,
    targetZoom: 1.25
  };
  const sx = 640;
  const sy = 180;
  const vw = 960;
  const vh = 640;
  const anchorBefore = screenToWorld(cam, sx, sy, vw, vh);

  const zoomedIn = zoomAtScreenPoint(cam, sx, sy, vw, vh, 1.45);
  const anchorAfterIn = screenToWorld(zoomedIn, sx, sy, vw, vh);
  assert(Math.abs(anchorAfterIn.wx - anchorBefore.wx) < 1e-9);
  assert(Math.abs(anchorAfterIn.wy - anchorBefore.wy) < 1e-9);

  const zoomedOut = zoomAtScreenPoint(zoomedIn, sx, sy, vw, vh, 0.72);
  const anchorAfterOut = screenToWorld(zoomedOut, sx, sy, vw, vh);
  assert(Math.abs(anchorAfterOut.wx - anchorBefore.wx) < 1e-9);
  assert(Math.abs(anchorAfterOut.wy - anchorBefore.wy) < 1e-9);

  const maxClamped = zoomAtScreenPoint(cam, sx, sy, vw, vh, 100);
  const minClamped = zoomAtScreenPoint(cam, sx, sy, vw, vh, 0.001);
  assert.equal(maxClamped.zoom, MAX_ZOOM);
  assert.equal(minClamped.zoom, MIN_ZOOM);
});

test('computeWheelZoomFactor normalizes deltaY, deltaMode and pinch ctrlKey smoothly', () => {
  assert.equal(computeWheelZoomFactor(0, 0, false), 1);
  assert.equal(computeWheelZoomFactor(Number.NaN, 0, false), 1);
  const inFactor = computeWheelZoomFactor(-100, 0, false);
  const outFactor = computeWheelZoomFactor(100, 0, false);
  assert(inFactor > 1 && inFactor < 1.55);
  assert(outFactor < 1 && outFactor > 0.65);
  assert(Math.abs(inFactor * outFactor - 1) < 1e-9);
  assert(computeWheelZoomFactor(-3, 1, false) > 1);
  assert(computeWheelZoomFactor(1, 2, false) < 1);
  assert(computeWheelZoomFactor(-12, 0, true) > computeWheelZoomFactor(-12, 0, false));
});

test('UI13: DOM navigation covers every pointer entity class, excluding carpets',async()=>{
  const {worldNavigationTargets,hitTestWorld}=await import('../apps/dashboard/src/world/hitTest.ts');
  const layout={rooms:[{roomId:'r',title:'Room',x:0,y:0,width:20,height:20}],stations:[{stationId:'s',roomId:'r',title:'Desk',x:4,y:4,width:1,height:1,agentId:'a'}],decor:[{decorId:'d',roomId:'r',sprite:'shelf',layer:'furniture',x:8,y:8},{decorId:'carpet',roomId:'r',sprite:'rug',layer:'carpet',x:9,y:9}],tiles:{'10,10':{roomId:'r'}}};
  const avatars=[{agentId:'a',title:'Mage',homeRoomId:'r',stationId:'s',x:2,y:2}];
  const targets=worldNavigationTargets(layout,avatars);
  assert.deepEqual(targets.map(t=>t.id),['room:r','mage:a','station:s','decor:d']);
  for(const t of targets)assert.deepEqual(hitTestWorld(layout,avatars,t.worldX,t.worldY),t);
  assert.deepEqual(worldNavigationTargets({...layout,rooms:[],stations:[],decor:[]},[]),[]);
});
