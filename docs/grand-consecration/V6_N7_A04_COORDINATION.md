# N7.A.04 — Coordenação, ownership e recuperação

- Um pool por Core, máximo dois workers e apenas reservas gerenciadas independentes do mesmo plano. Outro projeto em execução ou recuperação bloqueia a entrada sem expor dados. Revalidação de sobreposição leitura/escrita nos contratos e de bloqueios de autoridade no efeito.
- Cancelamento: aprovação expirada não autoriza novo efeito; abort durante a janela de registro do listener é observado; falha anterior à inferência não vira sucesso. Conversa observada não pode ser reaproveitada entre projetos.
- Revisão dos caminhos de contribuição, integração, aceitação de predecessoras, publicação de ref de revisão e recuperação de worktree: integração continua fora da branch original, dirty tree não pode ser reconciliada como limpa; ausência de checker/Unity Test Runner não é prova positiva. Worktree não é sandbox de SO; prova Unity e host permanecem N7.B.
- Regressão de capacidade global adicionada à suíte N3, somada aos E2E N4 de DAG, integração sem mover HEAD, compensação incerta e invalidação do cache de Guardiões. CI final não certificado por este documento.

## Gate de avanço confirmado — 11/12/2026

SHA de código `178f93b1818645dfc49e11458b5dde87ba44e5ca`, [CI 48811801464](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48811801464): Windows 473 PASS/0 FAIL/1 SKIP (estudo de caso real Fragmentos), Ubuntu 472 PASS/0 FAIL/2 SKIP (mesmo estudo e Setup Windows), package success, release skipped. Documentação subsequente não altera código. A.01–05 liberados para avanço de implementação: inventário e revisão crítica consolidados, defeitos reproduzidos corrigidos e regressões verificadas nos dois SO. Não implica certificação semântica linha a linha nem aceite de requisitos compartilhados com A.06–14; todos os gates restantes, rastreabilidade A.14 e provas de host B permanecem obrigatórios. Próxima etapa A.06, em ordem. Sem release ou instalação real.
