# Acceptance Checklist · 0.7.2

Legenda: `[x]` implementado e validado em código/CI/testes automatizados locais; `[ ]` pendente de execução em host/ambiente real do usuário (Antigravity / Unity / Fragmentos real / ZIPs externos).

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

## Estabilização v0.7.2 (Etapas A–G em `magicarchive-v0.7.2-foundation-hardening`)
- [x] **A (Contenção P0):** Proteção canônica contra symlink/junction (`safe-path.mjs`), preview/diff + hash de proposta, bloqueio de sobrescrita em personalizações (`CUSTOMIZATION_CONFLICT`), journal durável (`foundation/journal.mjs`) com recuperação após crash real de subprocesso e status honesto `rollback_incomplete`
- [x] **B (Acervo Único & Metadados):** Composição em camadas em `importer.mjs` (`Colmeia > extensões > geral`, coordenador único, separação `agent_definition` vs `skill_only`), frontmatter YAML estruturado em dossiês consumido por `knowledge.mjs` (`paths`, `reviewedCommit`, `dependsOn`, `associatedFilesFingerprint`)
- [x] **C (Descoberta & Análise Semântica):** Desambiguação de IDs homônimos, parser `.gitignore` completo, leitura fisicamente limitada por `openSync/readSync`, cache seletivo, paginação/completeness, bloqueio de falsas aposentadorias em varredura truncada e contrato MCP `revise_foundation_proposal` (`SKILL.md` / workflow atualizados)
- [x] **D (Discovery Real no Host):** Estágios `awaiting_host_discovery`, `partially_confirmed` e `completed`; zero IDs/evidência ausente/versão incompatível bloqueados; UI em `FoundationPanel.tsx` com preview/diff, revisões do Arquimago e checklist com evidência obrigatória
- [x] **E (Coerência Dashboard & Replay):** Migração SQLite v6 (`world_layout_history`), compare-and-swap (`409 Conflict`) em `/api/world/layout`, consulta histórica `?through=`, e guards contra race condition/mistura de projetos/persistência no modo replay (`App.tsx`)
- [x] **F (Harmonizador de ZIPs na Forja):** Os 3 pacotes originais (`0x72_DungeonTilesetII_v1.7.zip`, `kenney_tiny-dungeon.zip`, `kenney_tiny-town.zip`) colocados em `packages/pixel-assets/source/`, extraídos com SHA-256 verificado, harmonizados à `ARCANE_PALETTE` e integrados em `759/890` sprites canônicos consumidos pelo renderer (`apps/dashboard/public/atlases/`, `packages/pixel-assets/credits/provenance.json`)
- [x] **G (E2E Sintético, Alinhamento 0.7.2 & Pós-Auditoria):** Fluxo ponta-a-ponta sintético estilo Fragmentos validado em `tests/v072-foundation-hardening.test.mjs` + correções pós-auditoria de aprovação seletiva (`approvedDossierIds`), rollback completo de arquivos não marcados por hash e fechamento da janela `installCandidate` → `recordJournalAcademyOp`

## Pendências obrigatórias em ambiente real (PC do usuário)
- [ ] Verificar workflow CI completo no GitHub Actions (Ubuntu + Windows) após push
- [ ] Aprovação visual humana final das telas/pranchas regeneradas no navegador (`npm start` e `npm run forge:studio`)
- [ ] Validação nativa no Antigravity instalado (`agy plugin validate --strict`, discovery real de plugin, skills e MCP stdio + confirmação real em `/api/foundation/activate`)
- [ ] Captura e confirmação do payload real de hooks (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) e correlação de sessão no host
- [ ] Execução Unity Editor / UTF real em projeto piloto (`unity-editor-references` e `unity-editor-compile`)
- [ ] Negociação e teste real de M7 (MCP App) / M8 (elicitation/retomada), caso suportados pela versão instalada do Antigravity
- [ ] Piloto completo de ponta a ponta no repositório real `fragmentos-tcc` (ausente neste disco) sem alterar gameplay + registro A/B de benchmark (`docs/pilot-fragmentos.md`)
