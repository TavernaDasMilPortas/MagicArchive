# Acceptance Checklist · 0.6.0-rc.1

Legenda: `[x]` implementado e validado em código/CI; `[ ]` pendente de execução em host real (Antigravity / Unity / Fragmentos no PC do usuário).

## Base v0.2.0 preservada
- [x] Core event contract, isolated SQLite projects, dedupe and deterministic replay
- [x] Stdio MCP and authenticated SSE/HTTP; local end-to-end test
- [x] Project catalogue import without duplicate coordinator; scoped credentials
- [x] Weighted leaf progress, user confirmation and agent-reported distinction
- [x] Native plugin manifest and documented hook fixtures; preserve host permissions

## Etapas 7 a 12 (Pacotes A–L)
- [x] T0: Matriz de compatibilidade (`docs/compatibility.md`), arquitetura (`docs/architecture.md`), fila resiliente (backoff, dead-letter, requeue, limites, clock skew) e medição p95 <= 2s
- [x] Etapa 7.1–7.2: Catálogo normalizado com precedência/conflitos, templates (8 papéis), staging com hash, instalação transacional, rollback e decretos imutáveis
- [x] Etapa 7.3: Seletor determinístico de especialistas e leases cooperativos SQLite (máx. 2 trabalhadores, 1 camada, <=2 correções, exclusão de escrita e assets compostos Unity)
- [x] Etapa 8.1–8.3: Watcher com debounce/reconciliação, índice incremental (+ FTS5 opcional), seções/orçamento, dossiês vivos com fingerprint/dependências e incidentes deduplicados
- [x] Etapa 8.4: Métricas mecânicas opt-in (sem inventar tokens) e protocolo A/B de benchmark (`docs/benchmark-fragmentos.md`)
- [x] Etapa 9.1–9.2: Registro allowlisted de Guardiões, checkers Node determinísticos, binding autenticado de checkpoints no servidor
- [x] Etapa 9.3: Pacote Editor Unity isolado (`integrations/unity/com.taverna.magicarchive.editor`), fixtures e bridge com `not_executed` honesto
- [x] Etapa 10: Manifesto/verificador de atlas CC0, migração React/TypeScript/Vite sem CDN, 8 câmaras modulares (1–100 agentes sem sobreposição), máquina de animação e painéis completos
- [x] Etapa 11: Correspondência estendida (`deferred`/`closed`), pedidos de ajuda e Conselho sem criar agentes, isolamento de bloqueio por tarefa, fallback copiar mensagem e recurso compacto
- [x] Etapa 12: Migrações transacionais v1->v3, backup/restore com SHA-256, retenção segura, redação de export, assistente GUI Windows, ACLs, atualizador com rollback, empacotador portátil, manuais e CI

## Pendências obrigatórias em ambiente real (Pacote M / Piloto)
- [ ] Validação nativa no Antigravity instalado (`agy plugin validate --strict`, discovery real de plugin, skills e MCP stdio)
- [ ] Captura e confirmação do payload real de hooks (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) e correlação de sessão no host
- [ ] Execução Unity Editor / UTF real em projeto piloto (para certificar checkers dependentes de Unity)
- [ ] Negociação e teste real de M7 (MCP App) / M8 (elicitation/retomada), caso suportados pela versão instalada do Antigravity
- [ ] Piloto completo de ponta a ponta no `fragmentos-tcc` sem alterar gameplay + registro A/B de benchmark (`docs/pilot-fragmentos.md`)
