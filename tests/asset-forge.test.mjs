import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { verifyAtlas } from '../packages/pixel-assets/verify-atlas.mjs';
import { runArcaneAssetForge } from '../packages/pixel-assets/forge/build-forge.mjs';
import { startForgeStudio } from '../packages/pixel-assets/forge/forge-studio.mjs';

test('Arcane Asset Forge produces deterministic multipage atlases, semantic catalog, and contact sheets', () => {
  const first = runArcaneAssetForge({ seed: 7071 });
  const second = runArcaneAssetForge({ seed: 7071 });

  assert.equal(first.manifestSha256, second.manifestSha256, 'Same seed must produce byte-identical manifest');
  assert.deepEqual(first.pages.map(p => p.sha256), second.pages.map(p => p.sha256));
  assert(first.stats.totalSprites >= 800);
  assert(first.stats.environmentSprites >= 140);
  assert(first.stats.animationSequences >= 200);

  const verified = verifyAtlas();
  assert.equal(verified.ok, true);
  assert.equal(verified.forge.sprites, first.stats.totalSprites);

  // Check contact sheets and provenance/catalog files exist
  for (const sheet of ['sheet-architecture.png', 'sheet-furniture.png', 'sheet-characters.png', 'sheet-fx-ui.png']) {
    assert(existsSync(`packages/pixel-assets/generated/previews/${sheet}`), `Missing contact sheet ${sheet}`);
  }
  const sources = JSON.parse(readFileSync('packages/pixel-assets/catalog/sources.json', 'utf8'));
  assert.equal(sources.originalsKeptSeparateFromDerived, true);
  assert.equal(sources.packs.length, 3);

  const manifest = JSON.parse(readFileSync('apps/dashboard/public/atlases/manifest.json', 'utf8'));
  for (const fam of ['archmage', 'mistress', 'artificer', 'guardian', 'chronicler', 'cartographer', 'reporter', 'apprentice']) {
    for (const v of ['v1', 'v2', 'v3', 'v4', 'v5']) {
      assert(manifest.animations[`mage.${fam}.${v}.idle`], `Missing idle anim for ${fam}.${v}`);
    }
    for (const st of ['walk_s', 'walk_n', 'walk_e', 'walk_w', 'read', 'work', 'review', 'deliver', 'wait', 'error', 'arrive']) {
      assert(manifest.animations[`mage.${fam}.v1.${st}`], `Missing ${st} anim for ${fam}`);
    }
  }
});

test('Arcane Asset Forge Studio serves interactive asset browser and manifest API', async () => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(r => probe.close(r));

  const server = startForgeStudio({ port });
  await once(server, 'listening');
  try {
    const html = await fetch(`http://127.0.0.1:${port}/`).then(r => r.text());
    assert(html.includes('Forja Arcana'));
    const m = await fetch(`http://127.0.0.1:${port}/api/manifest`).then(r => r.json());
    assert.equal(m.schemaVersion, 2);
    const pngRes = await fetch(`http://127.0.0.1:${port}/atlases/page-0.png`);
    assert.equal(pngRes.status, 200);
  } finally {
    await new Promise(r => server.close(r));
  }
});
