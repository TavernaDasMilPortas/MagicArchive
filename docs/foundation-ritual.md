# Ritual de Fundação da Biblioteca (Bootstrap Inteligente)

O **Ritual de Fundação da Biblioteca** inicializa o MagicArchive em projetos novos ou pré-existentes sem enviar todo o código-fonte ao contexto do Arquimago e sem tocar em código de aplicação/gameplay.

## 1. Fluxo em 6 Etapas

1. **Descoberta (`discovery`)**: Inventário determinístico local (`packages/project-kit/foundation/discovery.mjs`) respeitando `.gitignore`, exclusão de segredos (`.env*`, chaves, tokens), caches/binários (`Library/`, `node_modules/`, `dist/`) e orçamentos de leitura (`maxFiles`, `maxBytesPerFile`, `maxTotalReadBytes`). Registra custos observáveis (`filesScanned`, `filesRead`, `contextBytesRead`, `durationMs`) com `tokenCountStatus: "unavailable_not_fabricated"`.
2. **Análise (`analysis`)**: Consultável por fatias (`getDiscoveryStage(report, stage)`) — `overview`, `systems`, `docs`, `agents`, `dependencies`, `git`, `risks`.
3. **Constituição (`composition`)**: Proposta adaptativa de Guilda (`packages/project-kit/foundation/guild-composer.mjs`) separando papéis universais (`Arquimago`, `Relatora`, `Cronista`, `Cartógrafa`, `Guardião`) de especialistas justificados pelos sistemas reais.
   - Se `docs/colmeia/catalogo.json` existir (ex.: Fragmentos), a Colmeia é preservada integralmente e **nenhum segundo coordenador** (`guild.archmage`) é proposto.
   - Definições pré-existentes em `.agents/skills` e `.agents/rules` são importadas sem duplicação.
4. **Aprovação (`approval`)**: Aprovação explícita do usuário local (via painel `Fundação` no Grimório Vivo, CLI `scripts/foundation-cli.mjs`, ou workflow `/magicarchive-bootstrap`), podendo selecionar especialistas, dossiês e decretos específicos.
5. **Materialização (`materialization`)**: Escrita transacional restrita a `docs/magicarchive/` e `.agents/` via `packages/project-kit/foundation/ritual.mjs`, utilizando o fluxo de `prepareCandidate` / `installCandidate` da Academia existente. Em falha parcial, realiza rollback completo dos arquivos e operações da Academia (`stage: "rolled_back"`).
6. **Ativação (`activation` → `completed`)**: Separa explicitamente definições registradas localmente (`registered_not_confirmed_in_host`) daquelas confirmadas no Antigravity (`confirmed_in_host`).

## 2. Grimórios, Mapa Arquitetônico e Biblioteca Procedural

- **Mapa Arquitetônico:** Persistido em `docs/magicarchive/architecture-map.json` (nós de sistema e arestas por `.asmdef` ou imports reais), vinculando a revisão Git inspecionada (`reviewedCommit`) e visualizável no drawer `Fundação` do dashboard.
- **Dossiês Iniciais:** Gerados em `docs/magicarchive/dossiers/<sistema>.md` separando explicitamente **Fatos Observados**, **Intenções Documentadas** e **Hipóteses e Lacunas de Conhecimento**.
- **Escala Procedural Proporcional:** `apps/dashboard/src/world/generator.ts` dimensiona a Biblioteca inicial de forma compacta (`3–4` alas para projetos pequenos/vazios) e expande progressivamente para projetos multi-sistema, preservando seed, topologia e coordenadas de salas existentes ao crescer.

## 3. Ritual de Reconhecimento Incremental

`evaluateReconnaissance` (`packages/project-kit/foundation/reconnaissance.mjs`) compara o estado atual do repositório com a sessão de fundação anterior para sugerir:
- `create_specialist` / `update_specialist` / `retire_definition` / `consolidate_specialists`
- `create_or_update_guardian`
- `expand_library`
- `review_dossier_or_decree`

Sempre com decisão sob demanda do usuário, sem execução autônoma de modelos pagos.

## 4. Interfaces de Acesso

- **Workflow & Skill Antigravity:** `plugins/antigravity/workflows/magicarchive-bootstrap.md` e `plugins/antigravity/skills/magicarchive-bootstrap/SKILL.md` (`/magicarchive-bootstrap`).
- **Servidor HTTP:** `GET/POST /api/foundation/{status,discover,propose,approve,materialize,activate,architecture-map,reconnaissance}`.
- **MCP:** `discover_project`, `propose_foundation`, `get_foundation_status`, `get_architecture_map`, `run_reconnaissance`.
- **CLI & Assistente Windows:** `node scripts/foundation-cli.mjs` e botões integrados ao `scripts/install-wizard.ps1`.
