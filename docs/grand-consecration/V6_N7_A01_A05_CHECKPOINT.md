# N7.A.01–05 — checkpoint técnico (11/12/2026)

Estado: implementação de correções publicada; aceite integral pendente. Não iniciar A.06 até revisão dos gates desta entrega.

- A.01: matriz e decisões: 06d50310ae93662220899b2f96c3aa02bc630c2a e 5100a267d00a41a41a27393bec9439be6eaf2616.
- A.02: inventário e triagem: 849be244018f8483aefc5c887581fe4832a07983; 124 arquivos / 28.117 linhas / 550 imports relativos; auditoria estrutural, não prova semântica total.
- A.03: f1ff4f75c886d98b5835ebc2500c0112cdd648c0, aa181463285923c73aa227a4d55c745c188fa096. CI Ubuntu 48772972915 registra as duas regressões novas aprovadas.
- A.04: d6b5fda83baf8189bb7e8b88cb7fa244791ea5fa. CI Ubuntu 48773249872 registra teste de capacidade global aprovado.
- A.05: dcf5b3d0d738e1b65a1f407ecdecd207ba5152a2; CI 48773531865 ainda sem resultado final no momento do checkpoint.

CI geral não verde. TypeScript e gate lexical iniciais corrigidos; Windows ainda falha no smoke Edge, Ubuntu no E2E de estados e, antes deste commit, no teste que esperava schema 42 após todas as migrações. Correção do teste mantém asserção de preservação de registro de política e falha fechada por corrupção, verifica migração 42 e versão atual. Nova execução necessária. Não dispensar E2E nem tratar falha de navegador como ambiental sem prova. Provas de host e avaliação intelectual real continuam na fase B, não passaram por fixture. Sem instalação real, release ou alteração do projeto Fragmentos.
