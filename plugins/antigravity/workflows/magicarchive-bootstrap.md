---
description: Ritual de Fundação da Biblioteca Arcana — inventariar projeto, compor Guilda adaptativa, gerar dossiês/mapa arquitetônico e materializar via Academia
---

# Workflow · `magicarchive-bootstrap`

1. Verifique conexão com o servidor MCP `magicarchive` e consulte `get_foundation_status`.
2. Execute `discover_project` começando por `stage: "overview"` e aprofunde por estágios (`systems` com paginação `page`/`pageSize`, `dependencies`, `docs`, `agents`, `risks`).
3. Inspecione seletivamente arquivos de entrada apenas onde houver lacunas reais.
4. Execute `propose_foundation` e, com base na investigação semântica do Arquimago, refine agrupamentos/fronteiras/reuso/dossiês via `revise_foundation_proposal` (com `baseProposalHash`, `summary` e `evidenceRefs`).
5. Consulte `get_foundation_preview`, registre todas as incertezas/conflitos e peça aprovação do usuário sobre a proposta concreta na aba **Fundação** (ou `open_question`).
6. Após aprovação do usuário, a materialização cria `docs/magicarchive/architecture-map.json`, `docs/magicarchive/dossiers/*.md`, `docs/magicarchive/guild-catalog.json` (se não houver Colmeia) e instala skills/regras aprovadas via Academia com suporte completo a rollback.
7. Confirme no Antigravity quais definições foram efetivamente descobertas no host (`activation`) e abra o mapa contínuo da Biblioteca Arcana para conferir a planta inicial proporcional ao projeto.

8. Antes de aprovar novas definições, aplique a seção Consagração semântica de `magicarchive-bootstrap`: quality gates, fluxos reais, cenários positivos/negativos, evidências, lacunas e revalidação. Para instalações existentes, utilize `plan_foundation_regeneration` e o painel de prévia isolada; não use reinspeção forçada como substituto de regeneração.
