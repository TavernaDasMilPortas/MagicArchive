---
name: magicarchive-foundation
description: Inicie ou retome a Fundação de Precisão V5.5 em 9 fases resumíveis, gere escopos nomeados, compare particionamentos, simule roteamento e apresente prévia para decisão humana.
---

# `/magicarchive-foundation` — Fundação de Precisão (9 Fases)

1. Consulte `get_foundation_status` (resumo compacto <=32 KiB) e `get_foundation_guidance`. Em `GUIDANCE_STALE_SESSION` ou `GUIDANCE_CAS_CONFLICT`, recarregue via `get_foundation_guidance` e retome sem perder evidências acumuladas.
2. Siga as 9 fases resumíveis do Arquimago (`reconnaissance`, `cartography`, `partition_alternatives`, `critique`, `decision`, `competency_plan`, `routing_simulation`, `refinement`, `submit`):
   - Rejeite `"."` como sistema, exclua higiene/dependências externas e separe diretórios `Editor/`.
   - Compare >=2 alternativas em domínios monolíticos/residuais sem inventar splits artificiais.
   - Vincule skills existentes (`SkillBinding`), papéis universais operacionais (incluindo `Conselho`) e contratos classificados (`proposed_invariant` != `security_risk`).
3. Após `propose_foundation`, execute `simulate_foundation_routing` (>=90% de precisão) e consulte `list_foundation_risks`, `get_foundation_quality` (projeção compacta <=32 KiB com 6 dimensões; use `full:true` ou `cursor` apenas sob demanda) e `get_foundation_preview`.
4. Se uma sessão existente precisar de recomposição pós-atualização do Core, use o fluxo assíncrono `recover_foundation_session` (`dryRun: true` -> `get_foundation_job` -> `dryRun: false` com `dryRunReceiptId`).
5. Abra `open_arcane_foundation` somente se anunciada pelo host. Caso contrário, apresente a prévia textual e encaminhe a aprovação pela janela de consentimento local indicada pelo mecanismo oficial. Aguarde aprovação humana local explícita antes de qualquer materialização.
