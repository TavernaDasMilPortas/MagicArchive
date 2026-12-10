# V6_PROGRESS — Progresso Executável da V6 (O Conselho Supremo)

```yaml
branch: magicarchive-post-pilot-v6
baseRef: ca38e20
lastCompletedSlice: M6.3
currentSlice: M6.5
status: partial_integration_ci_pending
commits:
  - 9cfac55cc0461d7d2e75e40315048c3835a513ce
  - 903a382d4eeabe3aac256451c4c9c135e9ced172
  - 0d7eb74c7d769e99b6596250698772328bc74969
  - 274618f466c88716367ab412bd00934b0ee1557a
  - 0500cd3176108f84633484e6c794f96e0d802f61
  - 561dde5db790549553f55cf6d8ab9137f1a70d66
  - 3c5be8176d054ca662345843a2c0b14f94e8ae3f
  - 21f6ff0e1612b81b8bff4f5257d2f19e8181c51c
  - 0ed9db09c1c9125d5e2ca9dc3dd6ac767c93a758
  - 8da31c7386d86464d805859f413a156ad1f46f18
  - 2a8df5ba61dd3182119d8cdc4e96569b3fab7f19
  - a87fd7b2213e82e33834eee6e6655908a2d7b4d3
  - 27742d5945f3312a2fa8e11d4d346db877d5c027
  - 9b70990d51c00b17004a52bff2d886435e2e02fa
  - f595eafa8b3f437ec909b98500876bd49e6551df
  - 288818df543da6a788c0675e16cc0bc83a5b5f43
  - c9f55ef1604857279280c536367fb995ebccf3bb
  - 79d1707e9ae2b3fd4f2f07300c12229cd092ecbe
  - 17b141a48ae05422e50f81f4c8172257ff84afbc
  - d345ec315f1ab1dd6cd6b3e868b5ec41f3621979
  - 9f814dd1a093440e82e521f5a9a820e31c7755ce
  - 94279cb687608dbe6e5987fe964ede4585c9a228
  - f5553a81d223ea0e2a02c49615df1ab7c5c9ea9d
  - 44a6395b3efe652ca8d1c923ef46e27397f5c372
  - ac8dfbd8298058b8ab076c172521704f972b21c5
  - 3b307c58f28d2bd5f3623f2be2b67a224419b4fc
  - 3c106d21cca7fdb69fe283f1af1e9c48eeeae10c
  - 7a54d85b8eb8a7aeb06be42695584e2992d8b19d
  - e88ca298676e9af120c2befef4394258440f50d4
  - 5f04d3e2a28cf00f4c5de95b0dc3592370eee3cd
  - 9ba88cb4eb4fd5ac64dd587fd384af4a9fa938ba
  - abf6ba967b70696272441a8d24ebe79e4224cdde
  - 0a254242ebbf78acb9937bb6530af8ad76147804
  - ae34017baae95453392a9b3c707a407131c86e0d
  - 3a9201abba2c6074e243de68699bef53d79b61c3
  - eead90389406cfe323c45c33f2611ab411d51160
  - 1ffe8cc6c0f275e1366eb351d856c28cb29265c6
  - a4d7ae2822b77becf861a28e8cacfc5442a3031e
  - 592a929db1d59a59c741fee8e3b28e7535dc667a
  - 7e6a718fd77c529bbb1eab929b4cd17e9339108d
  - 3d32bebd627b8004ef3b21e6dba3ce1e551f6a91
  - d30cae1217c9352c87a0bf6f3af5d73f9c37c2c3
  - 0c11df9df17b404c3539c9a121ab5f87f3f11d35
  - b95a410a131b8e090340fa1f5528bddd51938e6e
  - ec8c13f3754f7fd2b67d851994e8ca53a1362e0e
remotePush: confirmed
schema: 40
changedPaths:
  - apps/dashboard/src/v6Labels.ts
  - apps/dashboard/src/components/feedback/ActionCenterBanner.tsx
  - apps/dashboard/src/App.tsx
  - tests/v6-m6-3-dashboard-ux.test.mjs
  - docs/grand-consecration/V6_PROGRESS.md
  - docs/grand-consecration/V6_TRACEABILITY.md
tests:
  - command: "npm.cmd --prefix apps/dashboard run typecheck && npm.cmd --prefix apps/dashboard run build && node --test tests/v6-m6-3-dashboard-ux.test.mjs tests/v554-hotfix-dashboard.test.mjs"
    result: "pass typecheck + vite build (80 modules) + 3/3 testes (exit 0) em 2026-12-10"
blockers:
  - "BL01..BL06 permanecem aplicáveis; instalação ativa (0.9.1) e Biblioteca real preservadas intactas"
nextSlice: "M6.5 — fechar segurança e UI de transferência; M7.1 — regressões integrais e integração canônica"
nextAction: "Conferir CI do HEAD; investigar Chrome CDP no Windows; revisar locks e recuperação offline; fechar autoridade e recibos de Conselho/Academia/DAG antes de expor mutações; realizar testes reais autorizados."
```

## Ledger de Fatias V6

| Fatia | Status | Commit | Resumo & Evidência | Limitações / Próximo |
|---|---|---|---|---|
| **M0.1** | `implemented_tested` | `9cfac55` | Reconciliado `magicarchive-post-pilot-v5.5` vs `magicarchive-post-pilot-v5.5.4` (`ca38e20`, v0.9.1, schema 40); criada branch `magicarchive-post-pilot-v6` com preservação integral dos 19 arquivos de hotfix + correção de cleanup Windows no teste E2E (`3/3 pass`). Push confirmado. | Instalação persistente local `0.9.1` mantida intocada. |
| **M0.2** | `implemented_tested` | `903a382` | Criados os 5 documentos `V6_*.md`, rodado baseline completo (`346 pass / 1 fail / 2 skip` → corrigido hash dummy `'abc123'` em `v080-semantic-foundation.test.mjs` para `5/5 pass`), dashboard `typecheck`+`build` (`exit 0`), e fixtures sintéticas em `tests/v6-m0-regressions.test.mjs` (`4/4 pass`). Push confirmado. | `dist-release/` contém cópias anteriores; seguir `M0.3`. |
| **M0.3** | `implemented_tested` | `0d7eb74` | Corrigido CAS inicial em `record_mission_strategy` (omite/`null` somente quando nenhuma estratégia existe ainda), `oneOf` mutuamente exclusivo em `capture_learning_proposal` com `not` em `schema-validator.mjs` e `proposalKind` opcional, e `entityVersion` (inteiro `>=1` ou semver) + validação de `executionMode` em `lifecycle.mjs`. `22/22 pass`. Push confirmado. | Seguir para `M0.4`. |
| **M0.4** | `implemented_tested` | `274618f` | Adicionado `computeClosureGates` em `diagnoseRow` (separando `runFinished`, `implemented`, `validated`, `archived`, critérios pendentes/falhos, `staleHomologation` e `nextAction`), endurecido `validateMission` (CAS por `expectedPlanVersion`/`expectedPlanHash`, aceite agrupado somente de critérios humanos, bloqueio de falhos/arquivados), liberado arquivamento oficial pelo `local_user` sem fabricar validação (`validated_archive` vs `unvalidated_archive`), e atualizado `PersistentMissionsPanel.tsx`. `10/10 pass` + dashboard `typecheck`/`build` ok. Push confirmado. | Seguir para `M0.5`. |
| **M0.5** | `implemented_tested` | `0500cd3` | Executados probes não invasivos `agy 1.5.27` (`--version`, `--help`, `plugin`, `mcp`, `agent`, `models`, `usage`), atualizado `packages/diagnostics/capabilities.mjs` (`KNOWN.agy`, `evaluateHostCompatibility`), documentada matriz de capacidades + auditoria UX/erros em `V6_CAPABILITIES.md`, e adicionados testes em `tests/v6-m0-5-capabilities.test.mjs` (`5/5 pass`). Push confirmado. | Seguir para `M0.6`. |
| **M0.6** | `implemented_tested` | `561dde5` | Adicionado `rebindProjectRoot` em `packages/project-kit/project-identity.mjs` (UUID persistente, `legacyRootAliases`, validação de colisão/UUID/symlink, atualização oficial de `project_activations.root_path`, rotação de credenciais locais) e `packages/project-kit/portability/library-bundle.mjs` (`exportLibraryBundle` sem segredos/locks + `importLibraryBundle` com dry-run, validação traversal/symlink/hash/downgrade/destino ocupado e rollback transacional). `v6-m0-6-portability` `2/2 pass`, `migrations-backup-release` `5/5 pass`. Push confirmado. | Gate M0 completo em fixtures! |
| **M1.1** | `implemented_tested` | `3c5be81` | Criado `packages/domain/mages.mjs` (`AgentDefinition`, `AgentProjection`, `AgentInstance`, `detectCatalogCollisions`, `selectContextualMages`) e integrado em `packages/project-kit/importer.mjs` (`loadCatalog` com `projectId` e verificação de `SKILL.md` vs mago executável, colisões de ownership/ID, precedência local vs global e versões semver/inteiro). `8/8 pass`. Push confirmado. | Seguir para `M1.2`. |
| **M1.2** | `implemented_tested` | `21f6ff0` | Endurecido `packages/project-kit/foundation/incremental-evolution.mjs` com `validateEntityCompositionQuality`, rejeição de raízes genéricas (`Assets`/`.`/`src`), exclusão de propagação de dependências por sistemas catch-all, separação autoral vs terceiros (`Plugins`/`ThirdParty`/`Vendor`/`node_modules`), desambiguação de homônimos (`disambiguateDomainSlug`), e cura de referência de dossiê ausente. `7/7 pass`. Push confirmado. | Seguir para `M1.3`. |
| **M1.3** | `implemented_tested` | `0ed9db0` | Criado `packages/adapter-antigravity/agent-materializer.mjs` (`previewAgentMaterialization`, `applyAgentMaterialization`, `rollbackAgentMaterialization`): bloqueia `skill_only` e gravação em `.agents/agents` sem contrato host verificado, gera manifest/hash/toolScope/referências portáteis, aplica CAS + preservação de customizações + rollback transacional, e mantém `materialized_only` separado de descoberta real (`5/5 pass`). Push confirmado. | Seguir para `M1.4`. |
| **M1.4** | `implemented_tested` | `8da31c7` | Criado `apps/local-service/services/temporary-mages.mjs` (escopo/orçamento/lease limitados, arquivo preservando experiências e genealogia, ascensão somente com evidência + aprovação `local_user`), `assembleDynamicTeam` em `packages/domain/mages.mjs` (reuso sem redundância e sinalização de lacunas), e distinção visual skill vs mago executável vs instância vs descoberta em `EntitiesPanel.tsx`/`types.ts`. `4/4 pass` + dashboard `typecheck`/`build` ok. Push confirmado. | Gate M1 completo em fixtures! |
| **M2.1** | `implemented_tested` | `2a8df5b` | Estendido `apps/local-service/services/policy.mjs` com perfis de autonomia (`supervised`, `balanced`, `expedition`, `custom`) separados de eficiência, `computeRiskLevel`/`evaluateAuthorization` computados pelo Core (ignorando risco declarado pelo cliente e preservando gates `R3`/`R4` e BL06/A09), e `openPolicyApprovals` versionado com revogação. `7/7 pass`. Push confirmado. | Seguir para `M2.2`. |
| **M2.2** | `implemented_tested` | `a87fd7b` | Adicionado `selectAdaptiveStrategy` em `packages/project-kit/delegation/strategy.mjs` separando `topology`, `reasoning` e `flow`, escolhendo menor custo suficiente (`deterministic_first`), exigindo capacidade verificada + cota conhecida para `parallel_independent`, degradando para sequencial com justificativa e bloqueando override sem capacidade. `10/10 pass`. Push confirmado. | Seguir para `M2.3`. |
| **M2.3** | `implemented_tested` | `27742d5` | Criado `apps/local-service/services/council.mjs` (`openCouncil`): Conselho em 4 níveis (`consultation`, `assistance`, `technical`, `supreme`), detecção de parecer simulado, preservação de divergências/critérios, bloqueio por falta de evidência e gates não contornáveis, recurso ao Supremo, expiração por timeout sem autoaprovação e Correspondência Arcana persistente sem escrita em sistema alheio. `3/3 pass`. Push confirmado. | Seguir para `M2.4`. |
| **M2.4** | `implemented_tested` | `9b70990` | Adicionado `evaluateBudgetAndModelGovernor` e `openBudgetCheckpoints` em `apps/local-service/services/assisted-quota.mjs` (perfis de eficiência independentes, cota `unknown != 0`, tokens nunca derivados de bytes, pausa segura por limite de cota/disco/concorrência e bloqueio de retomada após revogação) + card de Orçamento na Mesa em `PersistentMissionsPanel.tsx`. `5/5 pass` + dashboard `typecheck`/`build` ok. | **Gate M2 atingido em fixtures!** Avançar para `M3.1` (Adaptador Antigravity). |
| **M3.1** | `implemented_tested` | `f595eaf` | Criado `packages/adapter-antigravity/adapter.mjs` (`createAntigravityAdapter`: `capabilities()`, `bindSessionRun()`, `ingestHook()`, `flushQueue()`, `replayBoundEvents()`, `dispatch()`, `cancel()`, tabelas `adapter_explicit_bindings` e `adapter_hook_events`, allowlist/dedupe/reordenação/fila offline e separação estrita entre modo `mock` e host real sem inferência temporal). Verificado com `tests/v6-m3-1-adapter-hooks.test.mjs`, `v554-m6-hooks-telemetry` e `communication` (`4/4 pass`). | Avançar para `M3.2` (Despacho único/especialista + fallback cooperativo). |
| **M3.2** | `implemented_tested` | `288818d` | Criado `packages/adapter-antigravity/dispatch.mjs` e integrado ao `adapter.mjs`: despacho nativo/mock verificado vs `cooperative_handoff_only`, guarda estrita de `skill_reference_only` (nunca conta como invocação programática), bloqueio por permissão revogada e versão incompatível de host, cancelamento e receipt de conclusão sem persistir prompt bruto. Verificado com `tests/v6-m3-2-dispatch.test.mjs`, `v6-m3-1` e `v6-m1-3` (`4/4 pass`). | Avançar para `M3.3` (Gate de Swarm / multiagente nativo). |
| **M3.3** | `implemented_tested` | `c9f55ef` | Criado `packages/adapter-antigravity/swarm-gate.mjs` (`evaluateSwarmProof`, `invokeSwarm`, tabela `adapter_swarm_gates`): proíbe `Orchestrator == Swarm` e `Boost == agente independente`, rejeita `skill_only`/identidade duplicada/escrita sem isolamento/receipt ausente, degrada honestamente para `sequential_single_specialist` ou `cooperative_handoff_only` com `extraAiCallsTriggered: 0` e separa `mock_swarm_verified` de `native_swarm_verified`. Verificado com `tests/v6-m3-3-swarm-gate.test.mjs`, `v6-m3-2` e `v6-m2-2` (`5/5 pass`). | Avançar para `M3.4` (Handshake com interface nativa & estado de descoberta). |
| **M3.4** | `implemented_tested` | `79d1707` | Criado `packages/adapter-antigravity/native-handshake.mjs` (`validateNativeHandshake`, `normalizeWindowsSafePath`) e integrado `dispatchBridgeJsonRpc` em `packages/mcp-server/pilot-app-bridge.mjs`: validação explícita de versão de host Antigravity/protocolo MCP, supressão honesta de UI/botões placebo quando MCP App não está disponível, e segurança de caminhos Windows com espaços e Unicode. Verificado com suíte completa M3 + M0.5 (`7/7 pass`). | **Gate M3 atingido em fixtures!** Avançar para `M4.1` (Coordenação segura / DAG dinâmico). |
| **M4.1** | `implemented_tested` | `17b141a` | Criados `packages/project-kit/delegation/dag-replan.mjs` (`validateDagTopology`, `replanDagOnFailure`) e `apps/local-service/services/dag-coordination.mjs` (`openDagCoordination`, tabela `mission_compensations`): rejeição de ciclos/deps ausentes, failover de especialista preservando tarefas validadas, teto de 2 rodadas de correção antes do Conselho e compensação idempotente por `idempotencyKey`. Verificado com `v6-m4-1`, `orchestration-dag`, `operations` e `missions` (`12/12 pass`). | Avançar para `M4.2` (Safe path & leases cooperativos). |
| **M4.2** | `implemented_tested` | `d345ec3` | Endurecido `packages/project-kit/safe-path.mjs` (bloqueio de nomes curtos 8.3 `~1`, ADS `:stream`, UNC, colisões por case-folding Windows em `validateSafeBatchPaths`) e criado `apps/local-service/services/safe-leases.mjs` (`createSafeLeaseGuard`: bloqueio de symlinks/junctions em leases, conflitos compostos `.meta`/pasta e expiração segura com `fencingEpoch`). Verificado com `v6-m4-2`, `delegation` e `v6-m4-1` (`4/4 pass`). | Avançar para `M4.3` (Worktrees gerenciadas e gate de merge). |
| **M4.3** | `implemented_tested` | `9f814dd` | Adicionados `preMergeCheck` (validação read-only de árvore limpa, origem limpa e `git merge-tree --write-tree` com exigência de aprovação humana) e `recoverInterruptedWorktree` (reconciliação segura sem apagar arquivos sujos) em `apps/local-service/services/managed-worktrees.mjs`. Verificado com `tests/v6-m4-3-managed-worktrees.test.mjs` e `integration-worktree` (`2/2 pass`). | Avançar para `M4.4` (Protocolo de coordenação Unity). |
| **M4.4** | `implemented_tested` | `94279cb` | Criado `packages/portal-unity/coordination.mjs` (`createUnityCoordinationGuard`, `auditUnityMetaPairing`, `evaluateUnityVerificationState`, tabela `unity_asset_locks`): escrita exclusiva `.unity`/`.prefab`/`.meta`, bloqueio em PlayMode/compilação, auditoria estática de `.meta` órfãos/ausentes/GUIDs duplicados e honestidade BL04 quando Unity Editor está offline. Verificado com `v6-m4-4`, `portal-unity` e `unity-integration` (`5/5 pass`). | **Gate M4 atingido em fixtures!** Avançar para `M5.1` (Guardiões & Verificadores). |
| **M5.1** | `implemented_tested` | `f5553a8` | Criado `packages/project-kit/checkers/guardian-gate.mjs` (`evaluateGuardianGate`) e endurecido `packages/project-kit/checkers/runner.mjs`: emissões explícitas de `baselineDigest`, `trustClass: 'observed_not_acceptance'`, `acceptanceAuthorized: false`, tratamento `incomplete_coverage` e bloqueio estrito de autoaceitação (`author == reviewer`). Verificado com `v6-m5-1` e `checkers` (`4/4 pass`). | Avançar para `M5.2` (Câmara & Avaliações independentes anti-simulação). |
| **M5.2** | `implemented_tested` | `44a6395` | Adicionados `evaluateWithIndependence` em `apps/local-service/services/evaluations.mjs` e `recommendChamberChoice` em `apps/local-service/services/chamber.mjs`: bloqueio explícito de `author == reviewer` (`INDEPENDENT_REVIEWER_REQUIRED`), rejeição de proveniência `simulated`/`self_attested`/`mock`/`synthetic` (`ANTI_SIMULATION_BLOCKED`) e preservação integral do gate humano (`acceptanceAuthorized: false`, `promotion: 'blocked'`). Verificado com `v6-m5-2`, `evaluations` e `v081-evals` (`4/4 pass`). | Avançar para `M5.3` (Portal Unity endurecido). |
| **M5.3** | `implemented_tested` | `ac8dfbd` | Adicionado `getUnityPortalReadiness` em `packages/portal-unity/capabilities.mjs`: consolida probe CLI, presença de `UnityLockfile`, inspeção estática `.meta`/YAML, e estado honesto `unity_editor_unavailable` quando offline (BL04). Verificado com `v6-m5-3`, `portal-unity`, `unity-integration` e `v6-m4-4` (`6/6 pass`). | Avançar para `M5.4` (Forja de Ferramentas / Arsenal). |
| **M5.4** | `implemented_tested` | `3b307c5` | Adicionados `verifyPackageGate` em `apps/local-service/services/tool-forge.mjs` e `recommendArsenalPromotion` em `apps/local-service/services/forge-mission-use.mjs`: validação estrita de `packageHash`, bloqueio pós-quarentena, exigência de usos em múltiplas missões e proibição de promoção automática (BL01). Verificado com `v6-m5-4`, `forge-mission-use`, `tool-forge` e `forge-sandbox` (`6/6 pass`). | **Gate M5 atingido em fixtures!** Avançar para `M6.1` (Academia v1->v2). |
| **M6.1** | `implemented_tested` | `3c106d2` | Criado `apps/local-service/services/academy-graduation.mjs` (`openAcademyGraduation`, tabela `academy_graduations`): progressão controlada `v1 -> v2+`, bloqueio automático em regressão ou falha crítica, verificação independente anti-simulação, aprovação humana obrigatória e rollback transacional (`rollbackGraduation`) com genealogia preservada. Verificado com `v6-m6-1`, `v6-m5-2` e `evaluations` (`3/3 pass`). | Avançar para `M6.2` (Integração Fundação + Academia). |
| **M6.2** | `implemented_tested` | `7a54d85` | Criado `apps/local-service/services/continuous-improvement.mjs` (`openContinuousImprovement`: `collectSignals`, `proposeFoundationFromSignals`, tabela `foundation_academy_links`) conectando falhas recorrentes e compensações DAG reais à evolução incremental da Fundação sem auto-aplicação (`local-user` obrigatório). Verificado com `v6-m6-2` e `v6-m1-2` (`3/3 pass`). | Avançar para `M6.3` (Reformulação visual UI/UX Dashboard). |
| **M6.3** | `implemented_tested` | *(commit desta fatia)* | Criados `apps/dashboard/src/v6Labels.ts` (tradução integral PT-BR de estados/perfis V6, `formatActionError` para remediação de erros e `buildActionButtonState` contra botões placebo) e `ActionCenterBanner.tsx`, integrados em `App.tsx`. Verificado com `tsc`, `vite build` (80 módulos) e `v6-m6-3` + `v554-hotfix-dashboard` (`3/3 pass`). | Avançar para `M6.4` (Observatório & Métricas honestas). |

| **M6.4** | `integrated_ci_pending` | `e88ca29` → `3a9201a` | Agregador endurecido para consentimento, valores numéricos válidos e proveniência; conectado à API existente `GET /api/metrics` via campo aditivo `observatoryReport`, consumido em `ObservatoryPanel.tsx` com fallback legado, escopo de projeto e distinção de cota assistida. Adicionados testes unitários e de HTTP real/isolamento. | CI pendente; nenhum contador real de cota ou host verificado inventado. |

## Retomada após interrupção da cota — 10/12/2026

- HEAD recebido `e88ca298676e9af120c2befef4394258440f50d4`: WIP M6.4 sem teste. CI anterior [48550397696](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48550397696): Windows passou; Ubuntu 391 pass / 2 fail / 2 skip. As duas falhas eram no teste da Academia que dependia de caminho fixo do Chrome Windows (sem executar instalação no Linux) e no teste de hook que esperava LOCALAPPDATA também em POSIX.
- Commits `ae34017`, `3a9201a`: teste de fallback usa HOME isolado em POSIX e LOCALAPPDATA em Windows; teste de Academia usa HTTP real quando o browser não está disponível, mantendo a verificação do arquivo instalado e estado persistido. Não declarar browser E2E quando não executado.
- M6.4: `node --test tests/v6-m6-4-observatory.test.mjs tests/v554-m6-hooks-telemetry.test.mjs`, suíte completa, dashboard typecheck/build e browser smoke devem ser confirmados no CI. O código foi editado via GitHub; testes locais de Windows/Antigravity/Unity não executados por este executor.
- Auditoria de integração: os novos módulos de Council, temporary-mages, DAG coordination, Academy graduation e continuous improvement não aparecem ligados ao servidor principal no HEAD inicial. Antes de expor mutações, revisar contratos, autorização, proveniência e ligação aos stores canônicos; funções testadas isoladamente não equivalem a jornada integrada. M6.3 ainda não representa toda a Mesa do Arquimago proposta nem prova UX.
- M6.5: preservar fronteira offline de snapshot/import e revisão de segurança; não chamar funções que requerem service lock de dentro do próprio Core ativo. Não modificar instalação, Biblioteca real, main, release ou projeto do usuário.

- M6.5 hardening (`eead903`, `1ffe8cc`, `a4d7ae2`, `592a929`): manifesto allowlist, validação de caminhos e arquivos não listados, cópia somente de arquivos verificados, snapshot anterior à primeira mutação, preservação de recibos/WAL/SHM e rejeição de symlinks pendentes. Rollback de exceções tratadas, não garantia de recuperação após morte abrupta do processo. Arquivos do workspace permanecem no pacote para adoção/reconciliação explícita; importação não sobrescreve clone. UI de transferência e teste real entre PCs pendentes.
- M4.1 / M6.2 (`7e6a718`, `3d32beb`, `d30cae1`, `0c11df9`, `b95a410`, `ec8c13f`): ausência de handler não produz compensação bem-sucedida; recibos ambíguos excluídos; referências de evidência devem pertencer aos sinais atuais do projeto. Projeção read-only conectada à API e Biblioteca Viva; teste HTTP de isolamento adicionado. Nenhuma promoção ou evolução aplicada automaticamente.
- CI [48551871952](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48551871952) no commit `3a9201a`: Ubuntu passou, Windows falhou no teste de browser da Academia com Chrome CDP page target not found; não declarar suíte verde. CI [48553748152](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48553748152) no commit `ec8c13f` em execução na consulta. Não houve teste local neste ambiente.
- Revisão transversal ainda necessária: Conselho deve vincular identidade de autor/revisor/coordenador a autoridade e recibos canônicos (não confiar em IDs/proveniência declarados); graduação da Academia deve exigir elegibilidade e CAS vinculados à ativação/rollback canônicos; DAG precisa de handlers reais e idempotência transacional antes de expor mutações. Não liberar endpoints de escrita apenas para marcar marcos como completos. M7.2/M7.3 exigem host e dados de teste locais autorizados.

## Notas de Reconciliação (M0.1 / M0.2)
- `origin/magicarchive-post-pilot-v5.5` está na referência 0.9.0/schema 39; `magicarchive-post-pilot-v5.5.4` (`ca38e20`) contém 11 commits posteriores alinhando `0.9.1` e `LATEST_SCHEMA_VERSION = 40`.
- `node scripts/diagnose.mjs` confirmou Node `24.14.0`, Git `2.46.0`, `agy` `1.5.27` (`operationsStatus: not_tested`), `unity: absent`, `gh: absent`.
- Nenhum dado real, token, config local ou banco SQLite foi alterado ou versionado.

## Integração CLOSE — 10/12/2026

Checkpoint detalhado em [V6_CLOSE_PROGRESS.md](V6_CLOSE_PROGRESS.md). Base `a9bb353`; último código `032c2019`. Conselho, Oráculo, recomendações de equipe e política já integrados em subconjunto no Core/MCP/UI; CI intermediário `1286779` [48562553752](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48562553752): Windows 400 pass, Ubuntu 399 pass, zero falhas, package success. Sucessão Academy, Mesa e CLI offline adicionadas posteriormente, CI final pendente. Nenhum marco de fechamento deve ser considerado integralmente concluído sem satisfazer seus gates. Próxima fatia: validar HEAD e fechar autoridade/migrações e execução canônica. Sem mudança na instalação ativa ou release.
