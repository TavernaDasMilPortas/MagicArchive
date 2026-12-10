# V6_CAPABILITIES — Matriz de Capacidades do Host e Auditoria de Jornada UX

**Atualizado em:** 2026-12-10 (M0.5 — probes não invasivos CLI + auditoria UX/erros)
**Regra normativa:** `unknown`, `not_tested` ou `documented_help_only` nunca é tratado como `verified` em runtime. `--help` documenta flags anunciadas pela CLI; invocação real permanece condicionada à prova autorizada em M7.2.

## 1. Capacidades observadas localmente (Probes não invasivos)

| Superfície / Ferramenta | Versão observada | Status | Detalhes observados / Limitações |
|---|---|---|---|
| Node.js | 24.14.0 | `verified` | Compatível (`>=22.13`) |
| Git | 2.46.0 | `verified` | `helpStatus: verified`, `operationsStatus: not_tested` |
| `agy.exe` CLI (`--version`, `--help`) | `1.5.27` | `documented_help_only` | Anuncia subcomandos `acp`, `agent`/`agents`, `conversations`, `mcp`, `models`, `plugin` (`list --json`, `validate --strict --json`, `install`, `enable`, `disable`, `import`), `usage` (`--json`, `--output-format`), e flags `--agent`, `--model`, `--effort` (`none\|low\|medium\|high\|xhigh\|max`), `--mode` (`accept-edits\|auto\|plan`), `--sandbox`, `--json-schema`, `--output-format` (`text\|json\|stream-json`). Nenhuma chamada de modelo/cota executada. |
| Unity CLI (`unity`) | `null` | `absent` | Ausente no PATH padrão neste ambiente |
| GitHub CLI (`gh`) | `null` | `absent` | Ausente no PATH padrão neste ambiente |

## 2. Matriz de Capacidades de Host Antigravity (App / IDE / CLI)

| Capability | App | IDE | CLI (`1.5.27`) | Evidência / Condição |
|---|---|---|---|---|
| Plugin / Skill discovery (`agy plugin list --json`) | `not_tested` | `not_tested` | `documented_help_only` | `plugin --help` anuncia `list [--json]` e `validate [--strict] [--json]`; discovery real pendente (M3/M7.2) |
| Custom Agent discovery (`agy agent` / `.agents/agents`) | `unknown` | `unknown` | `documented_help_only` | `agy --help` anuncia subcomando `agent`/`agents` e flag `--agent`; contrato de arquivo `.agents/agents` ainda não verificado |
| Programmatic Subagent / Custom Agent dispatch | `unknown` | `unknown` | `documented_help_only` | `-p/--print` + `--agent` + `--model` + `--effort` anunciados na CLI; sem prova de execução/retorno em App/IDE |
| Swarm / Teamwork / Boost / Dynamic Workflows | `unknown` | `unknown` | `unknown` | Sem flag dedicada anunciada em `agy.exe --help`; integrar em M3.3 somente com prova real |
| Hooks observabilidade e correlação de sessão | `not_tested` | `not_tested` | `not_tested` | Evidência dos pilotos mostrou lacunas de correlação (`observe.mjs`); endurecer em M3.1 |
| Consulta de cota / modelo (`agy usage --json`, `agy models`) | `unknown` | `unknown` | `documented_help_only` | `agy usage --help` confirma `--json`/`--output-format`; leitura real não executada para preservar política/cota |
| Cancelamento cooperativo de execução | `unknown` | `unknown` | `unknown` | Sem API de cancelamento de subagente confirmada; Core suporta cancelamento de operações próprias |
| Shared Authority / Multi-PC pairing | `unknown` | `unknown` | `unknown` | Offline export/import/rebind em M0.6 independente de sync multiwriter |

## 3. Auditoria de Jornada UX e Contrato de Erros (Base para M6.3)

### Inventário de Rotas / Drawers do Dashboard (`apps/dashboard/src/`)
- Shell atual (`App.tsx`, `ActionBar.tsx`): mapa visual pixel-art (`WorldViewport`) ocupa o centro da viewport; 11 drawers em `ActionBar`: `entities`, `foundation`, `inbox`, `missions`, `grimoires`, `global-guild`, `scriptorium`, `academy`, `guardians`, `chronicle`, `diagnostics` + `UpdateCenter`, `CommandSearch`, `Inspector`, `ReplayBar`.
- Painéis auxiliares existentes: `OperationsPanel`, `ObservatoryPanel`, `PilotEvidencePanel`, `SharedAuthorityPanel`, `LivingLibraryPanel`, `CreatorCodexPanel`, `PromotionPanel`, `ConsecrationPanels`, `ReviewWorkbench`.
- Pontos críticos identificados nos pilotos:
  1. Usuário precisava navegar por múltiplos drawers e ler instruções externas para saber o próximo passo (`Instalação -> Fundação -> Missão -> Homologação -> Arquivo / Academia / Importação`).
  2. Mapa visual ocupando a tela principal competia com ações operacionais (Mesa do Arquimago deve priorizar central de ação única em M6.3, mantendo Biblioteca pixel-art opcional em M6.5).
  3. Falhas de renderização por campos opcionais ausentes em schemas 39/40 (mitigado por `ErrorBoundary.tsx` e guards em V5.5.4; manter validação defensiva em todos os painéis).
  4. Modais/dialogs com `window.prompt` sem feedback rico de progresso ou prevenção uniforme de duplo clique.

### Contrato Canônico de Erro Acionável (V6)
Todo erro estruturado entre Core HTTP, MCP e Mesa do Arquimago deve convergir para:
- `code`: código estável (`INVALID_INPUT`, `REVISION_CONFLICT`, `POLICY_DENIED`, `SCOPE_DENIED`, `STALE_BASELINE`, `CAPABILITY_UNAVAILABLE`, `RECOVERY_REQUIRED`, `NOT_FOUND`).
- `cause` / `message`: descrição objetiva sem vazar segredos/tokens/caminhos privados.
- `currentState`: estado/revisão/versão atual quando aplicável.
- `safeAction` / `hint`: próxima ação segura executável pelo usuário ou agente (ex.: botão/ferramenta exata).
- `correlationId` / `requestId`: identificador rastreável para diagnóstico.

### Design da Central de Ação Única (M6.3)
- Card único de **Próximo Passo Recomendado** no topo da Mesa do Arquimago derivado exclusivamente do estado real do Core (`activation`, `foundation`, `missions.diagnostics.closureGates`, `academySummary`, `operations`).
- Botão único primário com proteção contra duplo clique (`idempotencyKey` reutilizada por tentativa), exibição clara de bloqueadores/gates humanos e detalhes técnicos sob demanda.

## 4. Estado de Instalação Local (Somente leitura — não modificado)
- Plugin persistente observado em `C:\Users\Rubens\.gemini\config\plugins\magicarchive\plugin.json`: versão `0.9.1`.
- `mcp_config.json` aponta para `${PLUGIN_ROOT}/packages/mcp-server/pilot-app-bridge.mjs`.
- Nenhuma modificação foi realizada na instalação persistente nem nos dados reais do usuário.


## Adendo — documentação oficial Antigravity consultada em 10/12/2026
https://antigravity.google/docs/mcp-apps/ documenta MCP Apps no Antigravity App v2.34.0+ mediante extensão io.modelcontextprotocol/ui, entrypoints global/aux_pane/file, fallback textual IDE/CLI; CLI ignora visibility app-only. Não confundir versão App com agy CLI 1.5.27. A ausência de extension no dispatchBridgeJsonRpc atualmente implica true, a corrigir em N1. O host documentado não foi testado nesta auditoria. Consentimento de operação pelo host necessita prova de interação humana autenticada, caso contrário usar diálogo gráfico local estreito; visibilidade não autoriza. Ver [arquitetura e matriz](V6_ANTIGRAVITY_FIRST_UX.md).


## Encerramento de implementação N1 — 10/12/2026
N1 concluído para avanço de implementação, **homologation_pending** por decisão expressa do criador (testes finais no N7). Relatório [V6_N1_IMPLEMENTATION_CLOSE.md](V6_N1_IMPLEMENTATION_CLOSE.md), inventário [V6_N1_AUTHORITY_INVENTORY.md](V6_N1_AUTHORITY_INVENTORY.md). SHA de código `0bcbb4d9a6a264dcca0e316a22f46744ad5688f8`; baseline `7085aad` CI Windows/Ubuntu/package verde, final CI 48618385396 ainda em execução na última consulta. Schema 42, política 3, broker e fluxo task.authorize, proteção de jobs, inventário e contratos implementados. CLOSE-01/02/03/05 ainda sujeitos a aceite N7, nenhum requisito dispensado. Próxima etapa de implementação N2; nenhum release ou instalação real.


## Encerramento de implementação N2 — 10/12/2026
A Casa do Arquimago implementada no SHA `b812a922f53ec19e30c3c495fb8ce72c59256485`, relatório [V6_N2_IMPLEMENTATION_CLOSE.md](V6_N2_IMPLEMENTATION_CLOSE.md). Estado **implementation_complete / homologation_pending**: avanço permitido conforme a decisão de reservar testes finais ao N7; CLOSE-18, M6.3/M3.4, UI01–14 e R-V6-10 não aceitos por declaração. CI 48624367245 passou as etapas de compilação React/TS e geração/smoke do bundle nos dois sistemas; suíte completa em andamento na consulta. Não há prova real do Antigravity App, fidelidade visual por screenshots ou jornada integral ainda. Corrigida a regressão sintática do registro HTTP de N1 em `acf56fc`. Próxima etapa: N3; nenhum release, merge main, instalação real, alteração de biblioteca ou projeto de usuário.
