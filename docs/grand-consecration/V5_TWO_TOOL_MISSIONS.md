# V5 — Protocolo das duas missões de ferramentas (proposto)
Status: preparar antes do piloto V4; executar somente após V5 implementada e aceita para o experimento. Ajustar a seleção das tarefas à evidência V4. Não criar ferramentas fictícias nem alterar projetos oficiais sem autorização.

## Pré-registro
- Identificar duas necessidades reais relacionadas mas distintas de ferramentas, escopo, entradas/saídas, critérios objetivos, testes positivos/negativos, restrições de segurança e ambiente (commit, Unity, host, modelo efetivamente observado).
- Congelar critérios e conjunto reservado antes do trabalho; não entregar testes reservados ao candidato. Não modificar a regra após ver o resultado sem registrar uma nova versão do experimento.
- Registrar versões exatas das entidades e ferramentas no começo, método de atribuição de tempo, retrabalho, resultados, invocações e dados de cota. Sem fonte confiável, registrar null, nunca zero.
- Sempre que viável, usar controle comparável sobre o mesmo baseline em cópia isolada e com contexto congelado sem o aprendizado da primeira missão. A tarefa 2 diferente da tarefa 1 não é por si só um controle causal. Não gastar cota em duplicação sem autorização do criador.

## Missão 1 — criar e aprender
1. Abrir missão durável com plano e baseline. Registrar especialistas realmente envolvidos e as versões.
2. Implementar a ferramenta real, com testes do projeto. Para ferramenta arbitrária da Forja, usar apenas sandbox validado; se indisponível, bloquear execução candidata ou restringir a verificação declarativa suportada. Nunca simular sucesso.
3. Registrar recibos, falhas, correções e evidências independentes. Distinguir observação, hipótese causal e resolução.
4. Classificar experiências. Capturar propostas pertinentes via capture_learning_proposal; revisão independente na Academia.
5. Vincular propostas aceitas às versões exatas de skills ou ferramentas; avaliar com suítes estáticas e provas comportamentais separadas. Aceitar para staging não ativa nem promove. Registrar quais versões foram efetivamente instaladas e descobertas pelo host.

## Missão 2 — verificar transferência
1. Abrir nova conversa, preferencialmente em outro PC apenas se a V4 já tiver continuidade operacional validada. Confirmar baseline e identidade.
2. Realizar a segunda ferramenta usando versões autorizadas; registrar consultas e usos concretos (não inferir uso a partir da mera existência).
3. Verificar se uma lição da missão 1 foi efetivamente recuperada, aplicada e evitou um problema, com referência ao recibo e à versão. Se a ferramenta anterior for reutilizada, verificar sua versão e recibo de uso.
4. Comparar com controle quando disponível, preservando os mesmos critérios e ambiente comparável. Separar repetição, transferência e melhoria causal.

## Relatório para V6
| Indicador | Fonte/limitação |
|---|---|
| Critérios aceitos e falhos | Recibos por missão e versão de plano; não equivalem a qualidade geral |
| Retrabalho | Reexecuções/correções registradas; não deduzir de duração isolada |
| Reutilização de ferramenta | Recibo por pacote e missão; execução local verificada separada de relato |
| Recuperação de aprendizado | Referência à proposta, versão e evidência de uso; não inferir competência |
| Tempo | Janelas e medições com método declarado; não confundir tempo humano e de execução |
| Tokens/cota | Apenas valores observados atribuíveis; null se indisponível |
| Qualidade | Rubrica e testes independentes pré-registrados; regressões e riscos |
| Causalidade | Controle equivalente ou resultado observacional inconclusivo |

Não considerar a V5 concluída por haver registros, grafos ou checkers. A promoção deve continuar respeitando gates existentes. Para a V6, priorizar lacunas com base em resultados observados e manter os 108 requisitos e 30 provas originais.
