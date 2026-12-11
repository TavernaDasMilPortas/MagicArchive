# N7.A.09 — Jornadas integradas (checkpoint)

11/12/2026. A.01–08 encerrados para avanço técnico. Objetivo: J01–19, preservar testes reais de host e aceite para fase B, não avançar A.10 até concluir A.09.

## Evidências observadas
CI [48841283265](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48841283265), SHA 4663f64fd3b29a0d996e82fa3449a983fa53e799, Ubuntu job 150181638032: 480 testes, 478 PASS/0 FAIL/2 SKIP, Chromium Core/MCP real aprovado. Windows e package pendentes na consulta. Os nomes abaixo foram extraídos de logs aprovados quando presentes; não equivalem à homologação integral da jornada.

| Jornada | Aceite do plano | Teste observado | Limite/continuidade |
|---|---|---|---|
| J01 — Instalar/ativar | instalação descartável, plugin enabled, consent ativo, project bind, UI abre sem browser | MCP portal bridge supports menu launch ({}), onboarding check, non-leaking consent request, and auto-transition after local consent | Consentimento e ativação do fixture; Setup real B |
| J02 — Iniciar/acomp. Fundação | job durável com estados, restart/status e progresso real | M1: generalized durable jobs support fast-fail, idempotency, dry-run binding, commit lock and crash recovery | Fila, idempotência e recovery; Fundação real B |
| J03 — Revisar/autorizar propostas | preview exato, CAS hash, negar agente e stale, receipt | full preview pages reproduce exact planned hash, refuse stale preview and arbitrary paths | CAS e preview exato; decisão humana real B |
| J04 — Materializar/verificar entidades | bytes/manifest, catálogo e descoberta separadas, rollback | approved exact preview materializes the inspected bytes in a disposable workspace | Bytes descartáveis e projeção; descoberta real B |
| J05 — Consultar Guilda/Biblioteca | ficha completa, busca, fonte/versão, projeto isolado | N7.A.03: retired or foreign catalog entries cannot route; ownership collisions remain project-local | Catálogo isolado, A.07 scope, A.08 UI |
| J06 — Criar/planejar missões | plano durável prévio e scope, estratégia persistida | M9: full synthetic pilot mission over live MCP stdio + Core HTTP succeeds end-to-end using public contracts | MCP stdio, plano prévio e estratégia persistida |
| J07 — Acompanhar execuções | run/tarefa correlacionados, receipt e fallback honesto | M3.2 / M01-M02: dispatch separates native/mock programmatic invocation from cooperative handoff, enforces skill_only guard, permission revocation, cancel and host version compatibility | Separação mock/native/cooperative; recibo de cópia novo aguardando CI |
| J08 — Responder Conselho | opinião/decisão tipadas, autoridade humana e evidência | M4: Council tracks single-agent vs distinct-agent provenance, preserves divergences after resolution, and resumes blocking mission questions across sessions | Reinício Core três vezes; respostas e provenance |
| J09 — Resolver bloqueios | replan/revoke não contornam, dependentes aguardam, independentes elegíveis | N4 DAG: independent branches reserve separately, successor requires canonical acceptance, blockers remain local | Bloqueios por dependência; sessão transferida e CAS |
| J10 — Homologar tarefas | critérios atuais, baseline, recibos e negativa técnica falha | M0.4: closure gates separate run finished, implemented, validated, archived and block stale/agent/technical bypass | Evidência técnica, revisão e baseline; prova humana B |
| J11 — Validar e arquivar | validação e arquivo distintos, história e CAS | N4 real SQLite/Git Expedition: dependency lineage, replan carry, broker, integration, validation, publication and archive | Validação e arquivo separados; próxima missão no M9 |
| J12 — Criar/evoluir especialistas | sem duplicação, versão, ownership, materialização e descoberta | N3: exact projection requires a local decision; candidate is not host discovery; rollback preserves edits | Projeção e rollback; descoberta real B |
| J13 — Avaliar/ativar aprendizado | v1 ativa até v2 comprovada, rollback | M6.1 / B01-B12 / R-V6-02: Academy v1->v2 graduation blocks regressions & self-review, preserves genealogy, requires human approval and supports clean rollback | Graduação e rollback; host real B |
| J14 — Consultar Guardiões/evidência | recibos e cobertura, distinção revisão independente/humana | N4 scoped Guardian cache invalidates exact asset input changes | Guardião e cache; Unity real B |
| J15 — Acompanhar Observatório | correlação real ou indisponível, consent, sem tokens inferidos | N7.A.08 UI05: opted-in but unobserved optional telemetry remains unavailable | Sem amostra != zero; consentimento e fonte |
| J16 — Preferências operacionais | persistência por projeto, perfis independentes, gates preservados | M6.3 / UI01-UI14 / R-V6-10: formats V6 telemetry states & error remediations in PT-BR and prevents placebo buttons | Preferências e recuperação; testes adicionais de configuração |
| J17 — Atualizar/reparar | preview/backup/compatibilidade, atualização/reparo GUI, recuperação | portable update restarts a real service and preserves project knowledge; failed next boot rolls back | Update/rollback; aprofundar A.10 e Setup B |
| J18 — Missão completa sem dashboard | instalar→fundação→missão→evidências→homologar→arquivo→nova missão, sem browser/PowerShell | M9: full synthetic pilot mission over live MCP stdio + Core HTTP succeeds end-to-end using public contracts | Core+MCP real sem navegador; instalação e Fundação em provas separadas, não aceite J18 host |
| J19 — Transferência offline | Complemento obrigatório J19 (transferência offline, não substitui J01–18): C/D hoje Transfer-MagicArchive-Library.cmd e scripts/library-transfer-portal.mjs abrem loopback web; engine offline existente. Alvo L N6: janela gráfica offline, Core e demo parados, export/preview/import/recover com confirmação hash, paths e UUID, origem intacta, reconciliação de clone/segredos/credenciais, destino ocupado, journal e recuperação. Verificação em dois PCs N7; não utilizar biblioteca real. | CLOSE-21: offline transfer portal uses exact preview, root bindings and authenticated loopback POST | Transporte/preview e autorização; A.10 e dois PCs B |

## Alterações A.09
- 36daea4: teste M4 reinicia processo Core antes e depois de resposta humana e depois de ACK; prontidão autenticada, persistência do plano, bloqueios, histórico, idempotência e negativa de autoridade.
- d11a851: corrige expectativa inicial incorreta de exclusividade por missão. Sessões primárias são por sessão; prova agora rejeita sessão não vinculada e sessão explicitamente transferida. CI 48841012138 falhou no teste anterior (missing expected rejection); revisão 4663f64 passou.
- 4663f64: teste M9 via MCP stdio e Core HTTP registra estratégia sem autorização, verifica replay idempotente e histórico de arquivo, cria missão subsequente independente e preserva aprendizagem.
- 03aba28: teste M9 verifica HTTP handoff preparado/copiado, negativa agente/falso dispatch, retry idempotente, recusa de revisão antiga e missão arquivada. Aguardando CI da revisão exata. Nenhuma mudança de domínio presumida.

## Gates pendentes
CI final Windows/Ubuntu/package. Consolidar cobertura comportamental de mutações, recuperação e projeções nativas. J01/J17/J19 têm gates transversais A.10/11; J18 real sem navegador exige fase B, não é demonstrado pelo fixture de missão. Flake CDP Windows A.12 permanece explícito. Nenhum requisito de host dispensado, nenhuma instalação/release/alteração de Fragmentos.


## Gate A.09 encerrado — 11/12/2026

SHA `ad6913765c7839c158f7011450b4f1863a23b091`, [CI 48844706790](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48844706790): Windows/Ubuntu success, package success, release skipped. Revisões 4663f64/03aba28/295d32d falharam no Windows por lock órfão após kill do processo de teste, não por perda de estado. A correção usa inspectOrphanLock + archiveOrphanLock com PID morto comprovado, hash e confirmação, testa negativas sem confirmação/hash divergente e conserva bytes originais. Jornadas M4 e M9 ampliadas e aprovadas. A.09 encerra a integração automatizada e índice das 19 jornadas; J01/J17/J19 manutenção/empacotamento A.10–11, estabilidade A.12, desempenho A.13, ledger final A.14 e RC A.15 continuam obrigatórios. J18 real sem navegador, dois PCs e aceite humano permanecem B. Sem prova de host inventada; sem instalação/release. A.10 liberado.
