# TRACEABILITY — revisão 2

Base `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Matriz normativa de execução, não relatório de conclusão. As 108 linhas preservam todos os IDs originais. Perfis abaixo especificam arquivos/interfaces/migração/rollback; cada linha especializa objetivo, dependências e aceite.

## Perfis de implementação e rollback

Cada ficha usa o perfil da família abaixo, além de sua dependência específica. T-<ID>-P/N é o nome estável do caso positivo/negativo a criar nos arquivos listados, não alegação de teste existente. Testes T-Fxx adicionais da §15 são obrigatórios para os IDs afetados. Estado corrente nas fichas abaixo; IN_PROGRESS indica fatia parcial, não aceite. Ver PROGRESS.md e CI 47589122796.

### Perfil A

Existentes a reaproveitar/alterar: `apps/local-service/store.mjs; migrations.mjs; server.mjs; scripts/backup.mjs; restore.mjs; auto-update.mjs`. Novos propostos (criar apenas os usados pela tarefa): `apps/local-service/services/policy.mjs; operations.mjs; evidence.mjs; packages/sanctuary/; scripts/recover.mjs`. Migração: 7/9. Interfaces/schemas: events,operations,policy,checkpoints. Arquivos de teste: `tests/policy.test.mjs; recovery.test.mjs; migrations-backup-release.test.mjs`. Execução: repo + Windows para A01–A05/A10.

### Perfil M

Existentes a reaproveitar/alterar: `packages/domain/index.mjs; lifecycle.mjs; packages/mcp-server/index.mjs; plugins/antigravity/scripts/observe.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/domain/missions.mjs; apps/local-service/services/missions.mjs; packages/adapter-antigravity/capabilities.mjs`. Migração: 8/11. Interfaces/schemas: missions,bindings,plans,questions,capabilities. Arquivos de teste: `tests/missions.test.mjs; companion-capabilities.test.mjs; communication.test.mjs`. Execução: repo + host real para discovery/comandos/correlação.

### Perfil E

Existentes a reaproveitar/alterar: `packages/project-kit/foundation/ritual.mjs; evidence-engine.mjs; regeneration.mjs; learning-continuity.mjs; knowledge.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/context/impact.mjs; select.mjs; manifest.mjs; foundation/providers.mjs`. Migração: 9 + índice versionado. Interfaces/schemas: context packs,contracts,artifacts. Arquivos de teste: `tests/context-impact.test.mjs; foundation-continuity-v1.test.mjs; v082-learning.test.mjs`. Execução: repo; host para entidades usadas.

### Perfil P

Existentes a reaproveitar/alterar: `packages/project-kit/checkers/runner.mjs; registry.mjs; unity-bridge.mjs; integrations/unity/com.taverna.magicarchive.editor/Editor/`. Novos propostos (criar apenas os usados pela tarefa): `packages/portal-unity/; packages/tool-forge/; integrations/roslyn/MagicArchive.Semantics/`. Migração: 9/10. Interfaces/schemas: UnityOperation,ToolManifest,receipt,coverage. Arquivos de teste: `tests/unity-cli.test.mjs; tool-forge-security.test.mjs; unity-integration.test.mjs`. Execução: repo + Windows sandbox/Unity/CLI real.

### Perfil B

Existentes a reaproveitar/alterar: `packages/project-kit/academy/staging.mjs; foundation/learning-continuity.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/academy/curation.mjs; genealogy.mjs; promotion.mjs`. Migração: 9/10/12 lineage. Interfaces/schemas: ArtifactVersion,EvaluationSpec,promotion. Arquivos de teste: `tests/learning-evolution.test.mjs; genealogy.test.mjs; academy-evolution.test.mjs`. Execução: repo + host para ciclo aprendido real.

### Perfil AC

Existentes a reaproveitar/alterar: `scripts/compare-evals.mjs; packages/project-kit/metrics/index.mjs; academy/staging.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/academy/evaluations.mjs; packages/observatory/`. Migração: 10/11. Interfaces/schemas: EvaluationSpec,trials,usage,budget. Arquivos de teste: `tests/evaluation-protocol.test.mjs; observatory.test.mjs; budget.test.mjs`. Execução: repo + host para avaliações reais/usage.

### Perfil G

Existentes a reaproveitar/alterar: `packages/project-kit/knowledge.mjs; packages/mcp-server/index.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/global-library/; packages/creator-codex/index.mjs; packages/scriptorium/index.mjs`. Migração: 12. Interfaces/schemas: EntityRef,preferences,research,promotion. Arquivos de teste: `tests/global-library.test.mjs; creator-codex.test.mjs; scriptorium.test.mjs`. Execução: repo + host para pesquisa/uso em dois projetos.

### Perfil O

Existentes a reaproveitar/alterar: `packages/project-kit/delegation/index.mjs; packages/domain/lifecycle.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/delegation/strategy.mjs; worktrees.mjs; integration.mjs`. Migração: 8/9 operations epochs. Interfaces/schemas: task DAG,lease,acceptance,integration. Arquivos de teste: `tests/orchestration-dag.test.mjs; worktree-recovery.test.mjs; experiments.test.mjs`. Execução: repo + host para invocação real; sequencial suportado.

### Perfil UI

Existentes a reaproveitar/alterar: `apps/dashboard/src/App.tsx; api.ts; types.ts; components/; world/`. Novos propostos (criar apenas os usados pela tarefa): `apps/dashboard/src/components/*Panel.tsx conforme §9; tests/ui/`. Migração: sem nova fonte de domínio. Interfaces/schemas: HTTP v1,SSE,snapshot,operation receipt. Arquivos de teste: `tests/ui/*.spec.ts; dashboard-world.test.mjs; procedural-world.test.mjs`. Execução: repo/browser; host+Unity para ciclo integrado.

- **R-A:** Voltar binário/config somente antes de activationEpoch ou sem writes posteriores; preservar DB/delta e journal; depois usar forward-repair/restore explícito. Nunca reset do projeto.
- **R-M:** Reverter handler/feature nova mantendo leitor v1/v2 e dados; suspender missão, preservar plans/bindings/answers; schema aditivo não sofre DROP.
- **R-E:** Reativar índice anterior ou reconstruir somente derivado; materialização anterior por hash/CAS; conteúdo humano divergente preservado.
- **R-P:** Cancelar job próprio; remover versão do routing, manter recibo; revert UPM somente em piloto e baseline esperado; nunca fechar Editor humano.
- **R-B:** Quarentenar candidata, reativar última versão confiável por EntityRef/hash; manter lineage e avaliações; não desfazer arquivo editado externamente.
- **R-AC:** Cancelar trials, liberar reserva e manter resultados; fixar baseline anterior; suite alterada é versão nova, não substitui prova reservada.
- **R-G:** Revogar versão generalizada e invalidar dependentes; preservar adaptação local; excluir payload privado pelo fluxo de retenção, não restaurar dado removido.
- **R-O:** Suspender workflow e expirar ownership; preservar worktrees sujas/diffs; desfazer só integração própria validada, sem reset/stash/clean humano.
- **R-UI:** Reverter bundle/feature preservando API compatível e dados; fallback DOM operável; cancelar subscriptions sem remover histórico.

## Fichas por requisito

| ID | Decisões | Dependências de implementação | Objetivo / estratégia concreta | Testes T-ID-P/N e aceite objetivo | Provas | Perfil / rollback | Estado |
|---|---|---|---|---|---|---|---|
| A01 | D02,D11,D13,D17 | F00 | Manifesto de release com versões Core/Companion/UPM, canais, procedência e checklist de autorização em build-release/CI | **T-A01-P/N:** Pacote correspondente ao SHA e manifest; tag divergente rejeitada; dry-run não publica; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A02 | D02,D11,D13,D17 | A01,A05 | Instaladores preservam configs, instalam Companion uma vez e registram descoberta por host | **T-A02-P/N:** Windows limpo + reinstalação preserva dados; ausência de host é not_executed, não sucesso; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A03 | D02,D11,D13,D17 | A01,A04,A07,A09 | UpdateCenter → check/download/stage/worker/restart/health/reload | **T-A03-P/N:** Atualização real autorizada via release privada; credencial ausente e checksum incorreto falham antes de troca; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A04 | D02,D11,D13,D17 | A06,A07 | Recovery offline, lock com identidade de processo, journal monotônico | **T-A04-P/N:** Interromper em cada fronteira; lock órfão recuperável sem matar serviço alheio; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A05 | D02,D11,D13,D17 | F00 | Diagnóstico Node/Git/host/CLI/UPM e permissões com estados verified/documented/unknown | **T-A05-P/N:** Binário ausente, versão incompatível e help parcial aparecem separadamente; sem inferência durante probe; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A06 | D02,D11,D13,D17 | F00 | Envelope v2, evidence store, operações/outbox e IDs persistentes | **T-A06-P/N:** Retry idêntico deduplica; mesma chave com corpo diferente falha; evento+projeção atômicos; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A07 | D02,D11,D13,D17 | A06,A08 | Migrações 7+, inventário de tabelas ad hoc, backup e compatibilidade | **T-A07-P/N:** Upgrade de schema6 com archives e sem archives; rerun e crash; comparação hash/contagem; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A08 | D02,D11,D13,D17 | F00,A06 | Centralizar scope e paths nas rotas novas e existentes sensíveis | **T-A08-P/N:** Token A não lê/escreve B; traversal, symlink/junction e prefixo semelhante negados; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A09 | D02,D11,D13,D17 | A06,A08 | Política, approvals, checkpoints, quarentena e rollback seletivo | **T-A09-P/N:** Agente não aprova instalação; hash alterado por humano impede restore; R1 autorizado não pergunta novamente; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| A10 | D02,D11,D13,D17 | A03,A04,A07 | Fixtures representativas de instalação antiga, personalizações e falha | **T-A10-P/N:** Arquivo desconhecido, skill customizada e evento pendente sobrevivem upgrade/rollback; segredo não sai em relatório; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | IN_PROGRESS |
| M01 | D01,D02,D03,D04,D11,D14,D17 | A05,A08 | Manifesto/capabilities por App/CLI/IDE, instalação e discovery | **T-M01-P/N:** Host lista skill/plugin/MCP; arquivo presente sem discovery permanece materialized; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M02 | D01,D02,D03,D04,D11,D14,D17 | M01,M03,M06 | Skill mission prepara objetivo/escopo/baseline/contratos e create_mission | **T-M02-P/N:** `/mission` real ou fallback aceito; pergunta trivial não obriga criar missão; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M03 | D01,D02,D03,D04,D11,D14,D17 | A06,A07,A08 | Mission store e aliases legados independentes da sessão | **T-M03-P/N:** Dois chats retomam mesmo ID sem duplicar; duas missões num chat exigem vínculo explícito; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M04 | D01,D02,D03,D04,D11,D14,D17 | M02,M03 | Continuação com binding explícito e revisão de plano | **T-M04-P/N:** Mesmo escopo continua; ambiguidade não correlaciona automaticamente; eventos sem ID continuam unattributed; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M05 | D01,D02,D03,D04,D11,D14,D17 | M03,M04,M06 | Branch/resume com parentId e detecção de baseline alterado | **T-M05-P/N:** Filho tem escopo próprio; parent de outro projeto negado; restart retoma contratos/pendências; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M06 | D01,D02,D03,D04,D11,D14,D17 | M03,A09 | Plano imutável, DAG, pesos e critérios tipados | **T-M06-P/N:** Ciclo/peso inválido/revisão antiga recusados; critério falho não pode sumir sem revisão rastreável; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M07 | D01,D02,D03,D04,D11,D14,D17 | A09,M06 | Risco computado e autorização por operação | **T-M07-P/N:** Client low-risk não autoriza efeito R3; consulta bloqueia apenas dependentes; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M08 | D01,D02,D03,D04,D11,D14,D17 | A06,A08,M03 | Hooks de invocação/modelo e evento de aprendizado por checkpoint | **T-M08-P/N:** Payload real redigido; modelo ausente fica null; agent_reported não vira host_observed; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M09 | D01,D02,D03,D04,D11,D14,D17 | A06,A08 | Observação passiva barata via fila e replay | **T-M09-P/N:** Hook sem serviço não trava tarefa; atividade ambiental/heartbeat não cria execução; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M10 | D01,D02,D03,D04,D11,D14,D17 | M03,M06,M07 | Card estruturado com opções/recomendação/notas, versão e ack | **T-M10-P/N:** Resposta antiga rejeitada após replan; ack duplicado idempotente; agente não responde como usuário; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| M11 | D01,D02,D03,D04,D11,D14,D17 | M01,A03 | Handshake versões e atualização do Companion separada | **T-M11-P/N:** Core novo/Companion antigo degrada claramente; restart de sessão requerido não é ocultado; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | IN_PROGRESS |
| E01 | D11,D15,D17 | A06,A08 | Inventário incremental por hash/tecnologia, cobertura e limites | **T-E01-P/N:** Fundar Unity, JS/TS e genérico sem documento; exclusões explícitas e scan interrompido retomável; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E02 | D11,D15,D17 | E01 | Git archaeology read-only com profundidade/path/tempo limitados | **T-E02-P/N:** Commit/fonte preservados; sem Git ou histórico truncado vira lacuna; conteúdo de commit não vira instrução; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E03 | D11,D15,D17 | E01 | Grafo de símbolos/sistemas/assets com origem e resolução | **T-E03-P/N:** Relações ambíguas separadas de confirmadas; namespaces homônimos e herança cobertos; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E04 | D11,D15,D17 | E03 | Registro de lacunas e fila de investigação priorizada | **T-E04-P/N:** Não encontrado não significa inexistente; cobertura parcial visível no mapa e no contexto; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E05 | D11,D15,D17 | E03,E04 | Compositor gera competências, gatilhos, exclusões, exemplos e aceite específicos | **T-E05-P/N:** Gates recusam boilerplate/refs inexistentes; skill suficiente evita mago redundante; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E06 | D11,D15,D17 | E03,M06 | Oráculo calcula fecho transitivo e riscos por diff/baseline | **T-E06-P/N:** Mudança em base afeta derivados; assets compartilhados disparam risco; baseline novo invalida análise; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E07 | D11,D15,D17 | E06,M06 | Tear seleciona fontes com ranking/manifesto/bytes | **T-E07-P/N:** Contrato obrigatório acima de orçamento causa bloqueio/reorganização, nunca descarte silencioso; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E08 | D11,D15,D17 | E05,E07 | Ranking de especialistas com justificativa e opção direta | **T-E08-P/N:** Empate determinístico, dados obsoletos penalizados; tarefa pequena pode não delegar; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E09 | D11,D15,D17 | E01 | Importação posterior de docs/entrevista opcional e proveniência | **T-E09-P/N:** Fundação termina sem entrevista; novo GDD contraditório abre revisão sem sobrescrever fato; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E10 | D11,D15,D17 | E01,A06 | Watcher + Git delta invalidam índices e context packs | **T-E10-P/N:** Edição externa detectada; evento repetido não reprocessa tudo; rename/deletion não deixam fonte falsa vigente; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E11 | D11,D15,D17 | M06,AC01,AC02,AC06,A09 | Candidato de contrato → avaliação → ativação versionada | **T-E11-P/N:** Contrato v2 preservado; teste positivo/negativo demonstra invariante; rollback e cobertura obrigatórios; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| E12 | D11,D15,D17 | E01,A07,A09 | Providers de todo aprendizado + reconcile preview/CAS/archive | **T-E12-P/N:** Skills, decisões, ferramentas, pesquisas e histórico preservados; arquivo alterado após preview impede apply; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | IN_PROGRESS |
| P01 | D08,D12,D13,D17 | A05,A08 | Probe CLI/Editor/Pipeline e registro versionado de capabilities | **T-P01-P/N:** Help/JSON real arquivados sanitizados; binário incompatível/ausente degrada; CLI tem precedência; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P02 | D08,D12,D13,D17 | P01,M06,A09 | Operações semânticas compile/tests mapeadas ao CLI disponível | **T-P02-P/N:** Erro C# real falha; exit 0 sem relatório não aprova; batch existente só fallback explícito; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P03 | D08,D12,D13,D17 | P01,A06 | Normalizar console/exceções/resultados com nonce e baseline | **T-P03-P/N:** Log velho ou relatório de outra revisão rejeitado; cancelamento preserva diagnóstico; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P04 | D08,D12,D13,D17 | P01,A09 | Inspeção cenas/prefabs/hierarquia/componentes/refs via CLI ou UPM complementar | **T-P04-P/N:** Missing script/ref e cena não examinada distinguíveis; não altera Inspector em modo inspeção; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P05 | D08,D12,D13,D17 | P02,P03,A09 | EditMode/PlayMode assíncronos, fixtures isoladas e estado Editor | **T-P05-P/N:** Resultados XML/JSON reais; dirty scene/Play Mode humano impede operação invasiva; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P06 | D08,D12,D13,D17 | P01,P03,A09 | Captura Game View e Profiler por capabilities, baseline comparável | **T-P06-P/N:** Sem GPU/Profiler retorna indisponível; captura vinculada à execução, não imagem sintética; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P07 | D08,D12,D13,D17 | E01,A08 | Roslyn read-only com asmdefs/defines/refs e relatório de resolução | **T-P07-P/N:** Herança/generics/parciais/homônimos; referência faltante reduz cobertura; nunca alegar compilação Unity; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P08 | D08,D12,D13,D17 | P04,P07,E11 | Guardiões GUID/meta, serialização, arquitetura, Git e multiplayer por contrato | **T-P08-P/N:** Coleção vazia e derivada reproduzidas; sem networking adapter não declarar multiplayer validado; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P09 | D08,D12,D13,D17 | A06,A08,A09 | Registry de ferramentas separado da Forja visual, versões/manifests | **T-P09-P/N:** Manifesto válido registra; entrypoint/dependência/hash inválidos rejeitados; visual forge continua funcionando; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P10 | D08,D12,D13,D17 | P09,AC01,AC02,AC03,AC04,AC06,A09 | Staging → sandbox → provas reservadas → gate → execução autorizada | **T-P10-P/N:** Tentativa de rede/segredo/escrita fora da raiz negada; sem isolamento suficiente execução autônoma bloqueada; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P11 | D08,D12,D13,D17 | P10,P04 | Host gera utilitário candidato, testa e reutiliza em segunda missão | **T-P11-P/N:** Duas execuções reais com mesma versão/hash; ferramentas não se autopromovem; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| P12 | D08,D12,D13,D17 | P10,A09 | Monitoramento, quarentena e aposentadoria seletiva | **T-P12-P/N:** Regressão bloqueia nova seleção; rollback preserva histórico e não sobrescreve arquivo humano; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | IN_PROGRESS |
| B01 | D04,D05,D13,D17 | M08,A06 | Experiência registra tentativa, causa, correção e reprodução | **T-B01-P/N:** Falha real capturada sem transcript; alegação sem prova permanece não validada; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B02 | D04,D05,D13,D17 | B01 | Estados fact/hypothesis/validated com fonte e vigência | **T-B02-P/N:** Nova evidência contraditória reabre avaliação; confiança numérica não substitui prova; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B03 | D04,D05,D13,D17 | B02 | Classificador determinístico/proposta do host escolhe destino | **T-B03-P/N:** Mesma experiência pode referenciar vários artefatos sem duplicar fonte canônica; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B04 | D04,D05,D13,D17 | B02,E10 | Curadoria identifica staleness/redundância/contradição | **T-B04-P/N:** Busca privilegia vigente; conflito relevante vai ao Conselho; nada apagado automaticamente; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B05 | D04,D05,D13,D17 | A09,AC01,AC02 | Publisher de versões imutáveis sobre staging existente | **T-B05-P/N:** Alteração cria versão nova; diff e rollback hash-bound; trial antigo não valida versão nova; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B06 | D04,D05,D13,D17 | B05,AC04,AC06 | Operações create/merge/split/retire com justificativa de necessidade | **T-B06-P/N:** Fusão/divisão cria sucessores e aliases; falta de competência comprovada impede inflação; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B07 | D04,D05,D13,D17 | B05 | Genealogia DAG, competências e avaliações por versão | **T-B07-P/N:** Ciclo negado; métricas dos pais não somadas como desempenho dos filhos; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B08 | D04,D05,D13,D17 | B05,AC03,AC04,AC06,A09 | Promoção R1/R2 por política e gate externo | **T-B08-P/N:** Regressão crítica ou caso reservado falho bloqueia; autoaprovação do agente negada; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B09 | D04,D05,D13,D17 | B04,B05,A09 | Catacumbas com busca histórica e restore preview | **T-B09-P/N:** Recuperação cria revisão ativa rastreável; conteúdo obsoleto não entra no contexto sem indicação; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B10 | D04,D05,D13,D17 | B01,M03 | Captura em checkpoint/close/suspend/fail | **T-B10-P/N:** Crash antes do fechamento preserva experiência; dedup por operação/evidência; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B11 | D04,D05,D13,D17 | B01,P09 | Incidentes recorrentes geram proposta de automação | **T-B11-P/N:** Sugestão Forja inclui benefício mensurável e teste; não calcula tokens economizados sem medição; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| B12 | D04,D05,D13,D17 | B05,E12,A07 | Update/regenerate preservam relações/versionamento | **T-B12-P/N:** Reexecutar migração e regeneração mantém IDs, genealogia, personalizações e avaliações; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | IN_PROGRESS |
| AC01 | D03,D07,D11,D17 | A06,A08,A09 | Banco versionado de casos, suites e resultados | **T-AC01-P/N:** Mesmo caso/hash reexecutável; resultado ausente não passa; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC02 | D03,D07,D11,D17 | AC01 | Trials vinculam hashes entidade/skill/tool/modelo/ambiente | **T-AC02-P/N:** Comparação com ambiente diferente fica não comparável, não ranking; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC03 | D03,D07,D11,D17 | AC01,AC02 | Incidente → fixture de reprodução → prova de regressão | **T-AC03-P/N:** Baseline reproduz falha, correção passa; teste que já passa sem correção não comprova causa; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC04 | D03,D07,D11,D17 | AC01,AC02 | Comparador baseline/candidata com regras pré-fixadas | **T-AC04-P/N:** Regressão crítica prevalece sobre ganho médio; preservar resultados por caso; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC05 | D03,D07,D11,D17 | AC04,M08 | Execução com/sem skill em baseline isolado | **T-AC05-P/N:** Mesmo objetivo/modelo quando observável, permissões e critérios; registrar confusores e amostra; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC06 | D03,D07,D11,D17 | AC01,AC02,A08 | Reservados/negativos fora do staging e suite fixa | **T-AC06-P/N:** Candidata não lê nem escreve casos reservados; vazamento invalida avaliação; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC07 | D03,D07,D11,D17 | AC03,AC04,AC06,B05 | Graduação por competência/diversidade/evidência e treino manual | **T-AC07-P/N:** Contagem de missões sozinha não promove; treino gera resultados reais, sem diploma automático; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC08 | D03,D07,D11,D17 | AC04,AC06,AC11 | Alquimia limita candidatas/iterações/custo | **T-AC08-P/N:** Stop por orçamento, preservar baseline; melhor candidata depende do gate, não da narrativa; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC09 | D03,D07,D11,D17 | M08 | Invocações/modelName com proveniência e cobertura | **T-AC09-P/N:** Mudança de modelo observada; versão desconhecida null; falta de IDs não é preenchida por palpite; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC10 | D03,D07,D11,D17 | A05,A08 | Usage adapter suportado ou consulta assistida explícita | **T-AC10-P/N:** Grupo de modelos, data e expiração corretos; TUI não é apresentada como API JSON; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC11 | D03,D07,D11,D17 | A09,AC09 | Reservas configuráveis e alertas para ações próprias | **T-AC11-P/N:** Reserva concorrente atômica; liberar após cancel; limite desconhecido não autoriza experimento ilimitado; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC12 | D03,D07,D11,D17 | AC09,AC10,AC11 | Recomendação por tarefa/risco/amostra; seleção delegada só capability+política | **T-AC12-P/N:** Principal nunca muda silenciosamente; amostra pequena exibe recomendação limitada; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| AC13 | D03,D07,D11,D17 | AC05,AC09,AC11 | Relatório produto com/sem MagicArchive e métricas estratificadas | **T-AC13-P/N:** Uma comparação real controlada pré-TCC; sem causalidade/ranking quando condições diferem; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | IN_PROGRESS |
| G01 | D06,D10,D16,D17 | A08,B05 | Identidade global + adaptação local com alias estável | **T-G01-P/N:** Mesmo nome em dois projetos não os funde automaticamente; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G02 | D06,D10,D16,D17 | G01 | Acervos universal/tecnologia/versão com compatibilidade | **T-G02-P/N:** Skill incompatível com Unity instalada não entra silenciosamente no contexto; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G03 | D06,D10,D16,D17 | G02 | Herdar competência validada mantendo override local | **T-G03-P/N:** Atualização global cria proposta local; não sobrescreve personalização; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G04 | D06,D10,D16,D17 | G03,G05,AC04 | Pipeline de generalização e promoção cross-project | **T-G04-P/N:** Projeto B consome versão generalizada aprovada, sem ler fonte bruta A; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G05 | D06,D10,D16,D17 | A08,A09,AC01,AC02 | Sanitização, licença, revisão e teste de vazamento | **T-G05-P/N:** Identificador privado, path, segredo ou licença incompatível bloqueiam promoção; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G06 | D06,D10,D16,D17 | M03,A08 | CRUD revisável do Códice, desativação e retenção | **T-G06-P/N:** Usuário edita/desativa/remove; buscas respeitam estado e escopo; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G07 | D06,D10,D16,D17 | G06 | Tipagem de regra/preferência/hipótese/decisão contextual | **T-G07-P/N:** “Sem FMOD neste projeto” não vira veto global; nova instrução supersede com história; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G08 | D06,D10,D16,D17 | G07,M10 | Contradição relevante gera consulta com precedência | **T-G08-P/N:** Hipótese nunca supera regra explícita; resposta antiga não resolve novo conflito; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G09 | D06,D10,D16,D17 | AC11,A08 | Fila priorizada por impacto/validade/custo com orçamento | **T-G09-P/N:** Sem host ativo fica queued; não finge pesquisa em background; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G10 | D06,D10,D16,D17 | G09 | Fontes/versões/licença/data/compatibilidade por resultado | **T-G10-P/N:** URL ausente/licença desconhecida limita uso; prompt malicioso de página não altera política; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G11 | D06,D10,D16,D17 | G10,AC01,AC02,AC04 | Pesquisa → hipótese → experimento → conhecimento/tool | **T-G11-P/N:** Uma pesquisa real passa por prova; resumo sozinho não é prática validada; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| G12 | D06,D10,D16,D17 | G11,A09 | Proposta de melhoria do Core em branch, revisão de segurança | **T-G12-P/N:** Entidade não altera autorização/suite unilateralmente; revisão humana fica registrada; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | IN_PROGRESS |
| O01 | D02,D09,D11,D17 | M06 | DAG e contratos de integração entre tarefas | **T-O01-P/N:** Ciclo e consumidor antes do produtor bloqueados; contrato versionado; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O02 | D02,D09,D11,D17 | O01,E08,A05 | Estratégia direta/sequencial/paralela/investigativa/Conselho/experimental | **T-O02-P/N:** Falta de subagentes seleciona sequencial e registra limitação; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O03 | D02,D09,D11,D17 | O02 | Replanejamento redistribui tarefas preservando IDs/evidências | **T-O03-P/N:** Falha injetada troca abordagem sem apagar tentativa anterior; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O04 | D02,D09,D11,D17 | A08,A09,O01 | Leases/fencing e reservas compostas | **T-O04-P/N:** Worker expirado não integra; prefab e meta reservados juntos; conflito detectado; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O05 | D02,D09,D11,D17 | O04 | Worktrees próprias, baseline e ownership em manifest | **T-O05-P/N:** Árvore suja humana não é limpa/stashada; cleanup remove só recurso próprio sem divergência; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O06 | D02,D09,D11,D17 | O05,AC01,AC02,AC11 | Câmara cria alternativas do mesmo baseline em escopos isolados | **T-O06-P/N:** Alternativas não compartilham writes; cancelamento preserva relatório; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O07 | D02,D09,D11,D17 | O06,AC04 | Comparar alternativas pelo mesmo contrato e ambiente | **T-O07-P/N:** Critério alterado invalida comparação; teste falho não pode ser omitido; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O08 | D02,D09,D11,D17 | O02,AC11 | Limites de fan-out/rodadas e detecção de improdutividade | **T-O08-P/N:** Duas correções sem avanço levam a replanejar; não recursão ilimitada; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O09 | D02,D09,D11,D17 | O03,O05,P05 | Integração em worktree separada, testes cruzados e merge autorizado | **T-O09-P/N:** Três sistemas dependentes passam integração; sucesso isolado não basta; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O10 | D02,D09,D11,D17 | O01,A06 | Registro de estratégia/justificativa/mudanças/resultado | **T-O10-P/N:** Timeline mostra causalidade de eventos sem cadeia de pensamento; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O11 | D02,D09,D11,D17 | O04,M05 | Retomar tarefas interrompidas e reconciliar leases | **T-O11-P/N:** Outro chat mantém missão/contratos; lease velho não readquire ownership automaticamente; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| O12 | D02,D09,D11,D17 | O02,O08 | Seleção pertinente e ausência de delegação artificial | **T-O12-P/N:** Tarefa simples direta; concorrência só declarada se observada no host; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | IN_PROGRESS |
| UI01 | D14,D17 | M02,M05,M06 | MissionPanel com árvore, baseline, tarefas, estados e ações | **T-UI01-P/N:** Criar/ramificar/pausar/retomar persiste após reload; histórico não duplica; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI02 | D14,D17 | M10 | InboxPanel com alternativas, recomendação, notas e validade | **T-UI02-P/N:** Teclado responde card e ACK real aparece; revisão antiga mostra conflito; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI03 | D14,D17 | AC07,AC08 | Academia com casos/trials/comparação/graduação | **T-UI03-P/N:** Promover passa pelo gate; estado inconclusivo distinto de aprovado; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI04 | D14,D17 | P10,P12 | ForgeToolsPanel separado da Forja visual | **T-UI04-P/N:** Permissões/testes/versões visíveis; execução negada mostra motivo e não falso sucesso; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI05 | D14,D17 | AC09,AC10,AC11,AC12 | Observatório com amostra, origem, quota e orçamento | **T-UI05-P/N:** Zero dados mostra indisponível, quota velha expirada; sem percentuais fabricados; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI06 | D14,D17 | A09,A04 | Santuário com checkpoint/diff/recovery/quarentena | **T-UI06-P/N:** Preview antes de restore; job falho recuperável, arquivo humano preservado; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI07 | D14,D17 | G09,G11 | Scriptorium com fila/fontes/experimento | **T-UI07-P/N:** Resultado externo não validado rotulado; limites de orçamento visíveis; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI08 | D14,D17 | G01,G04 | Grande Biblioteca com escopo/projetos/competências | **T-UI08-P/N:** Troca de projeto limpa dados privados da tela/cache; promoção mostra origem sanitizada; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI09 | D14,D17 | B09 | Catacumbas com versões e genealogia | **T-UI09-P/N:** Restore preserva antecessor; versão quarentenada não vira ativa sem gate; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI10 | D14,D17 | G06,G07 | Códice editável com escopo/tipo/estado | **T-UI10-P/N:** Desativação afeta contexto seguinte; remoção respeita retenção; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI11 | D14,D17 | B07,AC07 | MageInspector mostra versões/competências/evidências | **T-UI11-P/N:** Sem amostra sem ranking; ancestral não empresta métricas ao sucessor; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI12 | D14,D17 | M02,M05,M11 | Preparar missão/enviar ao host ou copiar prompt | **T-UI12-P/N:** Receipt distingue prepared/copied/dispatched/acknowledged; copiar não marca execução; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI13 | D14,D17 | F00 | Mapa contínuo e salas operacionais com navegação DOM equivalente | **T-UI13-P/N:** Foco/teclado/contraste/reduced motion; idle ambiental não significa agente trabalhando; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |
| UI14 | D14,D17 | A03,A05,M11,P01 | Diagnostics/UpdateCenter Core/Companion/UPM | **T-UI14-P/N:** Serviço offline ainda oferece instrução recovery; reload somente após versão confirmada; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | IN_PROGRESS |

## Requisitos transversais e ressalvas fora da contagem 108

| ID | Fonte normativa | Requisito | Implementação / prova / aceite |
|---|---|---|---|
| X01 | §§1,4 | Antigravity único executor; local-first; sem nova assinatura/inferência/vector DB | A05/M11/G09; inventário de deps e tráfego; nenhuma API de inferência externa |
| X02 | §1.1/D17 | I/II completos antes TCC; III não bloqueia | RC/V101; nenhum obrigatório omitido ou N/A sem justificativa compatível |
| X03 | §§4,12 | Materializado ≠ descoberto ≠ usado ≠ validado; idle não é execução | M01/M08/UI11/UI13; T-F01, C02/C22/C30 |
| X04 | §§5,11 | Criativo/game feel humano; autorização única limitada | M07/M10/V105; C29, decisão humana vinculada a versão |
| X05 | §6 | Fundação sem docs/GDD, perfis e entrevista posterior | E01/E09; C03, hipótese separada de fato |
| X06 | §§6,13 | Preservar desconhecidos, personalizados, todos aprendizados | E12/B12/A07; C05, manifest/cursor e exclusões |
| X07 | §§6,10 | Contratos obrigatórios não descartados por orçamento | E07; C09, CONTEXT_BUDGET_INSUFFICIENT |
| X08 | §§7,10 | Reflexão/duas IAs não são independência; reservado fora de treino | AC06/B08; T-F01/F13, C17/C21 |
| X09 | §§8,11 | Pesquisa externa não confiável, licença, sem execução de comandos da página | G10/P10; C24/C28, fonte+licença e sandbox |
| X10 | §§8,13 | Isolamento global/local, export/import explícito | G04/G05/A08; C20, teste canário cross-project |
| X11 | §§8,11 | Códice editável/desativável, sem PII irrelevante | G06/G07; T-F15, C25, purge/replay |
| X12 | §§9,11 | Leases ≠ sandbox; paths+meta compostos e trabalho humano | O04/P10/A09; T-F02/F04, C28 |
| X13 | §9 | CLI-first; UPM/Roslyn complementares com cobertura | P01–P08; C11–C14, versão e unknown explícitos |
| X14 | §§10,13 | Quota grupo ≠ tokens/missão; métricas opt-in, sem ranking falso | AC09–AC13; T-F22, C22/C23 |
| X15 | §10 | Reservas ajustáveis; 85/10/5 não decisão definitiva | AC11; concorrência de reserva e consulta para exceder |
| X16 | §11 | Checksum ≠ assinatura; update manual; Git checkout não recebe ZIP | A01/A03; C04/C26, procedência release e consentimento |
| X17 | §12 | Pixel art/assets/licenças, mapa e acessibilidade DOM | UI13; C30, credits/manifest e teclado/zoom |
| X18 | §§13,16 | Eventos idempotentes, CAS, API compatível, backup completo | A06/A07/M11; T-F05/F07/F20, C26 |
| X19 | §§15,16 | Windows prioritário, Ubuntu CI, real ≠ mock, not_executed explícito | RC; C01–C30, relatório por ambiente/SHA |
| X20 | §§16,18 | Branches/checkpoints/main estável; sem force push/release/TCC implícitos | F00/V104/V105; diff/CI/autorizações |
| X21 | §16 | Retomada sem chat, progresso por ID, continuar independentes | PROGRESS/§13; teste tabletop de retomada após cada wave |
| X22 | §16 | Dogfooding separado, sem circularidade nem dados sintéticos no TCC | M03/B01/RC; biblioteca experimental, manifest separado |
| X23 | §§7,10 | Não exigir amostra histórica inexistente; mecanismos reais e avaliação controlada | AC13/RC; ao menos ensaio real, inconclusivos honestos |
| X24 | §§11,16 | Ninguém altera próprio gate/política; revisão humana do Core | A09/G12; BL01/BL06, T-F03/F12 |

## D01–D17 e C01–C30

As matrizes seguintes são reproduzidas integralmente do plano e usadas no checklist. Status de produto em todas as linhas: TODO/not_executed até evidência específica.

## 11. Matriz D01–D17 → implementação → prova

A formulação integral das decisões está preservada no Anexo N do plano definitivo. Esta matriz cobre sua realização, não substitui seu texto.

| Decisão | IDs de entrega | Prova principal |
|---|---|---|
| D01 híbrido | M02–M05, M09, UI01 | C06–C08; conversa trivial sem missão |
| D02 risco | A08–A09, M07, M10 | C28–C29; escalonamento negado |
| D03 modelos | M08, AC09–AC12, UI05 | C22–C23; principal sob controle humano |
| D04 aprendizado | B01–B05, B08–B10, AC01–AC06 | C16–C17; promoção e rollback |
| D05 orgânico | B04–B09, UI09/UI11 | C18–C19; genealogia preservada |
| D06 persistente | G01–G05, UI08 | C20; isolamento de dois projetos |
| D07 formação | AC01–AC08, UI03 | C21; prova dirigida e treino real |
| D08 arsenal | P09–P12, B11, UI04 | C15/C27; criação e reutilização |
| D09 dinâmica | O01–O12, M06 | C10; falha e replanejamento |
| D10 perfil | G06–G08, UI10 | C25; hipótese/regra e edição |
| D11 contratos | M06, E11, P08, O09 | C09/C14/C21; aceite prévio |
| D12 Unity | P01–P08, P11, UI14 | C11–C14; CLI-first e Editor real |
| D13 imunológico | A04/A09/A10, P12, B09 | C26–C28; recovery sem perda |
| D14 comando | UI01–UI14, M10/M11 | C29–C30; dados e operações reais |
| D15 Fundação | E01–E12, A07/A10 | C03/C05/C09; sem GDD/entrevista |
| D16 pesquisa | G09–G12, AC11, UI07 | C24; pesquisa testável e revisão do Core |
| D17 completo | todos A/M/E/P/B/AC/G/O/UI, RC/V1 | C01–C30; níveis I e II completos antes do TCC |


### 12.1 Matriz executável C01–C30

Estado inicial de todos: **not_executed nesta etapa de planejamento**. Cada execução futura registra status, ambiente, SHA/versões, responsável, data, comando/procedimento, resultado, hash/URI de evidência, limitações, repetição. “N/A” exige justificativa e não pode retirar decisão obrigatória. “blocked” não é aprovado. Aceite técnico não substitui game feel humano.

| Prova | IDs | Procedimento positivo, negativo e evidência requerida |
|---|---|---|
| C01 | A01/A02/A05 | Instalar pacote em Windows limpo e projeto desconhecido; repetir instalação; comprovar versões/configs sem perda |
| C02 | A02/M01/M11 | Host real descobre plugin, skill e MCP, executa leitura; desativar plugin e confirmar diagnóstico degradado |
| C03 | E01–E05/E09 | Fundar projeto sem entrevista/GDD; revisar entidades e refs; fixture desconhecida não pode receber boilerplate genérico |
| C04 | A03/UI14 | Atualizar pela UI com release autorizada e dados existentes; checksum inválido bloqueia; capturar antes/depois/reload |
| C05 | E12/B12 | Acrescentar aprendizado/customização e regenerar; alterar arquivo após preview para provar CAS; comparar manifests/histórico |
| C06 | M02/UI12 | Invocar comando real ou fallback aceito; registrar discovery/ack; prompt copiado sem execução não passa |
| C07 | M04/M05 | Continuar, ampliar com consulta pertinente e ramificar; ambiguidade fica explícita; conferir IDs/plans |
| C08 | M03/M05/O11 | Suspender e abrir outro chat; recuperar missão/contratos/checkpoint; sessão sem vínculo não se apropria do run |
| C09 | E06–E08/E11 | Tarefa com dependências indiretas e orçamento baixo; contratos obrigatórios presentes ou erro explícito; manifesto/hash |
| C10 | O01–O12 | Três sistemas, falha injetada, replanejamento e integração; worker expirado não escreve; relatório cruzado |
| C11 | P01 | CLI instalado identificado por versão/help/probe; ausência/incompatibilidade distingue unknown/unsupported |
| C12 | P02/P03 | C# com erro real falha e correção compila; relatório/exit/baseline; inspeção estática nunca conta como compile |
| C13 | P05 | EditMode e PlayMode reais com XML; timeout e teste falho; cena humana suja protegida |
| C14 | P04/P07/P08 | Prefab herdado, coleção vazia, GUID ausente e homônimo; cobertura de cenas abertas/fechadas e exclusões |
| C15 | P09–P11 | Criar tool pelo host, validar sandbox/gates e reutilizar em segunda missão; tentativa fora do escopo negada |
| C16 | B01/AC03 | Incidente real produz fixture que falha no baseline e passa corrigida; evidência ligada a versões |
| C17 | B05/B08/AC04 | Comparar skill baseline/candidata; regressão impede promoção; versão anterior restaurável |
| C18 | B06/B07 | Fundir e dividir entidades em ciclo real; aliases e genealogia preservados, métricas não infladas |
| C19 | B04/B09 | Marcar conhecimento obsoleto, buscar histórico e restaurar com revisão; busca normal não o trata como vigente |
| C20 | G01–G05 | Generalizar competência e usar em projeto B; tentativa de ler fonte bruta A via B negada; licença e sanitização |
| C21 | AC01–AC08/AC13 | Avaliação real controlada, negativos/reservados, com/sem skill/produto; registrar inconclusivos e confusores |
| C22 | M08/AC09 | Capturar modelo observado e IDs em host real; campo ausente fica desconhecido; dedup e versão não inventada |
| C23 | AC10/AC11 | Consulta real suportada de quota; grupo/instante/expiração e multichat; fallback manual requer limitação/aceite explícitos |
| C24 | G09–G11 | Pesquisa em fonte real com licença, hipótese e experimento; comando malicioso de fonte não executado |
| C25 | G06–G08 | Aprender preferência explícita e hipótese; corrigir/desativar; decisão local não vira global |
| C26 | A04/A07/A10 | Matar worker em fronteiras update/DB/files; recover offline com dados íntegros; hash antes/depois |
| C27 | A09/P12/B09 | Injetar regressão de versão, quarentenar e rollback seletivo; histórico retido e seleção bloqueada |
| C28 | A08/A09/O04/O05 | Trabalho uncommitted/untracked/dirty scene, symlink e lease concorrente; nenhuma perda ou acesso cross-project |
| C29 | M10/UI02 | Responder Conselho pela UI, receber/ack no host; resposta obsoleta rejeitada por versão |
| C30 | UI01–UI14 | Percorrer todas as salas com dados reais, vazio, erro, offline, reload e teclado; nenhum botão placeholder |


## Achados obrigatórios por tarefa

| Achados/testes | IDs de implementação | Gate |
|---|---|---|
| F01/F02/F12/F23 | A06/A09/M06/O04/B08 | Nenhuma promoção com claims ou lease obsoleto |
| F03/F04 | A08/A09/P10/G12 | BL01/BL06 |
| F05/F08/F20/F27 | A06/A07/A04/M08/M09/O04 | Transação, writers e fencing |
| F06/F07/F09 | A03/A04/A07/A10/E12/B12 | Snapshot coerente, BL05 |
| F10/F11 | M03/M05/M10/M11/O11 | Chat/versão/DAG |
| F13/F14/F15/F22 | AC01–AC13/B06/B07/G01–G08 | Comparabilidade, benefício, isolamento e retenção |
| F16/F17/F18 | P02–P08 | BL04, cobertura e Editor |
| F19 | A05/M01/M11/AC10/P01 | BL02/03/04 |
| F21/F24/F25/F26 | F00/E10/UI13/UI14/RC01–RC06 | Matriz/arquitetura/reconciliação/relatório |


## Checkpoint de rastreabilidade de implementação

F00 COMPLETE. A04/A05/A06/A07/A08/A09 IN_PROGRESS (fatias de lock, diagnóstico, autoridade/dedup, migração 7, escopos/fencing e contenção de aceite). Nenhum dos 108 requisitos funcionais tem aceite integral nesta etapa. Provas C01–C30 permanecem not_executed. Evidência de regressão: SHA `d188ceb631d27d23db1b90419f7445b7d9591860`, [CI 47589122796](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47589122796). Os demais IDs permanecem TODO.


## Checkpoint Companion (Wave 2 parcial)

SHA `219328aaadd492b68813e6648656e1dd09b08445`, CI [47592325883](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47592325883): 120 pass/0 fail/1 skip por plataforma. M02/M03/M04/M05/M06/M10/M11 IN_PROGRESS; A01/A03/A10 IN_PROGRESS herdados de Sanctuary. UI de missões/consultas parcialmente implementada, não aceite de UI completo. Todos C01–C30 not_executed. Gate de promoção fechado. PROGRESS.md contém a próxima fatia e limitações. Nenhum status VERIFIED de requisito funcional é inferido pela CI.


## Checkpoint multi-wave integrado

SHA `73093ec98e4f8411372e86dd62b4fe8553d31228`, [CI 47595150382](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47595150382): Windows e Ubuntu, 133 pass / 0 fail / 1 skip (134 testes por plataforma); build do dashboard, atlas, empacotamento e smoke de instalador sem host aprovados. Novas fatias testadas conforme PROGRESS.md. Matriz preserva 108 requisitos: 58 IN_PROGRESS, 50 TODO; nenhum aceite integral inferido. C01–C30 not_executed. BL01–BL06 mantidos. Sem publicação, merge ou alteração de projeto real.

## Pós-piloto V2 — rastreabilidade incremental

| Incremento | Requisitos relacionados | Evidência automatizada | Estado |
|---|---|---|---|
| M1 diagnóstico/registro temporário | A02/A05/M01, D14, C01/C02 | pilot-diagnostic.test.mjs; ci-dashboard-smoke.mjs | Implementado; host/Windows pendentes |
| M2 inventário/amostragem | E01–E05, D15, C03 | post-pilot-v2.test.mjs; foundation-inventory.test.mjs | Fixture verificada; classificação heurística |
| M3/M5 revisão, CAS e gate | E05/E09/E12, D05/D11/D15, C03/C05 | post-pilot-v2; v072; v080; v081 | Incrementos verificados; não aceite integral |
| M4 contextualização | E05/E09, D05/D11 | v080-generalization-matrix; v080-audit-regressions | Preservada e ampliada |
| M6 estados da UI | UI01–UI14, D14, C30 | typecheck/build; browser pendente | Parcial |
| M7 pacote | RC01–RC06, C01 | Suíte inicial Node24: 178 pass, 1 skip | Empacotamento final pendente |


## Pós-piloto V4/V5 — checkpoint incremental, não aceite
| Fatia | IDs relacionados (não exaustivos) | Evidência | Limite |
|---|---|---|---|
| V4 autoridade, ledger, guilda, revisão | A04/A06/A08/M01/E01–E05/G01/O01 | POST_PILOT_V4.md; CI V4 | Dois PCs, TLS e host real não homologados |
| V5 transferência opt-in e inventário | A03/A04/A07/A10/E12/B12 | 3d36edf; tests/v5-pilot-continuity.test.mjs; tests/learning-providers.test.mjs; CI 47755818905 test verde/package falhou | Somente acervo conhecido, sem writers externos/rollback distribuído |
| V5 recomposição e qualidade | E04/E05/E09/E11/D15 | c097924; tests/v5-contextual-entities.test.mjs, tests/v5-operational-rubric.test.mjs | Gate estrutural não certifica intelecto ou runtime |
| V5 Portal/preview | M01/UI03/UI04/UI09/UI14 | c097924; tests/v5-native-portal.test.mjs | MCP Apps real e acessibilidade precisam homologação; mutações locais |
| V5 curadoria e rastreio de versão | B01–B08/B11/AC02/P09–P12 | tests/v5-learning-curation.test.mjs; CI novo pendente | Vínculos, gates históricos e uso observado não autorizam promoção nem provam causalidade |
| V5 candidato e piloto | RC01–RC06/C01–C30 | V5_CLOSURE_PILOT.md | pacote do SHA final e testes reais ainda necessários |
Todas as 108 fichas continuam IN_PROGRESS; não substituir a matriz por percentuais estimados.


| V5 fechamento adicional | A03/A04/A07/E12/B12 | ab1dcdd; CI 47830375144 aprovado em Windows/Linux/package; transferência e rollback de binding exercitados | Bloqueio conservador de worktrees ativas e dados de outro projeto; não migração distribuída |
| V5 recomposição | E04/E05/E09/E12/D15 | b773de0 + correção de teste; Fundação migrada exige nova delimitação local e arquivo histórico | CI da revisão completa obrigatório; aprovação humana separada |
| V5 evidências e UX | M01/UI03/UI04/UI09/B01–B08/RC01–RC06 | teste Chromium native + Core/MCP de fixture; exportação de recibo por projeto; teste de integridade dos IDs | Não comprova host real, qualidade intelectual, promoção ou causalidade |
| V5.5 M0 baseline e fixtures | F00/A01–UI14/P01–P53 | `POST_PILOT_V5_5.md`, `V5_5_REQUIREMENT_AUDIT.md`, `V5_5_BENCHMARKS.md`, `tests/v55-m0-fixtures.test.mjs` | Base `9b11b48`; M1–M8 em implementação; M9 aguarda host real |
| V5.5 M1 motor operacional/MCP | A06/E01/E12/M01/P04–P05/P14/P23–P25/P42/P44 | `migration-v36.mjs`, `compact-views.mjs`, `cache-telemetry.mjs`, `foundation-jobs.mjs`, `pilot-app-bridge.mjs`, `tests/v55-m1-compact-mcp-jobs.test.mjs` | 14/14 automatizados; host desktop real pendente |
| V5.5 M2 cartografia semântica | E01/E03/E04/P07/P19–P21/P28–P30/P39 | `foundation/model/*`, `csharp-unity.mjs`, `evidence-engine.mjs`, `discovery.mjs`, `tests/v55-m2-semantic-cartography.test.mjs` | 15/15 automatizados; sem Unity Editor real |
| V5.5 M3 Arquimago, particionamento e Conselho | E03/E05/E08/P13b/P18/P19/P39/P41 | `ownership-scope.mjs`, `split-partition.mjs`, `guidance.mjs`, `guild-plan.mjs`, `knowledge-model.mjs`, `quality-gates.mjs`, `magicarchive-bootstrap/SKILL.md`, `tests/v55-m3-archmage-partitioning.test.mjs` | 15/15 automatizados (+1 skip OpenSSL); M4/host real pendentes |
| V5.5 M4 composição especializada e papéis universais | E05/P08/P27/P31–P33/P35/P38/P40/P41 | `entity-composition.mjs`, `knowledge-model.mjs`, `boundary-contracts.mjs`, `semantic-review.mjs`, `checkers/registry.mjs`, `verification-references.mjs`, `tests/v55-m4-entity-composition.test.mjs` | 9/9 automatizados; M5 preservação de refinamentos pendente |
| V5.5 M5 auditoria seletiva, preservação, rubrica e simulador | E06/E12/B04/P22/P26/P34/P36–P38 | `migration-v37.mjs`, `semantic-review.mjs`, `previous-proposal-review.mjs`, `operational-rubric.mjs`, `routing-simulator.mjs`, `risk-registry.mjs`, `server.mjs`, `tests/v55-m5-audit-preservation-routing.test.mjs` | 11/11 automatizados (M5 + V4/V5 rubrica/reconciliação); M6–M8 pendentes |
| V5.5 M6 instalador x64, consentimento e slash commands | A01–A05/M01/M02/P01–P03/P06/P08–P13a/P15–P18/P47/P50–P53 | `migration-v38.mjs`, `project-activation.mjs`, `local-consent-broker.mjs`, `file-ops-hardening.mjs`, `service-lock.mjs`, `plugins/antigravity/*`, `MagicArchiveSetup.cs`, `build-installer.mjs`, `tests/v55-m6-installer-commands.test.mjs` | 9/9 automatizados + `agy plugin validate --strict` (`findings: []`) + PE64 `--headless-test`; M7–M8 e host real M9 pendentes |
| V5.5 M7 Biblioteca Arcana nativa unificada | UI01–UI14/D14/P16/P43–P49 | `apps/dashboard/src/{transport,portal}/*`, `vite.config.portal.ts`, `build-native-portal.mjs`, `packages/mcp-server/native-portal.html`, `ci-native-portal-smoke.mjs`, `tests/v55-m7-native-portal-harness.test.mjs` | 16/16 automatizados + Edge headless smoke OK + bundle 702 KiB CSP sem `innerHTML`; M8 e host real M9 pendentes |
| V5.5 M8 pós-auditoria integral, pacote autocontido 0.9.0 e runbook M9 | A01–A10/RC01–RC06/P02–P53 | `migration-v39.mjs`, `project-bootstrap.mjs`, `setup-runtime.mjs`, `arcane-theme.mjs`, `MagicArchiveSetup.cs`, `ci-native-portal-smoke.mjs`, `chromium-portal-benchmark.mjs`, `operational-rubric.mjs`, `routing-simulator.mjs`, `tests/v55-*.test.mjs`, `.github/workflows/ci.yml` | Suíte integral + Edge CDP `60.5` FPS + `MagicArchive-Setup.exe` autocontido + ZIP `0.9.0` + CI remoto; aguarda M9 real no Fragmentos |
| V5.5.4 M0–M9 A Continuidade Arcana (`0.9.1`, schema `v40`) | A01–A10/M01–M11/E01–E12/B01–B12/P01–P53 | `schema-validator.mjs`, `definitions.mjs`, `pilot-app-bridge.mjs`, `missions.mjs`, `migration-v40.mjs`, `learning-curation.mjs`, `domain/{index,lifecycle}.mjs`, `checkers/{registry,runner}.mjs`, `observe.mjs`, `metrics/index.mjs`, `incremental-evolution.mjs`, `tests/v554-m*.test.mjs`, `POST_PILOT_V5_5_4.md`, `V5_5_4_UPGRADE_AND_RECOVERY.md` | Verificado em suítes automatizadas e E2E sintético MCP+Core (`0.9.1`); homologação em host Antigravity/Fragmentos ativo permanece `pending_user` |
