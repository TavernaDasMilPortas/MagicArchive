import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { importAndInventorySources } from './source-importer.mjs';
import { applySourceOverridesToLibraryAssets, harmonizeExtractedSources } from './source-harmonizer.mjs';
import { generateAllAssets } from './pixel-generators.mjs';
import { validateForgeAssets } from './validator.mjs';
import { packMultipageAtlases } from './atlas-packer.mjs';
import { generateContactSheets } from './contact-sheets.mjs';

const defaultPixelAssetsRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const defaultRepoRoot = resolve(defaultPixelAssetsRoot, '../..');

export function runArcaneAssetForge({
  seed = 7071,
  pixelAssetsRoot = defaultPixelAssetsRoot,
  dashboardAtlasesDir = join(defaultRepoRoot, 'apps', 'dashboard', 'public', 'atlases'),
  includeUnmappedExternal = false
} = {}) {
  const sourceReport = importAndInventorySources(pixelAssetsRoot);
  const generated = generateAllAssets({ seed });
  const mappedOverridesCount = applySourceOverridesToLibraryAssets(pixelAssetsRoot, sourceReport, generated.assets);
  const extraDerived = includeUnmappedExternal ? harmonizeExtractedSources(pixelAssetsRoot, sourceReport) : [];
  const combinedAssets = [...generated.assets, ...extraDerived];
  const validation = validateForgeAssets(combinedAssets, generated.animations);

  const atlasesDir = join(pixelAssetsRoot, 'generated', 'atlases');
  const previewsDir = join(pixelAssetsRoot, 'generated', 'previews');
  const catalogDir = join(pixelAssetsRoot, 'catalog');
  mkdirSync(atlasesDir, { recursive: true });
  mkdirSync(previewsDir, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });
  if (dashboardAtlasesDir) mkdirSync(dashboardAtlasesDir, { recursive: true });

  const packed = packMultipageAtlases(combinedAssets, generated.animations, atlasesDir, { pageSize: 512, padding: 2 });
  const sheets = generateContactSheets(combinedAssets, previewsDir);

  const coreManifest = {
    schemaVersion: 2,
    forgeVersion: '0.7.2',
    seed,
    stats: {
      ...generated.stats,
      mappedSourceSprites: mappedOverridesCount,
      derivedExternalSprites: mappedOverridesCount + extraDerived.length,
      totalPackedSprites: combinedAssets.length
    },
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
      zipSha256: p.zipSha256,
      hashMatchesExpected: p.hashMatchesExpected,
      fileCount: p.fileCount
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
  if (dashboardAtlasesDir) {
    writeFileSync(join(dashboardAtlasesDir, 'manifest.json'), manifestJson);
    for (const page of packed.pages) {
      copyFileSync(join(atlasesDir, page.file), join(dashboardAtlasesDir, page.file));
    }
  }

  const semanticCatalog = {
    schemaVersion: 2,
    seed,
    totalSprites: combinedAssets.length,
    mappedSourceSprites: mappedOverridesCount,
    derivedExternalSprites: mappedOverridesCount + extraDerived.length,
    families: generated.families,
    sprites: Object.values(packed.sprites)
  };
  writeFileSync(join(catalogDir, 'semantic.json'), JSON.stringify(semanticCatalog, null, 2) + '\n');

  const creditsDir = join(pixelAssetsRoot, 'credits');
  mkdirSync(creditsDir, { recursive: true });
  writeFileSync(join(creditsDir, 'provenance.json'), JSON.stringify({
    schemaVersion: 2,
    forgeVersion: '0.7.2',
    seed,
    manifestSha256,
    originalsSeparated: true,
    mappedSourceSprites: mappedOverridesCount,
    derivedExternalCount: mappedOverridesCount + extraDerived.length,
    packs: sourceReport.packs,
    sheets
  }, null, 2) + '\n');

  return {
    seed,
    validation,
    stats: manifest.stats,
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
