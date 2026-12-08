/**
 * Pre-materialization routing simulator (P34):
 * Evaluates prompt routing against proposed specialists, OwnershipScopes, triggers,
 * symbols, competencies and Council escalation rules using stratified independent cases.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'inside', 'update',
  'modify', 'change', 'logic', 'code', 'file', 'files', 'system', 'module', 'domain',
  'project', 'para', 'com', 'sem', 'uma', 'dos', 'das', 'em', 'de', 'do', 'da',
  'manter', 'evoluir', 'alterar', 'preservar', 'arquivos', 'modulos', 'módulos', 'adjacentes'
]);

function tokenize(text) {
  const expanded = String(text ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return [...new Set(
    expanded
      .toLowerCase()
      .replace(/[^a-z0-9_./-]+/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 2 && !STOP_WORDS.has(t))
  )];
}

function scoreSpecialist(prompt, promptTokens, specialist, skill, scope) {
  const lower = String(prompt ?? '').toLowerCase();
  const reasons = [];
  let score = 0;

  // Path & path leaf matching (when explicit path mentioned)
  for (const path of [...(specialist.paths ?? []), ...(scope?.include ?? [])]) {
    if (!path || path === '.') continue;
    const norm = path.toLowerCase().replace(/\/+$/, '');
    const leaf = norm.split('/').pop();
    if (lower.includes(norm)) {
      score += 45;
      reasons.push(`path:${path}`);
    } else if (leaf && leaf.length >= 3 && promptTokens.includes(leaf)) {
      score += 24;
      reasons.push(`path_leaf:${leaf}`);
    }
  }

  // Exact or CamelCase-expanded symbol matching
  for (const sym of specialist.symbols ?? []) {
    const clean = String(sym).toLowerCase();
    const shortName = clean.split('.').pop();
    if (lower.includes(clean) || (shortName && shortName.length >= 3 && promptTokens.includes(shortName))) {
      score += 36;
      reasons.push(`symbol:${sym}`);
    } else {
      const symParts = tokenize(sym).filter(t => t.length >= 3);
      const partHits = symParts.filter(t => promptTokens.includes(t));
      if (partHits.length) {
        score += Math.min(24, partHits.length * 14);
        reasons.push(`symbol_part:${partHits.join(',')}`);
      }
    }
  }

  // System ID & human title matching (supports natural-language requests without raw paths)
  for (const sysId of specialist.systems ?? []) {
    const parts = tokenize(sysId).filter(t => t.length >= 3);
    if (parts.some(p => promptTokens.includes(p))) {
      score += 22;
      reasons.push(`system:${sysId}`);
    }
  }
  const titleTokens = tokenize(specialist.title ?? '').filter(t => !['artifice', 'artífice', 'editor', 'service', 'core', 'controller'].includes(t) && t.length >= 3);
  const titleHits = titleTokens.filter(t => promptTokens.includes(t));
  if (titleHits.length) {
    score += Math.min(20, titleHits.length * 12);
    reasons.push(`title:${titleHits.join(',')}`);
  }

  // Objective & responsibility matching
  const respCorpus = [...(specialist.responsibilities ?? []), specialist.objective ?? ''].join(' ');
  const respTokens = tokenize(respCorpus).filter(t => t.length >= 4);
  const respHits = respTokens.filter(t => promptTokens.includes(t));
  if (respHits.length) {
    score += Math.min(18, respHits.length * 6);
    reasons.push(`responsibility:${respHits.slice(0, 3).join(',')}`);
  }

  // Trigger matching
  for (const trig of [...(specialist.triggers ?? []), ...(skill?.whenToUse ?? [])]) {
    const tTokens = tokenize(trig).filter(t => t.length >= 4);
    const matches = tTokens.filter(t => promptTokens.includes(t));
    if (matches.length) {
      score += Math.min(18, matches.length * 6);
      reasons.push(`trigger:${matches.slice(0, 3).join(',')}`);
    }
  }

  // Exclusions penalty
  for (const ex of skill?.whenNotToUse ?? []) {
    const exTokens = tokenize(ex).filter(t => t.length >= 5);
    const hits = exTokens.filter(t => promptTokens.includes(t));
    if (hits.length >= 3) {
      score -= 14;
      reasons.push(`exclusion_penalty:${hits.slice(0, 2).join(',')}`);
    }
  }

  return { specialistId: specialist.id, score: Math.max(0, score), reasons: [...new Set(reasons)] };
}

function domainConceptPhrase(sp) {
  const sysPart = (sp.systems ?? [])[0] ?? sp.id.replace(/^artifice-/, '');
  const parts = tokenize(sysPart);
  if (parts.length) return parts.join(' ');
  return sp.title.replace(/^Artífice\s*·\s*/i, '').trim();
}

export function buildDefaultRoutingCases(proposal) {
  const builders = (proposal?.proposedSpecialists ?? []).filter(s => ['builder', 'specialist', 'constructor'].includes(s.role));
  const cases = [];

  for (const sp of builders) {
    // 1. Natural domain request (NO raw paths — tests semantic/domain routing instead of trivial path echo)
    const domainPhrase = domainConceptPhrase(sp);
    cases.push({
      id: `natural-domain-${sp.id}`,
      category: 'natural_domain_request',
      prompt: `Implement a validation safeguard and fix unexpected state transition for the ${domainPhrase} behavior`,
      expectedOwnerId: sp.id,
      ambiguous: false
    });

    // 2. Symbol-focused natural request (if observed symbols exist)
    const mainSym = (sp.symbols ?? [])[0];
    if (mainSym) {
      cases.push({
        id: `symbol-request-${sp.id}`,
        category: 'symbol_focused_request',
        prompt: `Refactor initialization ordering inside ${mainSym} without breaking downstream callers`,
        expectedOwnerId: sp.id,
        ambiguous: false
      });
    }
  }

  // 3. Cross-domain collaboration / ambiguity requiring Council arbitration
  if (builders.length >= 2) {
    const firstConcept = (builders[0].symbols?.[0]) || domainConceptPhrase(builders[0]);
    const secondConcept = (builders[1].symbols?.[0]) || domainConceptPhrase(builders[1]);
    cases.push({
      id: 'cross-domain-collaboration',
      category: 'cross_domain_collaboration',
      prompt: `Coordinate a shared boundary change linking ${firstConcept} (${domainConceptPhrase(builders[0])}) with ${secondConcept} (${domainConceptPhrase(builders[1])})`,
      expectedEscalation: 'guild.council',
      ambiguous: true
    });
  }

  // 4. Ambiguous generic cross-cutting request (must escalate to Council, never silently captured)
  cases.push({
    id: 'ambiguous-generic-cross-cutting',
    category: 'ambiguous_generic',
    prompt: 'Audit overall architecture coupling, runtime memory pressure and telemetry readiness before release',
    expectedEscalation: 'guild.council',
    ambiguous: true
  });

  // 5. Out-of-scope unowned external concern (must escalate to Council, zero matched specialist)
  cases.push({
    id: 'out-of-scope-unowned',
    category: 'out_of_scope',
    prompt: 'Rotate external cloud billing webhook certificates and third-party storefront credentials',
    expectedEscalation: 'guild.council',
    ambiguous: true
  });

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
  let escalationTotal = 0;
  let escalationCorrect = 0;
  let escalationCount = 0;
  const byCategory = {};

  for (const testCase of cases) {
    const prompt = String(testCase.prompt ?? '');
    const category = testCase.category ?? 'custom';
    const promptTokens = tokenize(prompt);
    const ranked = specs
      .map(sp => scoreSpecialist(prompt, promptTokens, sp, skillsById.get(sp.id), scopesByOwner.get(sp.id)))
      .sort((a, b) => b.score - a.score || a.specialistId.localeCompare(b.specialistId));

    const top = ranked[0] ?? { specialistId: null, score: 0, reasons: [] };
    const second = ranked[1] ?? { specialistId: null, score: 0, reasons: [] };
    const lowConfidence = top.score < 16;
    const multiDomainHit = second.score >= 16 && (top.score - second.score <= 22 || (top.score >= 28 && second.score >= 28));
    const ambiguousDetected = lowConfidence || multiDomainHit;
    const escalatedTo = ambiguousDetected && hasCouncil ? 'guild.council' : null;
    if (escalatedTo) escalationCount += 1;

    const routedOwnerId = escalatedTo ?? (top.score >= 16 ? top.specialistId : null);
    let matched = false;
    if (testCase.ambiguous) {
      escalationTotal += 1;
      matched = testCase.expectedEscalation ? escalatedTo === testCase.expectedEscalation : Boolean(escalatedTo);
      if (matched) escalationCorrect += 1;
    } else {
      unambiguousTotal += 1;
      matched = Boolean(routedOwnerId && routedOwnerId === testCase.expectedOwnerId && !escalatedTo);
      if (matched) unambiguousCorrect += 1;
    }

    byCategory[category] ??= { total: 0, matched: 0 };
    byCategory[category].total += 1;
    if (matched) byCategory[category].matched += 1;

    perCaseTrace.push({
      id: testCase.id ?? `case-${perCaseTrace.length + 1}`,
      category,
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
  const escalationAccuracy = escalationTotal > 0 ? Number((escalationCorrect / escalationTotal).toFixed(4)) : 1;
  const ambiguityRate = cases.length > 0 ? Number((escalationCount / cases.length).toFixed(4)) : 0;
  const passed = cases.length > 0 && unambiguousAccuracy >= 0.9 && (escalationTotal === 0 || escalationAccuracy >= 0.9);

  return {
    schemaVersion: 2,
    totalCases: cases.length,
    unambiguousTotal,
    unambiguousCorrect,
    unambiguousAccuracy,
    escalationTotal,
    escalationCorrect,
    escalationAccuracy,
    escalationCount,
    ambiguityRate,
    hasCouncil,
    passed,
    threshold: 0.9,
    byCategory,
    perCaseTrace
  };
}
