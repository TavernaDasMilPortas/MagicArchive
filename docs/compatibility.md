# MagicArchive — Matriz de Compatibilidade e Capacidades (T0)

**Atualizado em:** 2026-12-04  
**Regra de ouro:** Apenas capacidades efetivamente testadas em instância real recebem status `Testado`. Capacidades documentadas mas ainda não executadas contra o host instalado no computador do usuário permanecem como `Documentado (pendente em host real)`. Desconhecido nunca é tratado como suportado.

| Capacidade / Superfície | Documentado | Testado | Indisponível | Desconhecido | Estado Atual e Evidência |
|---|---|---|---|---|---|
| Antigravity App / IDE / CLI (`agy`) | Sim | Não | Não | Versão local exata do usuário | CLI `agy` não está presente no ambiente de build/CI; validação real preparada em `scripts/install.ps1` e `docs/pilot-fragmentos.md`. |
| Manifesto de Plugin (`plugins/antigravity/plugin.json`) | Sim | Parcial (schema local) | Não | Descoberta efetiva no host | Formato baseado na doc oficial (`https://antigravity.google/docs/build-plugins`). Validação via `agy plugin validate --strict` pendente no PC do usuário. |
| Hooks (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) | Sim | Sim (fixtures CI) | Não | Payload real do host | `observe.mjs` testado com fixtures sintéticas em `tests/hooks.test.mjs`; captura redigida em host real pendente. |
| `conversationId` e `workspacePaths` nos hooks | Sim | Sim (fixtures CI) | Não | Comportamento em multi-janela | Roteamento estrito por workspace canônico testado em CI; correlação real pendente. |
| Correlação nativa de subagentes (`parentRunId`) | Não | Não | Sim (não assumido) | Se host expõe `parentRunId` no hook | MagicArchive **nunca** inventa `parentRunId` ou correlaciona magos por proximidade temporal. Eventos sem vínculo ficam `unattributed`. |
| MCP stdio (`packages/mcp-server/index.mjs`) | Sim | Sim (local + CI) | Não | Descoberta pelo Antigravity | Protocolo JSON-RPC (`2024-11-05`..`2025-11-25`) testado em `tests/service.test.mjs`; descoberta real no host pendente. |
| Discovery dinâmico de definições instaladas | Não | Não | Não | Se host expõe API de reload/list | Academia marca candidatas instaladas como `installed` e exige `candidate.activated` com `hostDefinitionId` confirmado à parte. |
| MCP Apps (`M7`) — UI embutida no chat | Parcial | Não | Sem confirmação no host | Negociação real e CSP do host | Fallback obrigatório via navegador local + texto para colar implementado e ativo; recurso compacto `magicarchive://ui/compact` exposto para inspeção. |
| Elicitation e retomada programática (`M8`) | Não | Não | Sim (sem confirmação) | API oficial de retomada | Polling explícito em checkpoints (`list_answers` + `acknowledge_answer`) + botão copiar mensagem são o fluxo oficial garantido. |
| Permissões do host e sandbox | Sim | Sim (limites de API) | Não | Prompts nativos do Antigravity | MagicArchive nunca contorna confirmações do host; aprovações no painel aplicam-se apenas ao serviço local. |
| Unity Editor / Batchmode / UTF | Sim | Parcial (bridge/fixtures) | Unity ausente no CI | Versão exata no projeto piloto | Checkers estáticos em Node rodam offline; checkers de Editor retornam `not_executed` quando Unity está ausente ou bloqueado. |
| Contadores nativos de tokens/custo | Não | Não | Sim (não fornecidos) | Exportação futura do host | Métricas marcam tokens como `indisponível` quando não fornecidos voluntariamente. |

## Referências consultadas

- `https://antigravity.google/docs/build-plugins`
- `https://antigravity.google/docs/hooks`
- `https://antigravity.google/docs/mcp`
