# N7.A.12 — Regressões e estabilidade (implementação, aceite pendente)

A.11: Windows/Ubuntu aprovados na CI 48859758357; package ainda em andamento na consulta. Diretriz atualizada: implementar em ordem, validação direcionada e CI cumulativa final em A.15, sem aprovação inventada.

- Falha histórica CDP Windows (A.06/A.08): selecionar Chromium fixado na CI, perfil isolado, descoberta DevToolsActivePort com prazo global, comandos com prazo, falha de socket encerra pendências; nenhum replay de clique/mutação. Encerrar árvore do processo Chromium criado pelo fixture em Windows. Testes unitários positivos/negativos e click-through real preservado.
- CI direcionada opt-in apenas na branch V6, sem pacote; PR/tag/push normal permanecem completos. Teste real Academy, regressões CDP e provenance na validação direcionada.
- Preservar histórico de falhas, skips de host e OS. Falhas de teste são bloqueios de aceite; não declarar ausência de flakes com apenas uma execução. A.15 reexecutará suíte completa mesmo SHA; A.14 reconciliará evidências normativas. Sem alterações no Fragmentos nem host real.

## Gate direcionado aprovado
SHA `eb9735e9fbf29ee4242585c9bf5f49b7aa4e3b17`, [CI 48862866665](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48862866665): 5/5 testes, nenhum skip, click-through real Academy via CDP. A.12 implementação concluída; repetir no SHA cumulativo A.15. Nenhuma alegação de ausência definitiva de intermitências.
