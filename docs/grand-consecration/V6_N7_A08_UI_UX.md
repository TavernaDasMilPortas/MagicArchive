# N7.A.08 — Interface e experiência do usuário: checkpoint técnico

Data: 11/12/2026. Branch `magicarchive-post-pilot-v6`. A.07 encerrado na CI 48825351197 (Windows/Ubuntu/package success). Código de referência desta rodada: `0f7fce3d8027668276ada9fa90eeea537bdd7488`. A.09–12 não iniciados. Interface nativa Antigravity prioritária; dashboard local como contingência; aprovação/efeitos protegidos não se tornam disponíveis ao iframe por conveniência de UX. Testes humanos após fase A.

## Correções publicadas

- `dc342df`: seletor de projetos com epoch próprio e lock síncrono, invalida respostas obsoletas ao fechar, resetar ou trocar transporte/projeto; limpa lista, erro, indicador ocupado, paginação e tema ao mudar contexto. Ctrl/Cmd+K não empilha modal de busca sobre outro diálogo. Biblioteca invalida catálogo/trechos/pacote e filtros antigos; serializa consulta inicial com ações manuais e libera lock apenas para epoch vigente. Atlas desabilita seleção de sala durante consulta; seletor de seção não muda durante leitura; novo Tear e leitura limpam recibo anterior; remove texto obsoleto sobre integração futura da Crônica.
- `0f7fce3`: Extras descarta projeção de seção divergente e invalida estado ao mudar seção; impede troca durante efeito pendente. Crônica, Diagnóstico e Configurações serializam leitura inicial, só liberam lock/atualizam resumo quando a requisição ainda é vigente. Abas da Crônica bloqueadas enquanto busca em curso.
- Chromium sandboxado: regressão real de Escape e retorno do foco ao botão Buscar; atraso de transporte durante seleção Atlas comprova controles de categoria/sala bloqueados e exatamente uma consulta real ao Core via MCP. Simulação de transporte não equivale a host Antigravity homologado.

## Revisão por família UI01–14

| Família | Implementação examinada | Prova e fronteira |
|---|---|---|
| UI01/02/12 | ArcaneShell, ExpeditionPanel, DomainDecision, portalApp, Mesa e Inbox | Core é canônico; E2E existente navega missão, inspeciona tarefas e consulta recibo de autorização local separada. Jornadas completas, mutações/restart e entrega ao host: A.09 e B. |
| UI03/04 | LearningWorkbench, Academia/Forja, FoundationWorkbench | Separação de consulta, promoção e execução; A.06 prova domínio; E2E atual abre e atualiza registros. Não confundir recomendação, preparação e efeito. |
| UI05 | ObservatoryWorkbench | Projeção de métricas, cobertura, proveniência, valores ausentes; preservar quota excluída apenas na emenda e distinguir unidades locais. Medições/performance A.13. |
| UI06/14 | DiagnosticsWorkbench, MaintenanceWorkbench, SettingsWorkbench | Recovery, consentimentos, intenção local, diagnóstico e janela local; nova serialização. Transferência/update/recovery de instalação A.10, prova de host B. |
| UI07/10 | ExtrasWorkbench, janela avançada local | Códice, pesquisa, orçamento, origem, consentimentos; correção de isolamento da seção. Não substituir autoridade local por botões de efeito falso. |
| UI08/09/11/13 | LibraryWorkbench, LibraryAtlas, ChronicleWorkbench, ArcaneShell, genealogia e ficha do mago | Catálogo, versão, proveniência, busca, Tear e atlas; nova proteção de consultas e teclado. Validar E2E e troca de contexto; movimento ambiental não prova execução. |

## Rastreabilidade normativa

| ID | Requisito | Evidências de teste indexadas |
|---|---|---|
| UI01 | MissionPanel com árvore, baseline, tarefas, estados e ações | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI02 | InboxPanel com alternativas, recomendação, notas e validade | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI03 | Academia com casos/trials/comparação/graduação | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI04 | ForgeToolsPanel separado da Forja visual | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI05 | Observatório com amostra, origem, quota e orçamento | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI06 | Santuário com checkpoint/diff/recovery/quarentena | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI07 | Scriptorium com fila/fontes/experimento | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI08 | Grande Biblioteca com escopo/projetos/competências | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI09 | Catacumbas com versões e genealogia | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI10 | Códice editável com escopo/tipo/estado | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI11 | MageInspector mostra versões/competências/evidências | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI12 | Preparar missão/enviar ao host ou copiar prompt | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI13 | Mapa contínuo e salas operacionais com navegação DOM equivalente | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| UI14 | Diagnostics/UpdateCenter Core/Companion/UPM | `tests/v6-m0-5-capabilities.test.mjs`, `tests/v6-m3-4-native-handshake.test.mjs`, `tests/v6-m6-3-dashboard-ux.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |

As referências são índice, não aceite por requisito. Revisão dirigida dos workbenches e cobertura de integração já existente; ainda falta consolidar cobertura comportamental de todos os ambientes e de falhas/cancelamento. Não afirmar auditoria de UX integral ou aprovação de host por inspeção estática.

## Gates

CI [48830402957](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48830402957) e [48830660405](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48830660405) em execução na consulta. Revisão documental A.07 48828270764 teve HTTP 403 de repositório apt Microsoft antes de executar Chromium, não regressão de aplicação; tratar fragilidade de instalação no A.11. Timeout intermitente CDP Windows observado antes de A.07 deve permanecer registrado e corrigido no A.12 (sem desabilitar testes). Sem checkout local/host real; testes via CI. A.08 ainda aberto. Não liberar A.09 até aprovação dos gates próprios e conclusão da revisão.


## Revisões de UI05/UI07 e smoke ampliado

- 739d919: amostras opcionais ausentes são unavailable, zero observado preservado; orçamento de pesquisa separado de quota de provedor e exposto no Scriptorium; smoke passa a navegar Observatório, Scriptorium, Crônica e Diagnóstico via MCP real.
- 39a6aa9: corrigido fixture que não inicializava openMetrics, serviço responsável pela tabela metrics_context_keys. Teste real verifica zero observado, ausência de amostra, isolamento p/q, repetição, bytes e opt-out. CI 48833304340 Ubuntu suíte 480 testes, 478 PASS/0 FAIL/2 SKIP, mas E2E falhou ao localizar seletor Área por nome exato (timeout); sem aprovação do gate final. Correção: aria-label explícito e combobox com nome acessível, mantém seleção e verificação de leitura real do orçamento.
- Revisão 0f7fce3, CI 48830660405, Windows/Ubuntu/package success; correções de navegação, foco, escopo e concorrência verificadas naquele SHA. Não usar resultado anterior como aprovação da revisão atual. Windows da última revisão ainda em execução.

## Gate A.08 encerrado — 11/12/2026

SHA `cef8a1b7fbd6dd2e2cb6eec40a42e444f50a3f0b`, [CI 48834550421](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48834550421): Ubuntu 478 PASS/0 FAIL/2 SKIP; Windows 479 PASS/0 FAIL/1 SKIP (Fragmentos real); Chromium native portal real sobre Core/MCP, build, typecheck e package success; release skipped. Revisão 43c3258 teve falha intermitente de inicialização Chrome CDP em Windows, sem alcançar o clique de instalação; mesma implementação na revisão cef8a1b passou com click-through confirmado. Conservar problema de confiabilidade explicitamente em A.12, não suprimir teste. A.08 encerrado para avanço técnico. UI01–14 dependem também das jornadas e gates de mutação A.09, manutenção A.10, regressões A.12 e prova de host/aceite B; não declarar aceite de cada requisito compartilhado por smoke. A.09 liberado; próximos marcos somente em ordem até A.15. Sem release, instalação real ou alteração de Fragmentos.
