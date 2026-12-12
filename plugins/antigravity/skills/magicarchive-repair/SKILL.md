---
name: magicarchive-repair
description: Diagnostique travamentos, locks órfãos, erros transitórios EBUSY ou desalinhamentos do plugin local com recuperação segura sem perder histórico nem customizações.
---

# `/magicarchive-repair` — Diagnóstico e Recuperação Segura

1. Consulte `get_companion_capabilities` e `get_foundation_status`. Se o serviço estiver em estado de recuperação ou lock órfão (`recovery_required`), não mate processos alheios arbitrariamente.
2. Para recuperar uma sessão da Fundação preservando histórico e investigação após atualização do Core:
   - Execute `recover_foundation_session` com `dryRun: true` e `expectedProposalHash` atual (retorna `jobId` imediatamente).
   - Acompanhe o progresso real das fases via `get_foundation_job(jobId, includeResult: true)` até `state: "succeeded"` e anote `receipt.receiptId`.
   - Para aplicar a recuperação, chame `recover_foundation_session` com `dryRun: false`, `expectedProposalHash` e `dryRunReceiptId: receipt.receiptId`, e acompanhe via `get_foundation_job`.
3. Para locks órfãos ou desalinhamentos do plugin local, recomende o modo `--repair` do `MagicArchive-Setup.exe`, preservando o banco SQLite, histórico de versões e skills customizadas do projeto.
4. Nunca edite diretamente configurações internas do host Antigravity ou apague locks de PIDs ativos verificados.
5. Após reparo local confirmado, valide conectividade com `/magicarchive-status`.

## RC2: instalação do Companion
Se MCP estiver indisponível por caminho/empacotamento, use o Setup da **nova distribuição verificada** e a ação Instalar / Atualizar Runtime; `--repair` isoladamente trata locks/integridade, não corrige bytes de um plugin antigo. Confirme runtime e pasta de dados atuais, preserve backup offline, não reinstale Fundação, não copie bancos nem edite MCP manualmente. Se o Setup indicar plugin instalado não verificado ou recibo ambíguo, pare e revise a recuperação explícita. Reinicie o App e teste descoberta e chamadas reais. Não aceite a presença na CLI como prova de conectividade.
