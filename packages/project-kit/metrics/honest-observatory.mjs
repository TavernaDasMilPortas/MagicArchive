/**
 * M6.4: combine project counters without upgrading claims into host evidence.
 * The caller supplies project-scoped summaries from the existing Core services.
 * Account quota reports remain separate (no aggregation across model groups).
 */
const count = value => Number.isSafeInteger(value) && value >= 0;
export function buildHonestObservatoryReport({
  observatorySummary = null,
  metricsSummary = null,
  quotaStatus = null,
  adapterCapabilities = null
} = {}) {
  const unavailableFields = [];
  const observedZeroFields = [];
  const metricsEnabled = metricsSummary?.optIn === true;
  const invocationEnabled = observatorySummary?.enabled === true;
  const isMockHost = adapterCapabilities?.isMock === true;
  const hostVerified = adapterCapabilities?.hostExecutionVerified === true && adapterCapabilities?.isMock === false;
  const metricField = (name, value, enabled, provenance) => {
    if (!enabled || !count(value)) {
      unavailableFields.push(name);
      return {status: 'unavailable', value: null};
    }
    if (value === 0) observedZeroFields.push(name);
    return {status: 'observed', value, provenance};
  };
  const metric = (name, value) => metricField(name, value, metricsEnabled, 'project_recorded_counters');
  const invocation = (name, value) => metricField(name, value, invocationEnabled, 'hook_payload_local_unverified');

  // Legacy outcome claims are not verified host counters. Unknown, mock,
  // synthetic, invalid and unproven sources cannot become numeric evidence.
  const rawTokens = metricsEnabled ? metricsSummary.tokens : null;
  const tokenValue = rawTokens?.value;
  const legacyTokens = rawTokens?.status === 'reported_unverified'
    && rawTokens?.provenance === 'legacy_outcome_claims_not_verified_host_counters';
  const realTokens = hostVerified && rawTokens?.status === 'observed'
    && rawTokens?.provenance === 'host_verified_counter';
  const tokens = !isMockHost && rawTokens?.derivedFromBytes !== true && count(tokenValue)
    && (legacyTokens || realTokens)
    ? {status: rawTokens.status, value: tokenValue, provenance: rawTokens.provenance}
    : {status: 'unavailable', value: null, reason: 'Sem contador verificável; bytes não são tokens.'};
  if (tokens.status === 'unavailable') unavailableFields.push('tokens');

  // Only a current, independently verified provider observation can be used
  // here. The existing assisted-quota service is explicitly not such a source.
  const rawQuota = quotaStatus ?? (metricsEnabled ? metricsSummary.quota : null);
  const quota = hostVerified && rawQuota?.status === 'observed'
    && rawQuota?.provenance === 'host_verified_counter'
    && Number.isFinite(rawQuota.remaining) && rawQuota.remaining >= 0
    && typeof rawQuota.unit === 'string' && rawQuota.unit.length > 0
    ? {status: 'observed', remaining: rawQuota.remaining, unit: rawQuota.unit,
        provenance: rawQuota.provenance}
    : {status: 'unavailable', remaining: null, reason: 'Sem cota verificada do provedor; consulte os registros assistidos por grupo.'};
  if (quota.status === 'unavailable') unavailableFields.push('quota');

  return {
    schemaVersion: 1,
    scope: 'project_history_not_mission_attribution',
    telemetryOptIn: metricsSummary?.optIn ?? null,
    invocationOptIn: observatorySummary?.enabled ?? null,
    hostVerified,
    isMockAdapter: isMockHost,
    contextEconomy: {
      internalCoreBytesRead: metric('internalCoreBytesRead', metricsSummary?.internalCoreBytesRead),
      contextBytesReturned: metric('contextBytesReturned', metricsSummary?.contextBytesReturned),
      redundantRetrievals: metric('redundantRetrievals', metricsSummary?.contextBreakdown?.redundantRetrievals)
    },
    executionAndCorrections: {
      delegationCount: metric('delegationCount', metricsSummary?.delegationCount),
      replanCount: metric('replanCount', metricsSummary?.replanCount),
      correctionsTotal: metric('correctionsTotal', metricsSummary?.correctionsTotal),
      checkerRuns: metric('checkerRuns', metricsSummary?.checkerRuns),
      checkerFailures: metric('checkerFailures', metricsSummary?.checkerFailures)
    },
    invocations: {
      totalObservations: invocation('observations', observatorySummary?.observations),
      identifiedInvocations: invocation('identifiedInvocations', observatorySummary?.identifiedInvocations),
      unidentifiedObservations: invocation('unidentifiedObservations', observatorySummary?.unidentifiedObservations)
    },
    tokens,
    quota,
    honestyAudit: {unavailableFields, observedZeroFields}
  };
}
