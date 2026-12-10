# N4 — Grande Expedição: relatório de entrega de código

Branch: `magicarchive-post-pilot-v6`. Esta rodada parte de `d38196b7d281439e653fac26503d96007d8317ea`, preservando N1–N3 e N4.1–N4.4. Nenhuma alteração na main, release ou workspace real. Não houve execução manual de testes, Unity, agentes ou instalação; homologação está reservada a N7. Commits publicados disparam CI conforme configuração existente; execução automática não é certificação de aceite.

| Subetapa | Entrega |
| --- | --- |
| N4.1 | DAG, dependências, tarefas bloqueadas e independentes, snapshots e reservas |
| N4.2 | Escopo, lease/fencing, propostas textuais, commits isolados, integração revisada |
| N4.3 | Arquimago como agente principal selecionável, executor CLI isolado quando autorizado |
| N4.4 | Pausa/retomada, duas correções, rejeição, replan, Council, preservação de efeitos incertos |
| N4.5 | Unity EditMode/PlayMode em worktree limpa, confirmação local, lock, XML fresco, histórico e auditoria estrita de .meta/GUID |
| N4.6 | Critérios SHA-256 e Unity NUnit ligados a artefatos; reobservação e Câmara de alternativas reais |
| N4.7 | Aceite individual, propagação de dependências aceitas, integração final, homologação e arquivo separados |
| N4.8 | Mesa nativa com stepper, tarefas, escopo, critérios, contribuições, Câmara e ações via broker |

## Invariantes
- A proposta não escreve no projeto. Commit e integração são isolados; não há merge automático nem movimento da main.
- Dependências não são consideradas concluídas por autodeclaração do agente. Aceite exige recibos atuais, e sucessores usam contexto de artefato aceito.
- Evidência de arquivo usa conteúdo real; Unity requer resultado do runner real, XML vinculado ao commit e mínimo de casos, sem falhas, skips ou inconclusivos. A cobertura é de casos reportados, não prova de todo o comportamento.
- Locks de Editor e teste ativo são barreiras. Efeito incerto é preservado, não repetido automaticamente.
- Câmara compara mesmo plano/tarefa/baseline/critério; falha ou ausência de evidência não é compensada por score. Comparação não autoriza seleção, aceite ou merge.
- Ações no App são propostas e consultas; confirmação de efeitos exige o broker local. Homologação e arquivo têm decisões distintas.

## Limites e pontos de homologação
- Antigravity real, descoberta do Arquimago, Swarm, interrupção/restart e concorrência ainda não observados no host. Duas reservas lógicas não significam dois processos CLI simultâneos.
- Testes Unity reais precisam de projeto descartável, configuração local, CLI compatível e confirmação. A integração UPM/Editor existente não equivale a pipeline completo de compilação/reload; Roslyn e checkers genéricos pendentes não têm novos gates de aceite nesta entrega. Cache geral dos Guardiões não foi demonstrado neste fluxo.
- Contribuição limitada a texto (16 arquivos/32 KiB no contrato atual), baseline Git limpa, integração com limite de oito contribuições. Critérios finais devem ser compatíveis com os bytes da integração. Worktree não é sandbox OS.
- Editor de plano nativo usa formulário JSON; não há alegação de fidelidade visual integral ao protótipo. A interface precisa ser exercitada no App real.
- Comparação de alternativas é independente da declaração do agente, mas não comprova identidade de revisor externo. A autoridade de aprovação permanece humana/local.
- Regressões preparadas em `tests/v6-n4-expedition.test.mjs` e `tests/v6-n4-expedition-closure.test.mjs`, sem alegação de execução bem-sucedida.

**Estado:** código entregue nas oito frentes, com restrições acima. CLOSE-10/11/12/13 permanecem sujeitos à verificação normativa, integração de capacidades não demonstradas e homologação N7; não são marcados como PASS.
