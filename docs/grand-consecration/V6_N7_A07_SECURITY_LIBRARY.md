# N7.A.07 — Segurança e acervo: checkpoint de implementação

11/12/2026. Branch magicarchive-post-pilot-v6. Entrada A.06: código a9e6a6d, CI 48820522484 Ubuntu success (475/477, zero falhas), Windows in_progress, pacote aguardando testes. Usuário autorizou expressamente continuar A.07–10 após ser informado da pendência; avanço da implementação não equivale à aprovação retroativa dos gates. Se a CI A.06 revelar defeito, corrigi-lo antes de concluir A.07. A.08–10 não iniciados.

## Correções publicadas

- 73df35f: identidade exata do principal para acesso direto a learning, entity-history e readSummary; não confiar apenas em kind e projectId. Teste de leitura antes de storage, separação de projetos e principal inconsistente. Triagem de texto global opera em NFKC, rejeita formatação invisível, faz screening de tipo e papel, além de título, competências e resumo. Não confundir filtro lexical com certificação de privacidade/ licença. G04/G05, A08.
- 66d7f0b: identidade exata no Códice e Scriptorium, inclusive fila de pesquisa. Fonte de pesquisa registrada deve ser HTTPS e sem credencial, query, fragmento, porta alternativa, IP literal, nome local ou sufixo explicitamente não público. Sem resolução de DNS ou fetch; continua hipótese reportada. G06–10, A08. Ajustes de fixtures distinguem principal estrangeiro inválido de um ator legítimo de projeto vazio.
- 5a10452: política Core v4 protege fronteiras novas de sandbox, avaliações, Academia, execução nativa, worktrees, escopo e acervo como R4. Testes exigem bloqueio sob perfil expedition e sob ação local sem revisão independente. Digest/versão novos invalidam autorizações antigas vinculadas à política anterior por design; não apagar registros nem converter recibo histórico em autorização atual. Exigir revisão humana independente BL06 antes de ativação de mudança do núcleo. Nenhuma alteração de política de instalação real realizada.

## Gates e escopo da revisão

| Área | Revisada | Pendente |
|---|---|---|
| Isolamento de atores e autorização | global-guild, learning, entity-history, codex, scriptorium, http-authority, shared-authority, policy | CI, análise de consumidores/rotas e restantes limites de escopo; negativa de integração |
| Generalização e acervo | pipeline de aprovação/adoption, revogação, licença declarada, hashes, compatibilidade e triagem | revisar cadeia de evidência/revogação e context pack; BL01/BL06 não dispensados |
| Pesquisa e preferências | orçamento, reserva, hipótese, precedência e retenção; reforço de identidade e URLs | CI e revisão de retenção/transferência; A.10 para portabilidade/backup |
| Segurança de avaliação e Forja | gates R4 ampliados; A.06 regressões | CI, revisão independente, isolamento real de host em B |
| Core improvements | proposta de diff e revisão sem autorização de merge/release | confirmar BL06 e evidências de alterações de política antes de release |

## Índice dos requisitos associados (47, não aceite por referência)

| ID | Donos | Testes indexados |
|---|---|---|
| A01 | N7.A.07, N7.A.10 | `tests/release-provenance.test.mjs` |
| A02 | N7.A.07, N7.A.10 | `tests/companion-install.test.mjs`, `tests/install-smoke.ps1` |
| A03 | N7.A.07, N7.A.10 | `tests/v082-update-worker.test.mjs`, `tests/v082-update.test.mjs` |
| A04 | N7.A.07, N7.A.10 | `tests/v6-m0-6-portability.test.mjs` |
| A05 | N7.A.07, N7.A.10 | `tests/v6-m0-5-capabilities.test.mjs` |
| A06 | N7.A.07, N7.A.10 | `tests/operations.test.mjs`, `tests/operations-service.test.mjs` |
| A07 | N7.A.07, N7.A.10 | `tests/v554-academy-candidate-flow.test.mjs`, `tests/v554-hotfix-dashboard.test.mjs`, `tests/v6-m0-regressions.test.mjs`, `tests/v080-semantic-foundation.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
| A08 | N7.A.07, N7.A.10 | `tests/v6-m0-6-portability.test.mjs`, `tests/v6-m4-2-safe-leases.test.mjs` |
| A09 | N7.A.07, N7.A.10 | `tests/v6-m0-4-mission-closure.test.mjs`, `tests/v6-m2-1-policy-autonomy.test.mjs`, `tests/v6-m5-2-chamber-evaluations.test.mjs` |
| A10 | N7.A.07, N7.A.10 | `tests/v554-academy-candidate-flow.test.mjs`, `tests/v554-hotfix-dashboard.test.mjs`, `tests/v6-m0-regressions.test.mjs`, `tests/v080-semantic-foundation.test.mjs`, `tests/v6-m0-6-portability.test.mjs` |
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

CI: [73df35f](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48822967468), [66d7f0b](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48823155943), SHA final de código desta rodada `5a104522726c09be5232350323c61a97bd9a890d` ([CI](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48823461982)). Não afirmar PASS de execução pendente. Não houve checkout local, alteração do Fragmentos, instalação real ou release. A.07 permanece em implementação/verificação; não iniciar A.08 antes de concluir os gates próprios. A.09/10 permanecem sequenciais.

## Gate A.06 encerrado — 11/12/2026

Código `a9e6a6d4ca05c4a03cbdf797c6fb1a421b25182e`, [CI 48820522484](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48820522484): Windows 476 PASS/0 FAIL/1 SKIP (Fragmentos real); Ubuntu 475 PASS/0 FAIL/2 SKIP (Fragmentos real e Setup Windows); package success; release skipped. A.06 encerrado para avanço técnico. A CI 48820822180 em revisão exclusivamente documental registrou timeout intermitente do endpoint Chrome CDP no Windows no teste Academy candidate flow, não uma falha de efeito de instalação demonstrada; manter investigação explícita em A.08/A.12, sem suprimir testes. Testes reais de host, isolamento adversarial BL01, revisão humana independente BL06, aceite e publicação permanecem obrigatórios nas etapas correspondentes, não presumidos por CI. Usuário reafirmou que testes humanos ocorrerão após a fase A. Não há release ou instalação real. A.07 em andamento, A.08–10 aguardam seus gates.

CI 48823461982 Ubuntu falhou no fixture G12 por URL example.invalid, agora rejeitada intencionalmente pelo filtro Scriptorium. Corrigir fixture para example.org, sem buscar rede nem afrouxar regra; nova CI exigida.
