# MagicArchive · Biblioteca de Magos

MVP em desenvolvimento, local-first. A biblioteca acompanha tarefas reais quando o executor registra eventos; não executa modelos nem observa pensamentos. Sem dependências npm externas nesta primeira fatia.

## Requisitos e demonstração

Node.js 22.16+ (SQLite nativo) e Git. No terminal dentro do repositório:

    npm test
    npm run demo

Abra o endereço completo mostrado pelo terminal, incluindo o fragmento de autenticação. DEMO é isolada e não representa uma sessão real. Para o serviço real: npm start. Os dois serviços usam portas diferentes e bancos separados.

## Windows e Antigravity

    powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -ProjectRoot "C:\Projetos\fragmentos-tcc"

O script gera uma configuração local e um fragmento MCP para você revisar e mesclar no host, sem substituir configurações existentes. Não instala hooks automaticamente porque sua compatibilidade ainda não foi confirmada. Inicie npm start antes de iniciar o MCP. Use npm run check com MAGICARCHIVE_CONFIG apontando para o arquivo gerado.

No Antigravity, confirme que get_catalog e get_mission aparecem; peça uma missão curta, start_run, register_plan e report_checkpoint. O catálogo importa docs/colmeia/catalogo.json quando disponível, preservando IDs; não altera arquivos de agentes. Confira a sessão no navegador. O diagnóstico real exige confirmar os eventos recebidos e a versão do host. Veja docs/host-validation.md.

## Escopo atual
Veja docs/status.md. M0 e M6 não estão certificados. Interface inicial em Canvas/JS; migração para React/TS e refinamento de arte ainda pendentes. M7–M9 não são parte do MVP. Não confundir porcentagem declarada com a validada. Não forneça prompts, segredos ou código integral em eventos.

Dados: LOCALAPPDATA/MagicArchive (Windows), ou ~/MagicArchive. Não versionar dados, tokens ou logs. A licença do código ainda não foi definida; não distribuir publicamente. Sprites Kenney CC0, ver packages/pixel-assets/credits.md.

## Validação explícita
Em um terminal do usuário com MAGICARCHIVE_CONFIG configurado, use `node scripts/validate-checkpoint.mjs SESSION RUN TASK VERSION MILESTONE EVIDENCE` após conferir o teste. A credencial do projeto não autoriza esse endpoint. Isso é separação de papéis da API local, não sandbox do sistema operacional. Não passe credenciais para agentes. `npm run demo` em um banco novo mostra o exemplo sintético de 50%.
