import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getUnityPortalReadiness } from '../packages/portal-unity/capabilities.mjs';

test('M5.3 / P01-P06 / P12 / BL04 / R-V6-08: Unity Portal readiness distinguishes non-Unity, offline static-only, UnityLockfile blocked, and CLI+Editor verified states', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m5-3-'));
  const nonUnity = join(dir, 'plain');
  const unityProj = join(dir, 'unity');
  mkdirSync(nonUnity, { recursive: true });
  mkdirSync(join(unityProj, 'Assets', 'Scripts'), { recursive: true });
  mkdirSync(join(unityProj, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(unityProj, 'Packages'), { recursive: true });

  writeFileSync(join(unityProj, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.0.10f1\n');
  writeFileSync(join(unityProj, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: { 'com.unity.test-framework': '1.4.0' } }));
  writeFileSync(join(unityProj, 'Assets', 'Scripts.meta'), 'fileFormatVersion: 2\nguid: 11111111111111111111111111111111\n');
  writeFileSync(join(unityProj, 'Assets', 'Scripts', 'Hero.cs'), 'class Hero {}');
  writeFileSync(join(unityProj, 'Assets', 'Scripts', 'Hero.cs.meta'), 'fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n');

  try {
    // 1. Non-Unity directory
    const plain = getUnityPortalReadiness(nonUnity, {
      runner: () => ({ error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }), stdout: '', stderr: '' })
    });
    assert.equal(plain.isUnityProject, false);
    assert.equal(plain.status, 'not_a_unity_project');
    assert.equal(plain.actions.compile, 'unavailable');

    // 2. Unity CLI absent + Editor offline -> honest static-only & unity_editor_unavailable (BL04)
    const offline = getUnityPortalReadiness(unityProj, {
      runner: () => ({ error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }), stdout: '', stderr: '' })
    });
    assert.equal(offline.isUnityProject, true);
    assert.equal(offline.status, 'unity_editor_unavailable');
    assert.equal(offline.editorConnected, false);
    assert.equal(offline.editorVerified, false);
    assert.equal(offline.verificationStatus, 'editor_offline_static_only');
    assert.equal(offline.staticAvailable, true);
    assert.equal(offline.staticHealthy, true);
    assert.equal(offline.actions.staticInspect, 'available_static_only');
    assert.equal(offline.actions.compile, 'unity_editor_unavailable');
    assert.equal(offline.actions.editmode, 'unity_editor_unavailable');

    // 3. Temp/UnityLockfile blocks compile & tests cleanly
    mkdirSync(join(unityProj, 'Temp'), { recursive: true });
    writeFileSync(join(unityProj, 'Temp', 'UnityLockfile'), 'locked');
    const locked = getUnityPortalReadiness(unityProj, {
      runner: () => ({ error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }), stdout: '', stderr: '' })
    });
    assert.equal(locked.lockfilePresent, true);
    assert.equal(locked.actions.compile, 'blocked_editor_lockfile');
    assert.equal(locked.actions.playmode, 'blocked_editor_lockfile');
    rmSync(join(unityProj, 'Temp', 'UnityLockfile'));

    // 4. Connected Unity CLI + Editor manifest -> ready_for_authorized_dispatch (still gated by local auth)
    const connected = getUnityPortalReadiness(unityProj, {
      runner: (_cmd, args) => {
        if (args[0] === '--version') return { status: 0, stdout: '1.2.0', stderr: '' };
        if (args[0] === '--help') return { status: 0, stdout: 'commands\ncommand\nrecompile\ntest\n', stderr: '' };
        if (args[0] === 'commands') {
          return { status: 0, stdout: JSON.stringify({ command: 'commands', success: true, errors: [], data: [{ name: 'recompile' }, { name: 'test' }] }), stderr: '' };
        }
        if (args[0] === 'command') {
          return { status: 0, stdout: JSON.stringify({ command: 'command', success: true, errors: [], data: [{ name: 'editor status' }, { name: 'test run' }] }), stderr: '' };
        }
        if (args[1] === '--help') {
          return { status: 0, stdout: 'Usage: --project-path --format --json --mode --timeout', stderr: '' };
        }
        return { status: 1, stdout: '', stderr: 'unexpected' };
      },
      editorStatus: { editorConnected: true, compileSucceeded: true, domainReloadSettled: true }
    });
    assert.equal(connected.status, 'editor_connected');
    assert.equal(connected.editorConnected, true);
    assert.equal(connected.editorVerified, true);
    assert.equal(connected.actions.compile, 'ready_for_authorized_dispatch');
    assert.equal(connected.actions.editmode, 'ready_for_authorized_dispatch');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
