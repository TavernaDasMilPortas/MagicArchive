# Relatório de Regressões, Entrega e Limitações — MagicArchive RC6

Data de consolidação: `2026-12-13`  
Branch: `feat/rc6-operational-consolidation`

---

## 1. Identificação do Build e Pacotes RC6 Gerados

- **Build Identity (`readBuildIdentity`):**
  - `edition`: `"RC6"`
  - `channel`: `"rc6"`
  - `series`: `"v6-rc6"`
  - `version`: `"0.9.1"`
  - `storage`: esquema SQLite `v45`
- **Publicação automática v1.0.0:** explicitamente bloqueada (`publication.state: "blocked"`, aguardando homologação humana RC6.12).
- **Pacotes gerados via `node scripts/release/build-release.mjs --out dist-release/rc6` (`538` arquivos no stage, após correção de validação estrita do `plugin.json`):**
  - `dist-release/rc6/magicarchive-0.9.1-win-portable.zip`  
    SHA-256: `8052fafdf377c62bc88d36e0dc3db4a8d4eaa33fd5080a5114f99dfa161c3050`
  - `dist-release/rc6/MagicArchive-Setup.exe` (compilado + smoke headless aprovado + `agy plugin validate --strict` aprovado com 0 avisos)  
    SHA-256: `c3aa25fd5771ec661abc7e076a3714437ad31757cd828d9c58fbdf87639676f8`

---

## 2. Verificações Automatizadas Executadas Localmente (Windows, Node v24.14.0)

| Verificação | Escopo | Resultado Observado |
| --- | --- | --- |
| Validação sintática PowerShell (`Parser::ParseFile`) | Todos `.ps1` em `scripts/` e `tests/` | Exit `0` |
| TypeScript check (`apps/dashboard`) | `tsc --noEmit` (`aux-pane-app.ts`, `inline-card-app.ts`, dashboard) | Exit `0` |
| Build Dashboard (`vite build`) | `apps/dashboard/dist/` (`105` módulos) | Exit `0` |
| Build MCP Apps RC6 (`scripts/build-rc6-mcp-apps.mjs`) | `rc6-aux-pane.html` (`529.431` bytes) e `rc6-inline-card.html` (`519.738` bytes) | Exit `0` |
| Build Native Portal (`scripts/build-native-portal.mjs`) | `packages/mcp-server/native-portal.html` (`1.136.600` bytes) | Exit `0` |
| Suíte RC6 + Regressões V6 (`node --test tests/rc6-*.test.mjs tests/v6-n1-*.test.mjs tests/v6-n2-*.test.mjs tests/v6-close-02-schema.test.mjs tests/migrations-backup-release.test.mjs tests/rc2-hardening.test.mjs tests/companion-install.test.mjs tests/rc5-connectivity.test.mjs tests/v6-n7-a14-traceability.test.mjs`) | Suítes RC6.0–RC6.11 + regressões V6 críticas | **70/70 testes aprovados (`0` falhas, `0` pulados)** |
| Benchmark Gate (`node scripts/benchmark-v6-gate.mjs`) | Fixture >12 MiB (`13.107.970` bytes), cache preview, `/api/health/fast`, roteamento Unity | **`gates.passed: true` (`9/9` checks aprovados; `healthFast p95: 58.75ms`)** |
| Suíte completa local via `node scripts/ci-run-tests.mjs` | Execução local integral em Windows | **Observação transparente:** progrediu por >860 testes aprovados e ficou bloqueada/lenta no arquivo legado `tests/v6-n4-expedition-e2e.test.mjs` (intocado nesta branch, verificado por `git diff --stat` vazio contra `ff2fd61`). Suíte Windows/Ubuntu completa delegada à CI oficial no GitHub Actions. |

---

## 3. Lista Transparente de Limitações Reais do Host Antigravity

Documentadas conforme evidência empírica da PoC (`hub-2.36.0` / `antigravity-client v1.0.0`):

1. **MCP Elicitation indisponível na prática:** apesar de anunciado pelo host, retornou `action: "cancel"` sem apresentar formulário. Nenhuma funcionalidade obrigatória da RC6 depende de MCP Elicitation.
2. **Persistência de iframe efêmera e ausência de `ui/resource-teardown`:** o estado de `aux_pane` e Inline Chat não depende de `localStorage` ou cookies do iframe; toda solicitação e decisão persiste imediatamente no Core SQLite (`native_interactions`) e reidrata a partir dele.
3. **Colapso de Inline Chat fora da última chamada do turno (`NIC-01`):** `present_inline_decision` exige encerramento imediato do turno (`nic01.mustBeLastToolCall: true`) para manter o cartão renderizado.
4. **Superfície `global` experimental:** anunciada pelo host, porém não comprovada sem reinício completo; a RC6 adota `aux_pane` como painel principal e trata `global` como opcional/fallback automático para `aux_pane`.
5. **Descoberta e paralelismo efetivo de subagentes no host:** não são presumidos apenas por handshake ou configuração (`nativeParallelWorkers: 4`); `agent-reconciler.mjs` e `adaptive-executor.mjs` reportam honestamente `hostDiscovered` / `verifiedParallel` como indisponível ou degradado (`effectiveWorkers = 1`) quando a capacidade real não for comprovada no ambiente de execução, cabendo validação final do ambiente real do Criador na **RC6.12**.
