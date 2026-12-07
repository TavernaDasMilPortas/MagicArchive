/**
 * Pre-materialization routing simulator (P34):
 * Evaluates prompt routing against proposed specialists, OwnershipScopes, triggers, symbols and Council escalation rules.
 */

function tokenize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_./-]+/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2);
}

function scoreSpecialist(prompt, promptTokens, specialist, skill, scope) {
  const lower = String(prompt ?? '').toLowerCase();
  const reasons = [];
  let score = 0;

  for (const path of [...(specialist.paths ?? []), ...(scope?.include ?? [])]) {
    if (!path || path === '.') continue;
    const norm = path.toLowerCase().replace(/\/+$/, '');
    const leaf = norm.split('/').pop();
    if (lower.includes(norm)) {
      score += 45;
      reasons.push(`path:${path}`);
    } else if (leaf && leaf.length >= 3 && promptTokens.includes(leaf)) {
      score += 22;
      reasons.push(`path_leaf:${leaf}`);
    }
  }

  for (const sym of specialist.symbols ?? []) {
    const clean = String(sym).toLowerCase();
    const shortName = clean.split('.').pop();
    if (lower.includes(clean) || (shortName && shortName.length >= 3 && promptTokens.includes(shortName))) {
      score += 35;
      reasons.push(`symbol:${sym}`);
    }
  }

  for (const trig of [...(specialist.triggers ?? []), ...(skill?.whenToUse ?? [])]) {
    const tTokens = tokenize(trig).filter(t => t.length >= 4);
    const matches = tTokens.filter(t => promptTokens.includes(t));
    if (matches.length) {
      score += Math.min(20, matches.length * 6);
      reasons.push(`trigger:${matches.slice(0, 3).join(',')}`);
    }
  }

  for (const ex of skill?.whenNotToUse ?? []) {
    const exTokens = tokenize(ex).filter(t => t.length >= 5);
    const hits = exTokens.filter(t => promptTokens.includes(t));
    if (hits.length >= 3) {
      score -= 10;
      reasons.push(`exclusion_penalty:${hits.slice(0, 2).join(',')}`);
    }
  }

  for (const sysId of specialist.systems ?? []) {
    const parts = tokenize(sysId).filter(t => t.length >= 3);
    if (parts.some(p => promptTokens.includes(p))) {
      score += 12;
      reasons.push(`system:${sysId}`);
    }
  }

  return { specialistId: specialist.id, score: Math.max(0, score), reasons: [...new Set(reasons)] };
}

export function buildDefaultRoutingCases(proposal) {
  const builders = (proposal?.proposedSpecialists ?? []).filter(s => ['builder', 'specialist', 'constructor'].includes(s.role));
  const cases = [];
  for (const sp of builders) {
    const mainPath = (sp.paths ?? []).find(p => p && p !== '.');
    const mainSym = (sp.symbols ?? [])[0];
    if (mainPath) {
      cases.push({
        id: `auto-path-${sp.id}`,
        prompt: `Modify logic inside ${mainPath} ${mainSym ? `affecting ${mainSym}` : ''}`.trim(),
        expectedOwnerId: sp.id,
        ambiguous: false
      });
    }
  }
  if (builders.length >= 2) {
    cases.push({
      id: 'auto-cross-domain',
      prompt: `Cross-domain refactor spanning ${builders[0].paths?.[0] ?? builders[0].id} and ${builders[1].paths?.[0] ?? builders[1].id} contracts`,
      expectedEscalation: 'guild.council',
      ambiguous: true
    });
  }
  return cases;
}

export function simulateFoundationRouting(proposal, inputCases = null) {
  const specs = (proposal?.proposedSpecialists ?? []).filter(s => ['builder', 'specialist', 'constructor'].includes(s.role));
  const skillsById = new Map((proposal?.proposedSkills ?? []).map(s => [s.id, s]));
  const scopesByOwner = new Map((proposal?.knowledgeModel?.ownershipScopes ?? proposal?.ownershipScopes ?? []).map(s => [s.primaryOwner, s]));
  const hasCouncil = (proposal?.universalCore ?? []).some(u => u.id === 'guild.council' || u.role === 'council') ||
    (proposal?.knowledgeModel?.universalCore ?? []).some(u => u.id === 'guild.council' || u.role === 'council');

  const cases = Array.isArray(inputCases) && inputCases.length ? inputCases : buildDefaultRoutingCases(proposal);
  const perCaseTrace = [];
  let unambiguousTotal = 0;
  let unambiguousCorrect = 0;
  let escalationCount = 0;

  for (const testCase of cases) {
    const prompt = String(testCase.prompt ?? '');
    const promptTokens = tokenize(prompt);
    const ranked = specs
      .map(sp => scoreSpecialist(prompt, promptTokens, sp, skillsById.get(sp.id), scopesByOwner.get(sp.id)))
      .sort((a, b) => b.score - a.score || a.specialistId.localeCompare(b.specialistId));

    const top = ranked[0] ?? { specialistId: null, score: 0, reasons: [] };
    const second = ranked[1] ?? { specialistId: null, score: 0, reasons: [] };
    const multiDomainHit = second.score >= 25 && (top.score - second.score <= 20 || (top.score >= 30 && second.score >= 30));
    const ambiguousDetected = top.score === 0 || multiDomainHit || testCase.ambiguous === true && multiDomainHit;
    const escalatedTo = ambiguousDetected && hasCouncil ? 'guild.council' : null;
    if (escalatedTo) escalationCount += 1;

    const routedOwnerId = escalatedTo ?? (top.score > 0 ? top.specialistId : null);
    let matched = false;
    if (testCase.ambiguous) {
      matched = testCase.expectedEscalation ? escalatedTo === testCase.expectedEscalation : Boolean(escalatedTo);
    } else {
      unambiguousTotal += 1;
      matched = Boolean(routedOwnerId && routedOwnerId === testCase.expectedOwnerId && !escalatedTo);
      if (matched) unambiguousCorrect += 1;
    }

    perCaseTrace.push({
      id: testCase.id ?? `case-${perCaseTrace.length + 1}`,
      prompt,
      ambiguousCase: Boolean(testCase.ambiguous),
      expectedOwnerId: testCase.expectedOwnerId ?? null,
      expectedEscalation: testCase.expectedEscalation ?? null,
      routedOwnerId,
      escalatedTo,
      matched,
      topScore: top.score,
      secondScore: second.score,
      reasons: top.reasons
    });
  }

  const unambiguousAccuracy = unambiguousTotal > 0 ? Number((unambiguousCorrect / unambiguousTotal).toFixed(4)) : 1;
  const ambiguityRate = cases.length > 0 ? Number((escalationCount / cases.length).toFixed(4)) : 0;

  return {
    schemaVersion: 1,
    totalCases: cases.length,
    unambiguousTotal,
    unambiguousCorrect,
    unambiguousAccuracy,
    escalationCount,
    ambiguityRate,
    hasCouncil,
    passed: unambiguousAccuracy >= 0.9,
    threshold: 0.9,
    perCaseTrace
  };
}
