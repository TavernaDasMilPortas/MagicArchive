import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bundleScript(entryRel) {
  const result = await esbuild.build({
    entryPoints: [path.join(__dirname, entryRel)],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    write: false,
  });
  return result.outputFiles[0].text;
}

fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });

// 1. Inline Chat (preservado)
const inlineJs = await bundleScript('src/app.ts');
const inlineHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MagicArchive — Teste de interação nativa.</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: var(--color-background-primary, #121212); color: var(--color-text-primary, #f3f4f6); font-family: var(--font-sans, system-ui, -apple-system, Segoe UI, Roboto, sans-serif); line-height: 1.45; }
    .card { background: var(--color-background-secondary, #1e1e1e); border: 1px solid var(--color-border-primary, #333); border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
    h1 { margin: 0; font-size: 16px; font-weight: 600; color: var(--color-text-primary, #f3f4f6); }
    p { margin: 0; font-size: 13px; color: var(--color-text-secondary, #d1d5db); }
    input[type="text"] { width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--color-border-primary, #444); background: var(--color-background-primary, #121212); color: var(--color-text-primary, #f3f4f6); font-size: 13px; font-family: inherit; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    button { border: none; border-radius: 6px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; color: #fff; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    #approve-btn { background: #16a34a; }
    #reject-btn { background: #dc2626; }
    #status { font-size: 12px; padding: 8px 10px; border-radius: 6px; background: var(--color-background-tertiary, #262626); color: var(--color-text-secondary, #d1d5db); }
    #status[data-variant="approved"] { background: rgba(22,163,74,0.18); color: #4ade80; border: 1px solid rgba(22,163,74,0.45); }
    #status[data-variant="rejected"] { background: rgba(220,38,38,0.18); color: #f87171; border: 1px solid rgba(220,38,38,0.45); }
    #status[data-variant="error"] { background: rgba(234,179,8,0.18); color: #fde047; border: 1px solid rgba(234,179,8,0.45); }
    #meta { font-size: 11px; color: var(--color-text-tertiary, #9ca3af); }
  </style>
</head>
<body>
  <div class="card">
    <h1 id="title">MagicArchive — Teste de interação nativa.</h1>
    <p id="message">Esta é uma solicitação fictícia de aprovação para comprovar o suporte nativo a interfaces interativas MCP Apps no Inline Chat do Antigravity.</p>
    <input id="note" type="text" placeholder="Observação opcional..." />
    <div class="actions">
      <button id="approve-btn" type="button">Aprovar</button>
      <button id="reject-btn" type="button">Recusar</button>
    </div>
    <div id="status" data-variant="idle">Aguardando sua decisão...</div>
    <div id="meta">Conectando ao host MCP Apps...</div>
  </div>
  <script>${inlineJs}</script>
</body>
</html>`;
fs.writeFileSync(path.join(__dirname, 'dist', 'approval.html'), inlineHtml, 'utf8');

// 2. Side Panel (aux_pane) — Mesa do Arquimago
const deskJs = await bundleScript('src/desk.ts');
const deskHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mesa do Arquimago (PoC)</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: var(--color-background-primary, #121212); color: var(--color-text-primary, #f3f4f6); font-family: var(--font-sans, system-ui, sans-serif); line-height: 1.45; }
    .container { display: flex; flex-direction: column; gap: 14px; }
    .header { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; border-bottom: 1px solid var(--color-border-primary, #333); padding-bottom: 10px; }
    .header h1 { margin: 0; font-size: 17px; }
    .sub { font-size: 12px; color: var(--color-text-tertiary, #9ca3af); }
    .panel { background: var(--color-background-secondary, #1e1e1e); border: 1px solid var(--color-border-primary, #333); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-text-tertiary, #9ca3af); }
    .value { font-size: 14px; font-weight: 600; }
    .progress-wrap { display: flex; align-items: center; gap: 10px; }
    .progress-bar { flex: 1; height: 10px; background: var(--color-background-tertiary, #2a2a2a); border-radius: 999px; overflow: hidden; }
    .progress-fill { height: 100%; background: #2563eb; transition: width 0.25s ease; }
    .agent-row { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-top: 1px solid var(--color-border-primary, #2c2c2c); }
    .agent-row:first-child { border-top: none; padding-top: 0; }
    .agent-name { font-size: 13px; font-weight: 600; }
    .agent-role { font-size: 11px; color: var(--color-text-tertiary, #9ca3af); }
    .badge { font-size: 11px; padding: 3px 8px; border-radius: 999px; background: var(--color-background-tertiary, #2d2d2d); color: var(--color-text-primary, #e5e7eb); }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    button { border: none; border-radius: 6px; padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer; color: #fff; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    #refresh-btn { background: #3b82f6; }
    #approve-btn { background: #16a34a; }
    #cancel-btn { background: #dc2626; }
    #feedback { font-size: 12px; padding: 8px 10px; border-radius: 6px; background: var(--color-background-tertiary, #262626); }
    #feedback[data-variant="approved"] { background: rgba(22,163,74,0.18); color: #4ade80; }
    #feedback[data-variant="cancelled"] { background: rgba(220,38,38,0.18); color: #f87171; }
    #feedback[data-variant="warning"] { background: rgba(234,179,8,0.18); color: #fde047; }
    #meta { font-size: 11px; color: var(--color-text-tertiary, #9ca3af); }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>Mesa do Arquimago · <span id="project-name">DemoProject</span></h1>
        <div id="revision" class="sub">Carregando...</div>
      </div>
    </div>
    <div class="panel">
      <div class="label">Estado da Missão</div>
      <div id="mission-state" class="value">—</div>
      <div class="progress-wrap">
        <div class="progress-bar"><div id="progress-fill" class="progress-fill" style="width: 60%"></div></div>
        <span id="progress-label" class="sub">60%</span>
      </div>
    </div>
    <div class="panel">
      <div class="label">Agentes Fictícios</div>
      <div id="agents-list"></div>
    </div>
    <div class="actions">
      <button id="refresh-btn" type="button">Atualizar</button>
      <button id="approve-btn" type="button">Aprovar etapa</button>
      <button id="cancel-btn" type="button">Cancelar etapa</button>
    </div>
    <div id="feedback" data-variant="idle">Pronto para interação.</div>
    <div id="meta">Conectando...</div>
  </div>
  <script>${deskJs}</script>
</body>
</html>`;
fs.writeFileSync(path.join(__dirname, 'dist', 'archmage-desk.html'), deskHtml, 'utf8');

// 3. Superfície Global — Biblioteca Arcana
const libJs = await bundleScript('src/library.ts');
const libHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Biblioteca Arcana (PoC)</title>
  <style>
    * { box-sizing: border-box; }
    html, body { height: 100%; margin: 0; background: var(--color-background-primary, #121212); color: var(--color-text-primary, #f3f4f6); font-family: var(--font-sans, system-ui, sans-serif); }
    .layout { display: grid; grid-template-columns: 200px 1fr; height: 100vh; }
    .sidebar { border-right: 1px solid var(--color-border-primary, #333); background: var(--color-background-secondary, #1a1a1a); padding: 14px; display: flex; flex-direction: column; gap: 6px; }
    .brand { font-size: 15px; font-weight: 700; margin-bottom: 10px; }
    .nav-btn { text-align: left; background: transparent; color: var(--color-text-secondary, #d1d5db); border: 1px solid transparent; border-radius: 6px; padding: 8px 10px; cursor: pointer; font-size: 13px; }
    .nav-btn.active { background: var(--color-background-tertiary, #2a2a2a); color: var(--color-text-primary, #fff); border-color: var(--color-border-primary, #444); font-weight: 600; }
    .main { display: flex; flex-direction: column; padding: 16px; gap: 12px; overflow: hidden; }
    .topbar { display: flex; gap: 10px; align-items: center; }
    #search-input { flex: 1; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--color-border-primary, #444); background: var(--color-background-secondary, #1e1e1e); color: var(--color-text-primary, #fff); font-size: 13px; }
    #content-split { display: grid; grid-template-columns: 280px 1fr; gap: 12px; flex: 1; min-height: 0; }
    #list-pane, #detail-pane { border: 1px solid var(--color-border-primary, #333); border-radius: 8px; padding: 10px; overflow-y: auto; background: var(--color-background-secondary, #1b1b1b); }
    .list-item { width: 100%; text-align: left; background: transparent; border: 1px solid transparent; border-radius: 6px; padding: 8px; cursor: pointer; color: inherit; margin-bottom: 6px; }
    .list-item.selected { background: var(--color-background-tertiary, #2a2a2a); border-color: var(--color-border-primary, #444); }
    .item-title { font-size: 13px; font-weight: 600; }
    .item-summary { font-size: 11px; color: var(--color-text-tertiary, #9ca3af); margin-top: 2px; }
    #detail-pane h2 { margin: 0 0 6px 0; font-size: 16px; }
    .detail-summary { margin: 0 0 12px 0; font-size: 13px; color: var(--color-text-secondary, #d1d5db); }
    .detail-body { font-size: 13px; line-height: 1.5; }
    #settings-pane { display: none; flex-direction: column; gap: 12px; border: 1px solid var(--color-border-primary, #333); border-radius: 8px; padding: 16px; background: var(--color-background-secondary, #1b1b1b); max-width: 520px; }
    .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
    .field input, .field select { padding: 7px 9px; border-radius: 6px; border: 1px solid var(--color-border-primary, #444); background: var(--color-background-primary, #121212); color: var(--color-text-primary, #fff); }
    .field-check { display: flex; align-items: center; gap: 8px; font-size: 13px; }
    #save-settings-btn { align-self: flex-start; border: none; border-radius: 6px; padding: 8px 16px; background: #16a34a; color: #fff; font-weight: 600; cursor: pointer; }
    #save-status, #meta { font-size: 12px; color: var(--color-text-tertiary, #9ca3af); }
    .empty { font-size: 12px; color: var(--color-text-tertiary, #9ca3af); padding: 8px; }
  </style>
</head>
<body>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">Biblioteca Arcana (PoC)</div>
      <button class="nav-btn active" data-cat="magos" type="button">Magos</button>
      <button class="nav-btn" data-cat="skills" type="button">Skills</button>
      <button class="nav-btn" data-cat="conhecimentos" type="button">Conhecimentos</button>
      <button class="nav-btn" data-cat="configuracoes" type="button">Configurações</button>
    </aside>
    <main class="main">
      <div class="topbar">
        <input id="search-input" type="text" placeholder="Buscar na Biblioteca Arcana..." />
      </div>
      <div id="content-split">
        <div id="list-pane"></div>
        <div id="detail-pane"></div>
      </div>
      <div id="settings-pane">
        <h2 style="margin:0;font-size:16px;">Configurações de Teste</h2>
        <label class="field">Nível de log
          <select id="set-log-level">
            <option value="debug">debug</option>
            <option value="info">info</option>
            <option value="warn">warn</option>
          </select>
        </label>
        <label class="field">Limite de workers simultâneos
          <input id="set-workers" type="number" min="1" max="4" value="2" />
        </label>
        <label class="field-check">
          <input id="set-notif" type="checkbox" checked />
          Habilitar notificações visuais
        </label>
        <label class="field">Observação de teste
          <input id="set-notes" type="text" />
        </label>
        <button id="save-settings-btn" type="button">Salvar</button>
        <div id="save-status"></div>
      </div>
      <div id="meta">Conectando...</div>
    </main>
  </div>
  <script>${libJs}</script>
</body>
</html>`;
fs.writeFileSync(path.join(__dirname, 'dist', 'arcane-library.html'), libHtml, 'utf8');

console.log('Built all 3 HTML bundles:', {
  approval: Buffer.byteLength(inlineHtml, 'utf8'),
  desk: Buffer.byteLength(deskHtml, 'utf8'),
  library: Buffer.byteLength(libHtml, 'utf8'),
});
