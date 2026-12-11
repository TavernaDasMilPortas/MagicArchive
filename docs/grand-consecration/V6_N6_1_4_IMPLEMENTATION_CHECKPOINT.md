# N6.1–N6.4 — checkpoint de implementação

Base `1a1f3ce`; branch `magicarchive-post-pilot-v6`. Desenvolvimento entregue, homologação pendente. Nenhum teste/build/instalação executado por decisão do criador.

- N6.1 `ba2030b`: inventário atualizado de paridade e 19 jornadas; 279 referências de condições HTTP e 155 definições MCP no SHA base. Não são endpoints únicos nem comprovação de execução.
- N6.2 `293bd09`: catálogo de fontes canônicas, salas por categoria, metadados, versões, proveniência e paginação vinculada a hash. Registros indisponíveis e inventários truncados ficam explícitos. Não há banco paralelo de entidades.
- N6.3 `4dd16be`: busca lexical de título/metadados/conteúdo real, filtros por caminho/sistema, leitura de seção e hash do conteúdo textual, orçamento em bytes de entradas serializadas do Tear e validação de escopo em missão. Não é busca semântica por embeddings nem autorização de escrita/execução.
- N6.4 `7689720`: UI compartilhada entre MCP Apps e contingência HTTP; catálogo, inspeção, busca, Tear e Atlas estático opcional, com sprites empacotados, câmera/pan/zoom e botões acessíveis. Nenhum avatar equivale a execução. Fonte indisponível tem estado próprio e o catálogo continua acessível sem sprites.

Ajustes deste checkpoint: contratos materializados individualizados a partir do arquivo indexado verificado, referências de skills e temporários separados, limites de busca, admissão de rotas read-only, apresentação de cobertura e proteção de caminhos. Candidatos de contrato permanecem creator-only; não são revelados pelo App de principal project_agent. Revisão operacional de contratos e extras prevista N6.13. Fonte de conhecimento é a allowlist e os limites do índice existente; documentos fora dela, grandes ou excluídos não aparecem. Índice usa cache e snippets não substituem leitura exata no disco. O Atlas é uma visualização estática nova sobre assets/câmera reaproveitados, não a simulação de avatares do dashboard antigo. Crônica/replay é N6.5. Limites por fonte não significam inventário exaustivo sem validação. N6.5–16 ainda não iniciados.

## Aceite a executar no N7
- Dois projetos isolados; filtros, paginação e hash obsoleto; fonte inválida/indisponível; arquivo alterado ou excluído, junction/hardlink, limite UTF-8; versão de grimório, contrato e arquivo de entidade; não divulgar casos reservados.
- Tear: orçamento, caminho fora do escopo, missão inexistente, seleção real e origem exata; sem atribuição indevida de execução ou contagem de tokens.
- App MCP com assets embutidos, sem chamadas de rede; fallback local com mesma UI/contrato; Atlas sem sprites, zoom, pan, teclado, viewport estreito, seleção de sala e ficha real. Nenhum lançamento automático de navegador.
- Revisar desempenho/limites e CI herdada, em especial Chromium anterior. Não declarar CLOSE-17/19/20/21 concluídos nem N6 homologado.
