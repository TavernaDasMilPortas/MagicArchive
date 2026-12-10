# V6_CAPABILITIES — Matriz de Capacidades do Host (Antigravity / Ambiente)

**Atualizado em:** 2026-12-10 (M0.2 — baseline inicial pré-probe M0.5)
**Regra normativa:** `unknown` ou `not_tested` nunca é tratado como `verified`. Documentação ou `--help` isolado não comprova execução real.

## Capacidades observadas pelo diagnóstico local (`node scripts/diagnose.mjs`)

| Superfície / Ferramenta | Versão observada | Status | Limitações / Observações |
|---|---|---|---|
| Node.js | 24.14.0 | `verified` | Compatível (`>=22.13`) |
| Git | 2.46.0 | `verified` | `helpStatus: verified`, `operationsStatus: not_tested` |
| `agy` CLI | 1.5.27 | `verified` (binário/help) | `advertised: ["plugin", "mcp", "--output-format"]`; sem probe de execução real nesta fatia |
| Unity CLI (`unity`) | `null` | `absent` | Ausente no PATH padrão neste ambiente |
| GitHub CLI (`gh`) | `null` | `absent` | Ausente no PATH padrão neste ambiente |

## Capacidades de Host Antigravity (pendentes de probe não invasivo em M0.5 / prova real em M7.2)

| Capability | App | IDE | CLI | Evidência / Fonte |
|---|---|---|---|---|
| Plugin / Skill discovery | `not_tested` | `not_tested` | `not_tested` | `diagnose.mjs` (materialized != discovered) |
| Custom Agent discovery (`.agents/agents`) | `unknown` | `unknown` | `unknown` | A auditar em M0.5 |
| Programmatic Subagent / Custom Agent dispatch | `unknown` | `unknown` | `unknown` | A auditar em M0.5 |
| Swarm / Teamwork / Boost / Dynamic Workflows | `unknown` | `unknown` | `unknown` | A auditar em M0.5 (sem inferência) |
| Hooks observabilidade e correlação de sessão | `not_tested` | `not_tested` | `not_tested` | Evidência dos pilotos mostra lacunas de correlação |
| Consulta de cota / modelo (`agy usage --json`) | `unknown` | `unknown` | `unknown` | Somente se suporte comprovado em M0.5 |
| Cancelamento cooperativo de execução | `unknown` | `unknown` | `unknown` | A auditar em M0.5 |
| Shared Authority / Multi-PC pairing | `unknown` | `unknown` | `unknown` | Somente offline export/rebind em M0.6 até prova |

## Estado de Instalação Local (Somente leitura — não modificado)
- Plugin persistente observado em `C:\Users\Rubens\.gemini\config\plugins\magicarchive\plugin.json`: versão `0.9.1`.
- `mcp_config.json` aponta para `${PLUGIN_ROOT}/packages/mcp-server/pilot-app-bridge.mjs`.
- Nenhuma modificação foi realizada na instalação persistente nem nos dados reais do usuário.
