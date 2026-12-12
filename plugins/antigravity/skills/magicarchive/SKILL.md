---
name: magicarchive
description: Ative o MagicArchive no projeto atual, verifique autorização local e abra a Biblioteca Arcana se a superfície MCP Apps estiver disponível.
---

# /magicarchive — Ativação e Biblioteca Arcana

1. Chame `get_project_activation` com `workspaceRoot` (raiz absoluta do projeto aberto). Confirme projeto e autorização sem ler tokens.
2. Se não estiver `consented_active`, solicite consentimento com `request_project_consent` e peça confirmação humana local pela janela gráfica indicada no recibo. Se `open_arcane_library` estiver realmente disponível, pode utilizá-la para apresentar onboarding. Não aprove por conta própria.
3. Quando ativo, consulte `get_foundation_status` com `expectedProjectId`. Chame `open_arcane_library` somente se estiver anunciada na lista de ferramentas negociada; caso contrário apresente o resumo textual e informe que o host não anunciou MCP Apps. Não invente botões, não force uma chamada ausente, não recrie Fundação ou modifique o projeto.
4. Informe o próximo passo disponível (/magicarchive-foundation, /mission ou /magicarchive-status).
