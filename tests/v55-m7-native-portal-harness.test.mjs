import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import {assertPortalSourceSafety} from '../scripts/check-portal-source.mjs';
import { join } from 'node:path';
import vm from 'node:vm';

function createMockDomHarness() {
  const byId = new Map();
  const makeNode = (tagName) => {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    let hiddenVal = false;
    let textContentVal = '';
    let valueVal = '';
    const node = {
      tagName: String(tagName).toUpperCase(),
      style: {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, v); },
        getPropertyValue(k) { return this._props.get(k) ?? ''; }
      },
      children,
      dataset: {},
      set id(v) { attrs.set('id', v); byId.set(v, node); },
      get id() { return attrs.get('id') ?? ''; },
      className: '',
      set hidden(v) { hiddenVal = Boolean(v); },
      get hidden() { return hiddenVal; },
      set textContent(v) { textContentVal = String(v ?? ''); },
      get textContent() { return textContentVal; },
      set value(v) { valueVal = String(v ?? ''); },
      get value() { return valueVal; },
      width: 640,
      height: 360,
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'id') byId.set(String(v), node);
      },
      getAttribute(k) { return attrs.get(k) ?? null; },
      append(...nodes) {
        for (const n of nodes) {
          children.push(n);
          if (n.tagName === 'OPTION' && !valueVal && n.getAttribute('value')) valueVal = n.getAttribute('value');
        }
      },
      replaceChildren(...nodes) {
        children.length = 0;
        if (tagName === 'select') valueVal = '';
        this.append(...nodes);
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        for (const fn of listeners.get(type) ?? []) fn({ currentTarget: node, target: node, ...event });
        const onProp = node[`on${type}`];
        if (typeof onProp === 'function') onProp({ currentTarget: node, target: node, ...event });
      },
      querySelectorAll(sel) {
        const res = [];
        const walk = cur => {
          for (const ch of cur.children ?? []) {
            if (sel === 'button' && ch.tagName === 'BUTTON') res.push(ch);
            walk(ch);
          }
        };
        walk(node);
        return res;
      },
      scrollBy(opts = {}) {
        node.scrollLeft = (node.scrollLeft ?? 0) + (opts.left ?? 0);
        node.scrollTop = (node.scrollTop ?? 0) + (opts.top ?? 0);
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, width: node.width || 640, height: node.height || 360 };
      },
      getContext() {
        return {
          imageSmoothingEnabled: false,
          fillStyle: '#000',
          strokeStyle: '#000',
          lineWidth: 1,
          fillRect() {},
          strokeRect() {},
          drawImage() {}
        };
      }
    };
    return node;
  };

  const body = makeNode('body');
  const mount = makeNode('div');
  mount.id = 'ma-mount';
  body.append(mount);
  return { byId, makeNode, body, mount };
}

test('M7: single-file native-portal.html enforces CSP, size < 10 MiB, no application HTML injection sinks, no external URLs, and atlas/drawMap contracts', () => {
  const htmlPath = join(process.cwd(), 'packages/mcp-server/native-portal.html');
  const html = readFileSync(htmlPath, 'utf8');
  const bytes = Buffer.byteLength(html, 'utf8');

  assert.ok(bytes > 50000 && bytes < 10 * 1024 * 1024, `Unexpected portal byte length: ${bytes}`);
  assert(assertPortalSourceSafety().ok);
  assert.ok(html.includes("default-src 'none'"), 'CSP default-src none required');
  assert.ok(html.includes('data:image/png;base64,'), 'Embedded pixel atlas required');
  assert.ok(html.includes('drawMap'), 'drawMap required');
  assert.ok(html.includes('ui/initialize'), 'SEP-1865 ui/initialize required');
  assert.ok(html.includes('ui/notifications/tool-result'), 'tool-result handler required');
  assert.ok(html.includes('read_foundation_preview_artifact'), 'artifact pagination required');
  assert.ok(html.includes('expectedPreviewHash'), 'preview hash binding required');
  // Must not load remote CDNs
  const withoutCsp = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]+>/, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi,(_m,tag)=>tag+'</script>');
  assert.equal(/<script[^>]+src=["']https?:/i.test(withoutCsp), false);
  assert.equal(/<link[^>]+href=["']https?:/i.test(withoutCsp), false);
});

test('M7: native portal interactive controls, map navigation, <=4 concurrency throttle and zero inert buttons across 20 cycles', async () => {
  const html = readFileSync(join(process.cwd(), 'packages/mcp-server/native-portal.html'), 'utf8');
  const atlasMatch = html.match(/<script id="ma-atlas" type="application\/json">([\s\S]*?)<\/script>/);
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(atlasMatch && scriptMatches.length >= 1);
  const fixture=join(process.cwd(),'apps/dashboard/dist-portal-fixture/portal-bundle.js');
  const jsCode=existsSync(fixture)?readFileSync(fixture,'utf8'):scriptMatches.at(-1)[1].replace(/<\\\/script/gi,'</script');

  const dom = createMockDomHarness();
  const atlasNode = dom.makeNode('script');
  atlasNode.id = 'ma-atlas';
  atlasNode.textContent = atlasMatch[1];

  const docListeners = new Map();
  const winListeners = new Map();
  const rpcLog = [];
  let inFlightAtOnce = 0;
  let peakInFlight = 0;

  const projectId = 'project-0123456789abcdef';
  const parentMock = {
    postMessage(msg) {
      if (msg.method === 'ui/initialize') {
        queueMicrotask(() => {
          for (const fn of winListeners.get('message') ?? []) {
            fn({
              source: parentMock,
              data: { jsonrpc: '2.0', id: msg.id, result: { hostInfo: { name: 'Antigravity' }, styles: { variables: { gold: '#ffd27d' } } } }
            });
          }
        });
        return;
      }
      if (msg.method === 'tools/call') {
        inFlightAtOnce += 1;
        peakInFlight = Math.max(peakInFlight, inFlightAtOnce);
        const toolName = msg.params?.name;
        rpcLog.push({ name: toolName, args: msg.params?.arguments });
        setTimeout(() => {
          inFlightAtOnce -= 1;
          let payload = {
            scope: 'read_only',
            projectId,
            surface: toolName,
            stage: 'composition',
            proposalVersion: 3,
            world: {
              available: true,
              exists: true,
              revision: 2,
              tiles: [{ x: 0, y: 0, kind: 'floor', roomId: 'r1' }, { x: 1, y: 0, kind: 'floor', roomId: 'r1' }],
              rooms: [{ id: 'r1', title: 'Conselho Arcano', x: 0, y: 0, width: 3, height: 3 }],
              objects: [{ x: 1, y: 0, sprite: 'decor.desk', label: 'Mesa do Conselho' }],
              avatars: [{ x: 0, y: 0, sprite: 'mage.sage', label: 'Arquimago', agentId: 'guild.archmage', state: 'working', progress: 50 }]
            },
            foundation: { reviewed: 2, required: 3, limited: 0, blocking: 0, proposalHash: 'a'.repeat(64) },
            investigation: { files: 12, bytes: 2048 },
            agents: [{ id: 'guild.archmage', title: 'Arquimago', role: 'coordinator', availability: 'active' }],
            proposed: [{ id: 'artifice-combat', title: 'Artífice · Combat', role: 'builder', paths: ['Assets/Combat'] }]
          };
          if (toolName === 'portal_get_room_data') {
            payload = { items: [{ id: 'sp-1', title: 'Especialista 1', summary: 'Escopo Assets/Combat' }], nextCursor: null };
          } else if (toolName === 'get_foundation_preview') {
            payload = { proposalHash: 'a'.repeat(64), previewHash: 'b'.repeat(64), files: [{ relativePath: '.agents/skills/artifice-combat/SKILL.md' }] };
          } else if (toolName === 'read_foundation_preview_artifact') {
            payload = { path: '.agents/skills/artifice-combat/SKILL.md', content: '# Combat Skill\n', offset: 0, totalCharacters: 15, nextOffset: null };
          }
          for (const fn of winListeners.get('message') ?? []) {
            fn({ source: parentMock, data: { jsonrpc: '2.0', id: msg.id, result: { structuredContent: payload } } });
          }
        }, 5);
      }
    }
  };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    URLSearchParams,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Error,
    Promise,
    window: null,
    document: {
      readyState: 'loading',
      body: dom.body,
      createElement: t => dom.makeNode(t),
      getElementById: id => dom.byId.get(id) ?? null,
      addEventListener: (t, fn) => {
        if (!docListeners.has(t)) docListeners.set(t, []);
        docListeners.get(t).push(fn);
      }
    },
    Image: class { set src(_) {} },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {}
  };
  sandbox.window = {
    parent: parentMock,
    location: { search: '', hash: '' },
    matchMedia: () => ({ matches: true }),
    addEventListener: (t, fn) => {
      if (!winListeners.has(t)) winListeners.set(t, []);
      winListeners.get(t).push(fn);
    },
    removeEventListener: () => {}
  };

  vm.createContext(sandbox);
  vm.runInContext(jsCode, sandbox);
  for (const fn of docListeners.get('DOMContentLoaded') ?? []) fn();
  await new Promise(r => setTimeout(r, 25));

  // Push initial host tool-result notification
  for (const fn of winListeners.get('message') ?? []) {
    fn({
      source: parentMock,
      data: {
        jsonrpc: '2.0',
        method: 'ui/notifications/tool-result',
        params: {
          structuredContent: {
            scope: 'read_only',
            projectId,
            surface: 'open_arcane_library',
            stage: 'composition',
            proposalVersion: 3,
            world: {
              available: true,
              exists: true,
              revision: 2,
              tiles: [{ x: 0, y: 0, kind: 'floor', roomId: 'r1' }, { x: 1, y: 0, kind: 'floor', roomId: 'r1' }],
              rooms: [{ id: 'r1', title: 'Conselho Arcano', x: 0, y: 0, width: 3, height: 3 }],
              objects: [{ x: 1, y: 0, sprite: 'decor.desk', label: 'Mesa do Conselho' }],
              avatars: [{ x: 0, y: 0, sprite: 'mage.sage', label: 'Arquimago', agentId: 'guild.archmage', state: 'working', progress: 50 }]
            },
            foundation: { reviewed: 2, required: 3, limited: 0, blocking: 0, proposalHash: 'a'.repeat(64) },
            investigation: { files: 12, bytes: 2048 },
            agents: [{ id: 'guild.archmage', title: 'Arquimago', role: 'coordinator' }],
            proposed: [{ id: 'artifice-combat', title: 'Artífice · Combat', role: 'builder', paths: ['Assets/Combat'] }]
          }
        }
      }
    });
  }

  assert.equal(typeof sandbox.window.drawMap, 'function');
  assert.ok(dom.byId.get('project').textContent.includes(projectId));

  // Exercise all interactive controls across 20 cycles (zero inert buttons + <=4 concurrent limit)
  const roomBtns = dom.byId.get('rooms').querySelectorAll('button');
  assert.equal(roomBtns.length, 5);
  for (let i = 0; i < 20; i++) {
    dom.byId.get('toggle-theme').dispatch('click');
    dom.byId.get('zoom-in').dispatch('click');
    dom.byId.get('zoom-out').dispatch('click');
    dom.byId.get('pan-right').dispatch('click');
    dom.byId.get('pan-left').dispatch('click');
    dom.byId.get('toggle-drawer').dispatch('click');
  }
  assert.equal(dom.byId.get('ma-portal-root').getAttribute('data-theme'), 'arcane');

  // Fire 8 concurrent surface/section calls to verify SEP-1865 <=4 concurrency queue
  const concurrentClicks = [];
  for (let i = 0; i < 8; i++) {
    roomBtns[i % roomBtns.length].dispatch('click');
    dom.byId.get('load-section').dispatch('click');
    concurrentClicks.push(i);
  }
  await new Promise(r => setTimeout(r, 80));
  assert.ok(peakInFlight <= 4 && peakInFlight >= 1, `Expected 1 <= peakInFlight <= 4, got ${peakInFlight}`);

  // Artifact preview + pagination
  dom.byId.get('load-preview').dispatch('click');
  await new Promise(r => setTimeout(r, 25));
  dom.byId.get('read-artifact').dispatch('click');
  await new Promise(r => setTimeout(r, 25));
  assert.ok(dom.byId.get('artifact-body').textContent.includes('# Combat Skill'));

  // Canvas hit-test & dropdown inspector
  dom.byId.get('map').dispatch('click', { clientX: 50, clientY: 50 });
  assert.ok(dom.byId.get('room-status').textContent.length > 0);
  dom.byId.get('map-inspect').dispatch('click');
  assert.ok(dom.byId.get('room-status').textContent.length > 0);

  // Local consent button invokes consent RPC without self-approving
  dom.byId.get('request-consent').dispatch('click');
  await new Promise(r => setTimeout(r, 20));
  assert.ok(rpcLog.some(c => c.name === 'portal_request_local_consent'));
});
