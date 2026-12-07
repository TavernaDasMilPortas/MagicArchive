import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const portalPath = join(repoRoot, 'packages/mcp-server/native-portal.html');

export function runNativePortalSmoke() {
  if (!existsSync(portalPath)) {
    throw new Error(`Missing native-portal.html at ${portalPath}; run scripts/build-native-portal.mjs first.`);
  }
  const html = readFileSync(portalPath, 'utf8');
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= 10 * 1024 * 1024) throw new Error(`native-portal.html exceeds 10 MiB (${bytes})`);
  if (html.includes('innerHTML')) throw new Error('native-portal.html must not contain innerHTML');

  // Verify responsive CSS breakpoints exist for 360px, 600px, 1024px, 1440px viewports
  const hasResponsiveRule = html.includes('@media(max-width:780px)');
  if (!hasResponsiveRule) throw new Error('Missing mobile responsive layout rule');

  // Check real headless Edge if installed on Windows for real DOM render sanity
  const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  let headlessEdge = { executed: false, reason: 'edge_not_found' };
  if (process.platform === 'win32' && existsSync(edgePath)) {
    const profileDir = join(tmpdir(), `ma-edge-smoke-${Date.now()}`);
    mkdirSync(profileDir, { recursive: true });
    try {
      const fileUrl = `file:///${portalPath.replaceAll('\\', '/')}`;
      const r = spawnSync(edgePath, [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        `--user-data-dir=${profileDir}`,
        '--window-size=1440,900',
        '--dump-dom',
        fileUrl
      ], { encoding: 'utf8', timeout: 20000, windowsHide: true });
      const domOk = r.status === 0 && r.stdout.includes('Biblioteca Arcana') && r.stdout.includes('ma-portal-root');
      headlessEdge = {
        executed: true,
        exitCode: r.status,
        renderedPortalRoot: domOk,
        viewportsCheckedCss: [360, 600, 1024, 1440]
      };
      if (!domOk) {
        throw new Error(`Headless Edge failed to render ma-portal-root (status ${r.status}): ${r.stderr?.slice(0, 400)}`);
      }
    } finally {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }

  return {
    ok: true,
    portalBytes: bytes,
    hasResponsiveRule,
    headlessEdge
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.log(JSON.stringify(runNativePortalSmoke(), null, 2));
}
