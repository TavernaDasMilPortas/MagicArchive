# Biblioteca Arcana · acompanhamento da RC5

Branch de desenvolvimento a partir da RC4 ca605507. Ainda sem homologação para substituir a instalação atual.

## Jornada do Criador

1. Abra a Fundação e inicie o inventário. Selecione as pastas e indique como verificou a classificação. O Arquimago também pode investigar e preparar a proposta pelo chat.
2. Confira os arquivos propostos e autorize a instalação na janela local. Na Guilda, escolha os magos e confira os outros pedidos listados antes de confirmar em grupo. Cada pedido tem seu próprio recibo. Uma falha parcial pede conferência individual.
3. Na Mesa, abra uma missão ou descreva seu objetivo. Escolha os responsáveis, as pastas e os critérios. Revise as dependências e o plano antes de executar.
4. Acompanhe entregas, perguntas e bloqueios. Reservas não provam execução. A avaliação pessoal de critérios e a homologação permanecem com o Criador.
5. Em Configurações, a permissão opcional de arquivamento se limita ao projeto atual por até sete dias. Para revogá-la, retire a permissão, salve e confirme localmente. Sem permissão, a operação continua disponível para revisão humana.
6. Abra uma sala da Biblioteca ou use o catálogo. Na Academia, uma proposta aceita pode ser vinculada a uma versão existente com justificativa, ou usada para preparar uma nova versão. A compatibilidade da evidência com o conteúdo ainda exige avaliação humana.

## Continuidade

A checagem de histórico procura uma transição terminal registrada no diário de missões que contradiga a projeção armazenada. Não recupera eventos ausentes do próprio backup. A causa da regressão relatada na RC4 ainda não foi reproduzida.

O recurso de identidade é local e não destrutivo. Para suporte, com o serviço parado, use `node scripts/project-identity.mjs preview DIRETORIO_DE_DADOS RAIZ_DO_PROJETO`. O resultado informa as referências diretas por tabela. Somente uma identidade configurada e sem concorrente com histórico próprio pode ser escolhida. O comando `select` recebe os mesmos caminhos e o hash da prévia como último argumento. Cria um arquivo de escolha separado. O comando `undo` usa o hash de uma prévia atual e preserva a escolha anterior em backup. Não mescle históricos distintos por esse mecanismo. Ainda falta a janela gráfica.

## Comparação de orquestração

Use cópias isoladas, mesma versão inicial, tarefa, rubrica, máquina e modelo. Varie a ordem das estratégias e faça repetições. Registre cada execução uma única vez. Os nomes de estratégia aceitos são `archmage`, `one`, `two`, `three`, `six` e `adaptive`. A estratégia é declarada e o pico de concorrência vem de intervalos comprovados.

O comando `node scripts/compare-orchestration.mjs amostras.json` lê uma lista de objetos com `strategy`, `workloadHash`, `baselineHash`, `rubricHash` e `report`. Cada hash é um SHA-256 hexadecimal do material usado. Use o relatório do Observatório por missão. O comparador rejeita amostras parciais, missões repetidas ou conjuntos incompatíveis. Informa mediana e tamanho de amostra. A proporção de registros aceitos e a contagem de replanejamentos são indicadores auxiliares. Avalie qualidade e retrabalho na rubrica. Nenhuma economia é presumida.

## Verificações pendentes

- Portal nativo recompilado e verificado com TypeScript no Linux. Para conferir as etapas da avaliação após instalar as dependências do painel, execute `node apps/dashboard/verify-academy-review.mjs`. Falta a conferência visual no Antigravity.
- Executar as regressões do checkout final em Windows e Ubuntu, inclusive exportação, importação, reversão e atualização com personalizações. O ambiente Windows bloqueou a criação do vínculo físico do diário de recuperação. A proteção permanece ativa.
- Validar o pacote e a instalação isolada. Conferir a abertura em primeiro plano, aprovações agrupadas, expiração e revogação. Conferir o reconhecimento dos agentes no Antigravity e os limites reais de paralelismo.
- Homologar no Fragmentos com autorização do Criador. Incluir trabalho paralelo, integração, conflitos, Conselho, Guardiões, Forge, Academia, especialistas temporários, Unity com múltiplas instâncias, testes EditMode e PlayMode, reinicialização e transferência.
- Completar a automação de manutenção da Academia, a reconciliação de casos legados fora do catálogo e a medição de fases de integração e revisão. Os fluxos avançados ainda podem pedir dados estruturados.
