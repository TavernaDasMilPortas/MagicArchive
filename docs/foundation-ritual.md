# Ritual de Fundação da Biblioteca (v0.7.2)

O **Ritual de Fundação da Biblioteca** inicializa o MagicArchive em projetos novos ou pré-existentes sem enviar todo o código-fonte ao contexto do Arquimago, preservando integralmente a Colmeia e mantendo gameplay/aplicação intactas.

## 1. Fluxo em Etapas Verificáveis

1. **Descoberta (`discovery`)**: Inventário determinístico local (`packages/project-kit/foundation/discovery.mjs`) com:
   - IDs de sistema desambiguados por caminho (`src/core` → `src-core` vs `packages/core` → `packages-core`) para evitar colisões em monorepos;
   - Parser completo de `.gitignore` (raiz + aninhados, globs recursivos `**`, padrões direcionais e negação `!`) e exclusão estrita de segredos (`.env*`, chaves, tokens), caches (`Library/`, `node_modules/`, `dist/`) e binários;
   - Leitura fisicamente limitada por descritor (`openSync` + `readSync`), sinalização explícita de inventário parcial (`completeness.truncated`, `truncationReasons`, `filesSkippedByBudget`), cache seletivo por `mtimeMs`/`size` e paginação de `systems` (`page`, `pageSize`).
2. **Análise Semântica do Arquimago (`reviseFoundationProposal`)**: O Arquimago atua como papel do agente principal no host (`executionMode: "primary_agent_role"` ou coordenador da Colmeia existente) e pode refinar sistemas (fundir/ignorar/atualizar), responsabilidades, fronteiras, reuso de especialistas e dossiês via `revise_foundation_proposal` (MCP) / `POST /api/foundation/revise` antes da aprovação, sempre vinculado ao `baseProposalHash` + `baseProposalVersion` + `evidenceRefs`.
3. **Constituição & Preview (`composition` + `buildFoundationPreview`)**:
   - Composição em camadas com precedência explícita (`docs/colmeia/catalogo.json` intacto > `docs/magicarchive/guild-extensions.json` ou `guild-catalog.json` > núcleo geral), garantindo **um único coordenador**;
   - Separação estrita de `entityKind` (`agent_definition` vs `skill_only` vs `spell`), impedindo que skills arbitrárias sejam promovidas automaticamente a subagentes delegáveis;
   - Preview completo (`GET /api/foundation/preview` / `get_foundation_preview`) com hashes base, versão/hash da proposta e detecção explícita de conflitos (`CUSTOMIZATION_CONFLICT`) sobre arquivos editados manualmente.
4. **Aprovação (`approval`)**: Vinculada exatamente ao `expectedProposalHash` e `expectedVersion` da proposta revisada.
5. **Materialização com Contenção Canônica e Journal Durável (`materialization`)**:
   - Contenção canônica em `packages/project-kit/safe-path.mjs` (`realpathSync` + verificação por segmento via `lstatSync`) bloqueando symlinks POSIX e junctions Windows antes de leitura, backup, escrita e rollback;
   - Journal durável em `<dataDir>/foundation-journal/` + Academia (`prepareCandidate`/`installCandidate`), recuperável após crash real de subprocesso (`recoverPendingFoundationJournals`);
   - Se uma reversão falhar ou detectar edição externa concorrente, o estágio muda para `rollback_incomplete` com `rollbackConflicts` detalhados (nunca mascarado como `rolled_back`).
6. **Discovery e Ativação no Host (`awaiting_host_discovery` → `partially_confirmed` → `completed`)**:
   - Confirmação via `/api/foundation/activate` exige IDs existentes, versão/hash compatíveis e evidência observável;
   - **Zero IDs nunca conclui o ritual** (`EMPTY_CONFIRMATION`); confirmações parciais mantêm `partially_confirmed`, diferenciando `skillConfirmedInHost`, `subagentConfirmed` e `primaryAgentConfirmed`.

## 2. Dossiês Estruturados e Reconhecimento Incremental

- **Frontmatter YAML estruturado:** Dossiês gerados em `docs/magicarchive/dossiers/*.md` carregam `id`, `type: dossier`, `system`, `reviewedCommit`, `associatedFilesFingerprint`, `paths` e `dependsOn`, consumidos diretamente por `packages/project-kit/knowledge.mjs` (`index` e `stale`) junto aos catálogos compostos.
- **Reconhecimento Incremental (`reconnaissance.mjs`):** Quando o inventário atual ou anterior estiver marcado como parcial/truncado (`completeness.truncated`), substitui recomendações falsas de aposentadoria por `partial_inventory_notice`.

## 3. Coerência do Dashboard & Replay Histórico

- Persistência do layout procedural (`POST /api/world/layout`) protegida por Compare-And-Swap (`expectedRevision` → `409 Conflict`), validação de `projectId`/`rooms` e histórico versionado por cursor (`world_layout_history`, esquema SQLite v6);
- Consultas no Dashboard protegidas por `AbortController` + geração de requisição contra mistura de projetos ou snapshots atrasados em SSE/replay, bloqueando gravações de layout durante o modo replay.
