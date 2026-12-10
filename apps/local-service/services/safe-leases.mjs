import { resolveSafeProjectPath, normalizeSafeRelPath } from '../../../packages/project-kit/safe-path.mjs';
import {
  openDelegations,
  expandCompoundAssetPaths,
  COOPERATIVE_BOUNDARY_NOTE
} from '../../../packages/project-kit/delegation/index.mjs';

/**
 * Hardened cooperative lease guard combining safe-path filesystem traversal/symlink checks,
 * compound Unity asset (.meta) conflict prevention, and fencingEpoch CAS enforcement.
 */
export function createSafeLeaseGuard({ db, projectRoot, now = () => Date.now(), allowedPrefixes = [] } = {}) {
  if (!db) throw new Error('SQLite db required');
  if (!projectRoot) throw new Error('projectRoot required');

  const store = openDelegations(db);

  function assertSafeScopeList(list = [], label = 'scope') {
    if (!Array.isArray(list)) throw new Error(`${label} must be an array`);
    const safeOpts = { allowMissingLeaf: true, ...(allowedPrefixes.length ? { allowedPrefixes } : {}) };
    return list.map(raw => {
      const norm = normalizeSafeRelPath(raw);
      resolveSafeProjectPath(projectRoot, norm, safeOpts);
      return norm;
    });
  }

  function reserveSafeLease(contract = {}, opts = {}) {
    const paths = assertSafeScopeList(contract.paths ?? [], 'paths');
    const readScope = assertSafeScopeList(contract.readScope ?? paths, 'readScope');
    const writeScope = assertSafeScopeList(contract.writeScope ?? [], 'writeScope');

    // Expand compound write scopes to ensure .meta sibling/ancestor safety is audited upfront
    const expandedWrites = [...new Set(writeScope.flatMap(w => expandCompoundAssetPaths(w.toLowerCase())))];

    const record = store.reserveTask(
      projectRoot,
      {
        ...contract,
        paths,
        readScope,
        writeScope
      },
      {
        ...opts,
        now: opts.now ?? now()
      }
    );
    return {
      ...record,
      expandedCompoundWrites: expandedWrites,
      cooperativeNotice: COOPERATIVE_BOUNDARY_NOTE
    };
  }

  function renewSafeLease(projectId, delegationId, leaseId, opts = {}) {
    return store.renewLease(projectId, delegationId, leaseId, {
      ...opts,
      now: opts.now ?? now()
    });
  }

  function expireAndAuditStaleLeases(projectId) {
    const res = store.expireStaleLeases(projectId, now());
    const all = store.listDelegations(projectId);
    return {
      expiredTransitioned: res?.expired ?? 0,
      activeCount: all.filter(d => ['reserved', 'running_declared', 'waiting'].includes(d.state)).length,
      all
    };
  }

  function releaseSafeLease(projectId, delegationId, leaseId, nextState = 'cancelled', opts = {}) {
    return store.releaseTask(projectId, delegationId, leaseId, {...opts,state:nextState});
  }

  return {
    store,
    reserveSafeLease,
    renewSafeLease,
    expireAndAuditStaleLeases,
    releaseSafeLease
  };
}
