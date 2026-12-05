# Status 0.6.0-rc.1 (Etapas 7–12)

Legenda oficial: `não iniciado` · `em implementação` · `implementado` · `validado em CI` · `validado em host real` · `bloqueado por capacidade externa` · `fora de escopo`.

- **T0 (Auditoria, Compatibilidade e Fila):** `validado em CI` (matriz explícita em `docs/compatibility.md`, fila com backoff/dead-letter/requeue/clock-skew e latência p95 <= 2s testados). Validação em host real pendente.
- **Etapa 7 (Catálogo, Academia, Delegação e Leases):** `validado em CI` (normalização, staging/hash, instalação transacional, rollback, seletor determinístico e leases cooperativos testados). Discovery nativo no Antigravity pendente de host real.
- **Etapa 8 (Conhecimento, Dossiês Vivos, Incidentes e Métricas):** `validado em CI` (watcher, índice incremental, seções/orçamento, dossiês com fingerprint, incidentes deduplicados e métricas mecânicas sem fabricação de tokens). Benchmark A/B real no Fragmentos preparado em `docs/benchmark-fragmentos.md`.
- **Etapa 9 (Guardiões e Integração Unity):** checkers Node `validado em CI`; pacote Editor UPM (`com.taverna.magicarchive.editor`) e bridge `implementado` / `validado em CI` para estados `not_executed` e fixtures sintéticas; execução real Unity Editor/UTF e multiplayer/desempenho reais permanecem pendentes de ambiente Unity no host do usuário.
- **Etapa 10 (Dashboard React/TS, Atlas e 8 Câmaras):** `validado em CI` (`tsc --noEmit`, `vite build` sem CDN, `verify-atlas.mjs`, testes de layout 1–100 e máquina de animação). QA visual interativo no navegador do usuário recomendado no piloto.
- **Etapa 11 (Correspondência, Ajuda, Conselho e Fallback):** `validado em CI` (bloqueio isolado, adiamento, ack único, rejeição de resposta velha, Conselho sem 3º trabalhador e botão copiar fallback). M7 MCP App e M8 retomada programática permanecem condicionais/pendentes de capacidade confirmada do host.
- **Etapa 12 (Migrações, Backup/Restore, Wizard, Updater e Release):** `validado em CI` (migrações v1->v3, backup/restore SHA-256, retenção, redação de export, empacotador portátil e smoke test Windows). Teste GUI do `install-wizard.ps1` e piloto real Fragmentos (`M`) preparados para execução no computador do usuário.
- **M9 (Outros executores):** `fora de escopo`.
