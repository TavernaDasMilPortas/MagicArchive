/**
 * Separates the 4 independent validation & coverage axes (P30, P36):
 * 1. readingState (structural file reading completeness)
 * 2. semanticUnderstanding (evidence & symbol comprehension)
 * 3. behavioralValidation (runtime/test execution proof)
 * 4. operationalValidation (human/host operational readiness)
 */

export function computeSystemCoverageAxes({
  totalEligibleFiles = 0,
  completeFilesRead = 0,
  partialFilesRead = 0,
  analyzedFiles = 0,
  edgesCount = 0,
  unresolvedCount = 0,
  reviewStatus = 'pending',
  behavioralChecksPassed = 0,
  operationalHostVerified = false
} = {}) {
  let readingState = 'unread';
  if (totalEligibleFiles > 0 && completeFilesRead >= totalEligibleFiles && partialFilesRead === 0) {
    readingState = 'fully_read';
  } else if (completeFilesRead > 0 || partialFilesRead > 0) {
    readingState = 'partial_read';
  }

  let semanticUnderstanding = 'none';
  if (reviewStatus === 'reviewed' && readingState === 'fully_read' && unresolvedCount === 0) {
    semanticUnderstanding = 'understood';
  } else if (analyzedFiles > 0 && (reviewStatus === 'limited' || unresolvedCount > 0 || readingState === 'partial_read')) {
    semanticUnderstanding = 'limited';
  } else if (analyzedFiles > 0) {
    semanticUnderstanding = edgesCount > 0 ? 'observed_static' : 'heuristic';
  }

  const behavioralValidation = behavioralChecksPassed > 0 ? 'behavioral_verified' : 'not_executed';
  const operationalValidation = operationalHostVerified ? 'host_verified' : 'not_tested';

  return {
    readingState,
    semanticUnderstanding,
    behavioralValidation,
    operationalValidation
  };
}

export function buildFourAxisSummary(items = []) {
  const counts = {
    reading: { fully_read: 0, partial_read: 0, unread: 0 },
    semantic: { understood: 0, observed_static: 0, limited: 0, heuristic: 0, none: 0 },
    behavioral: { behavioral_verified: 0, not_executed: 0 },
    operational: { host_verified: 0, not_tested: 0 }
  };
  for (const ax of items) {
    counts.reading[ax.readingState] = (counts.reading[ax.readingState] ?? 0) + 1;
    counts.semantic[ax.semanticUnderstanding] = (counts.semantic[ax.semanticUnderstanding] ?? 0) + 1;
    counts.behavioral[ax.behavioralValidation] = (counts.behavioral[ax.behavioralValidation] ?? 0) + 1;
    counts.operational[ax.operationalValidation] = (counts.operational[ax.operationalValidation] ?? 0) + 1;
  }
  return counts;
}
