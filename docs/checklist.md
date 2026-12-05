# Acceptance Checklist · 0.7.1

Legenda: `[x]` implementado e validado em código/CI/navegador; `[ ]` pendente de execução em host real (Antigravity / Unity / Fragmentos no PC do usuário).

## Base v0.2.0 – v0.6.0-rc.1 preservada
- [x] Core event contract, isolated SQLite projects, dedupe and deterministic replay
- [x] Stdio MCP and authenticated SSE/HTTP; local end-to-end test
- [x] Project catalogue import without duplicate coordinator; scoped credentials
- [x] Weighted leaf progress, user confirmation and agent-reported distinction
- [x] Native plugin manifest and documented hook fixtures; preserve host permissions
- [x] Etapas 7–12 (Catálogo, Academia, Leases, Conhecimento/Dossiês, Guardiões, Correspondência/Conselho, Migrações v1–v4, Backup/Restore, Retenção, Release portátil)

## Plano v0.7.1 (R0, V1–V6, G, D)
- [x] **R0 (RC.2):** Empacotador/atualizador Windows com inspeção segura de ZIP, verificação de `apps/dashboard/dist/index.html`, rollback removendo novos arquivos e healthcheck HTTP vivo (`scripts/release/build-release.mjs`, `scripts/update.mjs`)
- [x] **R0 (RC.2):** Academia transacional sem sobrescrita de staging, reversão em falha parcial, detecção de `ROLLBACK_CONFLICT`, bloqueio de falsificação `candidate.installed` e testes de regressão (`tests/rc2-hardening.test.mjs`)
- [x] **R0 (RC.2):** Retenção preservando estado ativo + `rollbackRetention`, restore atômico com `service.lock`, Unity bridge assíncrono com nonce/exit-code e autorização apenas por config do projeto, opt-in efetivo de métricas, `SKILL.md` e versão unificada `0.7.1`
- [x] **V1–V2:** **Arcane Asset Forge (Forja Arcana)** em Node.js (`packages/pixel-assets/forge/*`), Studio local (`forge:studio`), banco semântico com 890 sprites, 224 animações, 8 famílias × 5 variantes, 3 páginas de atlas `512×512`, pranchas de contato e `verify-atlas.mjs`
- [x] **V3:** Mundo contínuo com 24 máscaras ortogonais, crescimento incremental não destrutivo, A* pathfinding, simulação visual separando atividade observada de repouso ambiental decorativo e teste de propriedade em 100 seeds × 5 escalas (`tests/procedural-world.test.mjs`)
- [x] **V4–V5:** UI/UX inteiramente temática Biblioteca Arcana (Canvas dominante, zoom no cursor, minimapa `Carta Arcana`, busca `Ctrl+K`, tooltip WCAG 1.4.13, inspetor em fólio, 6 camadas informacionais, drawers, Crônica & Replay e alto contraste)
- [x] **V6:** QA visual ao vivo no navegador (1440×900 e 1280×720), benchmark de 1 a 100 magos e relatório `docs/v0.7.1-visual-qa-report.md`
- [x] **F (Fundação da Biblioteca):** Motor de descoberta determinístico/incremental (`discovery.mjs`), workflow/skill `magicarchive-bootstrap`, constituição adaptativa com preservação integral da Colmeia sem 2º coordenador (`guild-composer.mjs`), fluxo resumível SQLite v5 com rollback transacional na Academia (`ritual.mjs`), dossiês estruturados, mapa arquitetônico no Dashboard (`FoundationPanel.tsx`), biblioteca inicial proporcional (`generator.ts`), Reconhecimento incremental (`reconnaissance.mjs`), CLI/MCP/Assistente e 10 cenários em `tests/foundation-ritual.test.mjs`

## Pendências obrigatórias em ambiente real (Pacote M / Piloto)
- [ ] Verificar workflow CI completo no GitHub Actions (Ubuntu + Windows) após push
- [ ] (Opcional) Depositar os 3 ZIPs externos em `packages/pixel-assets/source/` e rodar `npm.cmd run forge:build` para extrair e harmonizar os originais
- [ ] Validação nativa no Antigravity instalado (`agy plugin validate --strict`, discovery real de plugin, skills e MCP stdio)
- [ ] Captura e confirmação do payload real de hooks (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) e correlação de sessão no host
- [ ] Execução Unity Editor / UTF real em projeto piloto (`unity-editor-references` e `unity-editor-compile`)
- [ ] Negociação e teste real de M7 (MCP App) / M8 (elicitation/retomada), caso suportados pela versão instalada do Antigravity
- [ ] Piloto completo de ponta a ponta no `fragmentos-tcc` sem alterar gameplay + registro A/B de benchmark (`docs/pilot-fragmentos.md`)
