/**
 * Evaluates operational readiness of the MagicArchive Tool Forge (RC6),
 * distinguishing Core staging/review availability from optional OS sandbox execution.
 */
export function inspectForgeOperationalStatus({ root = null, stagedTools = [], sandboxProbe = null } = {}) {
  const items = Array.isArray(stagedTools) ? stagedTools : [];
  const counts = {
    total: items.length,
    staged: items.filter(t => t.state === 'staged_review_only' || !t.state).length,
    quarantined: items.filter(t => t.state === 'quarantined').length,
    retired: items.filter(t => t.state === 'retired').length
  };

  const sandboxReady = Boolean(sandboxProbe && sandboxProbe.available === true);
  const mode = sandboxReady ? 'full_sandbox_enabled' : 'staging_and_review_ready';

  const hints = [];
  if (!sandboxReady) {
    hints.push('Forja operacional para criação, inspeção e ensaios declarativos; sandbox OS isolado opcional para execução automática.');
  }
  if (counts.total === 0) {
    hints.push('Nenhuma ferramenta local registrada neste projeto ainda.');
  }

  return {
    available: true,
    mode,
    sandboxReady,
    sandboxReason: sandboxProbe?.reason ?? (sandboxReady ? 'ok' : 'rootless_sandbox_optional_or_unprobed'),
    rootBound: Boolean(root),
    counts,
    hints
  };
}
