import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runChecker } from '../packages/project-kit/checkers/runner.mjs';
import { inspectUnityEnvironment, checkVersionCompatibility, runUnityBatchBridge, registerUnityBridgeCheckers } from '../packages/project-kit/checkers/unity-bridge.mjs';
import { listCheckers } from '../packages/project-kit/checkers/registry.mjs';

test('UPM Unity Editor package files exist and enforce read-only Editor assembly', () => {
  const pkgRoot = 'integrations/unity/com.taverna.magicarchive.editor';
  assert(existsSync(join(pkgRoot, 'package.json')));
  const asmdef = JSON.parse(readFileSync(join(pkgRoot, 'Editor/MagicArchive.Editor.asmdef'), 'utf8'));
  assert.deepEqual(asmdef.includePlatforms, ['Editor']);
  const checkerCs = readFileSync(join(pkgRoot, 'Editor/MagicArchiveReferenceChecker.cs'), 'utf8');
  assert(checkerCs.includes('runtimeProperties'));
  assert(checkerCs.includes('SerializedObject'));
  assert(checkerCs.includes('GetMonoBehavioursWithMissingScriptCount'));
  assert(!checkerCs.includes('SaveScene'), 'Must never auto-save scenes');
});

test('Unity bridge reports not_executed honestly when Editor absent, locked, mismatched or unapproved, and rejects disallowed batch methods', async () => {
  registerUnityBridgeCheckers();
  assert(listCheckers().some(c => c.checkerId === 'unity-editor-references'));

  const dir = mkdtempSync(join(tmpdir(), 'ma-unity-'));
  const proj = join(dir, 'unity-proj');
  cpSync('fixtures/unity-project', proj, { recursive: true });

  try {
    // Node checkers pass on synthetic Unity fixture
    assert.equal((await runChecker(proj, 'unity-duplicate-guid')).status, 'passed');
    assert.equal((await runChecker(proj, 'unity-contract-json')).status, 'passed');
    assert.equal((await runChecker(proj, 'unity-asmdef-dependencies')).status, 'passed');

    // Unity Editor absent -> not_executed (never passed)
    const noUnity = await runChecker(proj, 'unity-editor-references');
    assert.equal(noUnity.status, 'not_executed');
    assert.equal((await runChecker(proj, 'unity-multiplayer-contracts')).status, 'not_executed');
    assert.equal((await runChecker(proj, 'unity-performance-budget')).status, 'not_executed');

    // Lockfile contention -> not_executed
    const fakeExe = join(dir, 'Unity.exe');
    writeFileSync(fakeExe, '');
    mkdirSync(join(proj, 'Temp'), { recursive: true });
    writeFileSync(join(proj, 'Temp', 'UnityLockfile'), '');
    const locked = await runUnityBatchBridge(proj, { unityPath: fakeExe, authorizedByUserConfig: true, allowEditorSideEffects: true });
    assert.equal(locked.status, 'not_executed');
    assert(locked.limitations.some(l => l.includes('UnityLockfile')));

    // Version mismatch -> not_executed
    rmSync(join(proj, 'Temp', 'UnityLockfile'));
    assert.equal(checkVersionCompatibility('2022.3.42f1', '6000.0.1f1').compatible, false);
    const mismatch = await runUnityBatchBridge(proj, { unityPath: fakeExe, editorVersion: '6000.0.1f1', authorizedByUserConfig: true, allowEditorSideEffects: true });
    assert.equal(mismatch.status, 'not_executed');

    // Missing explicit side-effects authorization -> not_executed
    const unapproved = await runUnityBatchBridge(proj, { unityPath: fakeExe, editorVersion: '2022.3.42f1', authorizedByUserConfig: true, allowEditorSideEffects: false });
    assert.equal(unapproved.status, 'not_executed');

    // Missing persisted user configuration -> not_executed
    const noConfigAuth = await runUnityBatchBridge(proj, { unityPath: fakeExe, editorVersion: '2022.3.42f1', authorizedByUserConfig: false, allowEditorSideEffects: true });
    assert.equal(noConfigAuth.status, 'not_executed');

    // Disallowed batch method rejected
    await assert.rejects(() => runUnityBatchBridge(proj, {
      unityPath: fakeExe,
      batchMethod: 'System.Diagnostics.Process.Start',
      authorizedByUserConfig: true,
      allowEditorSideEffects: true
    }), /Disallowed Unity batchmode method/);

    const env = inspectUnityEnvironment(proj, fakeExe);
    assert.equal(env.projectVersion, '2022.3.42f1');
    assert.equal(env.validBinaryName, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
