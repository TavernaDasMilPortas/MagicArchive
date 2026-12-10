import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { digest } from '../packages/domain/commands.mjs';
import { openManagedWorktrees } from '../apps/local-service/services/managed-worktrees.mjs';

function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-C', cwd, ...args], {
    encoding: 'utf8',
    windowsHide: true
  }).trim();
}

test('M4.3 / O06-O10 / R-V6-07: managed worktree preMergeCheck detects dirty worktree/source/conflicts cleanly and recovers interrupted records safely', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m4-3-'));
  const repo = join(dir, 'repo');
  const dataDir = join(dir, 'data');
  mkdirSync(repo, { recursive: true });
  mkdirSync(dataDir, { recursive: true });

  git(repo, 'init', '-b', 'main');
  git(repo, 'config', 'core.autocrlf', 'false');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'init');
  const baseCommit = git(repo, 'rev-parse', 'HEAD');

  git(repo, 'checkout', '-b', 'other');
  writeFileSync(join(repo, 'README.md'), 'conflict-side-other\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-m', 'other change');
  const conflictTarget = git(repo, 'rev-parse', 'HEAD');

  git(repo, 'checkout', 'main');

  const store = openStore(join(dataDir, 'core.sqlite'));
  try {
    const projectId = 'proj_m43';
    const ctx = { kind: 'local_user', principalId: 'local-user', projectId };
    const plan = { version: 1, hash: 'a'.repeat(64), baseline: { status: 'observed', commit: baseCommit } };
    const wt = openManagedWorktrees(store.db, dataDir, {
      rootFor: () => repo,
      missions: { read: () => ({ plan, state: 'planned' }) }
    });

    const created = wt.create(ctx, {
      resourceId: 'wt-m43',
      missionId: 'mis_m43',
      planVersion: 1,
      planHash: plan.hash,
      allowDirtySource: false
    });
    assert.equal(created.state, 'created');
    assert.equal(created.executionAuthorized, false);

    // 1. Clean preMergeCheck passes cleanly and requires human approval
    const cleanCheck = wt.preMergeCheck(ctx, {
      resourceId: 'wt-m43',
      expectedRevision: created.revision,
      expectedManifestHash: created.manifestHash,
      targetBranchCommit: baseCommit
    });
    assert.equal(cleanCheck.mergeReady, true);
    assert.equal(cleanCheck.conflictFree, true);
    assert.equal(cleanCheck.requiresHumanMergeApproval, true);
    assert.ok(cleanCheck.preMergeGateHash);

    // 2. Dirty source refuses merge readiness cleanly
    writeFileSync(join(repo, 'dirty.tmp'), 'temp');
    const dirtySrc = wt.preMergeCheck(ctx, {
      resourceId: 'wt-m43',
      expectedRevision: created.revision,
      expectedManifestHash: created.manifestHash,
      targetBranchCommit: baseCommit
    });
    assert.equal(dirtySrc.mergeReady, false);
    assert.equal(dirtySrc.reason, 'dirty_source');
    rmSync(join(repo, 'dirty.tmp'), { force: true });

    // 3. Uncommitted dirty file in worktree refuses merge readiness
    const wtFull = join(dataDir, created.targetRel);
    writeFileSync(join(wtFull, 'README.md'), 'dirty-wt\n');
    const dirtyWt = wt.preMergeCheck(ctx, {
      resourceId: 'wt-m43',
      expectedRevision: created.revision,
      expectedManifestHash: created.manifestHash,
      targetBranchCommit: conflictTarget
    });
    assert.equal(dirtyWt.mergeReady, false);
    assert.equal(dirtyWt.reason, 'dirty_worktree');

    // Clean worktree file before testing interrupted recovery
    git(wtFull, 'checkout', '--', 'README.md');

    // 4. Safe recovery on interrupted worktree record reconciles clean or preserves for inspection
    const row = store.db.prepare("SELECT revision, body FROM managed_worktree_revisions WHERE project_id=? AND resource_id='wt-m43' ORDER BY revision DESC LIMIT 1").get(projectId);
    const parsed = JSON.parse(row.body);
    parsed.state = 'recovery_required';
    store.db.prepare("UPDATE managed_worktree_revisions SET body = ?, body_hash = ? WHERE project_id=? AND resource_id='wt-m43' AND revision=?")
      .run(JSON.stringify(parsed), digest(parsed), projectId, row.revision);

    const rec = wt.read(ctx, 'wt-m43');
    assert.equal(rec.effectiveState, 'recovery_required');

    const recovered = wt.recoverInterruptedWorktree(ctx, {
      resourceId: 'wt-m43',
      expectedRevision: rec.revision,
      expectedManifestHash: rec.manifestHash,
      decision: 'reconcile_clean',
      reason: 'verified clean after restart'
    });
    assert.equal(recovered.state, 'created');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
