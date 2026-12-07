---
name: magicarchive
description: Ative o MagicArchive no projeto atual, verifique autorização local sem expor credenciais e abra a Biblioteca Arcana nativa no Antigravity.
---

# `/magicarchive` — Ativação e Biblioteca Arcana

1. Chame `get_project_activation` ou `get_foundation_status` para identificar o projeto atual sem ler tokens ou prompts completos.
2. Se o estado for `unregistered` ou `awaiting_local_consent`, gere solicitação via `request_project_consent` e peça ao usuário confirmar localmente na interface nativa (`open_arcane_library`) ou executando o fluxo visual local do `MagicArchive-Setup.exe --consent`. Nunca aprove em nome do usuário.
3. Estando autorizado e ativo, chame `open_arcane_library` para abrir o mapa vivo da Biblioteca Arcana diretamente no Antigravity.
4. Informe em uma frase o próximo passo disponível (ex.: `/magicarchive-foundation`, `/mission` ou `/magicarchive-status`).
