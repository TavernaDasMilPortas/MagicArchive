# Changelog

## 0.6.0-rc.1 (2026-12-04) — Etapas 7 a 12 (Pacotes A–L)
- **T0 (Pacote A):** matriz de compatibilidade (`docs/compatibility.md`), documentação de arquitetura (`docs/architecture.md`), fila durável com backoff exponencial, dead-letter `.failed.meta.json`, requeue idempotente, limite de disco e sanitização de clock skew.
- **Etapa 7 (Pacotes B–C):** normalização de catálogo com precedência e detecção de conflitos; gerador determinístico de templates (8 papéis); staging com hash, diff, instalação transacional e rollback; seletor determinístico de especialistas e leases cooperativos em SQLite (`max 2 trabalhadores`, `1 camada`, `<=2 correções`, exclusão de escrita em assets compostos Unity).
- **Etapa 8 (Pacotes D, G):** watcher com debounce e reconciliação, índice incremental SQLite + FTS5 opcional com fallback, leitura por seção/orçamento, `getSystemContext`, dossiês vivos com fingerprint e propagação de dependências, incidentes com ocorrências deduplicadas, métricas mecânicas opt-in e kit de benchmark A/B para o Fragmentos.
- **Etapa 9 (Pacotes E–F):** registro formal de verificadores allowlisted, runners determinísticos Node (`knowledge-integrity`, `unity-duplicate-guid`, `unity-contract-json`, `unity-asmdef-dependencies`, sinais de serialização/ciclo de vida, `regression-incidents`), vinculação autenticada de checkpoint no servidor e pacote Editor UPM isolado (`integrations/unity/com.taverna.magicarchive.editor`) + bridge com `not_executed` honesto.
- **Etapa 10 (Pacotes H–I):** manifesto verificável de pixel assets (`verify-atlas.mjs`), guia de arte, dashboard migrado para React + TypeScript + Vite (sem CDN), layout modular de 8 câmaras escalável e máquina de estados visuais.
- **Etapa 11 (Pacotes J–K):** ciclo avançado de correspondência (`deferred`, `closed`), pedidos de ajuda e conselho (`help.*`) sem criação automática de agentes, bloqueio isolado por tarefa, botão copiar fallback e recurso compacto `magicarchive://ui/compact`.
- **Etapa 12 (Pacote L):** migrações SQLite transacionais (v1->v2->v3), backup com `manifest.json` SHA-256, restore com staging/preview/`--confirm`, retenção com exportação prévia, redação de segredos em `/api/export`, assistente gráfico Windows (`install-wizard.ps1`), endurecimento de ACL, atualizador com rollback e empacotador portátil.

## 0.2.0
- Base inicial de seis frentes: serviço local SQLite/SSE, MCP stdio, plugin nativo, importação Colmeia, interface Canvas/JS piloto, bootstrap Windows e revisão lateral de dossiês.
