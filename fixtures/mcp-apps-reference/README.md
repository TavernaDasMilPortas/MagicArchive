# MagicArchive RC6 — Pacote de Referência Sanitizado MCP Apps (Antigravity)

Referência experimental sanitizada e reproduzível contendo o código-fonte, evidências, matriz de capacidades e contratos de comportamento observados na prova de conceito oficial de **MCP Apps** no Antigravity (`ANTIGRAVITY_LS_VERSION = hub-2.36.0`, `antigravity-client v1.0.0`, Windows, Node.js `v24.14.0`, npm `11.9.0`).

> **Nota de sanitização:** Artefatos gerados (`dist/*.html`), `node_modules/`, estado de execução (`.data/state.json`), caminhos pessoais e credenciais foram removidos. Os bundles HTML single-file são gerados de forma reproduzível via `npm run build`.

## Dependências Verificadas (`plugin/package-lock.json`)

- `@modelcontextprotocol/sdk`: `1.32.2`
- `@modelcontextprotocol/ext-apps`: `2.0.4`
- `zod`: `4.6.7`
- `esbuild`: `0.25.12`

## Conteúdo do Pacote

- `plugin/` — Plugin experimental completo e isolado (`mcp-app-poc`):
  - `plugin.json`, `mcp_config.json`, `package.json`, `package-lock.json`
  - `server.mjs` — Servidor MCP com recursos `ui://`, Inline Chat, `aux_pane`, `global`, persistência imediata, idempotência e teste de Elicitation
  - `build-html.mjs` — Empacotador single-file com `esbuild`
  - `src/app.ts`, `src/desk.ts`, `src/library.ts` — Clientes usando `@modelcontextprotocol/ext-apps`
- `docs/`:
  - `RELATORIO-TECNICO.md` — Relatório técnico completo e recomendações para o MagicArchive RC6
  - `GUIA-REPRODUCAO.md` — Passo a passo para instalar, compilar, recarregar e testar o plugin
  - `MATRIZ-CAPACIDADES.md` — Capacidades anunciadas pelo host vs. capacidades efetivamente comprovadas
  - `EVIDENCIAS-INTERACOES.md` — Payloads reais, timestamps e resultados observados
  - `CONTRATOS-HOST.md` — Contratos de comportamento do host Antigravity que o RC6 deve respeitar

## Início Rápido

1. Copie a pasta `plugin/` para `~/.gemini/config/plugins/mcp-app-poc/`.
2. Execute `npm install` (ou `npm.cmd install` no Windows) e `npm run build` dentro dela.
3. Siga o roteiro completo em `docs/GUIA-REPRODUCAO.md`.
