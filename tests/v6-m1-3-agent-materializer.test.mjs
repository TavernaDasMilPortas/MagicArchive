import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  applyAgentMaterialization,
  previewAgentMaterialization,
  rollbackAgentMaterialization
} from '../packages/adapter-antigravity/agent-materializer.mjs';

test('M1.3: refuses skill_only and refuses .agents/agents when host contract is unverified/unavailable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m13-gate-'));
  const root = join(dir, 'proj');
  mkdirSync(root, { recursive: true });
  try {
    // 1. skill_only cannot be materialized as a Custom Agent
    assert.throws(
      () => previewAgentMaterialization({
        root,
        definition: { id: 'artifice-pas', entityKind: 'skill_only', executionMode: 'skill_reference_only', paths: ['Assets/PAS'] }
      }),
      err => err.code === 'SKILL_ONLY_NOT_AGENT'
    );

    // 2. Host unavailable / contract unverified -> blocks .agents/agents write, suggests docs/magicarchive/agents fallback
    const blocked = previewAgentMaterialization({
      root,
      definition: { id: 'artifice-runtime', version: '1.0.0', executionMode: 'specialist_definition', paths: ['Assets/Runtime'] },
      hostContract: null,
      projectToHostAgentsDir: true
    });
    assert.equal(blocked.ready, false);
    assert.equal(blocked.blockedReason, 'HOST_CONTRACT_UNVERIFIED');
    assert.equal(existsSync(join(root, '.agents', 'agents', 'artifice-runtime.md')), false);

    assert.throws(
      () => applyAgentMaterialization({
        root,
        dataDir: join(dir, 'data'),
        projectId: 'project-1111111111111111',
        preview: blocked,
        expectedPreviewHash: blocked.previewHash,
        confirm: true
      }),
      err => err.code === 'HOST_CONTRACT_UNVERIFIED'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('M1.3: preview/CAS/customization preservation, verified host projection, versioning, discovery separation, and rollback', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m13-flow-'));
  const root = join(dir, 'proj');
  const dataDir = join(dir, 'data');
  mkdirSync(root, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  const pid = 'project-2222222222222222';

  try {
    // 1. Materialize v1.0.0 into .agents/agents ONLY when hostContract.customAgentsVerified === true
    const previewV1 = previewAgentMaterialization({
      root,
      definition: { id: 'artifice-net', version: '1.0.0', executionMode: 'specialist_definition', paths: ['Assets/Net'] },
      toolScope: ['read_file', 'analyze_impact'],
      portableRefs: ['docs/magicarchive/dossiers/net.md'],
      hostContract: { customAgentsVerified: true, syntaxVersion: 'agy-agent-v1' },
      projectToHostAgentsDir: true
    });
    assert.equal(previewV1.ready, true);
    assert.equal(previewV1.hostDiscoveryStatus, 'not_tested');

    const matV1 = applyAgentMaterialization({
      root,
      dataDir,
      projectId: pid,
      preview: previewV1,
      expectedPreviewHash: previewV1.previewHash,
      confirm: true
    });
    assert.equal(matV1.hostDiscoveryStatus, 'materialized_only'); // writing file != host discovery
    assert.equal(existsSync(join(root, '.agents', 'agents', 'artifice-net.md')), true);

    // 2. CAS conflict when file modified externally after preview
    const previewV2 = previewAgentMaterialization({
      root,
      definition: { id: 'artifice-net', version: '2.0.0', executionMode: 'specialist_definition', paths: ['Assets/Net'] },
      toolScope: ['read_file', 'analyze_impact', 'build_context_pack'],
      portableRefs: ['docs/magicarchive/dossiers/net.md'],
      hostContract: { customAgentsVerified: true, syntaxVersion: 'agy-agent-v1' },
      projectToHostAgentsDir: true,
      lastKnownHashes: Object.fromEntries(matV1.files.map(f => [f.path, f.nextHash]))
    });

    // Simulate human customization on disk after previewV2
    writeFileSync(join(root, '.agents', 'agents', 'artifice-net.md'), '# Human customized agent\n');
    assert.throws(
      () => applyAgentMaterialization({
        root,
        dataDir,
        projectId: pid,
        preview: previewV2,
        expectedPreviewHash: previewV2.previewHash,
        confirm: true
      }),
      err => err.code === 'CAS_CONFLICT'
    );

    // 3. Re-preview sees customizationConflict=true and blocks overwrite unless preserveCustomizations=false
    const previewCustom = previewAgentMaterialization({
      root,
      definition: { id: 'artifice-net', version: '2.0.0', executionMode: 'specialist_definition', paths: ['Assets/Net'] },
      hostContract: { customAgentsVerified: true, syntaxVersion: 'agy-agent-v1' },
      projectToHostAgentsDir: true,
      lastKnownHashes: Object.fromEntries(matV1.files.map(f => [f.path, f.nextHash]))
    });
    assert.equal(previewCustom.files.some(f => f.customizationConflict), true);
    assert.throws(
      () => applyAgentMaterialization({
        root,
        dataDir,
        projectId: pid,
        preview: previewCustom,
        expectedPreviewHash: previewCustom.previewHash,
        confirm: true,
        preserveCustomizations: true
      }),
      err => err.code === 'CUSTOMIZATION_CONFLICT'
    );

    // Rollback of matV1 refuses if file was modified by human
    assert.throws(
      () => rollbackAgentMaterialization({ root, dataDir, projectId: pid, materializationId: matV1.materializationId, confirm: true }),
      err => err.code === 'CUSTOMIZATION_CONFLICT'
    );

    // 4. Clean local definition materialization + rollback when untouched
    const localPreview = previewAgentMaterialization({
      root,
      definition: { id: 'artifice-audio', version: 1, executionMode: 'specialist_definition', paths: ['Assets/Audio'] },
      projectToHostAgentsDir: false
    });
    const localMat = applyAgentMaterialization({
      root,
      dataDir,
      projectId: pid,
      preview: localPreview,
      expectedPreviewHash: localPreview.previewHash,
      confirm: true
    });
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'agents', 'artifice-audio.md')), true);
    const rolled = rollbackAgentMaterialization({
      root,
      dataDir,
      projectId: pid,
      materializationId: localMat.materializationId,
      confirm: true
    });
    assert.equal(rolled.state, 'rolled_back');
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'agents', 'artifice-audio.md')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
