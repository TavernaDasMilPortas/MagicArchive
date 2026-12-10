# MagicArchive V6 — Roadmap de fechamento (V6-CLOSE-01–24)

Revisão 1.0 · 10/12/2026
Base auditada: `d45049fcc7c97c07b84b65947beeccb382e57283` · branch `magicarchive-post-pilot-v6`.

Este documento complementa, não substitui, V6_PLAN.md, V6_PROGRESS.md, V6_TRACEABILITY.md, V6_CAPABILITIES.md e V6_PILOT_EVIDENCE.md. Preservar D-V6-01–14, D01–17, os 108 requisitos normativos, C01–30, BL01–06, F01–27 e R-V6-01–12. Os IDs CLOSE não são os IDs normativos F01–27.

## Baseline e objetivo

O ledger anterior registra testes de módulos, não necessariamente jornadas de produção. M6.4 está integrado com CI pendente; M6.2 tem projeção read-only; M6.5 e M4.1 receberam hardening; M7 permanece pendente. O CI 48553931539, no instante da consulta, tinha Ubuntu aprovado e Windows em execução. O CI 48551871952 tinha falha Chrome CDP no Windows. Não inferir o resultado final nem homologação real de host.

Objetivo: fechar as lacunas de integração, não reescrever os sistemas existentes. Core é autoridade única; Antigravity é o único executor de IA; nenhum runtime de inferência externo. Não iniciar M3 do Pixel Art Studio, modificar Biblioteca real, instalação ativa, main ou publicar releases. Não criar benchmarks contrafactuais em missões. Não tratar fixtures como host real.

## Emenda de escopo autorizada pelo criador — 10/12/2026

A coleta, cálculo, estimativa, previsão de renovação, controle de consumo e automação de cotas/créditos do Antigravity não fazem parte da conclusão da V6: o acesso à cota não funcionou nos pilotos. Não investir em novos probes, painéis ou integração de quota. BL03 fica **fora do escopo desta V6 por decisão explícita**, não verificado; preservar a documentação histórica, a compatibilidade e os registros existentes sem exigir seu uso. Não inferir tokens por bytes, nem autorizar créditos adicionais.

Permanecem obrigatórios: diferenciação de modelos e esforço de raciocínio por tarefa, identidade do mago separada de modelo, seleção/recomendação condicionada à capacidade real do host, limites de concorrência/recursos/escopo, políticas de risco e revogação, pausa segura e retomada quando o host reportar uma interrupção. O fallback sequencial depende da capacidade e autorização do host, não de percentual de cota. CLOSE-06/20/23 e os itens correspondentes de D-V6-06/13, R-V6-12 e BL03 são interpretados conforme esta emenda; nenhum outro gate é relaxado. Não declarar suporte de troca de modelo ou execução nativa antes de prova.

## Marcos (todos propostos, nenhum declarado concluído por este documento)

### Fase 1 — Alicerce da integração

| ID | Origem | Trabalho | Gate de aceite |
|---|---|---|---|
| CLOSE-01 | M0.1–2, M7.1 | Reconciliar HEAD, logs CI e inventário de serviços; corrigir causa do Chrome CDP, sincronização de readiness e isolamento dos testes. CI Windows/Ubuntu, build React/portal, fixtures. | Suite verde nos dois SO no mesmo SHA, sem ocultar testes ou transformar browser em HTTP sem indicar cobertura; registrar skips justificadas. |
| CLOSE-02 | M0.3–4, M7.1 | Auditar server.mjs, MCP definitions/core-client, serviços, rotas, UI e stores; matriz de operações/persistência/autoridade; plano durável único, erros, CAS, idempotência e isolamento; migrations versionadas para tabelas novas. | Upgrade em cópias 39/40, restart/replay, schema parity, negativas de auth e escopo; não duplicar estado canônico. |
| CLOSE-03 | M0.4–5, M2.1 | Centralizar identidade autenticada, política R1–R4, autorização/revogação, recibos e versionamento de gates; distinguir claim, callback, mock, host proof e decisão humana. | Nenhum ID fornecido pelo cliente equivale a identidade verificada; gates falham fechados, revogação bloqueia retomada e tarefas independentes podem continuar. |

### Fase 2 — O Conselho Supremo

| ID | Origem | Trabalho | Gate de aceite |
|---|---|---|---|
| CLOSE-04 | M1.1–4 | Conectar catálogo canônico de magos, projeção/instância, temporários, escopo, lease, orçamento, dossiês, genealogia e ascensão supervisionada; materializador com preview/diff/rollback. | Criar equipe a partir de catálogo real do Core; expirar temporário preservando conhecimento, sem duplicar especialistas nem contar skill como agente. Descoberta host só mediante prova CLOSE-23. |
| CLOSE-05 | M2.1 | Aplicar política e gates aos comandos reais de missão, execução, criação e edição de entidades, instalação, ferramentas e worktrees; persistir perguntas e ação autorizada. | Testes negativos para elevação, revogação, stale approval, replay, projeto cruzado; aprovações não podem ser contornadas por rotas alternativas. |
| CLOSE-06 | M2.2/4 | Integrar Oráculo e governador ao planejamento/dispatch: topologia, raciocínio, fluxo, autonomia e eficiência distintos, custo mínimo suficiente, orçamento e concorrência. | Decisão persistida com justificativa, limites respeitados, cota desconhecida conservadora; sem troca não autorizada de modelo nem consumo fictício. |
| CLOSE-07 | M2.3, M5.2 | Endurecer Council/Correspondência e autoridade de pareceres: evidência resolvida no Core, identidade de instância/sessão, revisão independente versus autoavaliação, CAS, deadline e divergências. | Opiniões de identidades apenas declaradas não contam como independentes; R3/R4 e Supremo obedecem política, nenhuma escrita alheia autorizada pela correspondência. |
| CLOSE-08 | M2.3, M4.1 | Ligar Conselho e perguntas à missão: consulta, auxílio, técnico, Supremo; escalonamento e recurso, bloqueio seletivo, retomada após decisão, notificações. | Jornada Core+MCP com falha, parecer, evidência, decisão, restart e retomada. Integração com execução em CLOSE-11, prova host CLOSE-23. |

### Fase 3 — A Expedição

| ID | Origem | Trabalho | Gate de aceite |
|---|---|---|---|
| CLOSE-09 | M3.1–4 | Unificar adapter, bridge e hooks com bind explícito sessão/run/tarefa/instância, dedupe, fila, replay, cancelamento e capability handshake; distinguir execução native, cooperative, skill_reference e mock. | Core+MCP+adapter testados ponta a ponta; sem invocação fictícia; capacidades desconhecidas degradam com motivo; Swarm apenas com prova real. |
| CLOSE-10 | M4.2–3 | Ligar ownership/leases/fencing e worktrees ao fluxo real; checar symlink, .meta, baseline, disco, alterações humanas, merge e recuperação. | Conflito impede escrita ou merge; worktree suja preservada; expiração/revogação impede ação antiga. Só garantir o que os controles cooperativos realmente aplicam. |
| CLOSE-11 | M4.1, M0.4 | DAG durável real: plugar compensações em handlers canônicos, checkpoints/replan CAS, dependências, cancel/pause/resume, limite de correções e escalonamento. Ledger de intent/receipt, recuperação de efeitos e idempotência. | Injetar falhas antes/depois de efeito e restart; sem sucesso sem handler/recibo; tarefas validadas não repetidas sem causa; não duplicar plano. |
| CLOSE-12 | M4.4, M5.3 | Unificar Portal Unity, lease por raiz/máquina, inspeção editor/PlayMode/compilação, UPM/CLI allowlist, Roslyn quando suficiente, GUID/.meta e XML vinculado a baseline. | Não matar Editor humano nem abrir segunda Unity gerenciada indevidamente; offline => not_executed/unavailable; teste real Unity em CLOSE-23 se autorizada/disponível. |
| CLOSE-13 | M5.1–2, M5.4 | Guardiões/checker runner e Câmara no fluxo real: cache por evidências e baseline, cobertura, revisão independente, bloqueio de falsas evidências e critérios de alto risco. | Resultado stale/forjado não autoriza fechamento; falha de segurança não compensável por score, execução determinística primeiro. |

### Fase 4 — A Biblioteca que Aprende

| ID | Origem | Trabalho | Gate de aceite |
|---|---|---|---|
| CLOSE-14 | M6.1, M1.4 | Academia v1 ativa → v2 candidata; separar versão/estado ativo de revisão; hash automático Core; staging, diff, avaliação, elegibilidade, revisão, aprovação CAS, install, descoberta, rollback canônico. | v1 segue ativa até instalação/ativação verificada de v2; rejeitar hash 63, pacote alterado, aprovação stale, falsa independência e regressão; rollback restaura versão anterior e genealogia. |
| CLOSE-15 | M6.2, M1.2 | Ligar sinais read-only existentes à proposta real incremental Fundação/Academia; validar sinais, causa não presumida, escopo e alternativas, revisão e materialização sem regeneração. | Fundação concluída evolui só no necessário, preservando entidades não afetadas e evidências; propostas rejeitadas/revisadas e retomadas sem perda. |
| CLOSE-16 | M5.4, M6.1–2 | Arsenal/Forja experimental: integrar inventário e reutilização antes de construir, pacote versionado, revisão/quarentena/trial/recibos, uso em missões e promoção humana. | Sem execução de candidata não confiável sem sandbox comprovada (BL01); sem promoção automática; não expandir para Forja integral V8. |
| CLOSE-17 | M0.6, M6.5 | Completar fronteira offline de export/import: consistência, manifesto, limites, segredos, UUID/rebind, locks, journal de recuperação durável, destino ocupado/rollback e rotação de credenciais; preservar arquivos do clone para reconciliação explícita. | Import em cópias de dois ambientes com origem offline, outro caminho, falhas abruptas e conflito; sem mistura de DBs nem perda de staging/recibos; nenhum Core ativo chama import que exige serviço parado. |

### Fase 5 — A Nova Biblioteca Arcana

| ID | Origem | Trabalho | Gate de aceite |
|---|---|---|---|
| CLOSE-18 | M6.3 | Mesa do Arquimago como tela principal; central de próximo passo derivada do Core, status, progresso, dependências, orçamento, bloqueadores, inbox e diagnósticos sob demanda; mapa opcional. | Jornada sem adivinhar o próximo passo, estados desconhecidos explícitos, UX responsiva e acessível, sem dupla submissão. |
| CLOSE-19 | M6.3, M6.1–2 | Jornadas completas na UI: instalação/ativação, Fundação, equipes, missão, Conselho, homologação/arquivo e Academia; substituir prompts fragmentados por formulários, diffs, ações reais, feedback de progresso e recuperação. | Browser E2E clica e verifica persistência/efeito, estados legados 39/40, replay/demo read-only, erros acionáveis e ausência de botões placebo. |
| CLOSE-20 | M6.4, M2.4 | Fechar Observatório: consentimentos, contagens reais, bytes internos/retornados, escopo acumulado/por missão apenas quando atribuível, tokens/cotas com proveniência, falhas e correções. | Desativado/missing != zero; nenhum byte convertido em tokens, nenhum contrafactual, nenhuma inferência de ganho causal. UI e API alinhadas. |
| CLOSE-21 | M6.5, M3.4 | Biblioteca pixel-art opcional com estado real; UX Portal de Transferência (export, preview, confirmação, recuperação, reconciliação), e portal nativo Antigravity consistente com fallback local. | Interface usa recibos reais, sem mapa fictício ou chamada offline dentro do Core; sem power-user workflow obrigatório; limitações host explícitas. |

### Fase 6 — A Homologação

| ID | Origem | Trabalho | Gate de aceite |
|---|---|---|---|
| CLOSE-22 | M7.1 | Auditoria automatizada completa: R-V6-01–12, normativos afetados, upgrade 39/40, migrations, segurança, testes negativos, concorrência, falhas, UI Chromium, pacote/instalador em ambiente descartável. | CI verde Windows/Ubuntu no SHA auditado, receipts de teste/build, skips e BL explícitos; candidato de teste reproduzível antes de piloto. |
| CLOSE-23 | M7.2–3 | Com autorização local, provas reais de App/IDE/CLI, descoberta e execução nativa se suportada, Swarm apenas se verificável, hooks/modelos/cota, Unity, jornada humana e transferência entre PCs. Piloto isolado, não próxima missão do Pixel Art Studio. | Evidência vinculada à versão/host/projeto e cobertura C01–30; ausência de capability => fallback honesto e gate bloqueado quando obrigatório. Sem uso real não autorizado. |
| CLOSE-24 | M7.4 | Reconciliar auditoria e documentos, changelog, runbook simples, compatibilidade, migração/rollback; empacotar ZIP e Setup EXE do mesmo SHA testado, verificar checksums e installer. | RC local/candidato verificável; registrar todos os bloqueios e limitações. Não publicar release, merge main ou instalar sobre produção sem autorização explícita. |

## Dependências e execução

Sequência principal: 01→02→03→04→05→06→07→08→09→10→11→12→13→14→15→16→17→18→19→20→21→22→23→24.
Dependências transversais: 07/08 consomem prova de identidade do 09 (até então apenas preparação/fallback); 10 precede execução com escrita 11; 12/13 governam ações e fechamento em 11; 14 requer gates 03/07/13; 15 requer 14 e sinais verificados; 17 precede UI de transferência 21; 19/20/21 dependem de contratos reais e não introduzem gates próprios.
Frentes independentes podem avançar após 02 sem duplicar trabalho, especialmente 17, prototipagem da UI 18 e testes 22 incrementais. A cadeia indica ordem preferida de integração, não autorização para paralelismo inseguro. Bloqueios locais de host não interrompem frentes de código independentes. Não disparar multiagentes ou operações de custo extra sem base verificada.

## Disciplina por fatia

- Ler o código atual e V6_PROGRESS/TRACEABILITY; reaproveitar a implementação existente. Identificar consumidores reais, testes e riscos.
- Implementar em commits pequenos; testes unitários, integração real Core/MCP, negativos e regressões proporcionais à mudança. Usar fixtures explícitas.
- Atualizar ledger e rastreabilidade com SHA, arquivos, comandos, resultado, limitações e próxima fatia. Push na branch V6 sem force push.
- Status: pending → implemented → integrated → verified_ci → host_verified (quando aplicável) → accepted. Estados auxiliares blocked/partial/not_executed/inapplicable com motivo. Sem promover status por suposição; evidência de host e aceite humano são gates distintos.
- Não pedir aprovação de decisões técnicas rotineiras; pedir somente autorização de gates humanos reais, uso de host/produção/cota, alteração de escopo ou risco não autorizado.
- Não introduzir novos subsistemas em V7–V9, não trocar autoridade do Core, não inventar métricas nem evidências. Se precisar de intervenção local, registrar precisamente e avançar nas frentes independentes.

## Definição de conclusão

Todos os CLOSE-01–24 reconciliados com M0–M7 e R-V6-01–12; decisões e normativos preservados; CI verde no SHA candidato; provas aplicáveis de host/UX/transferência e BL documentados (nenhuma capacidade obrigatória não provada apresentada como homologada); pacote com proveniência, hashes e instruções de rollback. Se gates obrigatórios estiverem pendentes, o resultado é candidato parcial, não V6 homologada.


## Revisão 2 — ordem executável Antigravity First
A partir de 10/12/2026 executar [N1–N7](V6_ANTIGRAVITY_FIRST_ROADMAP.md), que substituem a sequência de execução acima sem apagar os 24 gates e critérios históricos. A [matriz UX](V6_ANTIGRAVITY_FIRST_UX.md) contém os critérios de aposentadoria do navegador obrigatórios no aceite D-V6-11. N1: 01/02/03/05; N2: 18; N3: 04/06/07/08/09; N4: 10–13; N5: 14–16; N6: 17/19/20/21; N7: 22–24. Sem reimplementar ou liberar gate por mudança de organização.
