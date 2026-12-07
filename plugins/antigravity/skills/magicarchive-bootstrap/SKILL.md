---
name: magicarchive-bootstrap
description: Conduza o Ritual de Fundação V5.5 (A Fundação de Precisão) em 9 fases resumíveis para inventariar o projeto, comparar alternativas de particionamento, construir escopos e competências, simular roteamento e gerar proposta auditável sem aprovar ou materializar automaticamente.
---

# Ritual de Fundação da Biblioteca (`magicarchive-bootstrap`) — Protocolo V5.5

## Regra Inviolável
Nenhum agente aprova, consagra ou materializa a Fundação. Apresente qualidade, simulação de roteamento, preview e riscos pendentes ao usuário.

## Fluxo Resumível do Arquimago (9 Fases)
Use `get_foundation_status` / `get_foundation_guidance` (paginados e compactos) antes de agir. Se `GUIDANCE_STALE_SESSION` ou `GUIDANCE_CAS_CONFLICT` ocorrer, recarregue via `get_foundation_guidance` e retome a fase sem reiniciar a sessão nem descartar evidências já lidas.

1. **`reconnaissance`:** Execute `begin_foundation_guidance` (`requireGuildPlan:true, requireQualityRubric:true`). Paginar `discover_project` / `subdomainLeads`. Nunca trate `"."` como sistema nem inclua arquivos de higiene/dependências externas como domínio de gameplay.
2. **`cartography`:** Diferencie pastas físicas de responsabilidades lógicas (`get_architecture_map`). Confirme símbolos reais e `Editor/` aninhado (`scopeKind:'editor_tooling'`). Separe leitura de arquivos de cobertura semântica/runtime.
3. **`partition_alternatives`:** Para domínios monolíticos ou residuais, gere e compare pelo menos duas alternativas reais de particionamento sem inventar splits artificiais.
4. **`critique`:** Avalie acoplamento aferente/eferente, churn e custo de coordenação entre alternativas; registre prós, contras e anti-padrões (especialista monolítico, micro-especialista residual, fronteira genérica).
5. **`decision`:** Submeta escopos nomeados com `submit_foundation_guidance` (`preserveInvestigation:true` quando refinando). Rejeite catch-all `"."`, traversal `..`, symlinks e conflitos de escrita; defina `writableAuthority` (`primary_exclusive` ou `explicit_shared`).
6. **`competency_plan`:** Use `prepare_foundation_guild_plan` + `submit_foundation_guild_plan` (`validateOnly:true` antes de persistir com CAS). Vincule skills reutilizadas e planeje especialistas multi-skill em 3 camadas (`universal`, `technology`, `project`) e papéis universais operacionais (`Conselho`, `Relatora`, `Cronista`, `Cartógrafa`, `Guardiões`).
7. **`routing_simulation`:** Após `propose_foundation`, valide o roteamento de missões representativas com `simulate_foundation_routing` (>=90% de precisão em casos não-ambíguos; escalonamento ao `Conselho` em casos transversais/ambíguos).
8. **`refinement`:** Refine via `queue_foundation_revision` (`dryRun` -> `apply` com hashes atuais), aplicando apenas patches seletivos (`paths`, `semanticReviews`, `boundaryContractRefinements` diferenciando `proposed_invariant`, `technical_debt`, `security_risk`, `hypothesis`). Preserve integralmente revisões válidas não afetadas.
9. **`submit`:** Consulte `get_foundation_quality` (rubrica ponderada >=85/100 sem bloqueadores eliminatórios), `get_foundation_preview` e registros de risco persistentes (`foundation_risks`), apresentando o resumo auditável ao usuário para decisão humana.
