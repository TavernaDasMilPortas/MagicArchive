import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import {
  normalizeSafeRelPath,
  resolveSafeProjectPath,
  validateSafeBatchPaths
} from '../packages/project-kit/safe-path.mjs';
import { createSafeLeaseGuard } from '../apps/local-service/services/safe-leases.mjs';

test('M4.2 / A08 / O06-O08 / R-V6-07: hardens Windows short-names/ADS/traversal/collisions, symlink escape, compound .meta lease conflicts and expiry fencing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m4-2-'));
  const outside = mkdtempSync(join(tmpdir(), 'ma-v6-m4-2-out-'));
  const projRoot = join(dir, 'project');
  mkdirSync(join(projRoot, 'Assets', 'UI'), { recursive: true });
  writeFileSync(join(projRoot, 'Assets', 'UI', 'HUD.prefab'), 'prefab');
  writeFileSync(join(projRoot, 'Assets', 'UI', 'HUD.prefab.meta'), 'guid: 123');
  const store = openStore(join(dir, 'core.sqlite'));

  try {
    // 1. Unsafe path variants blocked
    for (const bad of [
      'Assets/PROGRA~1/foo.cs',
      'Assets/foo.cs:secretStream',
      'Assets/con.cs',
      '//server/share/foo.cs',
      '../outside/secret.txt',
      'Assets/trailing.'
    ]) {
      assert.throws(() => normalizeSafeRelPath(bad), /UNSAFE_PATH|Absolute|traversal/i);
    }

    // 2. Duplicate case-insensitive path collision caught by validateSafeBatchPaths
    assert.throws(
      () => validateSafeBatchPaths(projRoot, ['Assets/UI/HUD.prefab', 'assets/ui/hud.prefab']),
      /collision/i
    );

    // Allowed prefix matching respects Windows case folding when on win32
    const resolved = resolveSafeProjectPath(projRoot, 'Assets/UI/HUD.prefab', {
      allowedPrefixes: ['Assets/UI']
    });
    assert.equal(resolved.normalizedRel, 'Assets/UI/HUD.prefab');

    // 3. Symlink/junction outside root rejected by SafeLeaseGuard
    let symlinkCreated = false;
    try {
      symlinkSync(outside, join(projRoot, 'Assets', 'LinkOut'), 'junction');
      symlinkCreated = true;
    } catch {
      // fallback on restricted environments
    }

    let nowMs = 1_000_000;
    const guard = createSafeLeaseGuard({
      db: store.db,
      projectRoot: projRoot,
      now: () => nowMs,
      allowedPrefixes: ['Assets']
    });

    if (symlinkCreated) {
      assert.throws(() => guard.reserveSafeLease({
        delegationId: 'del_sym',
        projectId: 'proj_m42',
        missionId: 'mis_m42',
        planVersion: 1,
        taskId: 't_sym',
        specialistId: 'mage_a',
        goal: 'Escape check',
        paths: ['Assets/LinkOut/leak.cs'],
        writeScope: ['Assets/LinkOut/leak.cs'],
        acceptance: 'blocked'
      }), /Symbolic link|escape|junction/i);
    }

    // 4. Compound .meta conflict prevents second writer on HUD.prefab.meta or parent Assets/UI
    const w1 = guard.reserveSafeLease({
      delegationId: 'del_w1',
      projectId: 'proj_m42',
      missionId: 'mis_m42',
      planVersion: 1,
      taskId: 't_ui',
      specialistId: 'mage_ui',
      goal: 'Edit HUD prefab',
      paths: ['Assets/UI/HUD.prefab'],
      readScope: ['Assets/UI/HUD.prefab'],
      writeScope: ['Assets/UI/HUD.prefab'],
      acceptance: 'HUD updated'
    }, { ttlMs: 10_000 });
    assert.ok(w1.expandedCompoundWrites.includes('assets/ui/hud.prefab.meta'));

    assert.throws(() => guard.reserveSafeLease({
      delegationId: 'del_w2',
      projectId: 'proj_m42',
      missionId: 'mis_m42',
      planVersion: 1,
      taskId: 't_meta',
      specialistId: 'mage_meta',
      goal: 'Edit meta concurrently',
      paths: ['Assets/UI/HUD.prefab.meta'],
      readScope: ['Assets/UI/HUD.prefab.meta'],
      writeScope: ['Assets/UI/HUD.prefab.meta'],
      acceptance: 'blocked'
    }), /conflict/i);

    assert.throws(() => guard.reserveSafeLease({
      delegationId: 'del_folder',
      projectId: 'proj_m42',
      missionId: 'mis_m42',
      planVersion: 1,
      taskId: 't_folder',
      specialistId: 'mage_folder',
      goal: 'Folder conflict',
      paths: ['Assets/UI'],
      readScope: ['Assets/UI'],
      writeScope: ['Assets/UI'],
      acceptance: 'blocked'
    }), /conflict/i);

    // 5. Fencing & expiration: expired lease cannot silently renew
    nowMs += 20_000;
    const audit = guard.expireAndAuditStaleLeases('proj_m42');
    assert.equal(audit.expiredTransitioned, 1);
    assert.equal(audit.activeCount, 0);

    assert.throws(() => guard.renewSafeLease('proj_m42', 'del_w1', w1.leaseId, {
      fencingEpoch: w1.fencingEpoch,
      expectedRevision: w1.revision
    }), /inactive|mismatched/i);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    rmSync(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
