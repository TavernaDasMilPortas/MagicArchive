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

async function buildRc6Bundle({ entryFile, title, outputPath }) {
  const esbuildModule = await loadEsbuild();
  const entryPoint = join(dashboardDir, 'src', 'rc6', entryFile);
  const cssPath = join(dashboardDir, 'src', 'rc6', 'design-system.css');

  const scriptCode = await bundleClientScript({ entryPoint, esbuildModule });
  const css = readFileSync(cssPath, 'utf8');

  const built = buildSingleFileHtml({
    title,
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

export async function buildRc6AuxPaneHtml({
  outputPath = join(repoRoot, 'packages', 'mcp-server', 'rc6-aux-pane.html')
} = {}) {
  return buildRc6Bundle({
    entryFile: 'aux-pane-app.ts',
    title: 'MagicArchive · Mesa do Arquimago (RC6)',
    outputPath
  });
}

export async function buildRc6InlineCardHtml({
  outputPath = join(repoRoot, 'packages', 'mcp-server', 'rc6-inline-card.html')
} = {}) {
  return buildRc6Bundle({
    entryFile: 'inline-card-app.ts',
    title: 'MagicArchive · Decisão Interativa (RC6)',
    outputPath
  });
}

export async function buildAllRc6Apps({ auxOut, inlineOut } = {}) {
  const auxPane = await buildRc6AuxPaneHtml(auxOut ? { outputPath: auxOut } : {});
  const inlineCard = await buildRc6InlineCardHtml(inlineOut ? { outputPath: inlineOut } : {});
  return { auxPane, inlineCard };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = name => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : undefined;
  };
  const res = await buildAllRc6Apps({
    auxOut: flag('--aux-out'),
    inlineOut: flag('--inline-out')
  });
  console.log(JSON.stringify({ ok: true, ...res }, null, 2));
}
