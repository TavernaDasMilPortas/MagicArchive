# N7.A.01–05 — checkpoint técnico (11/12/2026)

Estado: implementação de correções publicada; aceite integral pendente. Não iniciar A.06 até revisão dos gates desta entrega.

- A.01: matriz e decisões: 06d50310ae93662220899b2f96c3aa02bc630c2a e 5100a267d00a41a41a27393bec9439be6eaf2616.
- A.02: inventário e triagem: 849be244018f8483aefc5c887581fe4832a07983; 124 arquivos / 28.117 linhas / 550 imports relativos; auditoria estrutural, não prova semântica total.
- A.03: f1ff4f75c886d98b5835ebc2500c0112cdd648c0, aa181463285923c73aa227a4d55c745c188fa096. CI Ubuntu 48772972915 registra as duas regressões novas aprovadas.
- A.04: d6b5fda83baf8189bb7e8b88cb7fa244791ea5fa. CI Ubuntu 48773249872 registra teste de capacidade global aprovado.
- A.05: dcf5b3d0d738e1b65a1f407ecdecd207ba5152a2; CI 48773531865 ainda sem resultado final no momento do checkpoint.

CI geral não verde. TypeScript e gate lexical iniciais corrigidos; Windows ainda falha no smoke Edge, Ubuntu no E2E de estados e, antes deste commit, no teste que esperava schema 42 após todas as migrações. Correção do teste mantém asserção de preservação de registro de política e falha fechada por corrupção, verifica migração 42 e versão atual. Nova execução necessária. Não dispensar E2E nem tratar falha de navegador como ambiental sem prova. Provas de host e avaliação intelectual real continuam na fase B, não passaram por fixture. Sem instalação real, release ou alteração do projeto Fragmentos.


## Rodada complementar — 11/12/2026

Código até `2fa4c25fa627f33bffd3a48e8dd35c9a8c06adf0`. Estado: **aberto**, sem autorização de avanço para A.06.

| Marco | Evidência desta rodada | Gate restante |
| --- | --- | --- |
| A.01 | Comparação direta das tabelas canônicas de 17 decisões originais, 14 decisões V6, 30 provas e 24 gates CLOSE sem divergências; regressão ampliada em 51e90139. | Resultado da regressão ampliada na CI final. |
| A.02 | CI 48789828058 diagnosticada: seletor de confirmação obsoleto no Chromium e leitura de proprietário ausente no resumo de lock do instalador; adcdd508 corrige leitura e encerramento do Core do fixture; c059f88 atualiza o E2E para workbenches reais. CI 48796084214 avançou até seleção de tema, então falhou por timeout; 2fa4c25 explicita nome acessível do seletor. | Reexecutar os gates, investigar qualquer falha restante e completar verificação semântica além do inventário estrutural. |
| A.03 | Correções e regressões anteriores preservadas; regressões específicas aprovadas na CI Ubuntu anterior indicada acima. | Confirmar gates no conjunto final, sem presumir capacidade real do host. |
| A.04 | Controle de capacidade global e regressão anteriormente aprovada preservados. | Confirmar gates no conjunto final. |
| A.05 | 39e28d7 restaura inspeção individual paginada de artefato e vínculo com hash de prévia/proposta corrente; leitura de artefatos limitada à prévia padrão, sem misturar seleção personalizada. 043ea7e e 5d8382b alinham confirmação de decretos tipo rule com a Fundação nativa; 341cb77 acrescenta regressão que verifica observação de arquivos e rejeita tipo subagent incompatível. | Validar a regressão nova, E2E e demais critérios técnicos; avaliação intelectual e host real permanecem B. |

CI 48796084214: typecheck, build e smoke de portal single-file aprovados em Ubuntu e Windows; suíte completa Ubuntu aprovada, E2E Chromium falhou no seletor de tema; Windows ainda em execução quando consultado. CI 48796715050 (341cb77): typecheck, build e smoke single-file aprovados nos dois sistemas; suítes completas ainda em execução na consulta. Não extrapolar essas aprovações para o SHA posterior, nem contabilizar E2E como aprovado. Nenhum gate foi dispensado. Sem instalação real, alteração em main, publicação de release ou edição do Fragmentos.

## Rodada de consolidação — 11/12/2026

Baseline de código verificado: `a7faf1f4ea27ac2aab43f79a02c4794e55592bfc`.

- A.01: `78b58fb` compara texto e identificadores de todas as tabelas normativas, incluindo X/F/BL/J/R; nenhuma divergência encontrada na comparação direta. Regressão aprovada. Matriz concluída como inventário normativo, sem converter referências em provas de aceite.
- A.02: revisão complementar de fronteiras HTTP/MCP, intenção humana, autoridade da Fundação, execução nativa, projeção de agentes, identidade canônica, Conselho, Expedição, DAG e coordenação. `f2ead30`/`a7faf1f` corrigem o E2E da Expedição e verificam a interação com o Atlas e seu iframe. Integração Ubuntu aprovada; auditoria semântica integral de todo o inventário não demonstrada.
- A.03/A.04: `64e5e5d` rejeita identidades canônicas desativadas, ambíguas ou incompatíveis e reserva gerenciada sem autoridade vigente; duas regressões aprovadas.
- A.05: `91e4f76`/`6926b69` corrigem retenção de decretos, confirmação por tipo/hash, paginação, colisões de identidade e regeneração; suíte Ubuntu aprovada.

[CI 48809320206](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48809320206), job Ubuntu 150068141592: concluído com sucesso, 472 testes (470 aprovados, zero falhas, dois skips), typecheck/build, smoke portal, E2E Chromium/Core/MCP/Git e dry-run de pacote aprovados. Job Windows 150068142310: PowerShell parse, Roslyn, build e smoke portal aprovados; suíte completa ainda em execução na consulta. Os skips e testes de host não são provas de homologação. Não iniciar A.06: falta aceite Windows e demonstrar fechamento semântico restante de A.02; não há aceite real do Antigravity/Unity/PC (fase B). Sem publicação de release, alteração em main ou Fragmentos.

## Encerramento técnico — rodada final de 11/12/2026

- Código: `178f93b1818645dfc49e11458b5dde87ba44e5ca` corrige expiração entre dispatch e invocação, conclusão tardia após cancelamento, bloqueio de autoridade do plano e fence de bytes comum à ativação Foundation nativa/legada, incluindo skills retidas. Testes adicionais de expiração, corrida de cancelamento e edição de bytes.
- A.01: matriz normativa concluída e regressão aprovada.
- A.02: relatório consolidado com achados, disposições e responsabilidades; revisão semântica de fluxos críticos registrada em [V6_N7_A02_CODE_AUDIT.md](V6_N7_A02_CODE_AUDIT.md). Inventário de 124 fontes e ledger de 60 IDs, 56 regressões nomeadas com PASS verificado. Limite: não certifica revisão semântica linha por linha de todas as fontes; manter A.14 e verificações específicas A.06–14.
- A.03–05: correções implementadas, regressões aprovadas em Ubuntu; aceite técnico multiplataforma condicionado à CI do SHA de código.
- CI anterior `a7faf1f`, workflow 48809320206: Windows, Ubuntu e pacote success; integração Chromium real em Ubuntu, etapa Chromium E2E específica marcada skipped em Windows. Não confundir com prova de host.
- [CI atual 48811801464](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48811801464): Ubuntu 474 testes, 472 PASS, 0 FAIL, 2 SKIP (estudo de caso real de Fragmentos e instalador Windows); build, smoke portal, Chromium e dry-run aprovados. CI final ainda pendente: Windows in_progress; pacote aguarda testes. Não atribuir PASS a job pendente.

Estado desta rodada: documentação de auditoria e evidências consolidada; fechamento coletivo permanece bloqueado pela CI Windows/pacote pendentes. A.06 não iniciado, nenhum release, merge main, instalação real ou modificação do Fragmentos. Provas de host em B, critérios técnicos permanecem em A.

## Gate de avanço confirmado — 11/12/2026

SHA de código `178f93b1818645dfc49e11458b5dde87ba44e5ca`, [CI 48811801464](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48811801464): Windows 473 PASS/0 FAIL/1 SKIP (estudo de caso real Fragmentos), Ubuntu 472 PASS/0 FAIL/2 SKIP (mesmo estudo e Setup Windows), package success, release skipped. Documentação subsequente não altera código. A.01–05 liberados para avanço de implementação: inventário e revisão crítica consolidados, defeitos reproduzidos corrigidos e regressões verificadas nos dois SO. Não implica certificação semântica linha a linha nem aceite de requisitos compartilhados com A.06–14; todos os gates restantes, rastreabilidade A.14 e provas de host B permanecem obrigatórios. Próxima etapa A.06, em ordem. Sem release ou instalação real.
