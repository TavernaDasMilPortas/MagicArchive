---
name: mission
description: Atalho oficial `/mission` para iniciar ou retomar uma missão escopada na Biblioteca Arcana com verificação determinística.
---

# `/mission` — Missão Escopada MagicArchive

Este comando aciona o fluxo padrão de missão descrito em `magicarchive-mission`:

1. Identifique escopo e objetivo da tarefa atual sem criar missão para perguntas puramente informativas.
2. Consulte `create_mission` / `resume_mission`, respeite `OwnershipScope` do especialista designado ou escale ao `Conselho` em mudanças multi-domínio.
3. Valide alterações com verificadores canônicos reais (`executar_verificador`), registre uso (`record_entity_usage`) e mantenha perguntas abertas via `open_mission_question` até confirmação do usuário.
