import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, cpSync, copyFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { verifyAtlas } from '../packages/pixel-assets/verify-atlas.mjs';
import { runArcaneAssetForge } from '../packages/pixel-assets/forge/build-forge.mjs';
import { startForgeStudio } from '../packages/pixel-assets/forge/forge-studio.mjs';

test('Arcane Asset Forge produces deterministic multipage atlases, semantic catalog, and contact sheets', () => {
  const repo=mkdtempSync(join(tmpdir(),'ma-asset-forge-')),pixelAssetsRoot=join(repo,'packages/pixel-assets'),dashboardAtlasesDir=join(repo,'apps/dashboard/public/atlases');
  try{
    mkdirSync(pixelAssetsRoot,{recursive:true});
    cpSync('packages/pixel-assets/source',join(pixelAssetsRoot,'source'),{recursive:true});
    const legacy='packages/pixel-assets/manifest.json';
    copyFileSync(legacy,join(repo,legacy));
    const m=JSON.parse(readFileSync(legacy,'utf8'));
    for(const rel of [m.atlasPath,m.publicAtlasPath].filter(Boolean)){mkdirSync(dirname(join(repo,rel)),{recursive:true});copyFileSync(rel,join(repo,rel));}
  const first = runArcaneAssetForge({ seed: 7071,pixelAssetsRoot,dashboardAtlasesDir });
  const second = runArcaneAssetForge({ seed: 7071,pixelAssetsRoot,dashboardAtlasesDir });

  assert.equal(first.manifestSha256, second.manifestSha256, 'Same seed must produce byte-identical manifest');
  assert.deepEqual(first.pages.map(p => p.sha256), second.pages.map(p => p.sha256));
  assert(first.stats.totalSprites >= 800);
  assert(first.stats.environmentSprites >= 140);
  assert(first.stats.animationSequences >= 200);

  const verified = verifyAtlas(repo);
  assert.equal(verified.ok, true);
  assert.equal(verified.forge.sprites, first.stats.totalSprites);

  // Check contact sheets and provenance/catalog files exist
  for (const sheet of ['sheet-architecture.png', 'sheet-furniture.png', 'sheet-characters.png', 'sheet-fx-ui.png']) {
    assert(existsSync(join(pixelAssetsRoot,'generated/previews',sheet)), `Missing contact sheet ${sheet}`);
  }
  const sources = JSON.parse(readFileSync(join(pixelAssetsRoot,'catalog/sources.json'), 'utf8'));
  assert.equal(sources.originalsKeptSeparateFromDerived, true);
  assert.equal(sources.packs.length, 3);
  for (const pack of sources.packs) {
    assert.equal(pack.status, 'extracted_and_inventoried', `Expected ${pack.packId} ZIP extracted`);
    assert.equal(pack.hashMatchesExpected, true, `Expected SHA-256 match for ${pack.packId}`);
  }

  const manifest = JSON.parse(readFileSync(join(dashboardAtlasesDir,'manifest.json'), 'utf8'));
  // Verify canonical renderer-consumed sprites use harmonized external CC0 assets
  assert.equal(manifest.sprites['floor.stone.slate'].provenance.sourcePack, '0x72-dungeon-ii');
  assert.equal(manifest.sprites['arch.pillar.stone'].provenance.sourcePack, '0x72-dungeon-ii');
  assert.equal(manifest.sprites['prop.banner.council'].provenance.sourcePack, '0x72-dungeon-ii');
  assert.equal(manifest.sprites['mage.archmage.v1.idle.01'].provenance.sourcePack, '0x72-dungeon-ii');
  assert.equal(manifest.sprites['mage.guardian.v1.walk_s.01'].provenance.sourcePack, '0x72-dungeon-ii');
  assert.equal(manifest.sprites['floor.wood.oak'].provenance.sourcePack, 'kenney-tiny-dungeon');
  assert.equal(manifest.sprites['prop.books.stack'].provenance.sourcePack, 'kenney-tiny-dungeon');
  assert.equal(manifest.sprites['floor.courtyard.grass'].provenance.sourcePack, 'kenney-tiny-town');
  assert.equal(manifest.sprites['prop.fern.potted'].provenance.sourcePack, 'kenney-tiny-town');
  for (const fam of ['archmage', 'mistress', 'artificer', 'guardian', 'chronicler', 'cartographer', 'reporter', 'apprentice']) {
    for (const v of ['v1', 'v2', 'v3', 'v4', 'v5']) {
      assert(manifest.animations[`mage.${fam}.${v}.idle`], `Missing idle anim for ${fam}.${v}`);
    }
    for (const st of ['walk_s', 'walk_n', 'walk_e', 'walk_w', 'read', 'work', 'review', 'deliver', 'wait', 'error', 'arrive']) {
      assert(manifest.animations[`mage.${fam}.v1.${st}`], `Missing ${st} anim for ${fam}`);
    }
  }
  }finally{rmSync(repo,{recursive:true,force:true});}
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

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { CanvasBuffer } from '../packages/pixel-assets/forge/png-codec.mjs';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    locals.push(local, data);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const cSize = centrals.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

test('Stage F: source-harmonizer extracts source ZIP PNGs, quantizes to Arcane palette and integrates derived sprites with SHA-256 provenance', () => {
  const work = mkdtempSync(join(tmpdir(), 'ma-forge-zip-'));
  const pixelRoot = join(work, 'pixel-assets');
  const dashAtlases = join(work, 'dash-atlases');
  try {
    mkdirSync(join(pixelRoot, 'source'), { recursive: true });
    const spr = new CanvasBuffer(16, 16);
    spr.fillRect(2, 2, 12, 12, '#ff00ff');
    const pngBytes = spr.toPngBuffer();
    const zipBytes = buildStoredZip([{ name: 'Sprites/wizzard_f_idle_anim_f0.png', data: pngBytes }]);
    writeFileSync(join(pixelRoot, 'source', '0x72_DungeonTilesetII_v1.7.zip'), zipBytes);

    const out = runArcaneAssetForge({
      seed: 7071,
      pixelAssetsRoot: pixelRoot,
      dashboardAtlasesDir: dashAtlases,
      includeUnmappedExternal: true
    });
    assert.ok(out.stats.derivedExternalSprites >= 1);

    const manifest = JSON.parse(readFileSync(join(dashAtlases, 'manifest.json'), 'utf8'));
    const derivedKey = Object.keys(manifest.sprites).find(k => k.startsWith('ext.0x72-dungeon-ii.'));
    assert.ok(derivedKey, 'Harmonized external sprite must enter the renderer atlas manifest');
    assert.equal(manifest.sprites[derivedKey].provenance.license, 'CC0 1.0 Universal');
    assert.ok(manifest.sprites[derivedKey].provenance.sourceSha256);

    const prov = JSON.parse(readFileSync(join(pixelRoot, 'credits', 'provenance.json'), 'utf8'));
    const packInfo = prov.packs.find(p => p.packId === '0x72-dungeon-ii');
    assert.equal(packInfo.status, 'extracted_and_inventoried');
    assert.ok(packInfo.zipSha256);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
