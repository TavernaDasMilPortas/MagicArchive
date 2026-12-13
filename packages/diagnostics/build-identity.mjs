import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

function readJsonSafe(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function fallbackFingerprint(target) {
  const h = createHash('sha256');
  for (const rel of [
    'package.json',
    'plugins/antigravity/plugin.json',
    'plugins/antigravity/scripts/build-identity.json',
    'apps/local-service/server.mjs'
  ]) {
    const full = join(target, rel);
    if (existsSync(full)) {
      h.update(rel + ':');
      h.update(readFileSync(full));
      h.update('\n');
    }
  }
  return h.digest('hex').slice(0, 24);
}

/**
 * Reads unambiguous MagicArchive RC6 build identity from runtime package and plugin manifests.
 */
export function readBuildIdentity(runtimeDir, { runtimeFingerprint = null } = {}) {
  const target = realpathSync.native(resolve(runtimeDir));
  const pkg = readJsonSafe(join(target, 'package.json')) ?? {};
  const plugin = readJsonSafe(join(target, 'plugins', 'antigravity', 'plugin.json')) ?? {};
  const pluginScriptBuild = readJsonSafe(join(target, 'plugins', 'antigravity', 'scripts', 'build-identity.json'));
  const build = pkg.magicarchiveBuild ?? {};
  const pluginBuild = pluginScriptBuild ?? plugin.magicarchiveBuild ?? {};

  const version = typeof pkg.version === 'string' ? pkg.version : 'unknown';
  const pluginVersion = typeof plugin.version === 'string' ? plugin.version : null;
  const edition = typeof build.edition === 'string' ? build.edition : 'legacy';
  const channel = typeof build.channel === 'string' ? build.channel : 'unknown';
  const series = typeof build.series === 'string' ? build.series : 'unknown';
  const pluginEdition = typeof pluginBuild.edition === 'string' ? pluginBuild.edition : null;
  const fingerprint = runtimeFingerprint || fallbackFingerprint(target);
  const tag = channel !== 'unknown' ? channel : edition.toLowerCase();
  const buildId = `magicarchive-${version}-${tag}-${fingerprint.slice(0, 12)}`;

  const consistent =
    version !== 'unknown' &&
    pluginVersion === version &&
    edition === 'RC6' &&
    pluginEdition === edition &&
    build.channel === pluginBuild.channel;

  return {
    schemaVersion: 1,
    version,
    edition,
    channel,
    series,
    buildId,
    runtimeFingerprint: fingerprint,
    pluginVersion,
    pluginEdition,
    consistent
  };
}
