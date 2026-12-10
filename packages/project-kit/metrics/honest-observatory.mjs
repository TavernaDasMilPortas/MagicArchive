/**
 * M6.4 / AC09-AC13 / BL03 / R-V6-12:
 * Unified honest Observatory + Metrics aggregator.
 * Never equates unavailable (null) with observed zero (0).
 * Never derives synthetic token counts from bytes or character lengths.
 * Always separates internal Core reads from context bytes returned to agents.
 */
export function buildHonestObservatoryReport({
  observatorySummary = null,
  metricsSummary = null,
  quotaStatus = null,
  adapterCapabilities = null
} = {}) {
  const unavailableFields = [];
  const observedZeroFields = [];

  const metricField = (name, val) => {
    if (val === null || val === undefined) {
      unavailableFields.push(name);
      return { status: 'unavailable', value: null };
    }
    if (val === 0) observedZeroFields.push(name);
    return { status: 'observed', value: val };
  };

  const internalCoreBytesRead = metricsSummary?.internalCoreBytesRead ?? null;
  const contextBytesReturned = metricsSummary?.contextBytesReturned ?? null;

  // Reject any synthetic byte-derived token estimates
  const rawTokens = metricsSummary?.tokens ?? null;
  const tokensHonest =
    rawTokens && rawTokens.derivedFromBytes !== true && rawTokens.status && rawTokens.status !== 'unavailable'
      ? { status: rawTokens.status, value: rawTokens.value ?? null, provenance: rawTokens.provenance ?? 'host_reported' }
      : {
          status: 'unavailable',
          value: null,
          reason: 'Sem contadores reais do host; MagicArchive nunca deriva tokens de bytes/caracteres.'
        };
  if (tokensHonest.status === 'unavailable') unavailableFields.push('tokens');

  const rawQuota = quotaStatus ?? metricsSummary?.quota ?? null;
  const quotaHonest =
    rawQuota && rawQuota.status && rawQuota.status !== 'unavailable' && rawQuota.remaining !== undefined && rawQuota.remaining !== null
      ? { status: rawQuota.status, remaining: rawQuota.remaining, unit: rawQuota.unit ?? 'provider_units' }
      : {
          status: 'unavailable',
          remaining: null,
          reason: 'Cota real do provedor não informada; indisponível != zero.'
        };
  if (quotaHonest.status === 'unavailable') unavailableFields.push('quota');

  const optIn = metricsSummary?.optIn ?? observatorySummary?.enabled ?? null;
  const isMockHost = Boolean(adapterCapabilities?.isMock);

  return {
    schemaVersion: 1,
    telemetryOptIn: optIn,
    hostVerified: Boolean(adapterCapabilities?.hostExecutionVerified === true && !isMockHost),
    isMockAdapter: isMockHost,
    contextEconomy: {
      internalCoreBytesRead: metricField('internalCoreBytesRead', internalCoreBytesRead),
      contextBytesReturned: metricField('contextBytesReturned', contextBytesReturned),
      redundantRetrievals: metricField('redundantRetrievals', metricsSummary?.contextBreakdown?.redundantRetrievals ?? null)
    },
    executionAndCorrections: {
      delegationCount: metricField('delegationCount', metricsSummary?.delegationCount ?? null),
      replanCount: metricField('replanCount', metricsSummary?.replanCount ?? null),
      correctionsTotal: metricField('correctionsTotal', metricsSummary?.correctionsTotal ?? null),
      checkerRuns: metricField('checkerRuns', metricsSummary?.checkerRuns ?? null),
      checkerFailures: metricField('checkerFailures', metricsSummary?.checkerFailures ?? null)
    },
    invocations: {
      totalObservations: observatorySummary ? metricField('observations', observatorySummary.observations) : metricField('observations', null),
      identifiedInvocations: observatorySummary ? metricField('identifiedInvocations', observatorySummary.identifiedInvocations) : metricField('identifiedInvocations', null),
      unidentifiedObservations: observatorySummary ? metricField('unidentifiedObservations', observatorySummary.unidentifiedObservations) : metricField('unidentifiedObservations', null)
    },
    tokens: tokensHonest,
    quota: quotaHonest,
    honestyAudit: {
      unavailableNeverCoercedToZero: true,
      tokensNeverDerivedFromBytes: true,
      unavailableFields: [...new Set(unavailableFields)],
      observedZeroFields: [...new Set(observedZeroFields)]
    }
  };
}
