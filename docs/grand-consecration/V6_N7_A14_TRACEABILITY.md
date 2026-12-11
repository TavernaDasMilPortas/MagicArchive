# N7.A.14 — Rastreabilidade verificável (implementação)

Reconciliados 281 IDs canônicos: 108 requisitos, 17 decisões originais, 14 V6, 30 C, 24 CLOSE, 24 X, 27 F, 6 BL, 19 J e 12 R-V6. A matriz A01 permanece canônica; índice suplementar acrescenta testes de domínio e liga critérios transversais a requisitos. Todos os caminhos são rastreados no Git. Preservados textos, owners, critérios positivos/negativos, provas, exceção BL03/C23 apenas quota de provedor e os vínculos externos F00/RC01–06, sem inventar IDs de requisito.

A CI completa gera recibo NDJSON por teste executado (arquivo, nome, linha, pass/skip/fail), total e identidade SHA/run/OS, sem incluir erros brutos. O gerador valida a identidade, contagem e ausência de falhas/cancel/todo, exige ao menos um teste associado executado por requisito e registra blobs de fonte/teste, resultados e provas pendentes. Arquivos PS1 são etapas separadas. Relatório exportado por SO; associações amplas não certificam cada cláusula. Verificação canônica e testes negativos de recibo e vínculo. Não atribuir PASS de host, revisão independente ou aceitação semântica por nome de teste. Histórico A01–13 preservado.

A.11 encerrado no SHA anterior; A.12–13 gates direcionados aprovados, aceite cumulativo A.15 obrigatório. A.14 validação direcionada e CI final pendentes. A.15 prepara RC1 e runbook; nenhuma publicação automática, instalação ou alteração em projeto real.

## Gate direcionado aprovado
SHA `921603225085e7431c3ba8fdb69d924b81dea5a9`, [CI 48863920939](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48863920939): 14/14 testes, zero falhas/skips; índice canônico 281 IDs, 108 requisitos. requirementsWithObservedTest=0 no modo estático por design; recibos reais por requisito serão gerados na CI integral. A.14 implementação concluída, aceite cumulativo pendente.
