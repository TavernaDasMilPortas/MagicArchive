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

## Complemento de fechamento — rodada final de desenvolvimento

As pendências de código do relatório inicial foram tratadas na sequência de commits iniciada após `7000b6d33484be59e6b029a54235870c9230d963`.

| Gate | Implementação entregue |
| --- | --- |
| CLOSE-10 | Artefatos isolados vinculados a lease e baseline, orçamento conservador de disco, integração de ancestrais aceitos, conferência final dos critérios e publicação CAS de branch local de revisão após homologação. |
| CLOSE-11 | DAG com reaproveitamento de aceites somente se contrato, baseline e predecessores continuam idênticos; ledger de compensações persistente, recuperação explícita sem repetição; execução isolada serial por padrão, até dois workers quando habilitado localmente e ambos autorizados e com reservas válidas. Contexto de execução incerta preservado. |
| CLOSE-12 | Descoberta de capacidades Unity pelo broker; teste EditMode/PlayMode somente com CLI observado e raiz/locks válidos; compilação explícita UPM em worktree, recibo nonce/commit/plano/versão e Editor ocioso; Roslyn com contexto de assembly e escopo declarado, exclusivamente diagnóstico. |
| CLOSE-13 | Guardiões determinísticos de metadados/GUID e ciclos asmdef locais, contratos versionados, cache persistente por projeto/commit/plano/entrada, prova reobservada no aceite e integração; Câmara comparável e aceite humano independente da declaração do agente. |

### Decisões operacionais e limites
- A main e o projeto Fragmentos não foram modificados. A publicação cria uma branch **local de revisão**, sem merge/push.
- A opção local `nativeParallelWorkers: 2` permite duas invocações CLI isoladas, com aprovação individual; padrão permanece 1. Não comprova Swarm ou execução paralela de Custom Agents dentro do App. Execuções reais e cancelamento pertencem à homologação N7.
- A compilação UPM observa estado de compilação e Editor ocioso na chamada de batch; não é demonstração de recarga interativa do Editor humano aberto. Nenhuma segunda instância é autorizada quando há lock. Roslyn não substitui compile Unity; checkers sem contrato verificável permanecem bloqueados.
- A Câmara não promove automaticamente uma alternativa anterior: seleção e aceite seguem o fluxo de contribuição e revisão; não se confunde comparação com promoção de código.
- A revisão é independente da declaração do agente, por autoridade do Criador e evidências determinísticas; uma identidade nativa de revisor externo não é presumida.
- Persistência, execução e fidelidade visual no host real são itens de N7; a CI usa fixtures temporárias e Chromium, não Antigravity/Unity reais.

### Regressões
`tests/v6-n4-expedition-e2e.test.mjs` cobre quatro tarefas, predecessores, reaproveitamento após replan, aprovação pelo broker, Git isolado, integração, homologação, branch de revisão e arquivo, além de compensação interrompida e invalidação de cache. A etapa de suite completa Ubuntu da execução 48654757175 passou; resultados do workflow integral e dos commits subsequentes devem ser consultados no Actions pelo SHA correspondente. O smoke anterior foi corrigido e passou nos workflows 48651645782, 48651858710, 48652319677, 48652783700 e 48653408901, sem alegar homologação no host.

**Estado de entrega:** escopo de desenvolvimento N4 consolidado com as restrições explicitadas; aceite formal CLOSE-10–13 depende das evidências da homologação N7 e da CI do SHA final. Não marcar PASS normativo sem as evidências exigidas.
