# N6.16 — Auditoria de implementação e passagem ao N7

Revisão estática de fontes, sem executar testes, compilar ou instalar. A tabela indica caminho de implementação e prova necessária, nunca PASS. A verificação estrutural encontrou 25 nomes de dispatch portal no switch do bridge com consumidor HTTP correspondente (lista de projetos é dispatch separado). As rotas explícitas do catálogo avançado têm correspondência textual no Core e inventário de autoridade; correspondência textual não demonstra comportamento. Regressões adicionadas em tests/v6-n6-extras-parity.test.mjs; execução reservada ao N7.

| Jornada | Superfície/caminho de código | Gate de N7 |
|---|---|---|
| J01 | portal_check_activation, Setup consent, ArcaneShell | pacote descartável, host, ativação e nova sessão sem browser |
| J02 | FoundationWorkbench, jobs duráveis | progresso, retomada e estado pós-restart |
| J03 | FoundationWorkbench, preview/artifact, DomainDecision | hash exato, negativa de autoridade, stale |
| J04 | FoundationWorkbench, apply-foundation, agent-materializer | bytes, manifest, rollback e descoberta real |
| J05 | LibraryWorkbench, LibraryAtlas, catálogo, guild/extras | busca, ficha, fontes, versão, isolamento |
| J06 | ExpeditionPanel, mission create/plans | plano persistido e scope |
| J07 | ExpeditionPanel, ObservatoryWorkbench, ExtrasWorkbench operações | tarefa/run/receipt e fallback real |
| J08 | inbox/council, DomainDecision, broker humano | opinião, resposta e decisão com escopo |
| J09 | ExpeditionPanel, intent e revisão | desbloqueio/replan sem contornar gates |
| J10 | ExpeditionPanel, critérios, human-intents | negativo de baseline, evidência e revisão independente |
| J11 | ExpeditionPanel, validate/archive | dois estados, CAS e história |
| J12 | FoundationEvolutionPanel, LearningWorkbench, projeção/ascensão | versão, materialização, descoberta, rollback |
| J13 | LearningWorkbench, suite/trial/curadoria/graduação | v1 ativa até aceite v2; rollback |
| J14 | Guardians, ExtrasWorkbench, checkerSuggest/Run, critérios da expedição | checker real, fingerprint, recibo, evidência não equivale a aceite |
| J15 | ObservatoryWorkbench, consent e honest metrics | observação vs relato, ausência não é zero, sem quota |
| J16 | SettingsWorkbench, operational settings, broker humano | persistência e independência de perfis, autorização |
| J17 | MaintenanceWorkbench, Setup maintenance/advanced | preview, instalação/reparo/backup/rollback |
| J18 | integração J01–17 no App | instalação até nova missão sem navegador ou PowerShell obrigatório |
| J19 | Setup library-transfer, native request/bundle/recovery, reconciliação | Core e demo parados, duas cópias, crash/journal, hashes, UUID, origem intacta |

## Extras e 14 ambientes

Home, atenção, missões, evolução, guilda, biblioteca, academia, conselho, guardiões, observatório, forja/Unity, fundação, configurações e diagnóstico/feedback: ArcaneShell. Crônica e acervo complementar adicionais. Catacumbas/checagens, Codex, Scriptorium, genealogia e incidentes por portal extras; operações do criador, Guilda Global, Câmara, experimentos, contratos, worktrees, identidade compartilhada, evidências e revisão em janela WinForms de catálogo fechado. Backup/transferência e recuperação no Setup. O catálogo avançado usa campos tipados e alguns JSON estruturados, não equivalência visual certificada. A janela externa é reservada a autoridade local; não substitui o App como superfície cotidiana.

## Requisitos de empacotamento e bloqueios

Build release exige o bundle native-portal, scripts locais de janela, operações avançadas, transferência e recuperação, preferências portáteis. Setup headless declara modos disponíveis. N7 deve gerar o bundle a partir da fonte e compilar Setup/React, rodar CI Windows e Ubuntu, suites existentes e novas, sanar a falha Chromium histórica, confirmar autoridade, integração e segurança. Repetir todos os gates CLOSE-17/19/20/21, R-V6-01/10/11/12, UI01–14 e J01–19. Capturar screenshots, teclado, leitor de tela, zoom 200%, medidas WCAG, larguras da matriz e prova real de ausência de navegador. Não dispensar qualquer requisito. Nenhuma prova de host ou PASS. Não alterar projeto/instalação real, main ou release sem autorização. Não declarar paridade funcional/visual integral antes dos gates.

Status de implementação: entregue para homologação; limitações e eventuais defeitos devem ser corrigidos no N7 antes de release.
