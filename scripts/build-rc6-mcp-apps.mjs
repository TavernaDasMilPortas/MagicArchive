import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSingleFileHtml, bundleClientScript } from '../packages/native-interaction/ui-bundle-builder.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dashboardDir = join(repoRoot, 'apps', 'dashboard');

async function loadEsbuild() {
  const localPkg = join(dashboardDir, 'node_modules', 'esbuild', 'lib', 'main.js');
  if (existsSync(localPkg)) {
    return (await import(new URL('file:///' + localPkg.replaceAll('\\', '/')).href)).default;
  }
  const req = createRequire(join(dashboardDir, 'package.json'));
  return req('esbuild');
}

export async function buildRc6AuxPaneHtml({
  outputPath = join(repoRoot, 'packages', 'mcp-server', 'rc6-aux-pane.html')
} = {}) {
  const esbuildModule = await loadEsbuild();
  const entryPoint = join(dashboardDir, 'src', 'rc6', 'aux-pane-app.ts');
  const cssPath = join(dashboardDir, 'src', 'rc6', 'design-system.css');

  const scriptCode = await bundleClientScript({ entryPoint, esbuildModule });
  const css = readFileSync(cssPath, 'utf8');

  const built = buildSingleFileHtml({
    title: 'MagicArchive · Mesa do Arquimago (RC6)',
    css,
    bodyHtml: '<div id="ma-root"></div>',
    scriptCode
  });

  writeFileSync(outputPath, built.html, 'utf8');
  return {
    outputPath,
    bytes: built.bytes,
    mimeType: built.mimeType
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const res = await buildRc6AuxPaneHtml();
  console.log(JSON.stringify({ ok: true, ...res }, null, 2));
}
