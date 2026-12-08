import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dashboardDir = join(repoRoot, 'apps/dashboard');
const atlasDir = join(repoRoot, 'packages/pixel-assets/generated/atlases');
const outHtmlPath = join(repoRoot, 'packages/mcp-server/native-portal.html');

function buildEmbeddedAtlasPayload() {
  const manifestPath = join(atlasDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing atlas manifest at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const pages = (manifest.pages ?? []).map(p => {
    const imgPath = join(atlasDir, p.file);
    const b64 = readFileSync(imgPath).toString('base64');
    return {
      page: p.page,
      width: p.width,
      height: p.height,
      src: `data:image/png;base64,${b64}`
    };
  });
  return { pages, sprites: manifest.sprites ?? {} };
}

export function buildNativePortal({ runVite = true } = {}) {
  if (runVite) {
    const viteBin = [
      join(dashboardDir, 'node_modules/vite/bin/vite.js'),
      join(repoRoot, 'node_modules/vite/bin/vite.js')
    ].find(p => existsSync(p));
    const build = viteBin
      ? spawnSync(process.execPath, [viteBin, 'build', '--config', 'vite.config.portal.ts'], {
          cwd: dashboardDir,
          encoding: 'utf8',
          windowsHide: true
        })
      : spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'build', '--config', 'vite.config.portal.ts'], {
          cwd: dashboardDir,
          encoding: 'utf8',
          windowsHide: true,
          shell: process.platform === 'win32'
        });
    if (build.status !== 0) {
      throw new Error(`Portal Vite build failed (${build.status}): ${build.error?.message || build.stderr || build.stdout}`);
    }
  }

  const jsPath = join(dashboardDir, 'dist-portal/portal-bundle.js');
  if (!existsSync(jsPath)) {
    throw new Error(`Missing built portal bundle at ${jsPath}`);
  }
  let jsCode = readFileSync(jsPath, 'utf8');
  if (jsCode.includes('innerHTML')) {
    throw new Error('SECURITY_INVARIANT_VIOLATION: portal bundle contains forbidden innerHTML reference');
  }
  // Escape </script> defensively if present in literals
  jsCode = jsCode.replace(/<\/script/gi, '<\\/script');

  const embeddedAtlas = buildEmbeddedAtlasPayload();
  const atlasJson = JSON.stringify(embeddedAtlas).replace(/<\/script/gi, '<\\/script');

  const css = [
    '[hidden]{display:none!important}',
    ':root{color-scheme:dark;--bg:#161522;--panel:#232032;--ink:#f4e7ce;--muted:#b9aec6;--gold:#d4af6e;--accent:#4a3b5c}',
    '[data-theme="host"]{--bg:#1c1d22;--panel:#25272e;--ink:#e5e7eb;--muted:#9ca3af;--gold:#8fb4ff;--accent:#333845}',
    '*{box-sizing:border-box}',
    'body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,-apple-system,sans-serif;padding:12px}',
    'h1,h2{font-family:Georgia,serif;margin:.2em 0 .45em}h1{font-size:21px;color:var(--gold)}h2{font-size:16px}',
    'button,select{font:inherit;color:var(--ink);background:var(--accent);border:1px solid var(--gold);padding:6px 10px;border-radius:6px;cursor:pointer;max-width:100%}',
    'button:focus-visible,select:focus-visible{outline:2px solid #fff}',
    'button:disabled{opacity:.5;cursor:default}',
    '.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between}',
    '.panel{min-width:0;background:var(--panel);border:1px solid #5f506e;border-radius:8px;padding:10px;margin:8px 0}',
    '.workspace-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(260px,1fr);gap:10px}',
    '@media(max-width:780px){.workspace-grid{grid-template-columns:minmax(0,1fr)}}',
    '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}',
    '.mage{min-width:0;padding:8px;background:#2e283b;border-left:3px solid var(--gold);overflow-wrap:anywhere}',
    '.muted{color:var(--muted);font-size:12px;overflow-wrap:anywhere}',
    '.pill{color:var(--gold);font-weight:700;font-size:12px}',
    '#error{color:#ffb4a2}'
  ].join('');

  const html = [
    '<!doctype html>',
    '<html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:;">',
    '<title>MagicArchive · Biblioteca Arcana</title>',
    `<style>${css}</style></head><body>`,
    '<div id="ma-mount"></div>',
    `<script id="ma-atlas" type="application/json">${atlasJson}</script>`,
    `<script>${jsCode}</script>`,
    '</body></html>\n'
  ].join('');

  if (html.includes('innerHTML')) {
    throw new Error('SECURITY_INVARIANT_VIOLATION: emitted native-portal.html contains innerHTML');
  }
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= 10 * 1024 * 1024) {
    throw new Error(`MCP_APP_CAP_EXCEEDED: native-portal.html is ${bytes} bytes (>= 10 MiB)`);
  }
  for (const required of ['ui/initialize', 'ui/notifications/tool-result', 'read_foundation_preview_artifact', 'expectedPreviewHash', 'data:image/png;base64,', 'drawMap']) {
    if (!html.includes(required)) {
      throw new Error(`MISSING_PORTAL_CONTRACT: native-portal.html missing ${required}`);
    }
  }

  mkdirSync(resolve(outHtmlPath, '..'), { recursive: true });
  writeFileSync(outHtmlPath, html, 'utf8');
  return { ok: true, outHtmlPath, bytes, kb: Math.round(bytes / 1024) };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.log(JSON.stringify(buildNativePortal(), null, 2));
}
