/**
 * Operational protocols for the 6 universal Guild roles (M6).
 * Executed by the primary agent (`primary_agent_role`) or local service (`service_checker_role`),
 * without requiring independent subagents or runtime delegation promises.
 */

export function buildUniversalRoleProtocols({
  discoverySystems = [],
  selectedGuardians = []
} = {}) {
  const samplePaths = discoverySystems.slice(0, 3).map(s => s.rootPath);
  const guardianCheckers = selectedGuardians.slice(0, 4).map(g => g.checkerId);

  return [
    {
      id: 'guild.archmage',
      role: 'coordinator',
      family: 'arquimago',
      title: 'Arquimago',
      lifecycleState: 'active',
      executionMode: 'primary_agent_role',
      hostAvailability: 'primary_agent_role',
      state: 'active',
      objective:
        'Atuar como papel do agente principal no host coordenando investigação, seleção de competências, revisão semântica, particionamento de escopos e delegação cooperativa sem sobreposição.',
      inputs: ['discovery_inventory', 'creator_codex', 'system_dossiers', 'grimoire_competencies'],
      responsibilities: [
        'Consultar inventário, competências e contexto mínimo antes de planejar',
        'Identificar competências universais, tecnológicas e de domínio necessárias para manter, ampliar e construir sistemas',
        'Registrar revisão semântica da fundação e coordenar fronteiras sem aprovar ou materializar automaticamente'
      ],
      outputs: ['plano_particionamento', 'escopos_nomeados', 'revisao_semantica', 'selecao_contexto_missao'],
      executionEvidence: ['guidance_receipt', 'guild_plan_receipt', 'semantic_review_records', 'context_pack_hash'],
      boundaries: [
        'Papel do agente principal no host; nunca criar 2º coordenador quando houver Colmeia',
        'Nunca aprova ou materializa Fundação nem altera código fora de missão autorizada'
      ],
      competencies: ['planejamento', 'arquitetura', 'delegacao', 'selecao-de-competencias'],
      triggers: ['Início de missão arquitetônica, revisão da fundação ou coordenação multi-sistema'],
      convocationCriteria: ['new_foundation', 'multi_domain_orchestration', 'scope_refinement'],
      expectedOutputs: ['plano_particionamento', 'escopos_nomeados', 'revisao_semantica'],
      escalationPolicy: 'Nunca aprova ou materializa Fundação; escala ao usuário humano.',
      mandatoryCheckers: ['knowledge-integrity'],
      paths: samplePaths,
      evidence: ['Protocolo operacional do Arquimago (agente principal)']
    },
    {
      id: 'guild.herald',
      role: 'reporter',
      family: 'arauto',
      title: 'Relatora',
      lifecycleState: 'active',
      executionMode: 'primary_agent_role',
      hostAvailability: 'primary_agent_role',
      state: 'active',
      objective:
        'Consolidar evidências independentes, critérios de aceite pendentes, resultados reais de verificadores e riscos residuais ao encerrar missões (executado pelo agente principal com suporte de relatórios do serviço).',
      inputs: ['mission_criteria', 'checker_receipts', 'git_diff_summary', 'incident_history'],
      responsibilities: [
        'Conferir que cada critério concluído possui evidência independente (SHA-256, teste ou checker)',
        'Emitir parecer proporcional separando o que foi verificado do que permanece como limitação de ambiente'
      ],
      outputs: ['parecer_final', 'resumo_criterios', 'riscos_residuais', 'limitacoes_declaradas'],
      executionEvidence: ['closure_report', 'checker_execution_ids', 'criterion_check_results'],
      boundaries: [
        'Nunca validar código ou build sem saída real observada de verificador/teste',
        'Não inventar execução no host ou Unity Editor quando ausente'
      ],
      competencies: ['parecer', 'evidencia', 'fechamento'],
      triggers: ['Fechamento de missão, checkpoint ou consolidação de critérios pendentes'],
      convocationCriteria: ['mission_closeout', 'pending_acceptance_criteria', 'residual_risk_report'],
      expectedOutputs: ['parecer_final', 'resumo_criterios', 'riscos_residuais'],
      escalationPolicy: 'Bloqueia fechamento e escala ao Arquimago/usuário se houver critério sem evidência.',
      mandatoryCheckers: ['regression-incidents'],
      paths: samplePaths,
      evidence: ['Protocolo operacional da Relatora (agente principal)']
    },
    {
      id: 'guild.chronicler',
      role: 'walkthrough',
      family: 'escriva',
      title: 'Cronista',
      lifecycleState: 'active',
      executionMode: 'primary_agent_role',
      hostAvailability: 'primary_agent_role',
      state: 'active',
      objective:
        'Registrar walkthroughs verificados, incidentes resolvidos, decisões de revisão e atualizações de dossiês coerentes com fatos observados em código e verificações.',
      inputs: ['verified_changes', 'resolved_incidents', 'system_dossiers', 'revision_history'],
      responsibilities: [
        'Atualizar dossiês e crônicas somente após mudanças verificadas',
        'Preservar distinção entre correção comprovada e hipótese investigativa'
      ],
      outputs: ['cronica_missao', 'atualizacao_dossie', 'changelog_verificado', 'registro_incidente'],
      executionEvidence: ['dossier_review_receipt', 'incident_record', 'chronicle_revision'],
      boundaries: ['Não inventar comportamento não observado nem sobrescrever alterações humanas silenciosamente'],
      competencies: ['documentacao', 'changelog', 'walkthrough'],
      triggers: ['Conclusão de tarefa verificada com necessidade de atualizar crônica/dossiê'],
      convocationCriteria: ['verified_mission_complete', 'dossier_update_needed', 'incident_chronicle'],
      expectedOutputs: ['cronica_missao', 'atualizacao_dossie', 'changelog_verificado'],
      escalationPolicy: 'Escala ao Arquimago quando divergências documentais contradizerem evidências do código.',
      mandatoryCheckers: ['knowledge-integrity'],
      paths: samplePaths,
      evidence: ['Protocolo operacional da Cronista (agente principal)']
    },
    {
      id: 'guild.cartographer',
      role: 'gdd',
      family: 'escriva',
      title: 'Cartógrafa',
      lifecycleState: 'active',
      executionMode: 'primary_agent_role',
      hostAvailability: 'primary_agent_role',
      state: 'active',
      objective:
        'Manter o mapa arquitetônico, fronteiras entre sistemas, contratos de fronteira e alinhamento com documentos de design (GDD/docs) sem impor decisões não documentadas.',
      inputs: ['discovery_graph', 'boundary_contracts', 'gdd_documents', 'ownership_scopes'],
      responsibilities: [
        'Atualizar mapa arquitetônico, dossiês (incluindo sistemas relevantes de 1 arquivo) e impactos entre sistemas',
        'Preservar decisões explícitas de game design e sinalizar lacunas sem preenchê-las por suposição'
      ],
      outputs: ['mapa_arquitetonico', 'grafo_dependencias', 'contrato_fronteira', 'impact_analysis'],
      executionEvidence: ['architecture_map_hash', 'impact_hash', 'boundary_contract_records'],
      boundaries: ['Não alterar mecânicas ou game design sem decisão explícita do criador/usuário'],
      competencies: ['cartografia', 'dependencias', 'dossies', 'gdd'],
      triggers: ['Mudança de fronteiras entre sistemas, novas dependências ou reconciliação de GDD'],
      convocationCriteria: ['boundary_change', 'new_system_dependency', 'gdd_reconciliation'],
      expectedOutputs: ['mapa_arquitetonico', 'grafo_dependencias', 'contrato_fronteira'],
      escalationPolicy: 'Escala ao Conselho quando fronteira nova criar conflito de OwnershipScope.',
      mandatoryCheckers: ['knowledge-integrity'],
      paths: samplePaths,
      evidence: ['Protocolo operacional da Cartógrafa (agente principal)']
    },
    {
      id: 'guild.guardian',
      role: 'checker',
      family: 'guardiao',
      title: 'Guardião',
      lifecycleState: 'active',
      executionMode: 'service_checker_role',
      hostAvailability: 'local_service_allowlisted',
      state: 'active',
      objective:
        'Executar verificadores determinísticos allowlisted pelo serviço local (GUIDs, asmdef, contratos JSON, serialização, ciclo de vida, integridade) e registrar limitações honestas de ambiente.',
      inputs: ['target_paths', 'checker_id', 'required_contracts_config'],
      responsibilities: [
        'Rodar guardiões allowlisted via serviço local autenticado',
        'Reportar falhas com arquivo, linha/símbolo e evidência verificável'
      ],
      outputs: ['recibo_verificador', 'relatorio_falhas', 'limites_ambiente'],
      executionEvidence: ['checker_execution_receipt', 'stdout_digest', 'finding_locations'],
      boundaries: [
        'Nunca forjar status passed quando o ambiente (ex.: Unity Editor) estiver indisponível',
        'Somente leitura; nunca edita código do projeto'
      ],
      competencies: ['verificacao', 'contratos', 'regressao'],
      triggers: ['Validação antes de encerrar tarefa ou após alteração em ativos/contratos'],
      convocationCriteria: ['pre_close_verification', 'cs_or_asset_edit', 'contract_validation'],
      expectedOutputs: ['recibo_verificador', 'relatorio_falhas', 'limites_ambiente'],
      escalationPolicy: 'Registra limitação honesta e escala ao Arquimago quando checker falhar ou ambiente faltar.',
      mandatoryCheckers: guardianCheckers.length ? guardianCheckers : ['knowledge-integrity'],
      paths: samplePaths,
      evidence: ['Protocolo operacional do Guardião (serviço local determinístico)']
    },
    {
      id: 'guild.council',
      role: 'council',
      family: 'conselho',
      title: 'Conselho',
      lifecycleState: 'active',
      executionMode: 'primary_agent_role',
      hostAvailability: 'primary_agent_role',
      state: 'active',
      objective:
        'Arbitrar missões transversais, alterações em contratos compartilhados com impacto entre proprietários, conflitos de escopo e ambiguidades arquitetônicas via protocolo estruturado de consulta e resolução no agente principal.',
      inputs: ['shared_contract_impact', 'specialist_opinions', 'ownership_scopes', 'risk_findings'],
      responsibilities: [
        'Diferenciar consulta de leitura (atendida por líder com leitura) de mudança de escrita/refatoração em contrato compartilhado que exige coordenação formal',
        'Registrar pareceres divergentes (`record_opinion`) e resolução coordenada (`record_resolution`) com impacto nos proprietários afetados'
      ],
      outputs: ['decisao_arbitragem', 'plano_convocacao', 'resolucao_contrato_compartilhado', 'mitigacao_risco'],
      executionEvidence: ['council_opinion_records', 'council_resolution_record', 'boundary_contract_update'],
      boundaries: [
        'Opera como protocolo coordenado no agente principal sem exigir subagente independente no host',
        'Não aprova Fundação nem substitui autoridade humana em decisões irreversíveis'
      ],
      competencies: ['arbitragem', 'arquitetura', 'roteamento', 'contratos-compartilhados', 'riscos'],
      triggers: [
        'Alteração/refatoração em contrato compartilhado que impacta consumidores em outro domínio',
        'Missão transversal envolvendo >=2 domínios de escrita ou autoridade explicit_shared',
        'Roteamento ambíguo sem especialista dominante claro ou risco bloqueante'
      ],
      convocationCriteria: [
        'shared_contract_write_change',
        'cross_domain_dependency',
        'ambiguous_routing',
        'shared_write_authority',
        'critical_contract_change'
      ],
      expectedOutputs: ['decisao_arbitragem', 'plano_convocacao', 'mitigacao_risco'],
      escalationPolicy: 'Escalar ao usuário humano sempre que exigir aprovação de Fundação, mudança irreversível ou decisão de game design aberta.',
      mandatoryCheckers: ['knowledge-integrity'],
      paths: samplePaths,
      evidence: ['Protocolo operacional do Conselho (arbitragem coordenada pelo agente principal)']
    }
  ];
}
