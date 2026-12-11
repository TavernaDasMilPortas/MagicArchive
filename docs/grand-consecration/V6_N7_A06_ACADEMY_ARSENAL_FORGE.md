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
