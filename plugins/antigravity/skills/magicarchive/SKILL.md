---
name: magicarchive
description: Ative o MagicArchive no projeto atual, verifique autorização local sem expor credenciais e abra a Biblioteca Arcana nativa no Antigravity.
---

# `/magicarchive` — Ativação e Biblioteca Arcana

1. Chame `get_project_activation` passando `workspaceRoot` (raiz absoluta do projeto aberto) para identificar o `projectId`, artefatos legados (Colmeia `catalogo.json`, V4/V5 `.agents/skills/` ou `docs/magicarchive/`) e o estado de autorização local sem ler tokens ou prompts completos.
2. Se o estado for `unregistered`, `awaiting_local_consent` ou `expired`:
   - Chame `open_arcane_library` com `workspaceRoot` para exibir o fluxo guiado de vínculo e consentimento na Biblioteca Arcana.
   - Chame `request_project_consent` com `workspaceRoot` (nunca tente confirmar ou ler tokens) — ou deixe o usuário clicar diretamente em **"Solicitar e Abrir Consentimento Local"** dentro da própria Biblioteca Arcana.
   - Peça ao usuário para confirmar localmente de forma interativa pelo dashboard local autenticado (`localDashboardUrl`) ou pela janela gráfica do `MagicArchive-Setup.exe --consent`. Assim que confirmado, a Biblioteca Arcana detecta a ativação automaticamente.
3. Quando `status` for `consented_active`, chame `open_arcane_library` com `expectedProjectId` e consulte `get_foundation_status` para abrir o mapa vivo e o resumo da Biblioteca Arcana.
4. Informe em uma frase o próximo passo disponível (`/magicarchive-foundation`, `/mission` ou `/magicarchive-status`).
