import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import {
  createUnityCoordinationGuard,
  auditUnityMetaPairing,
  evaluateUnityVerificationState
} from '../packages/portal-unity/coordination.mjs';

test('M4.4 / P01-P06 / BL04 / R-V6-07: enforces Unity single-writer .unity/.meta locks, PlayMode/compile guards, orphan/duplicate .meta audit, and honest offline Editor state', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m4-4-'));
  const unityProj = join(dir, 'UnityProj');
  mkdirSync(join(unityProj, 'Assets', 'Scenes'), { recursive: true });
  mkdirSync(join(unityProj, 'Assets', 'Scripts'), { recursive: true });

  writeFileSync(join(unityProj, 'Assets', 'Scenes', 'Main.unity'), '%YAML 1.1\n');
  writeFileSync(join(unityProj, 'Assets', 'Scenes', 'Main.unity.meta'), 'fileFormatVersion: 2\nguid: 11111111111111111111111111111111\n');
  writeFileSync(join(unityProj, 'Assets', 'Scenes.meta'), 'fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n');
  writeFileSync(join(unityProj, 'Assets', 'Scripts.meta'), 'fileFormatVersion: 2\nguid: 33333333333333333333333333333333\n');

  // Introduce orphan .meta, missing .meta, and duplicate guid
  writeFileSync(join(unityProj, 'Assets', 'Scripts', 'Ghost.cs.meta'), 'fileFormatVersion: 2\nguid: 44444444444444444444444444444444\n');
  writeFileSync(join(unityProj, 'Assets', 'Scripts', 'NewBehaviour.cs'), 'public class NewBehaviour {}');
  writeFileSync(join(unityProj, 'Assets', 'Scripts', 'DupA.cs'), 'class A {}');
  writeFileSync(join(unityProj, 'Assets', 'Scripts', 'DupA.cs.meta'), 'fileFormatVersion: 2\nguid: 11111111111111111111111111111111\n');

  const store = openStore(join(dir, 'core.sqlite'));
  try {
    let nowMs = 5_000_000;
    const guard = createUnityCoordinationGuard({
      db: store.db,
      projectRoot: unityProj,
      now: () => nowMs
    });

    // 1. PlayMode & Compiling block locks
    assert.throws(() => guard.acquireUnityWriteLock({
      projectId: 'proj_m44',
      missionId: 'mis_m44',
      runId: 'run_1',
      specialistId: 'mage_scene',
      assetPath: 'Assets/Scenes/Main.unity',
      editorState: { isPlaying: true }
    }), /PlayMode/i);

    assert.throws(() => guard.acquireUnityWriteLock({
      projectId: 'proj_m44',
      missionId: 'mis_m44',
      runId: 'run_1',
      specialistId: 'mage_scene',
      assetPath: 'Assets/Scenes/Main.unity',
      editorState: { isCompiling: true }
    }), /compilation|domain reload/i);

    // 2. Single-writer lock blocks concurrent .meta and parent folder writes
    const lock1 = guard.acquireUnityWriteLock({
      projectId: 'proj_m44',
      missionId: 'mis_m44',
      runId: 'run_1',
      specialistId: 'mage_scene',
      assetPath: 'Assets/Scenes/Main.unity',
      ttlMs: 15_000
    });
    assert.equal(lock1.locked, true);
    assert.equal(lock1.pairedMetaPath, 'assets/scenes/main.unity.meta');

    assert.throws(() => guard.acquireUnityWriteLock({
      projectId: 'proj_m44',
      missionId: 'mis_m44',
      runId: 'run_2',
      specialistId: 'mage_meta',
      assetPath: 'Assets/Scenes/Main.unity.meta'
    }), { code: 'UNITY_WRITE_CONFLICT' });

    assert.throws(() => guard.acquireUnityWriteLock({
      projectId: 'proj_m44',
      missionId: 'mis_m44',
      runId: 'run_2',
      specialistId: 'mage_dir',
      assetPath: 'Assets/Scenes'
    }), { code: 'UNITY_WRITE_CONFLICT' });

    // Same run can re-enter; after release or expiry another run succeeds
    const released = guard.releaseUnityWriteLock({
      projectId: 'proj_m44',
      assetPath: 'Assets/Scenes/Main.unity',
      runId: 'run_1'
    });
    assert.equal(released.released, true);

    const lock2 = guard.acquireUnityWriteLock({
      projectId: 'proj_m44',
      missionId: 'mis_m44',
      runId: 'run_2',
      specialistId: 'mage_meta',
      assetPath: 'Assets/Scenes/Main.unity.meta'
    });
    assert.equal(lock2.locked, true);

    // 3. Static meta pairing audit catches orphan, missing and duplicate GUIDs
    const dirtyAudit = auditUnityMetaPairing(unityProj);
    assert.equal(dirtyAudit.scanned, true);
    assert.equal(dirtyAudit.healthy, false);
    assert.equal(dirtyAudit.editorVerified, false);
    assert.deepEqual(dirtyAudit.orphanMetas, ['Assets/Scripts/Ghost.cs.meta']);
    assert.deepEqual(dirtyAudit.missingMetas, ['Assets/Scripts/NewBehaviour.cs']);
    assert.equal(dirtyAudit.duplicateGuids.length, 1);

    // Fix issues and confirm clean audit
    rmSync(join(unityProj, 'Assets', 'Scripts', 'Ghost.cs.meta'));
    writeFileSync(join(unityProj, 'Assets', 'Scripts', 'NewBehaviour.cs.meta'), 'fileFormatVersion: 2\nguid: 55555555555555555555555555555555\n');
    writeFileSync(join(unityProj, 'Assets', 'Scripts', 'DupA.cs.meta'), 'fileFormatVersion: 2\nguid: 66666666666666666666666666666666\n');
    const cleanAudit = auditUnityMetaPairing(unityProj);
    assert.equal(cleanAudit.healthy, true);

    // 4. BL04 offline honesty vs online compile + domain reload verification
    const offlineState = evaluateUnityVerificationState({ editorConnected: false, staticAudit: cleanAudit });
    assert.equal(offlineState.editorVerified, false);
    assert.equal(offlineState.verificationStatus, 'editor_offline_static_only');
    assert.equal(offlineState.staticHealthy, true);

    const onlineVerified = evaluateUnityVerificationState({
      editorConnected: true,
      compileSucceeded: true,
      domainReloadSettled: true,
      staticAudit: cleanAudit
    });
    assert.equal(onlineVerified.editorVerified, true);
    assert.equal(onlineVerified.verificationStatus, 'editor_compile_and_reload_verified');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
