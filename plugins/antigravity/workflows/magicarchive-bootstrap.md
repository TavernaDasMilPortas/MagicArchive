---
description: Ritual de Fundação da Biblioteca Arcana — inventariar projeto, compor Guilda adaptativa, gerar dossiês/mapa arquitetônico e materializar via Academia
---

# Workflow · `magicarchive-bootstrap`

1. Verifique conexão com o servidor MCP `magicarchive` e consulte `get_foundation_status`.
2. Execute `discover_project` começando por `stage: "overview"` e aprofunde por estágios (`systems`, `dependencies`, `docs`, `agents`, `risks`).
3. Inspecione seletivamente arquivos de entrada apenas onde houver lacunas reais.
4. Execute `propose_foundation` para gerar:
   - Composição adaptativa da Guilda (preservando Colmeia/agentes pré-instalados);
   - Mapa arquitetônico de dependências;
   - Dossiês iniciais por sistema (fatos observados vs intenções vs hipóteses);
   - Guardiões e decretos arcanos aplicáveis.
5. Registre todas as incertezas e peça aprovação do usuário via UI (aba/drawer **Fundação**) ou `open_question`.
6. Após aprovação do usuário, a materialização cria `docs/magicarchive/architecture-map.json`, `docs/magicarchive/dossiers/*.md`, `docs/magicarchive/guild-catalog.json` (se não houver Colmeia) e instala skills/regras aprovadas via Academia com suporte completo a rollback.
7. Confirme no Antigravity quais definições foram efetivamente descobertas no host (`activation`) e abra o mapa contínuo da Biblioteca Arcana para conferir a planta inicial proporcional ao projeto.
