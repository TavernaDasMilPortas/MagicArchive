import { existsSync, mkdirSync, readFileSync, writeFileSync,readdirSync } from 'node:fs';
import {assertPortalSourceSafety} from './check-portal-source.mjs';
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

export function buildNativePortal({ runVite = true, outputPath = outHtmlPath } = {}) {
  assertPortalSourceSafety();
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
    // Keep the old low-level VM tests on the room engine, not on a fake React DOM.
    if(resolve(outputPath)===outHtmlPath&&viteBin){const fixture=spawnSync(process.execPath,[viteBin,'build','--config','vite.config.portal-fixture.ts'],{cwd:dashboardDir,encoding:'utf8',windowsHide:true});if(fixture.status!==0)throw Error(fixture.stderr||fixture.stdout||'Room fixture build failed');}
  }

  const jsPath = join(dashboardDir, 'dist-portal/portal-bundle.js');
  if (!existsSync(jsPath)) {
    throw new Error(`Missing built portal bundle at ${jsPath}`);
  }
  let jsCode = readFileSync(jsPath, 'utf8');
  if(/\bprocess\.env\.NODE_ENV\b/.test(jsCode))throw Error('PORTAL_NODE_ENV_LEAK: browser bundle must be standalone');
  // React's pinned renderer contains internal DOM sinks. Application source is
  // checked above; no untrusted HTML is passed to the renderer.
  // Escape </script> defensively if present in literals
  jsCode = jsCode.replace(/<\/script/gi, '<\\/script');

  const embeddedAtlas = buildEmbeddedAtlasPayload();
  const atlasJson = JSON.stringify(embeddedAtlas).replace(/<\/script/gi, '<\\/script');

  const css = [
    '[hidden]{display:none!important}',
    ':root{color-scheme:dark;--bg:#110f1d;--bg-glow:#261d40;--panel:#1c192c;--panel-soft:#252139;--border:#3e3557;--border-strong:#6b578c;--ink:#f4e9d3;--muted:#b7adc9;--gold:#dcb56b;--gold-soft:rgba(220,181,107,.16);--accent:#31284a;--accent-hover:#403460;--ok:#4ade80;--warn:#f59e0b;--danger:#fca5a5}',
    '[data-theme="host"]{--bg:#181a20;--bg-glow:#232734;--panel:#21242d;--panel-soft:#2a2e39;--border:#383e4d;--border-strong:#566078;--ink:#e7eaf0;--muted:#9aa3b2;--gold:#8fb4ff;--gold-soft:rgba(143,180,255,.16);--accent:#2f3646;--accent-hover:#3b4459;--ok:#4ade80;--warn:#fbbf24;--danger:#fca5a5}',
    '*{box-sizing:border-box}',
    'html,body{margin:0;padding:0;min-height:100%;background:radial-gradient(ellipse at top center,var(--bg-glow) 0%,var(--bg) 68%);color:var(--ink);font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}',
    '.ma-portal{max-width:1680px;margin:0 auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}',
    'h1,h2{font-family:Georgia,"Times New Roman",serif;margin:.1em 0 .4em;letter-spacing:.01em}',
    'h1{font-size:20px;color:var(--gold);display:flex;align-items:center;gap:8px}',
    'h2{font-size:15px;color:var(--ink)}',
    'p{margin:.25em 0}',
    'button,select,input{font:inherit;color:var(--ink);background:var(--accent);border:1px solid var(--border-strong);padding:7px 12px;border-radius:8px;max-width:100%;transition:background-color .15s ease,border-color .15s ease,transform .1s ease}',
    'button,select{cursor:pointer}',
    'input{background:var(--bg);border-color:var(--border-strong);min-width:0;width:100%}',
    'button:hover:not(:disabled),select:hover:not(:disabled){background:var(--accent-hover);border-color:var(--gold)}',
    'button:active:not(:disabled){transform:translateY(1px)}',
    'button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--gold);outline-offset:2px}',
    'button:disabled{opacity:.42;cursor:not-allowed}',
    '.btn-primary{background:linear-gradient(135deg,var(--gold),#b8893c);color:#17121e;border-color:var(--gold);font-weight:700}',
    '.btn-primary:hover:not(:disabled){filter:brightness(1.08);background:linear-gradient(135deg,var(--gold),#c99848)}',
    '.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between}',
    '.ma-header{padding:10px 14px;background:var(--panel);border:1px solid var(--border);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.28)}',
    '.title-cluster,.action-cluster,.tool-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.panel{min-width:0;background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:12px 14px;box-shadow:0 6px 20px rgba(0,0,0,.22)}',
    '.subpanel{background:var(--panel-soft);padding:10px 12px}',
    '.pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:var(--gold-soft);border:1px solid rgba(220,181,107,.35);color:var(--gold);font-weight:700;font-size:11.5px;white-space:nowrap}',
    '.state-pill.state-library_ready,.state-pill.state-project_active_not_started{border-color:rgba(74,222,128,.4);color:var(--ok);background:rgba(74,222,128,.12)}',
    '.state-pill.state-awaiting_local_consent{border-color:rgba(245,158,11,.45);color:var(--warn);background:rgba(245,158,11,.14)}',
    '.state-pill.state-unregistered,.state-pill.state-no_project{border-color:rgba(252,165,165,.35);color:var(--danger);background:rgba(252,165,165,.1)}',
    '.room-tabs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px;background:var(--panel);border:1px solid var(--border);border-radius:12px}',
    '.room-tab{background:transparent;border:1px solid transparent;border-radius:8px;padding:7px 13px;color:var(--muted);font-weight:600}',
    '.room-tab:hover:not(:disabled){color:var(--ink);background:var(--panel-soft);border-color:var(--border)}',
    '.room-tab.is-active{background:var(--gold-soft);color:var(--gold);border-color:var(--gold);box-shadow:inset 0 -2px 0 var(--gold)}',
    '.onboarding-stage{max-width:740px;width:100%;margin:16px auto;padding:22px 24px;display:flex;flex-direction:column;gap:14px;background:linear-gradient(160deg,var(--panel) 0%,var(--panel-soft) 100%);border-color:var(--border-strong)}',
    '.onboarding-lead{font-size:14.5px;color:var(--ink);opacity:.92}',
    '.stepper{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
    '.step-item{padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--muted);font-size:12px;font-weight:600;text-align:center}',
    '.step-item.is-done{border-color:rgba(74,222,128,.45);color:var(--ok);background:rgba(74,222,128,.08)}',
    '.step-item.is-active,.step-item.is-current{border-color:var(--gold);color:var(--gold);background:var(--gold-soft)}',
    '.bind-form{display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:10px;background:rgba(0,0,0,.18);border:1px solid var(--border)}',
    '.bind-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}',
    '.onboarding-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
    '.status-strip{padding:10px 14px;display:flex;flex-direction:column;gap:6px}',
    '.context-banner{padding:8px 11px;border-radius:8px;background:var(--gold-soft);border-left:3px solid var(--gold);font-size:13px;color:var(--ink)}',
    '.workspace-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(290px,1fr);gap:12px;align-items:start}',
    '.workspace-grid.drawer-collapsed{grid-template-columns:minmax(0,1fr)}',
    '.room-panel{display:flex;flex-direction:column;gap:10px}',
    '.room-header{display:flex;flex-direction:column;gap:2px}',
    '.map-stage{display:flex;flex-direction:column;gap:8px}',
    '.map-toolbar{padding:6px 8px;border-radius:9px;background:var(--panel-soft);border:1px solid var(--border)}',
    '.map-toolbar.is-muted{opacity:.68}',
    '.map-frame{border:1px solid var(--border-strong);border-radius:10px;background:#0e0c18;padding:4px;overflow:auto}',
    '.inspector-drawer{display:flex;flex-direction:column;gap:10px}',
    '.stage-summary{font-weight:600;color:var(--gold)}',
    '.metrics-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}',
    '.metric-card{min-width:0;padding:8px 10px;border-radius:8px;background:var(--panel-soft);border:1px solid var(--border);display:flex;flex-direction:column;gap:2px}',
    '.metric-label{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}',
    '.metric-value{font-size:15px;color:var(--ink);overflow-wrap:anywhere}',
    '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}',
    '.mage{min-width:0;padding:10px;border-radius:8px;background:var(--panel-soft);border:1px solid var(--border);border-left:3px solid var(--gold);overflow-wrap:anywhere;display:flex;flex-direction:column;gap:4px}',
    '.cta-card{background:var(--gold-soft);border-color:var(--gold)}',
    '#artifact-body{background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;font-family:Consolas,ui-monospace,monospace;font-size:12px;margin:0}',
    '.muted{color:var(--muted);font-size:12px;overflow-wrap:anywhere}',
    '.alert-text,#error,#onboarding-error{color:var(--danger);font-size:12.5px;font-weight:600;overflow-wrap:anywhere}',
    '@media(max-width:780px){.workspace-grid{grid-template-columns:minmax(0,1fr)}.stepper{grid-template-columns:minmax(0,1fr)}.bind-row{grid-template-columns:minmax(0,1fr)}}',
    '@media(max-width:480px){.ma-portal{padding:8px}.onboarding-stage{padding:14px}}',
    '@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}'
  ].join('');
  const compiledCss=readdirSync(join(dashboardDir,'dist-portal')).filter(x=>x.endsWith('.css')).sort().map(x=>readFileSync(join(dashboardDir,'dist-portal',x),'utf8')).join('\n');
  if(!compiledCss.includes('.arcane-shell'))throw Error('Missing shared Arcane stylesheet');

  const html = [
    '<!doctype html>',
    '<html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:;">',
    '<title>MagicArchive · Mesa do Arquimago</title>',
    `<style>${css}\n${compiledCss.replace(/<\/style/gi,'<\\/style')}</style></head><body>`,
    '<div id="ma-mount"></div>',
    `<script id="ma-atlas" type="application/json">${atlasJson}</script>`,
    `<script>${jsCode}</script>`,
    '</body></html>\n'
  ].join('');

  const markup=html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi,(_m,tag)=>tag+'</script>');
  if(/<script[^>]+src=|<link[^>]+href=/i.test(markup))throw Error('Portal must be self-contained');
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= 10 * 1024 * 1024) {
    throw new Error(`MCP_APP_CAP_EXCEEDED: native-portal.html is ${bytes} bytes (>= 10 MiB)`);
  }
  for (const required of ['ui/initialize', 'ui/notifications/tool-result', 'read_foundation_preview_artifact', 'expectedPreviewHash', 'data:image/png;base64,', 'drawMap']) {
    if (!html.includes(required)) {
      throw new Error(`MISSING_PORTAL_CONTRACT: native-portal.html missing ${required}`);
    }
  }

  mkdirSync(resolve(outputPath, '..'), { recursive: true });
  writeFileSync(outputPath, html, 'utf8');
  return { ok: true, outHtmlPath:outputPath, bytes, kb: Math.round(bytes / 1024) };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.log(JSON.stringify(buildNativePortal(), null, 2));
}
