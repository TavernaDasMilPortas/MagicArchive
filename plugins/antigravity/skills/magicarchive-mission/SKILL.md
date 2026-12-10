---
name: magicarchive-mission
description: Conduza uma missão durável no MagicArchive respeitando OwnershipScope, roteamento para especialistas ou Conselho, verificadores canônicos e registro de critérios sem inferência falsa.
---

# `/magicarchive-mission` — Execução de Missão Durável

1. Valide projeto e baseline via `get_foundation_status` e `get_catalog` antes de editar código.
2. Crie ou retome a missão (`create_mission` / `read_mission` / `resume_mission`), consultando apenas o contexto mínimo pertinente (`get_system_context`, `buscar_conhecimento`, `analyze_impact`).
3. Em tarefas transversais ou ambíguas, convoque parecer/resolução com o `Conselho` (`request_help` / `record_opinion` / `record_resolution`); em domínios claros, respeite `OwnershipScope` (`primary_exclusive` ou `explicit_shared`) e limite de trabalhadores paralelos.
4. Execute `sugerir_verificadores` / `executar_verificador` e registre evidências reais via `check_mission_criterion` e `record_entity_usage`. Nunca declare aprovação sem recibo real.

## Arsenal antes da Forja
Antes de propor ferramenta nova, consulte `search_engineering_arsenal` com a finalidade concreta; examine versões, licença, dependências e permissões. Se nenhuma alternativa servir, encaminhe o pacote para staging com `reuseReview` contendo query, searchHash e justificativa da decisão. Nunca trate staging, registro de promoção ou ensaio como permissão de executar. Para uso real, solicite revisão local vinculada à missão/plano/pacote/entrada e autorização de uso único. Sem sandbox elegível ou com recuperação pendente, não execute fora da Forja. Preserve recibos e relate os limites observados.
