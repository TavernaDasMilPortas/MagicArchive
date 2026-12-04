# Biblioteca de Magos — plano completo de implementação e continuidade
Versão 1.2 • 4 de dezembro de 2026
Estado: planejamento; não representa software já implementado.
Projeto independente do Fragmentos. Repositório: usar o link que o usuário fornecer no novo chat; criar um independente somente se ainda não existir.
Plataforma inicial: Windows + Antigravity App + navegador local.

## 1. Objetivo e limites
Criar um plugin instalável que dê identidade, memória e representação em pixel art aos agentes e skills de um projeto. O usuário continua comandando pelo Antigravity; a Guilda acompanha atividades, propostas, decisões, progresso e documentos. Respostas a dúvidas durante uma missão são uma expansão específica, sem exigir construir um IDE ou executor próprio.

Primeiro consumidor: fragmentos-tcc. Não transportar regras Unity para o núcleo genérico. Não executar modelos no servidor de visualização; o executor continua responsável por inferência, ferramentas e permissões. O painel não mede pensamentos internos nem garante observabilidade completa.

Entregas: repositório independente, plugin Antigravity, serviço local, servidor MCP, painel no navegador, pacote de agentes gerais, integração do Fragmentos, instalador e documentação. MCP App embutida vem após a integração local comprovada.

## 2. Experiência de instalação desejada
1. Baixar uma versão identificada da Guilda e executar o instalador.
2. Detectar Antigravity e dependências, informando versão e compatibilidade.
3. Instalar o plugin local e habilitar seu MCP/hooks pelo fluxo suportado no host.
4. Selecionar pasta de projeto; examinar configuração existente antes de qualquer escrita.
5. Escolher importar Guilda existente ou iniciar uma nova; exibir alterações previstas.
6. Registrar identidade do projeto, importar catálogo e preservar agentes específicos.
7. Executar diagnóstico: plugin reconhecido, MCP conectado, evento de teste recebido, navegador conectado. O teste sintético deve aparecer como demonstração.
8. Fazer uma missão real curta e conferir sua correlação ponta a ponta.
9. Abrir a guilda pelo atalho local. Retomar histórico sem manter a conversa aberta.

Atualização deve preservar dados e personalizações. Desinstalação remove somente arquivos/configurações de propriedade do instalador; histórico só é apagado por escolha explícita. Reinstalação deve ser idempotente.

## 3. Arquitetura
- apps/dashboard: React + TypeScript para fichas, busca, acessibilidade e histórico; Canvas 2D para o mundo pixel art.
- apps/local-service: serviço Node.js com API local, ingestão de eventos, SQLite e transmissão SSE ao navegador. Comandos de configuração e futuras respostas por HTTP autenticado.
- packages/domain: contratos, máquinas de estados, projeções e regras de progresso, sem dependência do Antigravity.
- packages/mcp-server: ferramentas e recursos MCP. Transporte local stdio inicialmente; stdout exclusivamente para protocolo, diagnósticos em stderr.
- packages/adapter-antigravity: hooks curtos, normalização de eventos e verificação de capacidades.
- packages/project-kit: modelos portáveis de agentes, decretos arcanos e registros.
- packages/pixel-assets: sprites, atlas, paleta, animações e registro de autoria/licença.
- plugins/antigravity: manifesto, configuração MCP, hooks e componentes compatíveis.
- fixtures: eventos sintéticos, falhas e gravações anonimizadas para reprodução.
- docs: arquitetura, decisões, instalação, desenvolvimento e compatibilidade.

O serviço local é único por usuário e separa projetos. Instâncias MCP de diferentes conversas conectam-se a ele; encerrar uma conversa não encerra o histórico. Hooks gravam primeiro em uma fila local durável e retornam rapidamente. Coletor esvazia a fila com tentativas limitadas e deduplicação.

Guardar SQLite e logs no diretório de dados do usuário, fora de Git. Manter catálogo, agentes, decretos arcanos, políticas e decisões documentais no repositório. Dados indexados de arquivos são projeções reconstruíveis; o painel não vira uma segunda fonte conflitante para os mesmos documentos.

## 4. Estrutura e identidade da Guilda
Famílias: Arquimago; Mestras; Construtoras; Combatentes/decretos arcanos; Relatora; Escrivãs Cronista e Cartógrafa. Não criar especialista de narrativa no pacote do Fragmentos.

Separar:
- definição: papel duradouro e versionado;
- instância: execução daquele papel em determinada sessão;
- missão: comando do usuário e seu plano;
- tarefa: unidade delegada, com dependências e critérios de aceite;
- decreto: procedimento versionado, com escopo e gatilho;
- candidata: proposta de criação ou alteração antes da ativação;
- incidente: relato, investigação, causa confirmada e prevenção;
- pergunta: decisão pendente vinculada a uma execução.

O plugin contém modelos genéricos. Especialistas de sistema vivem no projeto. Atualizações do plugin não sobrescrevem cópias personalizadas. Usar IDs estáveis com namespace; evitar duplicar Arquimago do plugin e Arquimago já existente ao importar Fragmentos. Registrar origem, versão instalada e precedência explícita.

## 5. Eventos e trabalho em tempo real
Envelope mínimo: schemaVersion, eventId, eventType, projectId, sessionId, runId, taskId opcional, agentDefinitionId, parentRunId opcional, source, occurredAt, receivedAt, sequence quando disponível, payload e evidenceRefs.
Fontes: hook observado, declaração do agente via MCP, alteração de arquivo, Git ou demonstração.

Tipos iniciais: session.started/ended; run.started/finished/failed; task.planned/assigned/blocked/completed; tool.started/finished/failed; checkpoint.reported; candidate.proposed/reviewed/activated/retired; decree.changed; question.opened/answered; connection.lost/restored.
Esses nomes são nosso contrato, não promessa de eventos nativos equivalentes. O adaptador mapeia somente o que o host expõe. Sem correlação comprovada, registrar evento não atribuído, nunca adivinhar um mago.

Persistir evento antes de transmitir. Deduplicar por eventId; preservar sequência da fonte e ordem de ingestão, tolerando relógios diferentes. Reconexão SSE usa cursor do último evento, snapshot e recuperação de lacunas. Projeções reconstruíveis por replay; migrações de schema versionadas.

Separar conexão do serviço e atividade do agente. Heartbeat do serviço não prova que um mago trabalha. Ausência prolongada de eventos => estado desconhecido/sem atualização, não falha automática. Fim de uma ferramenta ou Stop do host não prova conclusão bem-sucedida da missão.

Orçamento proposto: exibição em até 2 segundos após ingestão local em condições normais; medir p95. Hooks devem evitar processamento pesado e chamadas a modelos. Falha da observabilidade não deve bloquear gameplay/código; sinalizar perda de cobertura.

## 6. Porcentagem de execução
Não existe porcentagem universal confiável para trabalho aberto de IA. Entregar três informações distintas:
1. Progresso validado: critérios/marcos concluídos com evidência.
2. Estimativa do plano: previsão declarada e identificada como estimativa.
3. Estado operacional: trabalhando, aguardando revisão, aguardando usuário, bloqueada ou sem atualização.

Plano inicial do Arquimago divide a missão em folhas verificáveis, com pesos relativos de esforço e evidências esperadas. Cada folha contém marcos com frações predefinidas. A soma dos pesos deve ser positiva; peso não é medição de tempo real.

Fórmula: P = 100 × soma(peso_i × fracao_validada_i) / soma(peso_i).
Somente folhas entram na soma; tarefas-pai não duplicam progresso dos filhos. Contar um marco uma vez, mesmo que dois magos participem. Execuções paralelas não justificam média simples por número de magos.

Exemplo: implementação peso 5 a 60%, teste peso 3 a 0%, documentação peso 2 a 100% => (5×0,6 + 3×0 + 2×1)/10 = 50%. Isso significa 50% do plano validado, não metade do tempo restante.

Por mago: mostrar progresso de suas tarefas e etapa atual. Para Arquimago: agregado da missão. Revisão final, integração, testes e documentação entram no denominador; nenhum 100% antes dos critérios de fechamento. Sem plano utilizável: exibir “levantamento em andamento”, sem porcentagem inventada.

Replanejamento cria planVersion e registra pesos, tarefas incluídas/retiradas e razão. A porcentagem pode diminuir, com explicação visível. Reabertura invalida marcos afetados. Cancelamento não conta como sucesso; retirada de escopo exige decisão registrada. Bloqueio congela trabalho validado e destaca a dependência.

Mostrar percentual arredondado, cobertura de evidência e última atualização. Estimativas fornecidas pelo agente não contam automaticamente como validação independente. Se não houver teste, usar “conclusão relatada; validação pendente”.

MCP notifications/progress refere-se a uma requisição ativa e tem regras próprias; não é a porcentagem global da missão. Manter o agregado versionado no domínio da Guilda, sem violar a monotonicidade exigida na notificação de uma operação MCP.

Tempo restante fica fora do MVP. Futuro: estimar intervalos com histórico de tarefas comparáveis por executor/modelo/tipo, separar espera humana e execução, medir erro e mostrar amostra. Com poucos dados, não publicar ETA.

## 7. MCP e integração Antigravity
Ferramentas propostas: get_catalog, register_plan, report_checkpoint, report_incident, propose_candidate, record_review, get_mission, list_open_questions. Servidor valida schema, projeto, versão e transições; escrita do agente é declaração rastreável, não evidência independente.

Recursos: catálogo, decreto por ID/versão, estado da missão e documentos referenciados. Não disponibilizar shell genérico pelo MCP.
Hooks capturam eventos mecânicos; MCP registra intenção e semântica. Observador de arquivos reconcilia alterações fora do fluxo. Não manter uma tool call aberta por toda a missão.

Antes do desenvolvimento amplo: matriz por versão/superfície com plugin, hooks, IDs de delegação, subagentes, MCP stdio, MCP Apps e elicitation. Status: documentado, testado, indisponível. App, IDE e CLI são alvos distintos.
A documentação consultada suporta plugins e MCP, mas a instalação do usuário ainda precisa de ensaio real. Não assumir que o suporte a MCP implica elicitation ou que todo hook expõe parentRunId.

Plugin local primeiro, distribuição GitHub depois, Marketplace opcional. Comandos oficiais de validação/instalação devem ser confirmados na versão alvo no momento do empacotamento.

## 8. Incubadora, decretos arcanos e memória
Ciclo: hipótese -> investigação -> candidata -> ensaio -> revisão -> aprovada -> instalada -> ativação confirmada. Saídas alternativas: rejeitada, adiada, consolidada ou aposentada.
Cada transição guarda autor, motivo, evidência e versão. Aprovação sem descoberta no host não é nascimento confirmado; mostrar “aguardando ativação”.

Atualizar antes de duplicar. Exigir exemplos válido e defeituoso para proteções novas, avaliando falsos positivos. Arquimago encaminha; QA revisa independentemente. Limite inicial herdado: dois trabalhadores, uma camada de delegação e duas correções antes de replanejar.

Decretos: rascunho, em avaliação, ativo, substituído e aposentado; comparação entre versões, motivo, incidentes vinculados, compatibilidade e responsável. Retorno à versão anterior gera novo registro de decisão.

Cronista mantém walkthrough por rodada; Cartógrafa avalia impacto no GDD; Relatora sintetiza checkpoints e parecer final. Arquimago registra aceitar/rejeitar/adiar. Registros são reutilizados pelo painel, sem precisar que a IA reescreva tudo para fins de animação.

## 9. Visual em pixel art
Direção proposta: biblioteca de magos vista de cima, salas modulares de pedra e madeira, detalhes arcanos violetas, sprites base 16×16 exibidos em escala inteira sem suavização. Confirmar moodboard e teste de legibilidade antes do atlas completo.

Câmaras: Arquimago, oficinas, incubadora, arquivo de decretos arcanos, escrivãs, posto da Relatora e memorial. Cada agente tem identidade reconhecível por forma/acessório, além de cor.
Estados animados: repouso, caminhada, leitura, escrita, entrega, espera, erro e ingresso. Animação recebe estado do domínio e não cria fatos. Movimentação ilustrativa não significa leitura de pensamento do agente.

Fases de arte: moodboard -> mago e câmara piloto -> layout navegável -> atlas consistente -> animações -> polimento. Guardar fontes editáveis, atlas, pivôs, durações, paleta e licenças; exportação reproduzível.
Layouts estáveis por ID, expansão em anéis/setores, agrupamento quando houver muitos magos e busca com foco automático. Crescimento decorre de agentes/câmaras ativados, não de tokens consumidos.

Painéis: visão geral por missão, ficha de mago, árvore de tarefas, linha do tempo, incubadora, arquivo com diff, documentos e diagnóstico de conexão. Indicadores de fonte, evidência e demonstração.
Textos longos em tipografia legível. Teclado, contraste, rótulos sem depender de cor, reduzir movimento e lista textual equivalente. Replay histórico mostra faixa “reprodução”, nunca parece atividade ao vivo.

## 10. Expansão: perguntas, bloqueios e ajuda
Preparar entidade Question no núcleo agora; implementar interação após o MVP observacional.
Dados: questionId, projectId, runId, taskId, planVersion, autor, contexto curto, motivo, opções, recomendação, impacto, arquivos afetados, bloqueante ou consultiva, prazo opcional, estado e resposta.

Fluxo:
1. Mago identifica falta de informação, decisão de design, conflito ou dificuldade técnica.
2. Registra pergunta com o que tentou, evidências e alternativas; evita perguntas que o repositório já responde.
3. Apenas a tarefa dependente fica awaiting_user; trabalho independente pode prosseguir.
4. Painel mostra balão e caixa de entrada. Usuário responde, adia, rejeita ou solicita especialista existente.
5. Resposta persistida com autor, versão e confirmação de recebimento.
6. Executor recebe pelo canal suportado; agente reconhece e retoma. Sem canal de retomada, mostrar resposta aguardando entrega e fornecer mensagem para colar na conversa.
7. Cronista registra decisão, Cartógrafa atualiza GDD quando necessário e Relatora avalia padrão recorrente.

MCP elicitation é uma opção somente se cliente negociar a capacidade e funcionar no teste real. Não é um mecanismo universal de interrupção assíncrona. Alternativa: fila persistente consultada em checkpoints, evitando polling caro e chamadas bloqueadas indefinidamente.

Pedir ajuda não autoriza delegação recursiva: Arquimago seleciona especialista e agenda dentro do limite de dois trabalhadores, podendo enfileirar ou suspender uma tarefa. Usar um mago existente difere de criar outra; criação segue incubadora.
Mais agentes não implica redução de tempo: pedir parecer pontual antes de duplicar implementação. Proibir dois escritores no mesmo arquivo/cena/prefab.

Resposta atrasada após conclusão/cancelamento ou mudança de escopo exige reavaliação. Repetição não duplica ação. Timeout permanece pendente ou segue decisão previamente autorizada; silêncio não é consentimento.
Perguntas informativas não substituem autorizações exigidas pelo executor. Painel registra uma decisão do usuário, mas nunca contorna permissões do host.

## 11. Repositório, distribuição e operação
Usar o repositório independente fornecido pelo usuário. Se ainda não existir, criar repositório privado na conta do usuário; nome provisório biblioteca-magos, conferir disponibilidade. Não criar como subpasta de Assets nem incorporar histórico inteiro do jogo.
Estrutura monorepo, package manager e runtime fixados; README, licença a decidir antes de distribuição pública, CONTRIBUTING, AGENTS.md, decisões arquiteturais, changelog e templates.
Branches curtas, PRs por marco, CI para tipos, lint, contratos, testes e build; releases com versão, hashes e instruções. Sem publicação pública automática.

Dados em localhost por padrão; autenticar API e SSE, validar Origin/Host, limitar caminhos ao projeto selecionado e não carregar HTML arbitrário dos relatórios. O navegador não recebe credenciais do executor.
Guardar referências e resumos de evidência; não capturar segredos, prompts completos ou código integral por padrão. Retenção/exportação configuráveis. Registros de projetos diferentes permanecem separados.
Instalador Windows com diagnóstico de caminhos com espaços/acentos, porta ocupada, dependência ausente e múltiplas sessões. Backup antes de migrar SQLite/configuração. Rollback testado. Não tratar sandbox no YAML como isolamento efetivo.

## 12. Marcos executáveis e critérios de aceite
| Marco | Entrega | Dependência | Aceite |
|---|---|---|---|
| M0 — prova de integração | Plugin mínimo, hook, MCP e evento real | Nenhuma | Uma sessão real no Antigravity gera evento identificado e diagnóstico registra capacidades reais |
| M1 — fundação | Repo, domínio, schemas, CI, banco e fixtures | M0 | Replay determinístico, migração e isolamento entre dois projetos |
| M2 — observador | Serviço, fila, adaptador, SSE e estado | M1 | Ferramenta real aparece; duplicatas/reconexão/reinício não corrompem histórico |
| M3 — Guilda estrutural | Importador, catálogo, incubação, decretos arcanos, documentos | M1 | Importar Fragmentos sem sobrescrever definições; candidata e versão rastreáveis |
| M4 — progresso | Plano ponderado, evidências, revisão de escopo | M2/M3 | Exemplo de 50% correto, sem dupla contagem e sem 100% antecipado |
| M5 — visual | Arte piloto, atlas, câmaras, fichas e replay | M2/M3, arte pode começar após M0 | Cena reage a eventos reais e distingue demo, desconhecido e bloqueio |
| M6 — piloto instalável | Empacotamento, instalação e rodada Fragmentos | M4/M5 | Máquina Windows instala, reinicia e desinstala preservando arquivos do usuário |
| M7 — integração visual no App | MCP App reutilizando interface | M6 | Capacidade confirmada; limitações do host não quebram navegador local |
| M8 — perguntas e ajuda | Fila, resposta, entrega/ack e agenda do Arquimago | M6 | Resposta retoma tarefa uma vez; atrasos/cancelamentos tratados; limite respeitado |
| M9 — outros executores | Adaptadores Claude Code e VS Code conforme executor | M6 | Matriz explícita; mesmos eventos de domínio passam testes de contrato |

MVP utilizável termina em M6. M7–M9 são expansão. Dentro de cada marco: tarefa pequena, implementação, testes, evidências, revisão e documentação. Não estimar calendário fechado antes de M0; a maior incerteza é correlação/retomada real no host.

## 13. Plano de testes
Unidade: transições válidas/inválidas, pesos, marcos reabertos, árvore sem dupla contagem, escopo revisado, cancelamento e timestamp.
Integração: SQLite, fila offline, eventos repetidos/fora de ordem, reconexão SSE, protocolo MCP e observação de arquivo.
Contrato do adaptador: payloads reais anonimizados e diferenças de versão; ferramenta concluída não conclui missão.
Interface: clique e teclado, busca, zoom, reduzir movimento, lista equivalente e screenshots em escalas fixas.
Instalação: Windows limpo, caminho com espaços/acentos, configuração preexistente, reinstalação, atualização/rollback, porta ocupada e duas sessões.
Carga: fixture de 100 definições e 10 mil eventos; medir memória, FPS e latência em máquina de referência, depois fixar orçamento.
Perguntas: resposta duplicada, sessão encerrada, decisão velha, tarefa cancelada e delegação no limite.
Ponta a ponta real: pedido -> plano -> delegação -> ferramenta -> evidência -> Cronista/Cartógrafa -> Relatora -> fechamento. Guardar relatório do que foi efetivamente observado, não apenas animação.

## 14. Riscos e decisões pendentes
- Hooks não fornecem IDs suficientes: reduzir granularidade e declarar cobertura; não inferir delegações inexistentes.
- Agente ignora registro semântico: exigir checkpoints no protocolo, reconciliar arquivos, mostrar lacunas.
- Mudança do Antigravity: adaptador versionado e diagnóstico; núcleo continua utilizável por repositório.
- Arte dominar esforço: validar conexão antes do atlas completo; usar fixtures para desenvolvimento visual.
- Progresso otimista: evidência, pesos versionados e métricas; não converter número de tool calls em percentual.
- Crescimento excessivo: reutilização, revisão e aposentadoria; quantidade de magos não é métrica de sucesso.
- Integração pedir retorno imediato que host não suporta: fila e entrega explícita; não prometer retomada automática.

Verificar no início da implementação: repositório fornecido, versão instalada do Antigravity, runtime de distribuição, autoria dos sprites e licença. Resolver escolhas técnicas reversíveis sem bloquear o trabalho; pedir somente informações indispensáveis ausentes. Preferências já definidas: local primeiro, pixel art, MCP, observação como foco e Fragmentos como piloto.

## 15. Fontes e distinção entre capacidade e proposta
Documentação consultada em 04/12/2026:
- Plugins: https://antigravity.google/docs/plugins
- Construção/validação de plugins: https://antigravity.google/docs/build-plugins
- Hooks: https://antigravity.google/docs/hooks
- MCP: https://antigravity.google/docs/mcp
- MCP Apps: https://antigravity.google/docs/mcp-apps
- Progresso MCP, revisão 2025-06-18: https://modelcontextprotocol.io/specification/2025-06-18/basic/utilities/progress
- Elicitation MCP, revisão 2025-06-18: https://modelcontextprotocol.io/specification/2025-06-18/client/elicitation

As páginas MCP citadas documentam uma revisão específica, não uma afirmação de que seja a mais recente. Negociar a versão/capacidades efetivamente suportadas pelo cliente.
Percentual ponderado, eventos de domínio, nomes de ferramentas, experiência visual e marcos são propostas deste plano. Nenhuma fonte comprova que a Guilda já esteja implementada ou instalada.

## 16. Revisão temática — Guilda de Magos e Conselho de Magos
Direção escolhida pelo usuário: biblioteca de magos administrada por um Arquimago e assessorada pelo Conselho de Magos. A ambientação de guilda de aventureiros foi substituída. Nome de produto provisório; a escolha não exige mudança do motor de eventos.

| Papel anterior | Nome visual proposto | Função preservada |
|---|---|---|
| Abelha Rainha | Arquimago | Coordenação e evolução |
| Abelhas Mestras | Conselho de Magos | Especialistas de disciplina |
| Construtoras | Artífices | Especialistas em sistemas |
| Combatentes | Guardiões | Prevenção de erros |
| Relatora | Arauto | Síntese e recomendações |
| Cronista | Cronista | Walkthrough |
| Cartógrafa | Cartógrafa | GDD |
| Decretos | Feitiços registrados em grimórios | Skills versionadas |
| Incubadora | Academia de Aprendizes | Propostas, ensaios e aprovação |

A academia mostra necessidade identificada -> inscrição -> aprendiz em formação -> prova -> revisão -> ingresso na biblioteca. Nenhuma animação confirma ativação sem evidência. Missões aparecem no quadro de contratos; dúvidas, em balões e na mesa do conselho. Crescimento acrescenta mesas de estudo, estantes, arquivos e salas temáticas. Sem XP fictício: experiência histórica pode contar tarefas verificadas, nunca competência presumida.

Compatibilidade: nomes visuais separados dos IDs técnicos. Preservar IDs e caminhos da Colmeia existente no Fragmentos durante a importação; criar aliases de apresentação. Não renomear todos os arquivos automaticamente nem instalar definições duplicadas. O plano descreve o novo produto; as alterações já publicadas no Fragmentos permanecem intactas nesta etapa.

### Assets gratuitos selecionados para a implementação
- Base prioritária: Kenney Tiny Dungeon — https://kenney.nl/assets/tiny-dungeon — página do autor declara CC0. Usar salas, objetos e personagens como base visual, verificando conteúdo do ZIP.
- Exterior/expansão: Kenney Tiny Town — https://kenney.nl/assets/tiny-town — página do autor declara CC0. Preferência pela mesma família visual para reduzir ajustes.
- Alternativa de direção: 0x72 DungeonTileset II — https://0x72.itch.io/dungeontileset-ii — página do autor declara CC0. Fazer cena comparativa antes de substituir a base; não misturar estilos sem harmonizar escala/paleta.

Nesta entrega os pacotes foram pesquisados e selecionados; não foram baixados nem incorporados. Aquisição integra M5 e deve preceder criação de arte nova: baixar fonte oficial, inspecionar ZIP e licença incluída, registrar versão/data/URL/SHA-256, preservar LICENSE e CREDITS, catalogar sprites disponíveis e lacunas. CC0 dispensa atribuição obrigatória, mas manter créditos por procedência. Não presumir que fontes ou músicas externas compartilhem a licença dos tiles.

Produzir somente complementos que faltarem: insígnias dos papéis, ícones de estado, balões, selo de revisão e adaptações de animação. Sprites estáticos não devem ser anunciados como pacotes animados. Conferir primeiro quantos frames o pacote fornece. Registrar derivação e exportar atlas reproduzível. Sem assets pagos e sem geração de imagens necessária para o MVP.


## 17. Autorização para adaptar assets e variedade visual
O usuário autoriza modificar os assets que enviar para gerar variedade e adequá-los à biblioteca de magos. Não é necessário pedir nova autorização para cada variação dentro desse escopo. Essa autorização não altera licenças de terceiros: conferir os termos dos pacotes e sinalizar incompatibilidades concretas.

Adaptações previstas: recolorir roupas e objetos; variar cabelos, barbas, chapéus, capas, insígnias e acessórios; combinar partes compatíveis; adaptar livros, pergaminhos, mesas e estantes; criar pequenas variações de pose e animação; harmonizar paleta, contorno, escala e iluminação. Priorizar edição de sprites e reaproveitamento coerente. Não é necessário usar geração de imagens.

Preservar arquivos originais separados dos derivados; registrar autor, URL, licença, hash e modificações. Usar assets/source e assets/derived com manifesto por sprite e atlas reproduzível. Nenhum asset foi enviado especificamente para essa adaptação até esta versão do plano; os links de pacotes são candidatos, não arquivos já disponíveis.

Inventário de lacunas antes de pedir algo ao usuário: estantes, livros abertos, pergaminhos, mesas, magos, velas/luminárias, instrumentos arcanos, ícones e animações de leitura/escrita. Pesquisar gratuitos primeiro. Quando faltar, descrever função, estilo, dimensões, frames necessários e alternativas gratuitas; não pedir compras por padrão. Tiny Town é opcional para expansão exterior, não essencial ao MVP de biblioteca.

Critérios de qualidade: escala inteira, pivôs consistentes, transparência correta, silhuetas distinguíveis, nenhuma borda cortada, atlas sem vazamento, frames alinhados e consistência entre variações. Diferenciar papéis por acessórios e forma, não apenas cor. Identidade visual persiste entre sessões; a mesma definição mantém seu personagem.

## 18. Melhorias do MVP e recorte obrigatório
O MVP é uma sala de biblioteca expansível acompanhando uma missão real inteira. Deve ter Arquimago, especialistas, mesas, estantes/grimório, ficha de missão e painel de detalhes. Salas completas por disciplina, som ambiente, efeitos complexos e respostas interativas ficam para expansão.

Obrigatório no MVP:
- Ficha da missão: objetivo, plano, dependências, responsáveis, evidências, percentual e pendências num só lugar.
- Explicação da barra de progresso: pesos, etapas contabilizadas, validações restantes e motivo de qualquer queda por replanejamento.
- Indicador de conexão e cobertura: distinguir ocioso, sem conexão, sem eventos recentes e atividade não atribuída.
- Retomada após reinício: snapshots e replay preservam a missão; histórico não depende de manter conversa/navegador abertos.
- Caixa de pendências: dúvidas, bloqueios e revisões centralizados. Visualização desde o MVP; responder/retomar no executor continua em M8.
- Busca e lista textual: localizar mago, missão e feitiço sem explorar toda a sala. Zoom e foco no resultado.
- Modo demonstração isolado: dados sintéticos em armazenamento separado, identificados visualmente e nunca misturados a eventos reais.
- Estados reais: especialista cadastrado não ocupa mesa de execução. Um mago pode existir e estar disponível sem consumir inferência. Cada execução tem identidade própria.
- Conhecimento desatualizado: feitiço/dossiê guarda versão, arquivos/decisões associados e última revisão; alterações relacionadas sinalizam revisão necessária, sem afirmar automaticamente que está errado.
- Razão das mudanças: candidato explica necessidade, alternativas e evidências; percentual explica revisão do plano; aposentadoria mostra substituto quando houver.
- Evolução útil: consolidação e remoção de redundâncias recebem registro positivo. Não criar XP, ranking de competência ou incentivo a multiplicar agentes sem necessidade.
- Baixo custo: eventos mecânicos não usam chamadas adicionais a modelos. Relatos aproveitam os marcos da Cronista e do Arauto; evitar narrar cada animação.
- Acervo geral separado do acervo do projeto: protocolos reutilizáveis versus regras particulares do Fragmentos. Mostrar origem e escopo em cada grimório.

Representações definitivas: tarefas em mesas de estudo; skills como feitiços; regras permanentes no Códice; candidatos como aprendizes; skill candidata como pergaminho experimental; revisão na sala de provas; dúvidas como correspondência; histórico como arquivo de pesquisas. Essas metáforas não mudam os IDs do domínio nem a semântica das permissões.

Extensão dos critérios de M5/M6: usuário encontra uma missão por busca, entende o cálculo da porcentagem, diferencia mago disponível de execução ativa, consulta pendências, vê um conhecimento marcado para revisão e recupera tudo após reinício. Acessibilidade e leitura permanecem funcionais sem animação.

## 19. Instruções de continuidade para outro chat
Este documento é autossuficiente e deve acompanhar o link do repositório. A solicitação é implementar o projeto, não somente repetir este plano. Não depende de Work Mode; depende de acesso efetivo a arquivos, execução e/ou GitHub. Nunca declarar alterações ou testes sem ferramentas e evidências.

Contexto existente:
- Projeto piloto: https://github.com/TavernaDasMilPortas/fragmentos-tcc (privado).
- Arquitetura anterior: branch colmeia-agentes, PR https://github.com/TavernaDasMilPortas/fragmentos-tcc/pull/1.
- Último commit remoto observado nesta conversa: c950022bfe43f77b951cb412b09fc48dad02ffa8. É referência histórica; consultar HEAD atual antes de usar.
- Já foram publicadas definições de Rainha, Mestras, Construtoras, Combatentes, Relatora e Escrivãs, catálogo, procedimentos, verificador estrutural e ferramenta Unity. Não equivale a plugin/painel implementado nem a descoberta confirmada no Antigravity.
- Existem quatro testes estruturais aprovados na rodada anterior; isso não valida este produto novo. Reexecutar checks pertinentes na base real.
- O novo repositório é independente. Fragmentos fornece piloto e material de importação; não deve receber alterações incidentais de gameplay.

Primeira sequência de trabalho:
1. Abrir o link fornecido, verificar acesso, arquivos, branch padrão, status e instruções. Se houver implementação, auditá-la e adaptar o plano ao estado real; não sobrescrever trabalho existente.
2. Registrar este plano em docs e criar checklist com os marcos. Escolher nomes técnicos conforme repositório sem bloquear por nome de produto.
3. Preparar bootstrap mínimo e prova M0. Se o host local não estiver acessível, produzir coletor, fixtures e diagnóstico instalável; declarar ensaio real pendente e continuar trabalho independente. M6 não pode ser certificado sem o ensaio real.
4. Implementar uma fatia vertical: evento real ou fixture identificada -> armazenamento -> atualização da missão -> visualização em biblioteca -> detalhe da evidência.
5. Expandir conforme M1–M6; não se limitar a mockup. Evitar desenvolver todas as abstrações antes da fatia vertical.
6. Baixar assets oficiais quando houver acesso, verificar licenças, adaptar os enviados e registrar procedência. Se download falhar, declarar placeholders e fornecer instrução precisa, sem alegar aquisição.
7. Entregar commits/branch ou patch conforme ferramentas disponíveis, instruções Windows, testes executados, pendências reais e próximo marco.

Não há autorização implícita para publicar o produto publicamente, comprar assets, contratar serviços ou modificar permissões do executor. Operações rotineiras de implementação, variações de assets autorizadas e testes locais não exigem reconfirmação. Solicitar acesso ou decisão apenas quando de fato bloquear uma etapa e continuar tarefas independentes.

### Texto para acompanhar o documento
Implemente o projeto descrito neste plano no repositório: [COLE AQUI O LINK]. A estética definitiva é biblioteca de magos em pixel art, com Arquimago coordenador, especialistas e feitiços em grimórios. O foco é acompanhar agentes reais no Antigravity por plugin, MCP e hooks; não criar um painel de comandos completo. Pode adaptar os assets que eu enviar e usar pacotes gratuitos com licença compatível. Comece inspecionando o repositório e execute os marcos por fatias funcionais, distinguindo demonstração de integração real. Implemente também os cinco recursos locais da seção 20, sem outro executor ou assinatura. Preserve as decisões e critérios do plano, registre progresso e não declare testes ou instalação não realizados. Se não tiver acesso de escrita ou execução neste chat, explique a limitação concreta e prepare os arquivos/patches e comandos necessários, sem afirmar que alterou o repositório.

## 20. Recursos de qualidade e eficiência — somente pacote + Antigravity
Decisão do usuário: implementar catálogo pesquisável, resumos versionados dos sistemas, verificadores automáticos, histórico de falhas/soluções e delegação seletiva dentro do pacote. Não adicionar OpenBot, OpenClaw, outro executor, API de inferência, assinatura ou banco vetorial como dependência. O Antigravity interpreta e programa; o pacote busca, armazena e verifica. As tarefas continuam consumindo a cota do executor. Não prometer redução de tokens ou melhoria de qualidade antes de medir.

### 20.1 Catálogo pesquisável e contexto sob demanda
Indexar localmente agentes, feitiços, dossiês, incidentes e decisões aprovadas. Campos: ID estável, tipo, título, descrição curta, etiquetas, gatilhos, caminhos/sistemas relacionados, escopo geral/projeto, status, versão e arquivo fonte. Reutilizar SQLite; começar com busca textual, filtros e correspondência de caminhos. FTS5 é opção local se disponível no empacotamento; busca simples deve permitir funcionamento sem embeddings ou outro modelo.

Ferramentas MCP propostas (nomes nossos, não capacidades nativas): buscar_conhecimento(query, tipos, sistema, caminhos, limite) e ler_conhecimento(id, versao, secao). A busca devolve poucos resultados, trechos curtos, motivo de relevância, origem e estado de atualização; o agente solicita detalhes somente quando precisar. Limitar e paginar respostas, sem despejar todos os grimórios no contexto. Priorizar correspondência de sistema/caminho e documentos ativos; histórico aposentado fica acessível com filtro explícito.

Exemplo: “corrigir inventário” encontra Artífice do inventário, dossiê, feitiços de integração/ciclo de vida e incidentes pertinentes. Encontrar uma definição não aciona automaticamente seu agente. Não carregar fatos de outro projeto, mesmo com nomes iguais.

Implementação: índice reconstruível de arquivos versionados; watcher com debounce e reconciliação inicial; exclusão e renomeação invalidam entradas. Resultados conservam referência ao conteúdo e hash/revisão para detectar alterações antes da leitura.
Aceite: consultas de uma fixture retornam referências esperadas; nenhum vazamento entre projetos; limites de saída respeitados; arquivo removido deixa de aparecer; reindexação produz conteúdo equivalente. Ranking é heurístico e deve ser avaliado com casos reais.

### 20.2 Resumos dos sistemas ligados à versão
Ficha curta por sistema: responsabilidade e limites; arquivos principais; pontos de integração; contratos; dependências; decisões aprovadas; problemas conhecidos; verificações pertinentes; revisão Git e hash/estado da última inspeção. Separar comportamento observado de intenção aprovada e de hipótese. Não inventar contratos para preencher ficha incompleta.

Registrar padrões de caminhos e dependências explícitas. Ao mudar arquivo relacionado, marcar revisão necessária; isso sinaliza possível desatualização, não prova erro. Considerar alterações staged, unstaged, untracked, remoções e renomeações, além de commits. Dependências declaradas podem ampliar o impacto, sem alegar cobertura completa de dependências dinâmicas.

Ferramentas propostas: listar_resumos_desatualizados(base) e registrar_revisao_sistema(id, evidencias, revisao). O pacote detecta impacto; Artífice/Arquimago confere significado e atualiza somente o necessário. Manter autor/executor, data e evidência da revisão. Arquivo de dossiê é fonte, índice é projeção. Evitar gravar um hash de commit autorreferente: registrar a revisão efetivamente inspecionada e, se houver, o diff de trabalho analisado.

Aceite: alteração de arquivo associado marca a ficha correta; mudança fora do escopo não marca todas; renomeação reconhece caminho antigo e novo; atualização da ficha exige evidência e não limpa incidentes pendentes por acidente. Mostrar “precisa de revisão” no grimório e no contexto entregue ao agente.

### 20.3 Verificadores determinísticos e Guardiões
Criar registro de verificadores com ID, descrição, aplicabilidade, executor necessário, entradas permitidas, efeitos colaterais, timeout e formato de saída. O MCP executar_verificador(id, escopo) seleciona rotina conhecida e argumentos validados; não aceita comando shell arbitrário. Configurações vindas de um repositório não ganham autorização para executar scripts desconhecidos automaticamente. Respeitar permissões do host e a configuração local aprovada.

Resultado padronizado: runId, checkerId, versão, projeto, revisão/diff analisado, estado (passou, falhou, não executado, erro de infraestrutura), achados com arquivo/localização/severidade, referências aos logs, duração e limitações. Logs completos ficam locais; contexto recebe resumo limitado. Falta de Unity não equivale a aprovação de teste Unity.

Pacote genérico: integridade do catálogo, schemas, links/arquivos das definições e consistência dos registros. Adaptador Unity opcional do projeto: GUIDs .meta duplicados, compilação quando ambiente disponível, Missing Scripts e referências obrigatórias via Editor. Não presumir que todo arquivo sob Assets precise de metadados gerados manualmente; preservar importação e regras reais do Unity.

Caso sem solução puramente estática: confirmar que componente novo está no prefab correto exige intenção registrada, contrato de integração e inspeção/teste pertinente. Não classificar referência opcional/runtime como faltante sem contrato.

Aceite: fixtures válida/defeituosa para cada proteção, falso positivo conhecido coberto, timeout e ausência de ferramenta registrados, escopo selecionado corretamente e saída reprodutível. Verificadores não alteram assets por padrão; eventual reparo é operação separada.

Economia: a checagem por código não invoca modelo; sua solicitação e interpretação ainda consomem contexto. Evitar executar todas as ferramentas em toda mudança: selecionar por arquivos, contratos e risco, com revisão mais ampla quando necessária.

### 20.4 Histórico de falhas e soluções verificadas
Registro versionado por incidente: ID, relato, sistema, versão/revisão afetada, passos de reprodução, esperado/observado, evidência, causa hipotética ou confirmada, correção, teste realizado, proteção preventiva, reincidência e status. Fonte documental em Git, índice de busca local. Não guardar conversa inteira, credenciais ou logs desnecessários.

Ciclo: relatado -> investigando -> causa confirmada -> correção verificada -> prevenção avaliada -> encerrado; aceitar estados pendente/não reproduzido. Sem confirmação, não transformar relato em regra universal. Reabertura mantém histórico e liga novas ocorrências, sem sobrescrever investigação anterior. Contagem de reincidência exige ocorrências distintas, não repetição do mesmo log.

MCP pode reutilizar report_incident e acrescentar buscar_incidentes/registrar_solucao com validação de transições e evidências. Sugestão de causa pelo modelo continua identificada como declaração até haver verificação apropriada.

Exemplo: script criado sem componente no prefab -> identificar falha da etapa de integração -> vincular/configurar -> testar -> melhorar contrato e verificador quando possível. Arquimago consulta esse histórico antes de criar um Guardião ou Artífice novo.
Aceite: causa não confirmada nunca aparece como solução comprovada; pesquisa encontra incidentes do sistema; prevenção aponta teste válido/defeituoso; duplicatas não inflacionam recorrência; estado encerrado guarda limitações e evidência.

### 20.5 Delegação seletiva e fechamento proporcional
Preservar responsabilidades, sem obrigar uma chamada independente de modelo para cada papel em toda alteração.

| Situação | Execução proposta |
|---|---|
| Pequena, localizada, aceite claro | Arquimago executa diretamente e usa feitiços pertinentes |
| Conhecimento específico ou investigação separável | Um especialista recebe contrato e contexto delimitados |
| Mudança multissistema ou risco relevante | Dividir escopo e realizar revisão independente; respeitar máximo de dois trabalhadores |

Antes de delegar, registrar motivo, objetivo, arquivos/contexto necessários, saída esperada, limites e critério de parada. Delegações não devem copiar a conversa completa por padrão. Não delegar só para animar um personagem. Limite de duas correções permanece; depois replanejar com evidência nova.

Num ajuste pequeno, o agente ativo pode cumprir Cronista, avaliar impacto de Cartógrafa e sintetizar recomendações do Arauto em um registro compacto. Declarar execução por um mesmo agente, sem alegar pareceres independentes. Quando houver obrigação de revisão independente — por exemplo, políticas/agentes — mantê-la separada. Se indisponível, registrar pendência em vez de simular aprovação.

Para mudanças de design, GDD atualizado ou justificativa de sem impacto. Para tarefas maiores, ativar os papéis separados conforme o custo/benefício. O catálogo contém especialistas disponíveis, não processos permanentemente ativos.

O pacote valida campos, limites observáveis e estatísticas; não garante que a escolha semântica do especialista foi ótima. Regras de orçamento devem impedir novas execuções somente se houver mecanismo real no executor; caso contrário, apresentar política e alertas, sem alegar bloqueio técnico.
Aceite: tarefa simples não exige múltiplas delegações; tarefa complexa tem escopos sem escritor concorrente no mesmo arquivo; fechamento compacto conserva evidências; revisão independente não é substituída por autorrevisão.

### 20.6 Fluxo integrado por missão
Pedido no Antigravity -> busca local -> leitura seletiva -> plano/contrato -> execução direta ou especialista -> verificadores pertinentes -> revisão exigida -> atualização dos resumos afetados -> registro de incidentes e fechamento -> eventos apresentados na biblioteca.
Reusar get_catalog, report_checkpoint, report_incident e demais ferramentas previstas; evitar duplicar endpoints com nomes diferentes para a mesma função. Nomes finais das ferramentas serão consolidados no schema MCP antes de implementar.

### 20.7 Integração nos marcos e backlog
- M1: contratos de KnowledgeEntry, SystemDossier, Incident e CheckerResult; índice e fixtures.
- M3: busca local, importação dos dossiês existentes, escopos de acervo e sinalização de desatualização.
- M2/M4: execução de verificadores e associação de evidência a tarefas/progresso. Passar checker não conclui automaticamente toda a missão.
- M3/M6: histórico de incidentes, fechamento proporcional e registro de motivo das delegações.
- M5: busca, grimórios desatualizados, origem da evidência e resultados dos Guardiões nas fichas.
- M6: missão real demonstrando seleção de contexto, execução apropriada e atualização do conhecimento.

Prioridade prática: busca + resumos versionados + verificadores primeiro; histórico e delegação refinados com evidências do piloto. Tudo isso integra M6, não exige M7/M8 nem outro executor. Se alguma verificação depender do ambiente do usuário, entregar diagnóstico e manter aceite real pendente.

### 20.8 Avaliar qualidade e custo, sem promessa de economia
Métrica principal: custo por tarefa corretamente concluída, incluindo correções e tempo de revisão humana. Comparar configuração simples e biblioteca em tarefas representativas a partir de bases equivalentes, com mesmos critérios de aceite, versões/modelos registrados e repetições quando viáveis. Usar conjuntos separados para ajustar procedimentos e avaliar resultado, reduzindo conclusões baseadas em casos já memorizados.

Coletar: requisitos cumpridos, regressões, correções, reincidência, falsos positivos, tempo total, espera humana, número de delegações, tempo de revisão e manutenção dos documentos. Tokens/consumo apenas quando expostos pelo executor; marcar indisponível ou estimado explicitamente. Não inferir fatura a partir de quantidade de mensagens; cota de assinatura não é custo de API.

Gatilhos de simplificação: especialista raramente útil, leitura duplicada, relatórios excessivos, revisões que não detectam problemas ou proteção com falsos positivos. Atualizar/consolidar/aposentar antes de adicionar agentes.

Ordem de evolução: corrigir o caso -> atualizar conhecimento existente -> criar verificação objetiva -> criar feitiço reutilizável -> criar especialista para responsabilidade duradoura. A melhoria desejada é mais capacidade comprovada, não uma biblioteca cada vez mais populosa.
