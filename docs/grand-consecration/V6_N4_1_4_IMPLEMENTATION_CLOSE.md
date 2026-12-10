# V6 — N4.1 a N4.4: entrega de implementação

Branch: magicarchive-post-pilot-v6. Base desta rodada: 80dcfc33c5fd4f0160746d40514d2104ee632afe.

## N4.1 — planejamento e escalonamento
- Contratos de trabalho opcionais, imutáveis por versão, com especialista, modo, leitura e escrita delimitados.
- Core Expedition: ondas topológicas, prioridade por profundidade crítica e peso, dependências aceitas, bloqueios, capacidade e snapshots com hash.
- Até duas reservas independentes por projeto, com conflitos de escopo e fencing. Reserva lógica não concede escrita nem prova execução.
- Verificação e aceite canônico por tarefa de contrato explícito podem ocorrer durante execução, sem interromper outro ramo; não dispensam critérios, evidência nem autoridade local.

## N4.2 — escopo, contribuição e Git
- Propostas UTF-8 exatas e revisáveis, com preimagem, hashes, limites, checagem de ownership e aprovação humana vinculada.
- Escrita apenas em worktree gerenciada a partir de baseline Git observado e limpo. Commit isolado, manifesto e recibos, sem executar conteúdo ou mover a branch de origem.
- Criação/remoção de asset Unity exige par .meta; GUID existente deve permanecer. Verificação de GUID global e assets binários continuam fora deste fluxo.
- Integração em worktree separada, a partir de recibos de contribuições atuais em revisão; nunca merge automático na main.

## N4.3 — Arquimago e executor
- Plugin contém agents/magicarchive-archmage.md: mainAgent true, subagent false, model inherit, inheritMcp true. Identidade lógica guild.archmage preservada; candidato registrado no catálogo sem duplicar entidade.
- Ferramentas MCP da Expedição e broker ligadas ao Core; Arquimago pode coordenar diretamente ou reservar especialista.
- Transporte CLI do N3 mantém escopo somente de leitura: contribuições do modelo são dados propostos; o Core aplica após aprovação.
- O host ainda não foi homologado; execução nativa permanece limitada a uma por projeto. Duas reservas não significam dois agentes efetivamente executando. Protocolo primary_agent_role continua como fallback.

## N4.4 — retomada e correção
- Snapshots, checkpoint/pausa/retomada, autorização exata, rejeição e preservação de worktree, substituição de especialista e nova versão do plano.
- Limite de três tentativas por tarefa/plano (inicial + duas correções), escalonamento ao Conselho e recuperação sem repetir efeito incerto.
- Efeitos incertos impedem replanejar/arquivar/validar; bloqueios localizados preservam ramos independentes quando não existe risco global. Recuperação preserva arquivos.
- Novo plano preserva histórico e reemite bloqueios; não reusa automaticamente concessões vinculadas ao plano anterior.

## Validação e fronteiras
- Código publicado; testes de regressão preparados em tests/v6-n4-expedition.test.mjs, sem execução manual nesta rodada. CI automática pode ser disparada por push; não declaramos resultados.
- N7: execução real, descoberta do Arquimago, compatibilidade de tools/skills, concorrência real e jornada integrada.
- N4.5: Unity real e .meta/GUID global. N4.6: Guardiões, Câmara e aceite de critérios sobre a worktree. N4.7: evidência de integração final, ciclo completo e arquivo. Dependentes de contribuição não são liberados por mero commit; a aceitação de alterações isoladas e transferência de baseline entre tarefas precisam dessas etapas. N4.8: jornada visual integral.
- Limites da implementação: patches de texto de até 16 arquivos e 32 KiB de antes/depois; baseline limpo; sem sandbox OS, sem execução de código gerado, sem escrita arbitrária por agentes. Recuperações de efeitos incertos são conservadoras, preservam trabalho, não declaram compensação sem recibo.
- Sem alteração na main, instalação no Fragmentos, consumo de modelo real, cotas ou release.

Estado: entrega de código das quatro frentes, com integração e homologação pendentes; não equivale a certificação integral de funcionamento. O relatório explicita fronteiras das etapas seguintes e condições de segurança.
