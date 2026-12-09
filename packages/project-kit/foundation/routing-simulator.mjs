/**
 * Pre-materialization routing simulator (P34 / M3):
 * Evaluates prompt routing against proposed specialists, OwnershipScopes, triggers,
 * symbols, competencies and Council escalation rules using relative margin,
 * confidence, read-vs-write intent, and semantic grounding.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'inside', 'update',
  'modify', 'change', 'logic', 'code', 'file', 'files', 'system', 'module', 'domain',
  'project', 'projeto', 'geral', 'final', 'antes', 'entrega', 'avaliar', 'uso',
  'para', 'com', 'sem', 'uma', 'dos', 'das', 'em', 'de', 'do', 'da', 'que',
  'por', 'nos', 'nas', 'como', 'quando', 'onde', 'mais', 'menos', 'sobre', 'apos',
  'manter', 'evoluir', 'alterar', 'preservar', 'arquivos', 'modulos', 'adjacentes',
  'corrigir', 'ajustar', 'implementar', 'criar', 'novo', 'nova', 'bug', 'erro', 'problema'
]);

const CROSS_DOMAIN_INTENT_RE = /\b(coordinate|shared boundary|cross[- ]domain|between\b.+\band\b|coordenar|fronteira compartilhada|transversal|entre\s+os?\s+sistemas?|entre\s+dom[ií]nios?|migrar\s+contrato|unificar\s+contratos?|quebra\s+de\s+contrato|arquitetura\s+global|audit\s+overall)\b/i;
const READ_CONSULT_CUE_RE = /\b(lendo|consultando|usando\s+interface|sem\s+alterar|sem\s+modificar|reading|consulting|read[- ]only|without\s+modifying|via\s+interface|apenas\s+consumindo)\b/i;
const WRITE_REFACTOR_VERB_RE = /\b(alterar|alteracao|alterando|refatorar|refatorando|modificar|modificando|mudar|mudanca|quebrar|estender|migrar|unificar|refactor|refactoring|modify|modifying|change|changing|breaking|update|updating)\b/i;
const CROSS_OWNER_IMPACT_RE = /\b(impactando|afetando|quebrando\s+consumidores|alterando\s+[A-Z][\w.]*(?:\s*,\s*[A-Z][\w.]*)*\s+e\s+[A-Z][\w.]*|impacting|affecting|across\s+(?:domains|specialists|owners)|entre\s+[A-Z][\w.]*\s+e\s+[A-Z][\w.]*)\b/i;
const EDITOR_TOOL_CUE_RE = /\b(ferramenta\s+(?:de\s+|do\s+|no\s+|para\s+)?(?:unity\s+)?editor|editor\s*window|menu\s*item|inspector|validador|validator|assetdatabase|unityeditor|tooling)\b/i;
const EDITOR_INSPECT_CUE_RE = /\b(auditar|audit|inspecionar|inspect|validar|validate|checar|check|visualizar|view|listar|list|exibir|show|diagnostico|diagnostic|ler|read|consultar|consult)\b/i;
const RUNTIME_GAMEPLAY_WRITE_RE = /\b(alterar|modificar|refatorar|quebrar|editar|corrigir)\s+(?:a\s+|o\s+)?(?:gameplay|runtime|habilidades?|poder(?:es)?|combate?|inimigos?|oponentes?|player|momo|inventario)\b/i;

function stripDiacritics(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function tokenize(text) {
  const expanded = stripDiacritics(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return [...new Set(
    expanded
      .toLowerCase()
      .replace(/[^a-z0-9_./-]+/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 2 && !STOP_WORDS.has(t))
  )];
}

function stripInflection(word) {
  if (word.length < 5) return word;
  return word.replace(/(?:coes|sao|oes|aes|is|es|s|ing|ed)$/, '');
}

function tokenMatches(candidate, promptTokens) {
  if (promptTokens.includes(candidate)) return true;
  if (candidate.length >= 5) {
    const cStem = stripInflection(candidate);
    if (cStem.length >= 4) {
      return promptTokens.some(pt => pt.length >= 5 && stripInflection(pt) === cStem);
    }
  }
  return false;
}

function scoreSpecialist(prompt, promptTokens, specialist, skill, scope, dossierBySys) {
  const lower = stripDiacritics(prompt).toLowerCase();
  const reasons = [];
  let score = 0;
  let directWriteSignals = 0;

  // 1. Path & path leaf matching (direct write-ownership signal)
  for (const path of [...new Set([...(specialist.paths ?? []), ...(scope?.include ?? [])])]) {
    if (!path || path === '.') continue;
    const norm = stripDiacritics(path).toLowerCase().replace(/\/+$/, '');
    const leaf = norm.split('/').pop();
    const leafBase = leaf ? leaf.replace(/\.[^.]+$/, '') : '';
    if (lower.includes(norm)) {
      score += 45;
      directWriteSignals += 2;
      reasons.push(`path:${path}`);
    } else if (leafBase && leafBase.length >= 3 && (promptTokens.includes(leafBase) || lower.includes(leaf))) {
      score += 24;
      directWriteSignals += 1;
      reasons.push(`path_leaf:${leaf}`);
    } else if (leafBase && leafBase.length >= 4) {
      const leafParts = tokenize(leafBase).filter(t => t.length >= 4);
      const leafHits = leafParts.filter(t => tokenMatches(t, promptTokens));
      if (leafHits.length) {
        score += Math.min(18, leafHits.length * 10);
        reasons.push(`path_token:${leafHits.slice(0, 2).join(',')}`);
      }
    }
  }

  // 2. Exact or CamelCase-expanded symbol matching (direct write-ownership signal)
  for (const sym of specialist.symbols ?? []) {
    const clean = stripDiacritics(sym).toLowerCase();
    const shortName = clean.split('.').pop();
    if (lower.includes(clean) || (shortName && shortName.length >= 3 && promptTokens.includes(shortName))) {
      score += 36;
      directWriteSignals += 2;
      reasons.push(`symbol:${sym}`);
    } else {
      const symParts = tokenize(sym).filter(t => t.length >= 3);
      const partHits = symParts.filter(t => tokenMatches(t, promptTokens));
      if (partHits.length) {
        score += Math.min(24, partHits.length * 12);
        if (partHits.length >= 2) directWriteSignals += 1;
        reasons.push(`symbol_part:${partHits.join(',')}`);
      }
    }
  }

  // 3. System ID, human title & competencies matching (natural-language domain requests)
  for (const sysId of specialist.systems ?? []) {
    const parts = tokenize(sysId).filter(t => t.length >= 3 && !['assets', 'scripts', 'componentes'].includes(t));
    const hits = parts.filter(p => tokenMatches(p, promptTokens));
    if (hits.length) {
      score += Math.min(28, hits.length * 16);
      directWriteSignals += 1;
      reasons.push(`system:${sysId}`);
    }
  }
  const titleTokens = tokenize(specialist.title ?? '').filter(t => !['artifice', 'service', 'core', 'controller'].includes(t) && t.length >= 3);
  const titleHits = titleTokens.filter(t => tokenMatches(t, promptTokens));
  if (titleHits.length) {
    score += Math.min(24, titleHits.length * 12);
    directWriteSignals += 1;
    reasons.push(`title:${titleHits.join(',')}`);
  }

  const compTokens = tokenize((specialist.competencies ?? []).join(' ')).filter(t => t.length >= 4 && !['csharp', 'unity', 'javascript', 'typescript'].includes(t));
  const compHits = compTokens.filter(t => tokenMatches(t, promptTokens));
  if (compHits.length) {
    score += Math.min(20, compHits.length * 10);
    reasons.push(`competency:${compHits.slice(0, 3).join(',')}`);
  }

  // 4. Objective, responsibilities & linked dossier responsibilities (natural-language semantic grounding)
  const dossierCorpus = (specialist.systems ?? [])
    .map(id => dossierBySys?.get(id))
    .filter(Boolean)
    .flatMap(d => [...(d.responsibilities ?? []), ...(d.flowsAndLifecycle ?? []).slice(0, 2)])
    .join(' ');
  const respCorpus = [...(specialist.responsibilities ?? []), specialist.objective ?? '', dossierCorpus].join(' ');
  const respTokens = tokenize(respCorpus).filter(t => t.length >= 4);
  const respHits = respTokens.filter(t => tokenMatches(t, promptTokens));
  if (respHits.length) {
    score += Math.min(18, respHits.length * 6);
    reasons.push(`responsibility:${respHits.slice(0, 3).join(',')}`);
  }

  // 5. Trigger matching
  for (const trig of [...(specialist.triggers ?? []), ...(skill?.whenToUse ?? [])]) {
    const tTokens = tokenize(trig).filter(t => t.length >= 4);
    const matches = tTokens.filter(t => tokenMatches(t, promptTokens));
    if (matches.length) {
      score += Math.min(18, matches.length * 6);
      reasons.push(`trigger:${matches.slice(0, 3).join(',')}`);
    }
  }

  // 6. Exclusions penalty & Editor-vs-Runtime scope alignment
  for (const ex of skill?.whenNotToUse ?? []) {
    const exTokens = tokenize(ex).filter(t => t.length >= 5);
    const hits = exTokens.filter(t => promptTokens.includes(t));
    if (hits.length >= 3) {
      score -= 14;
      reasons.push(`exclusion_penalty:${hits.slice(0, 2).join(',')}`);
    }
  }
  const isEditorSpec = scope?.scopeKind === 'editor_tooling' || /(?:^|-)editor$/i.test(specialist.id) || (specialist.paths ?? []).every(p => /(?:^|\/)Editor(?:\/|$)|^ProjectSettings(?:\/|$)/i.test(p));
  const promptMentionsEditor = /\b(editor|unityeditor|inspector|menuitem|ferramenta|tooling|validador|validator|projectsettings)\b/i.test(lower);
  const editorToolingInspection = EDITOR_TOOL_CUE_RE.test(lower) && !RUNTIME_GAMEPLAY_WRITE_RE.test(lower) && (EDITOR_INSPECT_CUE_RE.test(lower) || /\b(criar|nova|novo|create|build)\b/i.test(lower));
  if (isEditorSpec) {
    if (promptMentionsEditor) {
      score += 22;
      directWriteSignals += 1;
      reasons.push('scope_kind:editor_tooling');
      if (editorToolingInspection) {
        score += 48;
        directWriteSignals += 2;
        reasons.push('editor_tooling_inspection_lead');
      }
    } else if (score > 0) {
      score = Math.round(score * 0.45);
      reasons.push('runtime_vs_editor_dampening');
    }
  } else if (editorToolingInspection) {
    // Gameplay specialist is a read-only consultation target when an Editor tool inspects gameplay data
    score = Math.round(score * 0.65);
    directWriteSignals = 0;
  }

  return {
    specialistId: specialist.id,
    isEditorSpec,
    score: Math.max(0, score),
    directWriteSignals,
    dependsOn: new Set([...(scope?.dependsOn ?? []), ...(specialist.dependencies ?? [])]),
    reasons: [...new Set(reasons)]
  };
}

function domainConceptPhrase(sp) {
  const sysPart = (sp.systems ?? [])[0] ?? sp.id.replace(/^artifice-/, '');
  const parts = tokenize(sysPart).filter(t => !['assets', 'scripts', 'componentes'].includes(t));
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
  const specs = (proposal?.proposedSpecialists ?? []).filter(
    s => ['builder', 'specialist', 'constructor'].includes(s.role) &&
      !['superseded', 'historical'].includes(s.lifecycleState) &&
      s.routingEligible !== false
  );
  const skillsById = new Map((proposal?.proposedSkills ?? []).map(s => [s.id, s]));
  const scopesByOwner = new Map((proposal?.knowledgeModel?.ownershipScopes ?? proposal?.ownershipScopes ?? []).map(s => [s.primaryOwner, s]));
  const dossierBySys = new Map((proposal?.systemDossiers ?? proposal?.knowledgeModel?.dossiers ?? []).map(d => [d.systemId, d]));
  const boundaryContracts = proposal?.proposedBoundaryContracts ?? proposal?.knowledgeModel?.boundaryContracts ?? [];
  const sharedContractSymbols = new Set([
    ...boundaryContracts.flatMap(c => [c.producer?.symbol, c.consumer?.symbol, c.contractSymbol]).filter(Boolean),
    ...(proposal?.proposedContracts ?? proposal?.knowledgeModel?.contracts ?? []).map(c => c.component).filter(Boolean)
  ].map(s => stripDiacritics(String(s)).toLowerCase().split('.').pop()));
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
    const isAmbiguousCase = Boolean(testCase.ambiguous ?? testCase.ambiguousCase);
    const promptTokens = tokenize(prompt);
    const ranked = specs
      .map(sp => scoreSpecialist(prompt, promptTokens, sp, skillsById.get(sp.id), scopesByOwner.get(sp.id), dossierBySys))
      .sort((a, b) => b.score - a.score || b.directWriteSignals - a.directWriteSignals || a.specialistId.localeCompare(b.specialistId));

    const top = ranked[0] ?? { specialistId: null, score: 0, directWriteSignals: 0, dependsOn: new Set(), reasons: [] };
    const second = ranked[1] ?? { specialistId: null, score: 0, directWriteSignals: 0, dependsOn: new Set(), reasons: [] };

    const absMargin = top.score - second.score;
    const secondToTopRatio = top.score > 0 ? Number((second.score / top.score).toFixed(4)) : 0;
    const lowerPrompt = stripDiacritics(prompt).toLowerCase();
    const crossDomainIntent = CROSS_DOMAIN_INTENT_RE.test(lowerPrompt);
    const readOnlyConsultIntent = READ_CONSULT_CUE_RE.test(lowerPrompt);
    const writeIntent = WRITE_REFACTOR_VERB_RE.test(lowerPrompt);
    const editorToolingInspection = EDITOR_TOOL_CUE_RE.test(lowerPrompt) && !RUNTIME_GAMEPLAY_WRITE_RE.test(lowerPrompt) && (EDITOR_INSPECT_CUE_RE.test(lowerPrompt) || /\b(criar|nova|novo|create|build)\b/i.test(lowerPrompt));
    const mentionsSharedContractSymbol =
      promptTokens.some(t => sharedContractSymbols.has(t)) ||
      /\bI[A-Z][A-Za-z0-9_]{2,}\b/.test(prompt);
    const isDeclaredReadDep = Boolean(
      second.specialistId &&
      (top.dependsOn.has(second.specialistId) ||
        (specs.find(s => s.id === top.specialistId)?.dependencies ?? []).some(depSys =>
          (specs.find(s => s.id === second.specialistId)?.systems ?? []).includes(depSys)
        ))
    );

    const lowConfidence = top.score < 16;
    const explicitSharedContractModification =
      !readOnlyConsultIntent &&
      mentionsSharedContractSymbol &&
      (writeIntent || crossDomainIntent || CROSS_OWNER_IMPACT_RE.test(prompt));
    let routingMode = 'single_specialist';
    let escalatedTo = null;
    let consultedSpecialists = [];
    let escalationReason = null;
    let justification = '';

    if (explicitSharedContractModification && (lowConfidence || (second.specialistId && second.score >= 16 && (CROSS_OWNER_IMPACT_RE.test(prompt) || (top.directWriteSignals >= 1 && second.directWriteSignals >= 1 && secondToTopRatio >= 0.35) || crossDomainIntent)))) {
      routingMode = 'council_escalation';
      escalatedTo = hasCouncil ? 'guild.council' : null;
      escalationReason = 'shared_contract_coordination';
      justification = `Escalonado ao Conselho (shared_contract_coordination): contrato compartilhado identificado (${promptTokens.filter(t => sharedContractSymbols.has(t)).join(', ') || 'interface'}) com intenção de alteração.`;
    } else if (lowConfidence) {
      if (crossDomainIntent && !readOnlyConsultIntent) {
        routingMode = 'council_escalation';
        escalatedTo = hasCouncil ? 'guild.council' : null;
        escalationReason = 'cross_domain_coordination';
        justification = `Escalonado ao Conselho (cross_domain_coordination): intenção transversal explícita identificada.`;
      } else {
        routingMode = 'council_escalation';
        escalatedTo = hasCouncil ? 'guild.council' : null;
        escalationReason = 'low_confidence_or_out_of_scope';
        justification = `Confiança insuficiente (topScore=${top.score} < 16); missão genérica ou fora de escopo escalada ao Conselho.`;
      }
    } else if (second.specialistId && second.score >= 16) {
      // Distinguish genuine multi-domain / shared-contract write coordination vs clear primary owner with read-only consultation
      const bothStrongWrite = top.directWriteSignals >= 1 && second.directWriteSignals >= 1;
      const sharedContractWriteImpact =
        !readOnlyConsultIntent &&
        writeIntent &&
        bothStrongWrite &&
        second.score >= 22 &&
        (CROSS_OWNER_IMPACT_RE.test(prompt) || (mentionsSharedContractSymbol && secondToTopRatio >= 0.35));
      const explicitCrossDomainWrite = crossDomainIntent && !readOnlyConsultIntent && second.score >= 22 && secondToTopRatio >= 0.35;
      // Equal/close scores alone are NOT proof of cross-domain impact; require write/multi-owner evidence
      const tightContention =
        !editorToolingInspection &&
        (bothStrongWrite || (writeIntent && top.score >= 30 && second.score >= 24)) &&
        (secondToTopRatio >= 0.72 || (secondToTopRatio >= 0.55 && absMargin <= 24 && bothStrongWrite));
      const clearDominance = secondToTopRatio < 0.45 && absMargin >= 30;

      if (editorToolingInspection && top.isEditorSpec && !crossDomainIntent && !sharedContractWriteImpact) {
        routingMode = 'lead_with_consultation';
        consultedSpecialists = [second.specialistId];
        justification = `Ferramenta de Editor liderada por ${top.specialistId} (${top.score}) com consulta ao domínio ${second.specialistId} (${second.score}).`;
      } else if ((explicitCrossDomainWrite || sharedContractWriteImpact || (tightContention && !clearDominance)) && !(readOnlyConsultIntent && !crossDomainIntent && secondToTopRatio < 0.75)) {
        routingMode = 'council_escalation';
        escalatedTo = hasCouncil ? 'guild.council' : null;
        escalationReason = sharedContractWriteImpact
          ? 'shared_contract_coordination'
          : explicitCrossDomainWrite
          ? 'cross_domain_coordination'
          : 'competitive_multi_domain_overlap';
        justification = `Escalonado ao Conselho (${escalationReason}): ${top.specialistId} (${top.score}) vs ${second.specialistId} (${second.score}, razão=${secondToTopRatio}, margem=${absMargin}).`;
      } else {
        routingMode = 'lead_with_consultation';
        consultedSpecialists = [second.specialistId];
        justification = `Especialista líder ${top.specialistId} (${top.score}) com consulta de leitura a ${second.specialistId} (${second.score}, razão=${secondToTopRatio}${isDeclaredReadDep ? ', dependência declarada' : ''}).`;
      }
    } else {
      routingMode = 'single_specialist';
      justification = `Especialista único ${top.specialistId} com domínio claro (score=${top.score}, segundo=${second.score}).`;
    }

    if (escalatedTo) escalationCount += 1;

    const routedOwnerId = escalatedTo ?? (top.score >= 16 ? top.specialistId : null);
    let matched = false;
    if (isAmbiguousCase) {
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
      ambiguousCase: isAmbiguousCase,
      expectedOwnerId: testCase.expectedOwnerId ?? null,
      expectedEscalation: testCase.expectedEscalation ?? null,
      routedOwnerId,
      routingMode,
      consultedSpecialists,
      escalatedTo,
      escalationReason,
      justification,
      matched,
      topScore: top.score,
      secondScore: second.score,
      relativeMargin: absMargin,
      secondToTopRatio,
      confidence: lowConfidence ? 'low' : (secondToTopRatio < 0.45 && top.score >= 30 ? 'high' : 'medium'),
      reasons: top.reasons
    });
  }

  const unambiguousAccuracy = unambiguousTotal > 0 ? Number((unambiguousCorrect / unambiguousTotal).toFixed(4)) : 1;
  const escalationAccuracy = escalationTotal > 0 ? Number((escalationCorrect / escalationTotal).toFixed(4)) : 1;
  const ambiguityRate = cases.length > 0 ? Number((escalationCount / cases.length).toFixed(4)) : 0;
  const passed = cases.length > 0 && unambiguousAccuracy >= 0.9 && (escalationTotal === 0 || escalationAccuracy >= 0.9);

  return {
    schemaVersion: 3,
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
