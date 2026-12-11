# N7.A.04 — Coordenação, ownership e recuperação

- Um pool por Core, máximo dois workers e apenas reservas gerenciadas independentes do mesmo plano. Outro projeto em execução ou recuperação bloqueia a entrada sem expor dados. Revalidação de sobreposição leitura/escrita nos contratos e de bloqueios de autoridade no efeito.
- Cancelamento: aprovação expirada não autoriza novo efeito; abort durante a janela de registro do listener é observado; falha anterior à inferência não vira sucesso. Conversa observada não pode ser reaproveitada entre projetos.
- Revisão dos caminhos de contribuição, integração, aceitação de predecessoras, publicação de ref de revisão e recuperação de worktree: integração continua fora da branch original, dirty tree não pode ser reconciliada como limpa; ausência de checker/Unity Test Runner não é prova positiva. Worktree não é sandbox de SO; prova Unity e host permanecem N7.B.
- Regressão de capacidade global adicionada à suíte N3, somada aos E2E N4 de DAG, integração sem mover HEAD, compensação incerta e invalidação do cache de Guardiões. CI final não certificado por este documento.
