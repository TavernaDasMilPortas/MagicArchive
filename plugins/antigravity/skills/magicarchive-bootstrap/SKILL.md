---
name: magicarchive-bootstrap
description: Conduza o Ritual de Fundação da Biblioteca para inventariar um projeto recém-conectado, propor a Guilda adaptativa, gerar dossiês iniciais e materializar definições via Academia sem modificar gameplay.
---

# Ritual de Fundação da Biblioteca (`magicarchive-bootstrap`)

Execute as etapas abaixo de forma progressiva, econômica em contexto e verificável:

1. **Inventário determinístico inicial:** Chame `discover_project` (estágio `overview`, depois `systems` paginado via `page`/`pageSize`, `docs`, `agents`, `dependencies`, `git` e `risks`). Se `completeness.truncated` for `true`, não conclua ausência de sistemas nem recomende aposentadoria.
2. **Investigação semântica pelo Arquimago:** Leia seletivamente pontos de entrada, `.asmdef`, `package.json` e contratos para compreender fronteiras reais. O Arquimago atua como papel do agente principal no host (ou coordenador da Colmeia quando existir).
3. **Identificação de sistemas & mapa arquitetônico:** Consolide os sistemas observados e consulte `get_architecture_map` para validar nós e arestas de dependência.
4. **Riscos e lacunas:** Liste sistemas sem testes, dossiês ausentes/desatualizados e riscos de serialização ou integração.
5. **Reuso e preservação:** Importe agentes, skills e regras existentes. Skills em `.agents/skills` permanecem `skill_only` até definição explícita. No **Fragmentos**, preserve integralmente a **Colmeia** (`docs/colmeia/catalogo.json`) sem segundo coordenador e sem especialista de narrativa por padrão.
6. **Composição e Revisão Semântica do Arquimago:** Chame `propose_foundation`. Em seguida, caso a heurística tenha agrupado/separado incorretamente algum sistema ou falte clareza nas fronteiras, responsabilidades ou reuso, chame `revise_foundation_proposal` (com `baseProposalHash`, `summary` e `evidenceRefs`) para refinar a proposta antes da aprovação. Nunca crie especialistas apenas por existir pasta ou para preencher o mapa.
7. **Preview, Dossiês e Guardiões:** Chame `get_foundation_preview` para exibir o diff exato e hashes base. Verifique dossiês com frontmatter YAML (`paths`, `reviewedCommit`, `dependsOn`, `associatedFilesFingerprint`) e Guardiões selecionados.
8. **Aprovação e Materialização:** Apresente o preview/diff e a proposta revisada ao usuário (nunca aprove ou instale por conta própria). A materialização grava apenas em `docs/magicarchive/` e `.agents/` com journal durável e proteção contra sobrescrita de personalizações.
9. **Disponibilidade real no host:** Separe `awaiting_host_discovery`, `partially_confirmed` e `completed`. Confirme no host apenas IDs e versões efetivamente verificados no Antigravity; zero IDs não concluem o ritual.
10. **Biblioteca Arcana e Reconhecimento Incremental:** Após a fundação, use `run_reconnaissance` em checkpoints ou quando solicitado pelo usuário para detectar novos sistemas, mudanças de dependências e dossiês obsoletos sem rodar inferência a cada arquivo salvo.

## Consagração semântica (v0.8.1)
Antes de solicitar aprovação, execute `get_foundation_quality` e leia seletivamente fluxos de entrada, consumidores, inicialização e falhas de cada sistema de maior risco. Diferencie evidência estrutural de resolução de compilador. Para cada especialista, revise gatilhos positivos e negativos, passos por cenário, contratos e lacunas; use `revise_foundation_proposal` com versão/hash e evidências. Não faça revisão meramente cosmética. Verifique novamente qualidade e preview. Contratos propostos não são ativos nem validados. Se não houver evidência, marque a lacuna; não invente. A regeneração começa por `plan_foundation_regeneration` e requer revisão do usuário no painel; a prévia não substitui a sessão ativa. Preserve alterações de código e personalizações.

Para regenerar: chame `plan_foundation_regeneration`, inspecione proposta/skills/mapa com `get_regeneration_plan` e registre `revise_foundation_proposal` com `regenerationPlanId` retornado, `baseProposalHash`, `baseProposalVersion`, resumo e evidências. Use os refinamentos semânticos sobre a candidata, não sobre a sessão ativa. Entregue o novo planId para revisão humana. A interface permite refazer a prévia (o ID anterior expira); nunca autorize a própria aplicação.

Para cada especialista proposto, envie `semanticReviews` na revisão: `{entityId,status:'reviewed'|'limited',summary,scenarios:[...],gaps:[...],evidenceRefs:[...]}`. Referencie IDs do índice ou caminhos reais dentro do escopo. `limited` exige lacuna explícita; `reviewed` exige evidência. O servidor verifica cobertura de todos os especialistas; uma revisão textual genérica não basta. A aprovação humana continua separada e não certifica a revisão como independente.
