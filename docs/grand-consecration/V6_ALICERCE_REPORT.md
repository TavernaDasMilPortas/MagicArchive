# Grande Marco 1 — O Alicerce Arcano
Data: 10/12/2026 · branch `magicarchive-post-pilot-v6`

## Veredito

**Implementação ampliada e publicada; fechamento integral ainda não autorizado.** Este relatório não é uma certificação de segurança, uma RC, nem prova do host Antigravity. Não avançar formalmente ao Grande Marco 2 enquanto os gates do primeiro permanecerem em aberto.

Base: `baf303fe182deadee2d8d757fa57e86ea08b0e98`. Último SHA de código desta rodada: `7d08d8cd89995ef8ffb16454351965da494cf77e`. Oito commits, 20 arquivos de código/teste, +562/-61 linhas (comparação GitHub). Este relatório é um commit documental subsequente.

Escopo: CLOSE-01, 02, 03, 05, preservando o roadmap de 24 IDs. Mudanças de consumidores em worktree, Forja e Fundação limitadas a autoridade e escopo, não à homologação dos marcos posteriores. Não houve merge/main, release, instalação real, alteração de Fragmentos ou migração de biblioteca real. Cotas excluídas; diferenciação de modelos preservada.

## Implementação publicada

| SHA | Gate | Alteração |
|---|---|---|
| 0c4957b | 03/05 | Autorização opcional explícita pelo criador por projeto/missão/plano/tarefa. Revogação vinculada aos caminhos reais de reserva, handoff, renovação e resultado; regrant não revive lease antigo. |
| 9daf9dd | 03/05 | Replanejamento não remove revogação ou autorização obsoleta; novo grant por CAS, com identidade da tarefa preservada. |
| e86f7de | 02 | Verificação do esquema 41 e 13 tabelas na abertura antes dos construtores; recusa ausência ou divergência estrutural, sem recriar silenciosamente registros perdidos. Regressão em bancos descartáveis. |
| 26f3a09 | 03/05 | Proteção de revisão/recuperação da Fundação aprovada ou materializada nas rotas alternativas e jobs; dryRun persistido respeitado pelo worker de revisão; vínculo de raiz. |
| 18103ec | 02/03/05 | Inventário de admissão de mutações HTTP (135 POST fixos, 3 DELETE, 1 PATCH e 8 regras dinâmicas); default deny, identidade de transporte local/projeto, tokens duplicados ou conflitantes recusados. |
| cf64853 | 03/05 | Registros de risco determinísticos protegidos de relatos e mutações públicas; relatos de agente não se tornam evidência do checker; decisão local CAS. |
| 6420637 | 05/10/16 | Gates Core na criação/publicação/remoção de worktree, ensaio Unity e efeitos de promoção; contribuição e integração verificam caminhos canônicos (incluindo renomeações); trials/uso da Forja com recibo vigente vinculado e validado. |
| 7d08d8c | 03/05 | Retomada e planejamento exibem tarefas com autoridade suspensa; reseeding não substitui risco revisado, inclusive com ID derivado; CAS em atualização de registro existente pelo criador. |

## Matriz de autoridade e persistência — fronteiras verificadas nesta rodada

| Fronteira | Autoridade efetiva / fonte | Persistência / proteção | Limitação |
|---|---|---|---|
| Entrada HTTP Core | Token admin ou token exclusivo do projeto, verificação timing-safe; rota deve existir no inventário | Registro de rotas estático versionado; validação antes do handler | Inventário não é prova de todas as autorizações contextuais; GET e listener compartilhado requerem auditoria separada |
| Missão e plano | Principal autenticado; plano/versão/hash e scope do Core | SQLite missions/mission_plans/events; CAS e idempotência preexistentes; baseline observado | Revisão independente nativa ainda não provada |
| Autorizações de tarefa | Local user concede/revoga; agente só consome política vigente | policy_approvals, hash de conteúdo, revision CAS, binding de missão/tarefa e plano | Default cooperativo balanced para tarefas sem decisão explícita; não equivale a escrita ou execução nativa |
| Lease e handoff | Core verifica tarefa, plano, grant, política e scope | Recibo de política em delegations, epoch/revision preexistentes | Lease legado sem recibo atual deve ser liberado e refeito; não controla processo externo já iniciado |
| Fundação | Local user para operação protegida; recuperação/preview não concede escrita | Sessão/proposta/hash, worker durável e dryRun de revisão; gates de materialização existentes | Auditoria de todos os tipos de job/compensações e efeitos de materialização ainda não concluída |
| Riscos | Checker determina risco determinístico; agente relata; criador decide relatos com CAS | foundation_risks; source definido pelo Core; reseed preserva registros | Evidências declaradas não certificam mitigação real; decisões históricas preservadas |
| Worktrees | Local user e política Core; contribuição limitada ao scope do plano | managed_worktree_revisions, hashes, revisão, intent de efeito; branch local nova apenas | Isolamento Git cooperativo, não sandbox OS; prova de integração completa pertence CLOSE-10/11 |
| Forja | Principal autenticado, usuário local revisa/executa; gate vinculado ao pacote/suite/uso | forge_sandbox_trials e forge_mission_uses, recibo de política vigente, cadeia de revisões | Recibo antigo sem política atual não autoriza execução/reuso verificado; isolamento de host ainda não comprovado |
| Esquema | Store verifica DDL antes de inicializar serviços | Migração 41; 13 tabelas, testes 39/40 e corrupção de estrutura | Não restaurar automaticamente banco danificado; backup e diagnóstico necessários |

## Evidência de CI observada

| SHA | Workflow | Ubuntu | Windows | Package |
|---|---|---|---|---|
| 0c4957b | 48595500452 | success | success | success |
| 9daf9dd | 48595663805 | success | success | success |
| e86f7de | 48595866988 | success | success | success |
| 26f3a09 | 48596369668 | success | success | success |
| 18103ec | 48596764704 | success | success | success |
| cf64853 | 48597183020 | success | in_progress | not observed |
| 6420637 | 48597813827 | in_progress | in_progress | not observed |
| 7d08d8c | 48598233546 | workflow in_progress | workflow in_progress | not observed |

Links: https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48596764704 (último workflow integralmente verde observado nesta rodada), https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48598233546 (último SHA de código). Estados representam consulta em 10/12/2026, não uma promessa de resultados futuros. Release skipped nos workflows concluídos. Acesso local ao checkout indisponível; alterações via GitHub, testes por CI remoto.

## Gate de aceite do Grande Marco 1

| CLOSE | Estado | Critério ainda necessário |
|---|---|---|
| 01 | Verificação intermediária aprovada, final pendente | CI Windows/Ubuntu e package no mesmo SHA final, cobertura browser e skips documentados. |
| 02 | Implementação e testes intermediários aprovados, auditoria incompleta | Matriz exaustiva de operações MCP/core-client/UI/store/rotas GET e compartilhadas, conciliação de todos os erros, CAS, replay e isolamento; aprovação do SHA final. |
| 03 | Autoridade cooperativa e revogação integradas, evidência parcial | Provar distinção de identidade real de instância/host, callback e revisão independente sem confiar em declaração; completar negativas transversais e confirmar CI final. |
| 05 | Gates adicionais publicados, fechamento incompleto | Verificar todas as mutações contextuais, sobretudo materialização/ativação/rollback de entidades e jobs, integrações nativas e ausência de rotas alternativas de bypass; confirmar testes dos últimos SHA. |

Não confundir o default deny HTTP com fechamento de todos os comandos de domínio. O acesso ao Antigravity real e à instalação do usuário não está disponível neste ambiente; essa prova depende de host autorizado. A auditoria de rotas e comandos de domínio restante é trabalho de implementação e verificação, não uma responsabilidade transferida ao usuário.

## Decisões conservadoras

- Não conceder execução ou escrita nativa com identidade declarada; sem revisão independente comprovada, R4 não executa por requireCoreAction.
- Revogação sobrevive a replan; regrant requer decisão explícita e nova reserva. Autorizações de outras tarefas não são revogadas.
- Credencial ambígua é recusada em vez de escolher um projeto arbitrário.
- Esquema inconsistente é recusado em vez de criar uma tabela vazia em um banco existente.
- Recibos históricos permanecem auditáveis; sem recibo vigente não contam como prova de execução nova.

## Ordem dos grandes marcos

1. O Alicerce Arcano (01/02/03/05) — em fechamento, não homologado.
2. A Inteligência do Arquimago (04/06/07/08).
3. A Grande Expedição (09–13).
4. A Biblioteca que Aprende (14–16).
5. A Nova Biblioteca Arcana (17–21).
6. A Consagração da V6 (22–24).

O agrupamento mantém todos os 24 gates e seus critérios originais. Só considerar Grande Marco 1 integralmente encerrado quando os quatro CLOSE tiverem evidência suficiente. Não usar o número de commits ou quantidade de linhas como percentual de completude.

## Adendo — regressões observadas após registro

Workflow 48597813827, Ubuntu: três falhas de fixtures (P11 e P09 usavam principal de projeto p com projectId q; O09 não tinha scope no mock de missão). Fixtures corrigidas: negar principal conflitante, manter negativa de isolamento com identidade válida de q, declarar escopo exato dos três arquivos na integração. Nenhuma redução dos gates e nenhum teste excluído. CI do novo SHA precisa confirmar a correção. Na consulta posterior cf64853 passou Windows/Ubuntu e package estava em execução.
