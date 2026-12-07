---
name: magicarchive-status
description: Consulte rapidamente a saúde do Core local, fase da Fundação, jobs duráveis em execução, riscos abertos e consultas pendentes sem sobrecarregar o contexto.
---

# `/magicarchive-status` — Estado Operacional e Saúde

1. Consulte `get_foundation_status` (compacto por padrão) e `get_project_activation`.
2. Se houver jobs em andamento, consulte `get_foundation_job` (com `includeResult:false` durante polling).
3. Consulte `list_foundation_risks` (itens `open`) e `list_open_questions` quando aplicável.
4. Apresente resumo curto em até 8 linhas: saúde (`ready`/`busy`/`identity_unverified`), fase da Fundação/jobs, pendências de aprovação/perguntas e o comando recomendado para retomar.
