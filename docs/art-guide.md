# Guia de Arte — Biblioteca de Magos (MagicArchive)

## 1. Padrão Visual e Grade
- **Grade base:** tiles de **16×16 px** sem suavização (`imageSmoothingEnabled = false`, CSS `image-rendering: pixelated`).
- **Escalas permitidas:** apenas inteiros (`1×`, `2×`, `3×`) para preservar nitidez de pixel art.
- **Paleta:** pedra profunda (`#272033`, `#3b3048`), madeira envelhecida (`#55483c`, `#ac8d65`), violeta arcano (`#b6a1ee`, `#51465f`), pergaminho (`#efdfb9`, `#e8d9b9`) e âmbar de alerta (`#d6a05d`).
- **Origem e separação:** atlas piloto derivado exclusivamente de **Kenney Tiny Dungeon 1.0 (CC0)** com manifesto e hashes verificados em `packages/pixel-assets/manifest.json`. Originais (0x72, Tiny Town, Tiny Dungeon) nunca são misturados com perspectivas incompatíveis.

## 2. Identidade Estável dos Magos
Cada `agentDefinitionId` recebe aparência determinística derivada do papel e de hash estável:
- **Arquimago / Coordenação:** sprite dedicado (célula 4), manto violeta/dourado, insígnia estelar.
- **Mestra / Conselho:** chapéu pontudo e tomo aberto.
- **Artífice / Construtora:** avental/ferramenta junto à bancada.
- **Guardião:** escudo/emblema dourado.
- **Arauto / Relatora:** pergaminho lacrado.
- **Escrivã (Cronista / Cartógrafa):** pena/bússola.
- Nunca depender apenas de cor: toda identidade combina **silhueta + chapéu/insígnia + rótulo textual**.

## 3. Semântica de Estados
Estados visuais (`idle`, `walking`, `reading`, `writing`, `delivering`, `waiting`, `reviewing`, `error`, `entering`, `retiring`) são derivados exclusivamente de projeções reais do domínio. Deslocamentos decorativos não representam chamadas de modelo nem ferramentas não observadas.
