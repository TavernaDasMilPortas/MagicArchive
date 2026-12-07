---
name: magicarchive-mission
description: Conduza uma missão durável no MagicArchive respeitando OwnershipScope, roteamento para especialistas ou Conselho, verificadores canônicos e registro de critérios sem inferência falsa.
---

# `/magicarchive-mission` — Execução de Missão Durável

1. Valide projeto e baseline via `get_foundation_status` e `get_catalog` antes de editar código.
2. Crie ou retome a missão (`create_mission` / `read_mission` / `resume_mission`), consultando apenas o contexto mínimo pertinente (`get_system_context`, `buscar_conhecimento`, `analyze_impact`).
3. Em tarefas transversais ou ambíguas, convoque parecer/resolução com o `Conselho` (`request_help` / `record_opinion` / `record_resolution`); em domínios claros, respeite `OwnershipScope` (`primary_exclusive` ou `explicit_shared`) e limite de trabalhadores paralelos.
4. Execute `sugerir_verificadores` / `executar_verificador` e registre evidências reais via `check_mission_criterion` e `record_entity_usage`. Nunca declare aprovação sem recibo real.
