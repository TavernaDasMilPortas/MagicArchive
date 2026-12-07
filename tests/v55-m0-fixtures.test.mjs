import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  createUnityRegressionFixture,
  createNonUnityFixture,
  createLargeScaleFoundationFixture
} from './helpers/v55-fixtures.mjs';

test('M0 synthetic fixtures build isolated Unity regression, non-Unity and >12 MiB scale datasets', () => {
  const unityRoot = mkdtempSync(join(tmpdir(), 'ma-m0-unity-'));
  const nonUnityRoot = mkdtempSync(join(tmpdir(), 'ma-m0-nonunity-'));
  const dbDir = mkdtempSync(join(tmpdir(), 'ma-m0-scale-'));
  const db = new DatabaseSync(join(dbDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const u = createUnityRegressionFixture(unityRoot);
    assert(existsSync(join(u.root, 'Assets/Scripts/Combat/Editor/CombatDebugWindow.cs')));
    assert(existsSync(join(u.root, '.agents/skills/existing-combat-guard/SKILL.md')));
    assert(existsSync(join(u.root, 'Assets/ThirdParty/VendorLib/VendorHelper.cs')));

    const n = createNonUnityFixture(nonUnityRoot);
    assert(existsSync(join(n.root, 'packages/api/src/server.ts')));
    assert(!existsSync(join(n.root, 'ProjectSettings/ProjectVersion.txt')));

    const scale = createLargeScaleFoundationFixture(db, 'project-0123456789abcdef', unityRoot);
    assert(scale.serializedBytes > 12 * 1024 * 1024, `Expected >12 MiB fixture, got ${scale.serializedBytes}`);
    assert.equal(scale.specialistCount, 24);
    assert.equal(scale.artifactCount, 48);
  } finally {
    db.close();
    rmSync(unityRoot, { recursive: true, force: true });
    rmSync(nonUnityRoot, { recursive: true, force: true });
    rmSync(dbDir, { recursive: true, force: true });
  }
});
