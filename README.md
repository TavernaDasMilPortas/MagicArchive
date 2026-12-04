# MagicArchive · Biblioteca de Magos

MVP em desenvolvimento, local-first. A biblioteca acompanha tarefas reais quando o executor registra eventos; não executa modelos nem observa pensamentos. Sem dependências npm externas nesta primeira fatia.

## Requisitos e demonstração

Node.js 22.16+ (SQLite nativo) e Git. No terminal dentro do repositório:

    npm test
    npm run demo

Abra o endereço completo mostrado pelo terminal, incluindo o fragmento de autenticação. DEMO é isolada e não representa uma sessão real. Para o serviço real: npm start. Os dois serviços usam portas diferentes e bancos separados.

## Windows e Antigravity

    powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -ProjectRoot "C:\Projetos\fragmentos-tcc"

O script gera uma configuração local e um fragmento MCP para revisar. Para instalação opcional do plugin nativo e entrada MCP por workspace, adicione os switches -InstallPlugin e -MergeWorkspaceMcp (o primeiro exige CLI agy; o segundo preserva as outras entradas e cria backup). Sem switches, nenhum arquivo do host é alterado. A compatibilidade da versão instalada ainda precisa de ensaio. Inicie npm start antes de iniciar o MCP. Use npm run check com MAGICARCHIVE_CONFIG apontando para o arquivo gerado.

No Antigravity, confirme que get_catalog e get_mission aparecem; peça uma missão curta, start_run, register_plan e report_checkpoint. O catálogo importa docs/colmeia/catalogo.json quando disponível, preservando IDs; não altera arquivos de agentes. Confira a sessão no navegador. O diagnóstico real exige confirmar os eventos recebidos e a versão do host. Veja docs/host-validation.md.

## Escopo atual
Veja docs/status.md. M0 e M6 não estão certificados. Interface inicial em Canvas/JS; migração para React/TS e refinamento de arte ainda pendentes. M7–M9 não são parte do MVP. Não confundir porcentagem declarada com a validada. Não forneça prompts, segredos ou código integral em eventos.

Dados: LOCALAPPDATA/MagicArchive (Windows), ou ~/MagicArchive. Não versionar dados, tokens ou logs. A licença do código ainda não foi definida; não distribuir publicamente. Sprites Kenney CC0, ver packages/pixel-assets/credits.md.

## Validação explícita
Em um terminal do usuário com MAGICARCHIVE_CONFIG configurado, use `node scripts/validate-checkpoint.mjs SESSION RUN TASK VERSION MILESTONE EVIDENCE` após conferir o teste. A credencial do projeto não autoriza esse endpoint. Isso é separação de papéis da API local, não sandbox do sistema operacional. Não passe credenciais para agentes. `npm run demo` em um banco novo mostra o exemplo sintético de 50%.

### Instalação nativa (opcional, somente se agy estiver disponível)

    powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -ProjectRoot "C:\Projetos\fragmentos-tcc" -MergeWorkspaceMcp -InstallPlugin

O plugin inclui a skill `/magicarchive-mission`. O observer usa o formato documentado dos hooks e mantém eventos de ferramenta sem atribuição de mago quando não houver correlação. A opção de merge escreve configuração específica desta máquina: não publique caminhos locais. Para remover o registro e apenas a entrada MCP correspondente, execute `scripts/uninstall.ps1 -ProjectRoot ... -RemoveWorkspaceMcp`; desative/remova o plugin nativo pelo Antigravity. Histórico preservado.

Para consultar o histórico, clique em “Reproduzir até este evento”; a faixa de reprodução diferencia a vista histórica do estado ao vivo. Consulte docs/checklist.md para os limites de aceite.

## 0.2.0 — seis frentes
Use o diagnóstico no painel para distinguir hooks observados, declarações e IDs de sessão compartilhados. Responda correspondências no painel; o agente consulta `list_answers` e confirma com `acknowledge_answer`. A Academia exige ensaio, revisão declarada, aprovação explícita, instalação e confirmação de descoberta. O índice SQLite reconcilia arquivos sob demanda com cache de três segundos. Câmaras: Conselho, Oficinas, Grimórios, Academia; navegação, fichas e redução de movimento. `npm run backup` cria uma cópia SQLite consistente; exportação JSON no painel. `scripts/shortcut.ps1` cria atalho opcional. Não é um instalador MSI nem certificação do host. Não foi adicionada outra IA.
