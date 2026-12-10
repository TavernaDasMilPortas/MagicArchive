# MagicArchive V6 — O Conselho Supremo (Plano Executivo)

**Revisão:** 1.0 | **Data:** 2026-12-10
**Repositório:** https://github.com/TavernaDasMilPortas/MagicArchive
**Branch de desenvolvimento:** `magicarchive-post-pilot-v6`
**Base reconciliada:** `magicarchive-post-pilot-v5.5.4` (`ca38e20`) + preservação dos hotfixes locais 0.9.1/schema 40 (`9cfac55`).
**Destino:** implementação integral da V6, não MVP, sem antecipar a Grande Consagração. Execução interrompível a qualquer momento, com commits pequenos, push e rastreabilidade durável.

## 0. Mandato e limites

- Execução integral da V6 autorizada dentro do escopo do plano executivo, preservando as 14 decisões do Grill-me V6 (`D-V6-01`..`D-V6-14`), as 17 decisões originais (`D01`..`D17`), os 108 requisitos normativos, as 30 provas (`C01`..`C30`), os bloqueios (`BL01`..`BL06`) e as correções `F01`..`F27`.
- Os marcos V6 `M0`–`M7` não substituem os requisitos normativos `M01`–`M11`.
- Não antecipar V7, V8 ou V9, não iniciar nova missão do Pixel Art Studio, não alterar a instalação persistente ativa nem a Biblioteca real, não publicar release sem autorização explícita, não realizar benchmarks contrafactuais e não delegar quando execução direta for suficiente.

## 1. Decisões aprovadas — invariantes V6

| ADR | Diretriz executável |
|---|---|
| D-V6-01 (B) | Core controla plano, identidade, escopo, estratégias, gates e evidência; Antigravity único executor nativo. Sem runtime de IA, chamadas diretas de inferência ou bots externos. |
| D-V6-02 (C) | Guilda permanente, equipes dinâmicas. Separar definição estável/versionada, projeção nativa, instância de execução. Skills, grimórios e checkers não viram agentes automaticamente. |
| D-V6-03 (C) | Magos temporários com escopo e orçamento, ascensão supervisionada; preservar identidade, genealogia e experiência mesmo sem ascensão; aprendizes avançados na V7. |
| D-V6-04 (E) | Autonomia R1–R4 e perfis Supervisionado/Equilibrado/Expedição/Personalizado; gates não contornáveis; perguntas bloqueiam só dependentes. |
| D-V6-05 (D) | Estratégia adaptativa por tarefa: topologia, raciocínio e fluxo separados; Oráculo escolhe menor custo suficiente, escalona/degrada com justificativa e intervenção manual. |
| D-V6-06 (D) | Modelo separado do mago; perfis Econômico/Equilibrado/Expedição/Excelência independentes da autonomia. Determinístico primeiro, Tear seletivo, cache válido, cotas/modelos observáveis. |
| D-V6-07 (D) | Conselho híbrido em quatro níveis: consulta, auxílio, técnico, Supremo; decisões por evidência, autoridade local e arbitragem; Correspondência Arcana para descobertas fora do ownership. |
| D-V6-08 (D) | Ownership semântico, leases cooperativos, worktrees proporcionais ao risco/espaço, integração controlada. Preservar trabalho humano, GUID/.meta; uma Unity gerenciada padrão. |
| D-V6-09 (D) | Guardiões preventivos, determinísticos primeiro, revisão independente real quando obrigatória, resultados tipados inclusive `not_executed`/`partial`/`inapplicable`. |
| D-V6-10 (D) | Captura durante, síntese pós-missão; evidência/hipótese/observação/validado/consolidado distintos; escopos e versões; curadoria, trial, autorização, ativação e rollback. |
| D-V6-11 (D) | Mesa do Arquimago operacional, Observatório técnico, Biblioteca Arcana visual opcional em pixel art; host nativo estável primeiro, local como contingência; UX crítica transversal. |
| D-V6-12 (D) | Arsenal versionado, reutilização primeiro, Forja experimental isolada, Portal Unity coordenado, contratos e autorização por ferramenta; Forja integral V8. |
| D-V6-13 (D) | Telemetria passiva; proibido contrafactual em missões reais. Benchmarks isolados e expressamente autorizados; desconhecido não é zero; segurança não compensável por score. |
| D-V6-14 (B) | Contratos independentes de host, somente Antigravity na V6; adaptadores de teste, continuidade por checkpoint e autoridade única; sem multi-host simultâneo. |

## 2. Roteiro executável em fatias — M0 a M7

### M0 — Alicerces, recuperação e baseline (`D01, D06, D11, D13, D14`)
- **M0.1 — Reconciliação de fonte:** reconciliar branch `magicarchive-post-pilot-v5.5` vs `magicarchive-post-pilot-v5.5.4`, hotfixes 0.9.1/schema 40, preservar em `magicarchive-post-pilot-v6`.
- **M0.2 — Matriz e regressões:** criar `V6_PLAN.md`, `V6_PROGRESS.md`, `V6_TRACEABILITY.md`, `V6_CAPABILITIES.md`, `V6_PILOT_EVIDENCE.md`; rodar baseline automatizado e build do dashboard; criar fixtures sintéticas de regressão dos dois pilotos.
- **M0.3 — Contratos MCP críticos:** corrigir CAS da primeira estratégia (`record_mission_strategy`), `capture_learning_proposal` `oneOf` discriminado, `entityVersion` (inteiro vs semver) e `executionMode` coerentes, plano único ou projeção automática do plano durável.
- **M0.4 — Encerramento confiável:** separar `run finished`, `implemented`, `validated` e `archived`; transição oficial de arquivamento preservando replay/histórico sem autoaprovação; gates pendentes e ação real.
- **M0.5 — Matriz de capacidades e jornada UX:** inventariar App/IDE/CLI com probes não invasivos; mapear jornadas UX, contrato de erros e central de ação.
- **M0.6 — Portabilidade mínima segura:** UUID persistente e aliases legados, rebind oficial com consentimento, exportação consistente (excluindo segredos/tokens/locks), import dry-run/rollback/nova credencial local.

### M1 — Fábrica de Magos (`D02, D03, D10, D14`)
- **M1.1:** catálogo/identidade, versão, competências/ownership, projeção/instância, skill vs mago.
- **M1.2:** composição incremental de entidades por grafo semântico, dossiê mínimo, bloqueio de propagação espúria por `Assets`, quality gates.
- **M1.3:** materializador de Custom Agents conforme contrato host verificado, preview/diff/CAS, rollback e descoberta real separada.
- **M1.4:** magos temporários com orçamento/lease/escopo, ascensão supervisionada, genealogia, equipe dinâmica.

### M2 — Conselho Supremo e Oráculo (`D04–D07`)
- **M2.1:** política de autorização centralizada R1–R4 no Core, aprovações versionadas, revogação, perguntas persistentes.
- **M2.2:** Oráculo adaptativo (`delegation/strategy`, `assisted-quota`), topologia/raciocínio/fluxo, fallback conservador.
- **M2.3:** Conselho quatro níveis, pareceres fundamentados, Correspondência Arcana fora de ownership.
- **M2.4:** gestão observável de modelos/cota/concorrência, checkpoint/pausa/retomada, cards na Mesa.

### M3 — Adaptador Antigravity (`D01, D02, D05, D06, D14`)
- **M3.1:** interface de adapter canônica com capabilities/receipts, bind explícito sessão/run/tarefa/instância, allowlist/dedupe/fila/replay.
- **M3.2:** execução única e especialista nativo conforme probe, fallback cooperativo honesto.
- **M3.3:** integração Swarm/padrões apenas com provas verificadas.
- **M3.4:** interface nativa descoberta/estado/pedido de ação/retomada com handshake e fallback local.

### M4 — Coordenação segura (`D04, D06–D08`)
- **M4.1:** DAG durável, replan CAS, checkpoints, pause/cancel/resume.
- **M4.2:** ownership semântico + read/write leases cooperativos e path containment.
- **M4.3:** managed worktrees proporcionais ao risco/espaço, preservação humana e rollback seguro.
- **M4.4:** coordenação Unity (detecção de Editor, lease por raiz/máquina, fila, preferência Roslyn/C# puro quando suficiente).

### M5 — Guardiões, Portal Unity e Arsenal (`D08, D09, D12`)
- **M5.1:** política preventiva de verificadores, cache com invalidação rigorosa, estados tipados.
- **M5.2:** revisão independente real para risco crítico, bloqueio de autoaprovação.
- **M5.3:** Portal Unity/UPM/CLI seguro, nonce/manifest/allowlist, integridade GUID/meta.
- **M5.4:** Arsenal versionado, Forja experimental com staging/trial isolado e bloqueio sem sandbox comprovada (BL01).

### M6 — Academia, Mesa, Observatório e Biblioteca (`D03, D06, D10, D11, D13`)
- **M6.1:** evolução versionada de entidade ativa (`v1 -> v2`), estado independente de revisão sobre candidato ativado, hash calculado no Core.
- **M6.2:** jornada unificada incremental Fundação/Academia.
- **M6.3:** Mesa do Arquimago (central de ação única, schemas legados, ErrorBoundary, browser E2E real).
- **M6.4:** Observatório passivo honesto (sem contrafactual, `unknown` explícito).
- **M6.5:** Biblioteca visual opcional pixel art e Portal de Transferência na UI.

### M7 — Homologação e distribuição candidata (`D01–D14`)
- **M7.1:** matriz integral de regressões V5.5→V6 e builds multiplataforma.
- **M7.2:** prova host real autorizada.
- **M7.3:** validação UX com criador e transferência real entre PCs.
- **M7.4:** auditoria final transversal, documentação, changelog e candidato empacotado (sem publicar/instalar sem autorização).

## 3. Regressões transversais obrigatórias (`R-V6-01`..`R-V6-12`)
1. `R-V6-01`: Upgrade de base 39/40, hotfixes, customizações e staging.
2. `R-V6-02`: Proposta hash 63, base alterada, v1 ativa→v2, rejeição/reproposta.
3. `R-V6-03`: Fundação concluída evolui sem regeneração.
4. `R-V6-04`: Plano/estratégia inicial, duas sessões, retries, homologação e arquivo.
5. `R-V6-05`: Agente/skill/instância, ausência de capability, falso receipt.
6. `R-V6-06`: Conselho, R3/R4, revisão independente, revogação.
7. `R-V6-07`: Lease/conflito/worktree suja/disco/Unity aberta.
8. `R-V6-08`: Checker stale, XML antigo, tentativa de forjar evidência.
9. `R-V6-09`: Forja candidata não confiável.
10. `R-V6-10`: Dashboard schema legado e cliques reais.
11. `R-V6-11`: Transferência offline, outro caminho, conteúdo alterado, destino ocupado.
12. `R-V6-12`: Métrica/cota indisponível, hooks ambíguos, experiência hipótese.


## Emenda executiva — Antigravity First (10/12/2026)
D-V6-11 torna a independência cotidiana do navegador gate obrigatório da V6. A sequência executável N1–N7 está em [V6_ANTIGRAVITY_FIRST_ROADMAP.md](V6_ANTIGRAVITY_FIRST_ROADMAP.md); [matrizes UX e arquitetura](V6_ANTIGRAVITY_FIRST_UX.md); referência oficial [HTML do criador](references/MagicArchive_V6_Prototipo.html). Preservar D-V6-01–14, M0–M7 e normativos originais, não adiar requisitos para V7/V8; dashboard somente contingência após paridade comprovada. Core canônico e segurança humana não mudam. A emenda de quota continua vigente.
