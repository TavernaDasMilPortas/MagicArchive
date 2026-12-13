# RC5 · Sincronização e missão piloto

## Levar a biblioteca para outro computador

1. Escolha uma pasta privada que já esteja sincronizada entre os computadores. Mantenha os arquivos disponíveis offline. Não use uma pasta pública ou dentro dos dados da biblioteca.
2. Na origem abra **Biblioteca Arcana → Sincronizar biblioteca** ou **Sincronizar biblioteca** no instalador. Feche o Antigravity após a janela local abrir. Encerre a demonstração e use **Parar Core ocioso** se necessário. Escolha **Salvar cópia**.
3. Espere o serviço de arquivos concluir o envio. No destino, abra a mesma janela e use **Puxar biblioteca**. Na primeira vez escolha a pasta compartilhada. O app guarda essa preferência por computador.
4. Confira o horário no nome da pasta em UTC e as pastas locais sugeridas. Para projetos desconhecidos, selecione o clone e gere outra prévia. Confirme a importação somente depois de conferir a origem.
5. A importação usa uma nova pasta de dados. Para selecioná-la na próxima instalação, aceite a oferta e conclua **Instalar / Atualizar Runtime** na janela aberta. Anote o caminho anterior para poder voltar a ele.

O botão procura cópias criadas por esse fluxo e ignora pastas sem os dois manifestos. A prévia verifica a integridade do conteúdo. Cópias antigas podem ser selecionadas manualmente. Não há mesclagem bidirecional ou troca automática da base em uso. Se os dois computadores receberam mudanças independentes, preserve ambos antes de escolher uma base.

## Primeira missão sugerida no Fragmentos

> Arquimago, abra uma missão de auditoria somente leitura no projeto atual. Verifique se a exportação de animações do Pixel Art Studio mantém os mapas auxiliares sincronizados em todos os quadros e evita misturar sprites de personagens diferentes. Distribua a análise da exportação e a cobertura de testes entre especialistas disponíveis, em paralelo quando possível. Preserve arquivos locais, não abra a Unity e não escreva no projeto. Para cada conclusão, cite arquivo e método, descreva o impacto e proponha um teste reproduzível. Diferencie execução comprovada de tarefa reservada. Entregue o relatório e aguarde minha avaliação antes de homologar.

Se a pasta, os agentes ou o histórico não corresponderem à biblioteca esperada, interrompa a missão antes de delegar.

## Memória compartilhada pelo Git

A cada nova missão homologada e arquivada, o MagicArchive salva um resumo com a data e até 240 caracteres do objetivo em `docs/magicarchive/memoria/`. Inclua a pasta no commit normal. Depois do pull, o catálogo reconhece os arquivos na próxima atualização. Evite dados privados nos objetivos e revise o diff antes do push. O filtro para padrões comuns de segredos é limitado.

Para desativar, abra **Biblioteca Arcana → Sincronizar biblioteca → Memória automática no Git**, escolha a pasta e desmarque **Salvar resumos, aprendizados e histórico da guilda no projeto**. Inclua `docs/magicarchive/sincronizacao.json` no commit para levar a preferência aos demais computadores. A mudança vale para novos arquivamentos e preserva o histórico.

Na mesma janela, é possível acrescentar uma nota opcional. O plugin não executa comandos Git. Para levar a base completa com o estado das missões, use a transferência privada descrita acima.

### Troca de computador

No PC de origem, abra o Core com o projeto autorizado. A sincronização grava em `docs/acervo-magicarchive/` referências de aprendizados (inclusive pendentes), versões da Academia e magos promovidos. Novas mudanças nesses registros geram arquivos por conteúdo. Revise os resumos antes de enviar. A filtragem de segredos comuns não é infalível.

Inclua os arquivos novos de `.agents/`, `docs/magicarchive/` e `docs/acervo-magicarchive/` junto com o projeto. O aviso conta arquivos novos ainda não rastreados em pastas conhecidas, exceto itens ignorados. Não verifica o envio ao remoto.

Depois do clone ou pull, autorize o projeto localmente e abra a Biblioteca. A Guilda lê o catálogo existente quando há especialistas disponíveis. Arquivos idênticos de agentes são reconhecidos sem importar recibos de instalação. Uma definição promovida que só existe como registro histórico não autoriza execução. O reconhecimento no Antigravity depende do host.

A Biblioteca mostra até 25 referências na prévia e até 3.000 na leitura do acervo compartilhado. O exportador consulta até 2.000 aprendizados atuais e 1.000 versões. Registros com o mesmo tipo, identidade e revisão, mas conteúdo diferente, são preservados e sinalizados. Compare os arquivos antes de remover a variante descartada pelo Git. Arquivos inválidos são ignorados. O estado recebido é histórico, inclusive para aprovações. Uma proposta pendente não é retomada como operação editável em outra base. Para continuar o trabalho com a base inteira, use a transferência privada.

Desmarcar a opção de memória interrompe novas exportações. Arquivos já existentes continuam no Git e artefatos instalados diretamente nas pastas do projeto ainda fazem parte do projeto.