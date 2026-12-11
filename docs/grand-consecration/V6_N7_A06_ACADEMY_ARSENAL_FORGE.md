# N7.A.06 — Academia, Arsenal e Forja: checkpoint técnico

Data: 11/12/2026. Branch magicarchive-post-pilot-v6. Código de referência: `38e5db1fc510b07935313a4ce1aa14f48d3caee8`. A.01–05 liberados por CI 48811801464, com prova dos dois SO e pacote (sem release), conforme relatório anterior. A.07–10 NÃO iniciados.

## Implementação desta rodada

- `03f023f`: exclusão mútua no Core para trial, execução de uso em missão e probe de promoção Arsenal. Checagem global dentro da transação que grava o novo intent, inclusive entre projetos; estado running/recovery_required impede outro efeito. Não depender exclusivamente da rota HTTP nem liberar por restart. Mantém idempotência dos recibos já concluídos.
- `03f023f`: Forge rejeita saída sem identidade do ambiente de isolamento ou sem schema de saída. Casos reservados continuam privados e aprovação exige recibo exato.
- `03f023f`: AcademyActivation verifica observação completa, contagem e unicidade dos caminhos, hashes exatos, lotes limitados; zero resultados não passa; edição manual invalida a projeção.
- `38e5db1`: teste de promoção efetiva do Arsenal, duas missões distintas, autorização humana, preview obsoleto, exclusão de probe e trial, idempotência e recibo histórico incompleto. Não atribuir execução automática à promoção.

## Disposição dos gates

| Área | Evidência/limite |
|---|---|
| Experiência, curadoria, genealogia (B01–12) | N5.2–4 e suítes de curadoria/experiência/histórico; revisão de replay, CAS, versão e vínculo de origem. Novos gates de ativação exigem bytes completos. Revisão de acervo compartilhado segue A.07. |
| Academy/eval (AC01–08) | Suítes versionadas, replay estático, casos reservados, gate comportamental, worktrees, versão exata, graduação projetada sem promoção automática. Revisão humana de comportamento é atestação, não independência nativa verificada. |
| Invocações, perfis e comparação (AC09–13) | Evidência anterior de Oráculo, observatório e experimento isolado. Preservar emenda AC10/11 somente quota do provedor; custo local, limites e proveniência não dispensados. Comparação real e métricas finais continuam B/A.13. |
| Forja/Arsenal (P09–12) | Staging versionado, gates, trial, dois usos distintos, promoção explícita, quarentena. Novo fence e regressões aguardam CI atual. A Forja nesta V6 permanece experimental, não é autorização para código arbitrário. |
| Unity e Guardiões (P01–08) | Testes anteriores e gates compartilhados com A.04/A.07; capability ausente não equivale a aprovação. Host real não executado. |
| Conhecimento/acervo G01–12 | Referências preservadas no ledger abaixo. Gates específicos de promoção entre projetos, sanitização, retenção e segurança permanecem A.07. |

## Evidências e bloqueios

Baseline de entrada `178f93b`: CI 48811801464 verde Windows/Ubuntu/package, inclusive suítes B/AC/P e N5. Novos testes NÃO herdam aprovação do baseline. [CI da correção](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48816682437); [CI do teste ampliado](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48816886183). Em execução na consulta; não declarar A.06 encerrado sem conferir resultados e corrigir eventual regressão. BL01 sandbox adversarial e BL06 independência real não provados; Windows probe existente é preparado/não executado, sem liberação de execução. Rootless Linux exige runtime e controles comprovados. Não ampliar escopo para V8. Sem checkout local, edição GitHub e CI remoto. Nenhum teste em instalação real, main, Fragmentos ou release.

## Índice normativo (49 requisitos, não aceite por referência)

| ID | Donos | Evidências de teste |
|---|---|---|
| P01 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m4-4-unity-coordination.test.mjs`, `tests/v6-m5-1-checkers.test.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` |
| P02 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m4-4-unity-coordination.test.mjs`, `tests/v6-m5-1-checkers.test.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` |
| P03 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m4-4-unity-coordination.test.mjs`, `tests/v6-m5-1-checkers.test.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` |
| P04 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m4-4-unity-coordination.test.mjs`, `tests/v6-m5-1-checkers.test.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` |
| P05 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m4-4-unity-coordination.test.mjs`, `tests/v6-m5-1-checkers.test.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` |
| P06 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m4-4-unity-coordination.test.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` |
| P07 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m5-4-tool-forge.test.mjs` |
| P08 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m5-4-tool-forge.test.mjs` |
| P09 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m5-4-tool-forge.test.mjs` |
| P10 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m5-4-tool-forge.test.mjs` |
| P11 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m5-4-tool-forge.test.mjs` |
| P12 | N7.A.04, N7.A.06, N7.A.07 | `tests/v6-m5-3-unity-portal.test.mjs` |
| B01 | N7.A.06 | `tests/v6-m0-3-mcp-contracts.test.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` |
| B02 | N7.A.06 | `tests/v6-m6-1-academy-graduation.test.mjs` |
| B03 | N7.A.06 | `tests/v6-m6-1-academy-graduation.test.mjs` |
| B04 | N7.A.06 | `tests/v6-m6-1-academy-graduation.test.mjs` |
| B05 | N7.A.06 | `tests/v6-m1-1-mage-catalog.test.mjs`, `tests/v6-m1-4-temporary-mages.test.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` |
| B06 | N7.A.06 | `tests/v6-m1-4-temporary-mages.test.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` |
| B07 | N7.A.06 | `tests/v6-m1-4-temporary-mages.test.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` |
| B08 | N7.A.06 | `tests/v6-m1-4-temporary-mages.test.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` |
| B09 | N7.A.06 | `tests/v6-m1-4-temporary-mages.test.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` |
| B10 | N7.A.06 | `tests/v6-m6-1-academy-graduation.test.mjs` |
| B11 | N7.A.06 | `tests/v6-m6-1-academy-graduation.test.mjs` |
| B12 | N7.A.06 | `tests/v6-m6-1-academy-graduation.test.mjs` |
| AC01 | N7.A.03, N7.A.06, N7.A.07 | `tests/evaluations.test.mjs` |
| AC02 | N7.A.03, N7.A.06, N7.A.07 | `tests/evaluations.test.mjs` |
| AC03 | N7.A.03, N7.A.06, N7.A.07 | `tests/evaluations.test.mjs` |
| AC04 | N7.A.03, N7.A.06, N7.A.07 | `tests/evaluations.test.mjs`, `tests/v081-evals.test.mjs` |
| AC05 | N7.A.03, N7.A.06, N7.A.07 | `tests/controlled-experiments.test.mjs` |
| AC06 | N7.A.03, N7.A.06, N7.A.07 | `tests/evaluations.test.mjs`, `tests/v6-m5-2-chamber-evaluations.test.mjs` |
| AC07 | N7.A.03, N7.A.06, N7.A.07 | `tests/v6-m6-1-academy-graduation.test.mjs`, `tests/v6-n5-graduation-projection.test.mjs` |
| AC08 | N7.A.03, N7.A.06, N7.A.07 | `tests/evaluations.test.mjs` |
| AC09 | N7.A.03, N7.A.06, N7.A.07 | `tests/v6-m2-2-oracle-strategy.test.mjs`, `tests/v6-m2-4-quota-efficiency.test.mjs`, `tests/v6-m6-4-observatory.test.mjs`, `tests/v554-m6-hooks-telemetry.test.mjs` |
| AC10 | N7.A.03, N7.A.06, N7.A.07 | `tests/v6-m2-4-quota-efficiency.test.mjs`, `tests/v6-m6-4-observatory.test.mjs`, `tests/v554-m6-hooks-telemetry.test.mjs` |
| AC11 | N7.A.03, N7.A.06, N7.A.07 | `tests/v6-m2-4-quota-efficiency.test.mjs`, `tests/v6-m6-4-observatory.test.mjs`, `tests/v554-m6-hooks-telemetry.test.mjs` |
| AC12 | N7.A.03, N7.A.06, N7.A.07 | `tests/v6-m2-4-quota-efficiency.test.mjs`, `tests/v6-m6-4-observatory.test.mjs`, `tests/v554-m6-hooks-telemetry.test.mjs` |
| AC13 | N7.A.03, N7.A.06, N7.A.07 | `tests/v6-m2-4-quota-efficiency.test.mjs`, `tests/v6-m6-4-observatory.test.mjs`, `tests/v554-m6-hooks-telemetry.test.mjs` |
| G01 | N7.A.06, N7.A.07 | `tests/v6-m1-1-mage-catalog.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| G02 | N7.A.06, N7.A.07 | `tests/v6-m1-1-mage-catalog.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| G03 | N7.A.06, N7.A.07 | `tests/v6-m1-1-mage-catalog.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| G04 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G05 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G06 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G07 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G08 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G09 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G10 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G11 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |
| G12 | N7.A.06, N7.A.07 | `tests/v6-m0-6-portability.test.mjs` |

Novas regressões: `tests/v6-n7-a06-activation-observation.test.mjs`, `tests/forge-sandbox.test.mjs`, `tests/forge-mission-use.test.mjs`, `tests/v6-m5-4-tool-forge.test.mjs`. Status: implementation corrections published / verification pending. Próximo passo: confirmar CI e concluir revisão de requisitos exclusivos B01–12 e efeitos reais do domínio antes de liberar A.07.

## Rodada complementar — 11/12/2026

- CI 48816682437 (SHA `03f023f`): Windows/Ubuntu/package success, release skipped. As correções de exclusão mútua, isolamento e observação de bytes estão verificadas nessa revisão.
- CI 48816886183 e 48817123928: regressão ampliada Arsenal falhou com FOREIGN KEY constraint failed (fixture criou trial de projeto inexistente). Corrigido por `709ad1f`: ensureProjectScope antes do registro de recuperação e asserção de invalidação de promoção quando a cadeia de uso é incompleta. CI 48819915615 Ubuntu success, Windows pendente na consulta. Em 48816886183 ocorreram também timeouts de Core/portal/instalador no Windows, não reproduzidos em 48817123928 nem na CI inicial; não classificá-los como resolvidos em definitivo, manter observação em CI final.
- `4d96944`: todos os sucessores com gate comportamental passam a ter recibo com snapshotHash, tipo, baseline e fingerprint da raiz, não apenas os oriundos de curadoria. Projeção de instalação/restauração valida a raiz quando presente; rota legada de ativação exige observação de instalação de sucessor com recibo. Regressão real Git/SQLite confirma instalação, bloqueio de cópia com bytes idênticos, rollback e distinção de descoberta não verificada. CI 48820247786 em execução.
- `a9e6a6d` B12: inventário de aprendizagem inclui experiências estruturadas, graduações, promoções/revisões de reuso do Arsenal, experiências de magos temporários e vínculos Fundação–Academia; preserva dados em seu lugar, sem conteúdo privado no retorno e sem incluir journals operacionais transitórios que invalidariam o próprio efeito. Regressão cobre mudança pós-preview, isolamento de outro projeto, hashes e continuidade após reopen. A composição do inventário muda por design; previews anteriores exigem revisão atualizada. CI 48820522484 em execução.

### Revisão dos requisitos exclusivos B01–12

| ID | Implementação e prova técnica revisada | Limitação remanescente |
|---|---|---|
| B01–03 | learning.mjs, learning-curation.mjs, learning-classifier.mjs; N5.2: captura por missão, fonte, hipótese/fato, restatement e dedup; não inferir causalidade. | Aprendizado real de missão não comprovado por fixture. |
| B04 | N5.3: CAS, conflito, substituição explícita e arquivamento sem apagar predecessor. | Conflito semântico real requer revisão humana; integração de acervo A.07. |
| B05/07/09 | entity-history.mjs, genealogy.mjs e testes entity-history: arquivo imutável, parentes exatos, restore preview; N5.4: sucessor revisável sem escrever workspace. | Não inferir competência nem estado ativo por genealogia. |
| B06 | entity-evolution.mjs e teste estrutural: create/merge/split/retire, cardinalidade, ancestry e revisão. | Proposta estrutural não é ativação nem alias automático; não declarar nova definição instalada. |
| B08 | promotion-gate.mjs, academy-activation.mjs; testes replay, heldout, revisão humana, prova dos bytes e rollback. | BL06 independência de pessoa/host permanece não verificada. |
| B10 | learning.mjs consulta recibos duráveis de critério, capture registra experiência por operação com idempotência. | Cobertura de checkpoints/fail/suspend reais deve ser demonstrada na jornada de host; captura de causa/correção não é automática sem evidência. |
| B11 | recorrência por critério/hash em baselines distintos, classificação e linkTool exigem revisão de origem; measuredSavings null antes de medição. | Não inferir economia nem equivalência semântica. |
| B12 | learning-providers.mjs e learning-continuity.mjs; E12/B12 e novo teste de registros pós-V5. | Nova CI pendente; migração/transferência integral permanece A.10/11 e B. |

Estado: A.06 implementações complementares publicadas, aguardando CI do SHA de código `a9e6a6d4ca05c4a03cbdf797c6fb1a421b25182e` ([run 48820522484](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48820522484)). Não liberar A.07 enquanto o gate técnico estiver pendente; não tratar B ou critérios compartilhados como aceitos por este documento.

## Evidências verificadas da revisão final de código

SHA `a9e6a6d4ca05c4a03cbdf797c6fb1a421b25182e`, [CI 48820522484](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48820522484). Ubuntu job 150107785118: success, 477 testes, 475 PASS, 0 FAIL, 2 SKIP (estudo real Fragmentos e Setup Windows). Build, smoke portal, Chromium Core/MCP/Git e dry-run aprovados. Windows job 150107784688: in_progress; pacote: aguarda jobs de teste. Não inferir aprovação de jobs em execução.

Resultados nomeados, extraídos do log Ubuntu do SHA acima (29 regressões selecionadas de domínio, não prova de cobertura integral por requisito):

- PASS — AC05/AC13: real separate Git baselines, declared skill treatment, fixed criteria and inconclusive product/host evidence
- PASS — B05/B07/B09: immutable archived versions, project-local ancestry and hash-bound restore preview
- PASS — B06: structural proposals bind exact ancestry, preserve archive and never activate successors
- PASS — AC01/AC02/AC04/AC06: immutable suites, real staged bytes, negative/heldout, comparability and no promotion
- PASS — P11: exact trial, one-use independent approval, two mission receipts and quarantine
- PASS — P10: fixed rootless controls, local image, no mounts or host env, unavailable Windows
- PASS — P10: private immutable suites, exact expected results and no auto-promotion
- PASS — N7.A.06: observed output without isolation environment cannot pass a reserved suite
- PASS — E12/B12: DB learning changes invalidate regeneration previews; other project stays isolated
- PASS — E12/B12: schema 27-31 stores participate in project-local regeneration inventory
- PASS — N7.A.06 / B12: structured experiences and durable Academy/Arsenal learning bind regeneration previews
- PASS — B08: exact lineage, replay, heldout gain, conflict and human review cannot grant automatic activation
- PASS — P09: immutable project-scoped tool staging verifies source and never grants execution
- PASS — P12: local user quarantines or retires exact tool version with CAS; no artifact deletion or activation
- PASS — genealogy is deterministic across order, preserves merge/split and never inherits metrics
- PASS — accepted Forge lead links exact tool version only; CAS, stale source and permissions fail closed
- PASS — curation trace resolves exact Forge evidence without promoting or inferring savings
- PASS — N5.8: stale evidence rejects before writing and rollback preserves unrelated bytes
- PASS — M5.4 / P07-P11 / BL01 / R-V6-09: Tool Forge verifyPackageGate & recommendArsenalPromotion enforce hash/disposition/multi-mission evidence without automatic promotion
- PASS — M6.1 / B01-B12 / R-V6-02: Academy v1->v2 graduation blocks regressions & self-review, preserves genealogy, requires human approval and supports clean rollback
- PASS — M6.2 / E01-E12 / B01-B12 / R-V6-03: collects operational compensation/learning signals and proposes Foundation evolution without auto-applying
- PASS — N5.1: learning and history authority agrees with service boundaries
- PASS — N5.3: related learning, CAS, creator incorporation, replacement, archive and preserved history
- PASS — N5.2: exact replay, mission-specific evidence, claim status, CAS and tamper
- PASS — N5.5: graduation is a live gate projection, not activation
- PASS — N5.5: native and dossier evaluation bundles are exact, R4 denied and duplicate heldout check rejected
- PASS — N5.4: exact reviewed successor, retry, genealogy, no workspace write
- PASS — N5.4: native successor uses canonical read-only projection, preserves active bytes and blocks legacy installation
- PASS — N7.A.06: Academy activation refuses incomplete, duplicate or missing byte observations

Nenhuma nova falha de A.06 reproduzida no SHA de código até esta consulta. Não ampliar escopo nem criar alterações especulativas para repetir CI. Encerramento coletivo ainda condicionado ao Windows e pacote no mesmo SHA. A.07–10 não iniciados. Não há instalação em host, release ou merge main. As limitações BL01/BL06 e a rastreabilidade final A.14 permanecem explícitas.

## Gate A.06 encerrado — 11/12/2026

Código `a9e6a6d4ca05c4a03cbdf797c6fb1a421b25182e`, [CI 48820522484](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48820522484): Windows 476 PASS/0 FAIL/1 SKIP (Fragmentos real); Ubuntu 475 PASS/0 FAIL/2 SKIP (Fragmentos real e Setup Windows); package success; release skipped. A.06 encerrado para avanço técnico. A CI 48820822180 em revisão exclusivamente documental registrou timeout intermitente do endpoint Chrome CDP no Windows no teste Academy candidate flow, não uma falha de efeito de instalação demonstrada; manter investigação explícita em A.08/A.12, sem suprimir testes. Testes reais de host, isolamento adversarial BL01, revisão humana independente BL06, aceite e publicação permanecem obrigatórios nas etapas correspondentes, não presumidos por CI. Usuário reafirmou que testes humanos ocorrerão após a fase A. Não há release ou instalação real. A.07 em andamento, A.08–10 aguardam seus gates.
