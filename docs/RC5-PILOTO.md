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

Na Biblioteca Arcana, abra **Sincronizar biblioteca → Levar missão com o Git**. Escolha uma missão homologada e arquivada do projeto, escreva o aprendizado e confira o objetivo e a nota na prévia. Remova informações privadas antes de confirmar. O arquivo Markdown fica em `docs/magicarchive/memoria/`. Inclua-o no commit e faça push junto com as demais alterações.

Depois do pull, consulte o catálogo do projeto. A indexação reconhece o documento na próxima atualização do cache. Correções seguem pelo próprio arquivo e pelo fluxo normal de revisão do Git. Uma nova exportação preserva edições existentes.

Esse fluxo não executa comandos Git nem transfere o banco, permissões ou o estado das missões. Para trocar de máquina levando a biblioteca inteira, use **Salvar cópia** e **Puxar biblioteca** em uma pasta privada fora do Git, com o Core fechado. A restauração cria uma cópia separada e não combina dois históricos.
