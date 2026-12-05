import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCANE_PALETTE } from './palette.mjs';
import { runArcaneAssetForge } from './build-forge.mjs';

const pixelAssetsRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const atlasesDir = join(pixelAssetsRoot, 'generated', 'atlases');
const catalogDir = join(pixelAssetsRoot, 'catalog');
const approvalsPath = join(catalogDir, 'approvals.json');

function readApprovals() {
  if (!existsSync(approvalsPath)) return {};
  try {
    return JSON.parse(readFileSync(approvalsPath, 'utf8'));
  } catch {
    return {};
  }
}

const STUDIO_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Forja Arcana — Arcane Asset Forge Studio</title>
<style>
  :root {
    --bg: #14161e; --surface: #1f2029; --panel: #272936; --ink: #eae4d5;
    --parchment: #f2e2be; --gold: #c9ad76; --arcane: #b79cda;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--ink); display: flex; flex-direction: column; height: 100vh; }
  header { padding: 12px 18px; background: var(--surface); border-bottom: 2px solid var(--gold); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h1 { margin: 0; font-family: Georgia, serif; font-size: 18px; color: var(--parchment); }
  .toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  select, input, button { background: var(--panel); color: var(--ink); border: 1px solid var(--gold); border-radius: 4px; padding: 6px 10px; font-size: 13px; }
  button { cursor: pointer; }
  button:hover { background: #333648; }
  main { flex: 1; display: grid; grid-template-columns: 1fr 360px; overflow: hidden; }
  .grid { padding: 14px; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px; align-content: start; }
  .card { background: var(--surface); border: 1px solid #3c3f52; border-radius: 6px; padding: 8px; display: flex; flex-direction: column; align-items: center; gap: 6px; cursor: pointer; }
  .card.selected { border-color: var(--gold); box-shadow: 0 0 0 1px var(--gold); }
  .card canvas { image-rendering: pixelated; background: #14161e; border: 1px solid #2e3342; }
  .card small { font-size: 10px; color: var(--parchment); word-break: break-all; text-align: center; }
  aside { border-left: 1px solid #3c3f52; background: var(--surface); padding: 14px; overflow: auto; display: flex; flex-direction: column; gap: 12px; }
  .preview-box { background: #14161e; border: 1px solid var(--gold); border-radius: 6px; padding: 12px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .preview-box canvas { image-rendering: pixelated; }
  .swatches { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
  .swatch { height: 18px; border-radius: 3px; border: 1px solid #000; }
  pre { background: #14161e; padding: 8px; border-radius: 4px; font-size: 11px; overflow: auto; max-height: 220px; }
</style>
</head>
<body>
<header>
  <div>
    <h1>Forja Arcana · Arcane Asset Forge</h1>
    <small id="stats">Carregando manifesto...</small>
  </div>
  <div class="toolbar">
    <select id="category">
      <option value="all">Todas as categorias</option>
      <option value="floor">Pisos</option>
      <option value="architecture">Arquitetura</option>
      <option value="furniture">Mobília</option>
      <option value="props">Props</option>
      <option value="character">Personagens</option>
      <option value="fx">Efeitos (FX)</option>
      <option value="ui">UI</option>
    </select>
    <input id="search" type="search" placeholder="Filtrar ID ou tag..." />
    <select id="scale">
      <option value="2">2×</option>
      <option value="3" selected>3×</option>
      <option value="4">4×</option>
    </select>
    <button id="rebuild">Regenerar Forja</button>
  </div>
</header>
<main>
  <section class="grid" id="grid"></section>
  <aside>
    <div class="preview-box">
      <strong id="sel-id">Selecione um sprite</strong>
      <canvas id="anim-canvas" width="96" height="96"></canvas>
      <div class="toolbar">
        <button id="btn-approve">Aprovar variante</button>
        <button id="btn-reject">Rejeitar</button>
      </div>
      <small id="approval-status"></small>
    </div>
    <div>
      <strong>Paleta Biblioteca Arcana</strong>
      <div class="swatches" id="palette"></div>
    </div>
    <div>
      <strong>Metadados &amp; Proveniência</strong>
      <pre id="meta-json">{}</pre>
    </div>
  </aside>
</main>
<script>
let manifest = null, approvals = {}, pages = {}, selected = null, animFrame = 0;
const grid = document.getElementById('grid');
const animCanvas = document.getElementById('anim-canvas');
const animCtx = animCanvas.getContext('2d');
animCtx.imageSmoothingEnabled = false;

async function loadAll() {
  const [m, ap, pal] = await Promise.all([
    fetch('/api/manifest').then(r => r.json()),
    fetch('/api/approvals').then(r => r.json()),
    fetch('/api/palette').then(r => r.json())
  ]);
  manifest = m; approvals = ap;
  document.getElementById('stats').textContent = Object.keys(m.sprites).length + ' sprites · ' + Object.keys(m.animations).length + ' animações · ' + m.pages.length + ' páginas';
  const palEl = document.getElementById('palette');
  palEl.innerHTML = '';
  for (const [k, hex] of Object.entries(pal)) {
    const d = document.createElement('div');
    d.className = 'swatch'; d.style.background = hex; d.title = k + ': ' + hex;
    palEl.appendChild(d);
  }
  await Promise.all(m.pages.map(p => new Promise(res => {
    const img = new Image(); img.onload = () => { pages[p.page] = img; res(); };
    img.src = '/atlases/' + p.file;
  })));
  renderGrid();
}

function renderGrid() {
  if (!manifest) return;
  const cat = document.getElementById('category').value;
  const q = document.getElementById('search').value.trim().toLowerCase();
  const sc = Number(document.getElementById('scale').value);
  grid.innerHTML = '';
  const list = Object.values(manifest.sprites).filter(s => (cat === 'all' || s.category === cat) && (!q || s.id.toLowerCase().includes(q))).slice(0, 240);
  for (const sp of list) {
    const card = document.createElement('div');
    card.className = 'card' + (selected?.id === sp.id ? ' selected' : '');
    const cv = document.createElement('canvas');
    cv.width = sp.rect[2] * sc; cv.height = sp.rect[3] * sc;
    const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const img = pages[sp.page];
    if (img) ctx.drawImage(img, sp.rect[0], sp.rect[1], sp.rect[2], sp.rect[3], 0, 0, cv.width, cv.height);
    const lbl = document.createElement('small');
    const apState = approvals[sp.id]?.status ? ' [' + approvals[sp.id].status + ']' : '';
    lbl.textContent = sp.id + apState;
    card.appendChild(cv); card.appendChild(lbl);
    card.onclick = () => { selected = sp; document.getElementById('sel-id').textContent = sp.id; document.getElementById('meta-json').textContent = JSON.stringify(sp, null, 2); document.getElementById('approval-status').textContent = 'Estado: ' + (approvals[sp.id]?.status || 'pendente'); renderGrid(); };
    grid.appendChild(card);
  }
}

setInterval(() => {
  if (!manifest || !selected) return;
  animCtx.clearRect(0, 0, 96, 96);
  const animKey = selected.id.replace(/\\.\\d{2}$/, '');
  const anim = manifest.animations[animKey];
  const frameId = anim ? anim.frames[animFrame % anim.frames.length] : selected.id;
  const sp = manifest.sprites[frameId] || selected;
  const img = pages[sp.page];
  if (img) {
    const scale = 3;
    const dx = Math.floor((96 - sp.rect[2] * scale) / 2);
    const dy = Math.floor((96 - sp.rect[3] * scale) / 2);
    animCtx.drawImage(img, sp.rect[0], sp.rect[1], sp.rect[2], sp.rect[3], dx, dy, sp.rect[2] * scale, sp.rect[3] * scale);
  }
  animFrame++;
}, 220);

async function setApproval(status) {
  if (!selected) return;
  approvals = await fetch('/api/approvals', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: selected.id, status })
  }).then(r => r.json());
  document.getElementById('approval-status').textContent = 'Estado: ' + status;
  renderGrid();
}

document.getElementById('btn-approve').onclick = () => setApproval('approved');
document.getElementById('btn-reject').onclick = () => setApproval('rejected');
document.getElementById('category').onchange = renderGrid;
document.getElementById('search').oninput = renderGrid;
document.getElementById('scale').onchange = renderGrid;
document.getElementById('rebuild').onclick = async () => { await fetch('/api/rebuild', { method: 'POST' }); await loadAll(); };
loadAll();
</script>
</body>
</html>`;

export function startForgeStudio({ port = Number(process.env.FORGE_PORT ?? 47840) } = {}) {
  if (!existsSync(join(atlasesDir, 'manifest.json'))) {
    runArcaneAssetForge();
  }

  const server = createServer(async (req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === 'GET' && u.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(STUDIO_HTML);
    }
    if (req.method === 'GET' && u.pathname === '/api/manifest') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(readFileSync(join(atlasesDir, 'manifest.json')));
    }
    if (req.method === 'GET' && u.pathname === '/api/palette') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(ARCANE_PALETTE));
    }
    if (req.method === 'GET' && u.pathname === '/api/approvals') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(readApprovals()));
    }
    if (req.method === 'POST' && u.pathname === '/api/approvals') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const current = readApprovals();
      current[body.id] = { status: body.status, updatedAt: new Date().toISOString() };
      mkdirSync(catalogDir, { recursive: true });
      writeFileSync(approvalsPath, JSON.stringify(current, null, 2) + '\n');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(current));
    }
    if (req.method === 'POST' && u.pathname === '/api/rebuild') {
      const out = runArcaneAssetForge();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(out));
    }
    if (req.method === 'GET' && u.pathname.startsWith('/atlases/')) {
      const file = u.pathname.slice('/atlases/'.length).replace(/[^a-zA-Z0-9._-]/g, '');
      const full = join(atlasesDir, file);
      if (!existsSync(full)) {
        res.writeHead(404);
        return res.end('Not found');
      }
      res.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'application/json' });
      return res.end(readFileSync(full));
    }
    res.writeHead(404);
    res.end('Not found');
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`Arcane Asset Forge Studio: http://127.0.0.1:${port}/`);
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  startForgeStudio();
}
