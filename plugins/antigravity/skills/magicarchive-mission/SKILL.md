---
name: magicarchive-mission
description: Conduza uma missão durável no MagicArchive respeitando OwnershipScope, roteamento para especialistas ou Conselho, verificadores canônicos e registro de critérios sem inferência falsa.
---

# `/magicarchive-mission` — Execução de Missão Durável

1. Valide projeto e baseline via `get_foundation_status` e `get_catalog` antes de editar código.
2. Crie ou retome a missão (`create_mission` / `read_mission` / `resume_mission`), consultando apenas o contexto mínimo pertinente (`get_system_context`, `buscar_conhecimento`, `analyze_impact`).
3. Para uma missão existente, consulte `get_expedition_desk` com `brief=true`. Reutilize `knownDigest` somente dentro da mesma missão. Leia o detalhe completo quando houver evidência para revisar. Confira responsáveis, modos e pastas autorizadas antes de iniciar.
4. Para uma decisão transversal, consulte `list_council_requests` antes de abrir outra via `open_council_request`. Continue os ramos independentes liberados pelo Core.
5. Reserve via `advance_expedition` antes de chamar qualquer especialista. Vincule a entrega à reserva original. Se o resultado for incerto confira `list_delegations` e os recibos antes de agir. Não repita um efeito já registrado.
6. Use `check_mission_criterion` somente para critérios técnicos. Avaliações pessoais exigem escolha e recibo do Criador. Solicite a decisão pelo fluxo nativo. Confira a integração, os aceites, a homologação e as lições antes de pedir o arquivamento.

## Arsenal antes da Forja
Antes de propor ferramenta nova, consulte `search_engineering_arsenal` com a finalidade concreta; examine versões, licença, dependências e permissões. Se nenhuma alternativa servir, encaminhe o pacote para staging com `reuseReview` contendo query, searchHash e justificativa da decisão. Nunca trate staging, registro de promoção ou ensaio como permissão de executar. Para uso real, solicite revisão local vinculada à missão/plano/pacote/entrada e autorização de uso único. Sem sandbox elegível ou com recuperação pendente, não execute fora da Forja. Preserve recibos e relate os limites observados.
