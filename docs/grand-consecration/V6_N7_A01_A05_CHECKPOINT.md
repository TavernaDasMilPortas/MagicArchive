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
