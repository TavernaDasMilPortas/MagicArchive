import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { importAndInventorySources } from './source-importer.mjs';
import { generateAllAssets } from './pixel-generators.mjs';
import { validateForgeAssets } from './validator.mjs';
import { packMultipageAtlases } from './atlas-packer.mjs';
import { generateContactSheets } from './contact-sheets.mjs';

const pixelAssetsRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const repoRoot = resolve(pixelAssetsRoot, '../..');

export function runArcaneAssetForge({ seed = 7071 } = {}) {
  const sourceReport = importAndInventorySources(pixelAssetsRoot);
  const generated = generateAllAssets({ seed });
  const validation = validateForgeAssets(generated.assets, generated.animations);

  const atlasesDir = join(pixelAssetsRoot, 'generated', 'atlases');
  const previewsDir = join(pixelAssetsRoot, 'generated', 'previews');
  const catalogDir = join(pixelAssetsRoot, 'catalog');
  const dashboardAtlasesDir = join(repoRoot, 'apps', 'dashboard', 'public', 'atlases');
  mkdirSync(atlasesDir, { recursive: true });
  mkdirSync(previewsDir, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });
  mkdirSync(dashboardAtlasesDir, { recursive: true });

  const packed = packMultipageAtlases(generated.assets, generated.animations, atlasesDir, { pageSize: 512, padding: 2 });
  const sheets = generateContactSheets(generated.assets, previewsDir);

  const coreManifest = {
    schemaVersion: 2,
    forgeVersion: '0.7.1',
    seed,
    stats: generated.stats,
    families: generated.families,
    pages: packed.pages,
    sprites: packed.sprites,
    animations: packed.animations,
    sourcesSummary: sourceReport.packs.map(p => ({
      packId: p.packId,
      title: p.title,
      license: p.license,
      status: p.status,
      expectedZipSha256: p.expectedZipSha256,
      zipSha256: p.zipSha256
    }))
  };
  const manifestSha256 = createHash('sha256').update(JSON.stringify(coreManifest)).digest('hex');
  const manifest = {
    ...coreManifest,
    manifestSha256,
    generatedAt: new Date().toISOString()
  };

  const manifestJson = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(join(atlasesDir, 'manifest.json'), manifestJson);
  writeFileSync(join(dashboardAtlasesDir, 'manifest.json'), manifestJson);

  for (const page of packed.pages) {
    copyFileSync(join(atlasesDir, page.file), join(dashboardAtlasesDir, page.file));
  }

  // Write semantic catalog (without heavy buffers)
  const semanticCatalog = {
    schemaVersion: 2,
    seed,
    totalSprites: generated.assets.length,
    families: generated.families,
    sprites: Object.values(packed.sprites)
  };
  writeFileSync(join(catalogDir, 'semantic.json'), JSON.stringify(semanticCatalog, null, 2) + '\n');

  const creditsDir = join(pixelAssetsRoot, 'credits');
  mkdirSync(creditsDir, { recursive: true });
  writeFileSync(join(creditsDir, 'provenance.json'), JSON.stringify({
    schemaVersion: 2,
    forgeVersion: '0.7.1',
    seed,
    manifestSha256,
    originalsSeparated: true,
    packs: sourceReport.packs,
    sheets
  }, null, 2) + '\n');

  return {
    seed,
    validation,
    stats: generated.stats,
    pages: packed.pages,
    sheets,
    manifestSha256
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const seedArg = process.argv.indexOf('--seed');
  const seed = seedArg >= 0 ? Number(process.argv[seedArg + 1]) : 7071;
  const res = runArcaneAssetForge({ seed });
  console.log(JSON.stringify(res, null, 2));
}
