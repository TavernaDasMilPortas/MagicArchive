---
name: magicarchive-repair
description: Diagnostique travamentos, locks órfãos, erros transitórios EBUSY ou desalinhamentos do plugin local com recuperação segura sem perder histórico nem customizações.
---

# `/magicarchive-repair` — Diagnóstico e Recuperação Segura

1. Consulte `get_companion_capabilities` e `get_foundation_status`. Se o serviço estiver em estado de recuperação ou lock órfão (`recovery_required`), não mate processos alheios arbitrariamente.
2. Recomende ou guie o usuário no modo `--repair` do `MagicArchive-Setup.exe` (ou verificação via painel administrativo fallback), preservando o banco SQLite, histórico de versões e skills customizadas do projeto.
3. Nunca edite diretamente configurações internas do host Antigravity ou apague locks de PIDs ativos verificados.
4. Após reparo local confirmado, valide conectividade com `/magicarchive-status`.
