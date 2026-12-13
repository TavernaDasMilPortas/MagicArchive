import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const refRoot = join(repoRoot, 'fixtures', 'mcp-apps-reference');
const docsRoot = join(repoRoot, 'docs', 'rc6');

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

test('RC6.0 reference fixture and documentation files exist without build blobs', () => {
  const requiredRefFiles = [
    'README.md',
    'docs/CONTRATOS-HOST.md',
    'docs/EVIDENCIAS-INTERACOES.md',
    'docs/GUIA-REPRODUCAO.md',
    'docs/MATRIZ-CAPACIDADES.md',
    'docs/RELATORIO-TECNICO.md',
    'plugin/package.json',
    'plugin/package-lock.json',
    'plugin/plugin.json',
    'plugin/mcp_config.json',
    'plugin/server.mjs',
    'plugin/build-html.mjs',
    'plugin/src/app.ts',
    'plugin/src/desk.ts',
    'plugin/src/library.ts'
  ];
  for (const rel of requiredRefFiles) {
    assert.equal(existsSync(join(refRoot, rel)), true, `Missing reference file: ${rel}`);
  }

  assert.equal(existsSync(join(refRoot, 'plugin', 'dist')), false, 'dist/ blobs must not be committed');
  assert.equal(existsSync(join(refRoot, 'plugin', 'node_modules')), false, 'node_modules must not be committed');
  assert.equal(existsSync(join(refRoot, 'plugin', '.data')), false, '.data/ must not be committed');

  const requiredDocs = [
    'RC6_MASTER_PLAN.md',
    'RC5_DEFECTS_AUDIT.md',
    'RC6_CAPABILITY_MATRIX.md',
    'RC6_TRACEABILITY_MATRIX.md',
    'RC6_MILESTONE_LOG.md'
  ];
  for (const doc of requiredDocs) {
    assert.equal(existsSync(join(docsRoot, doc)), true, `Missing RC6.0 doc: ${doc}`);
  }
});

test('RC6.0 reference lockfile pins verified MCP Apps dependency versions', () => {
  const lock = JSON.parse(readFileSync(join(refRoot, 'plugin', 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages['node_modules/@modelcontextprotocol/sdk']?.version, '1.32.2');
  assert.equal(lock.packages['node_modules/@modelcontextprotocol/ext-apps']?.version, '2.0.4');
  assert.equal(lock.packages['node_modules/zod']?.version, '4.6.7');
  assert.equal(lock.packages['node_modules/esbuild']?.version, '0.25.12');
});

test('RC6.0 reference fixture is sanitized of personal paths, user project names, and secrets', () => {
  const files = walkFiles(refRoot);
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    assert.equal(/rubens/i.test(content), false, `Personal username leaked in ${file}`);
    assert.equal(/C:\\Users\\/i.test(content), false, `Personal Windows path leaked in ${file}`);
    assert.equal(/fragmentos/i.test(content), false, `Local project name leaked in ${file}`);
    assert.equal(/Bearer\s+[A-Za-z0-9._-]{16,}/i.test(content), false, `Bearer token leaked in ${file}`);
  }
});

test('RC6.0 reference enforces proven MCP Apps host contracts', () => {
  const serverSrc = readFileSync(join(refRoot, 'plugin', 'server.mjs'), 'utf8');
  assert.match(serverSrc, /text\/html;profile=mcp-app/);

  // Inline tool must have _meta.ui.resourceUri and no aux_pane entrypoint
  const inlineBlock = serverSrc.slice(
    serverSrc.indexOf("name: 'show_inline_approval'"),
    serverSrc.indexOf("name: 'submit_approval_decision'")
  );
  assert.match(inlineBlock, /resourceUri:\s*INLINE_URI/);
  assert.equal(/aux_pane/.test(inlineBlock), false);

  // Desk tool must declare aux_pane entrypoint and keep all properties optional
  const deskBlock = serverSrc.slice(
    serverSrc.indexOf("name: 'open_archmage_desk'"),
    serverSrc.indexOf("name: 'desk_action'")
  );
  assert.match(deskBlock, /type:\s*'aux_pane'/);
  assert.equal(/\brequired\s*:/.test(deskBlock), false, 'aux_pane entrypoint parameters must be optional');

  // App-only tools declare visibility: ['app']
  assert.match(serverSrc, /visibility:\s*\[\s*'app'\s*\]/);

  // Client scripts must register handlers before app.connect()
  for (const clientFile of ['app.ts', 'desk.ts', 'library.ts']) {
    const src = readFileSync(join(refRoot, 'plugin', 'src', clientFile), 'utf8');
    const connectIdx = src.indexOf('app.connect()');
    assert.ok(connectIdx > 0, `Missing app.connect() in ${clientFile}`);
    for (const handler of ['app.ontoolresult', 'app.onhostcontextchanged']) {
      const idx = src.indexOf(handler);
      assert.ok(idx > 0 && idx < connectIdx, `${handler} must be registered before app.connect() in ${clientFile}`);
    }
  }

  // build-html.mjs uses esbuild single-file IIFE without external script/stylesheet links
  const buildSrc = readFileSync(join(refRoot, 'plugin', 'build-html.mjs'), 'utf8');
  assert.match(buildSrc, /format:\s*'iife'/);
  assert.equal(/<script[^>]+src=/i.test(buildSrc), false, 'External script tags violate strict CSP');
  assert.equal(/<link[^>]+rel=["']stylesheet/i.test(buildSrc), false, 'External stylesheet links violate strict CSP');

  // Reproduction guide explicitly warns that RefreshMcpServers is non-contractual
  const guideSrc = readFileSync(join(refRoot, 'docs', 'GUIA-REPRODUCAO.md'), 'utf8');
  assert.match(guideSrc, /NÃO CONTRATUAL/i);
  assert.match(guideSrc, /RefreshMcpServers/);
});

test('RC6.0 audit and traceability docs cover all 15 RC5 defects and RC6.0-RC6.12 milestones', () => {
  const defectsDoc = readFileSync(join(docsRoot, 'RC5_DEFECTS_AUDIT.md'), 'utf8');
  for (let i = 1; i <= 15; i++) {
    assert.match(defectsDoc, new RegExp(`\\|\\s*${i}\\s*\\|`), `Missing defect row #${i} in RC5_DEFECTS_AUDIT.md`);
  }

  const traceDoc = readFileSync(join(docsRoot, 'RC6_TRACEABILITY_MATRIX.md'), 'utf8');
  for (let m = 0; m <= 12; m++) {
    assert.match(traceDoc, new RegExp(`RC6\\.${m}-R1`), `Missing milestone requirement RC6.${m}-R1`);
  }
});
