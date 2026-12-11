# V6 CLOSE — checkpoint de integração
Data: 2026-12-10. Branch: `magicarchive-post-pilot-v6`.
Roadmap original preservado: [V6_CLOSE_ROADMAP.md](V6_CLOSE_ROADMAP.md). Base desta rodada: `a9bb35399004f26ecbdbd97db28d6cf8080b9733`. Última alteração de código deste checkpoint: `a854fd281c0a4ead19965bfbdf18b35143390735`.

**Não é RC homologado.** Os estados abaixo distinguem a implementação histórica de módulos da integração atual. Não usar a porcentagem dos testes ou o número de commits como porcentagem de requisitos concluídos.

## Evidências de CI
- Base `a9bb353`: [CI 48555437029](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48555437029) — Windows 398 pass, 0 fail, 1 skip; Ubuntu 397 pass, 0 fail, 2 skip; package success, release skipped.
- Checkpoint Conselho/Oráculo `12867797e100054eccc661db0eb321760801d7bb`: [CI 48562553752](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48562553752) — Windows 400 pass, 0 fail, 1 skip; Ubuntu 399 pass, 0 fail, 2 skip; package success; release skipped. Windows executou o click-through CDP da Academia; Ubuntu usou fluxo HTTP nesse teste. Fixture não é host real.
- CI `64784fc` 48561463785: Ubuntu aprovado, Windows falhou no fluxo do portal por falta da mensagem WORKSPACE_ROOT_NOT_FOUND; `022dbe2` espera handshake e alvo de navegador correto, sem remover assert.
- CI `f701a1f` 48563117045: Ubuntu falhou por teste histórico que exigia que a proposta sucessora fosse proibida. `d630870` e `3de6c55` substituem o bloqueio absoluto por requisito de ativação anterior registrada, versão superior e hash distinto; o E2E testa a preservação efetiva dos bytes v1 e bloqueia instalação sem gate comportamental.
- CI `032c2019`: [48564064745](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48564064745), Windows/Ubuntu em execução na última consulta. Não declarar verde antes da conclusão. 
- Executor desta rodada editou código pelo GitHub; checkout local não estava acessível. Não rodou Unity nem Antigravity local. Sem alterações no ambiente real, base SQLite do Fragmentos, tokens, release ou main.

## Matriz dos 24 marcos
| ID | Estado de fechamento | Trabalho realizado e gate restante |
|---|---|---|
| CLOSE-01 | partial_ci_pending | `a29d113`: inicialização de Chromium por DevToolsActivePort e alvo explícito; regressão de CDP em Windows observada no CI 48574376995. Ubuntu verde na correção; Windows pendente. |
| CLOSE-02 | integrated_subset_ci_verified | `40a8026`, `64d6391`: migração 41 reúne 13 tabelas V6, preserva registros existentes, rejeita esquema incompatível e testa upgrades 39/40. CI intermediário 48574021000 verde. Auditoria transversal de consumidores e restauração real ainda necessárias. |
| CLOSE-03 | integrated_subset_ci_verified | `55cfde2`, `a7eb278`: decisão de política calculada pelo Core em reservas, instalação, validação/arquivo; aprovação revogada/stale não autoriza. CI intermediário verde. Identidade nativa e cobertura integral de mutações ainda pendentes. |
| CLOSE-04 | integrated_subset_ci_verified | `547bfcd`, `8960ac1`, `619549f`, `3b5338b`: ciclo temporário ligado ao plano real, escopo, expiração, limites de reservas, recibos, MCP e painel. Ascensão aprovada não significa materialização. Falta instalação permanente canônica e execução nativa. |
| CLOSE-05 | integrated_subset_ci_verified | Política Core em operações reais (CLOSE-03), limites cooperativos e evidências; não liberar mutação sem autoridade. Falta aplicar política em toda a jornada e integração de grants/revogação com executor. |
| CLOSE-06 | integrated_subset_ci_verified | Emenda explícita de escopo: sem gestão/medição de quota. Recomendações por tarefa e nível de raciocínio integradas; limites de concorrência e risco mantidos. Seleção de modelo e execução no host continuam dependentes de capacidade comprovada. |
| CLOSE-07 | integrated_subset_ci_pending | `a854fd2`: replay help.* não transforma IDs declarados em parecer independente; preserva divergências e distingue simulação de relato não verificado. Council verifica revisão/estado/tier contra colunas. CI atual pendente; prova nativa não executada. |
| CLOSE-08 | integrated_subset_ci_verified | API/MCP/UI de Conselho e perguntas ligados a missão/plano e recibos; decisão consultiva não é aceite. Escalonamento/bloqueio seletivo/retomada no executor ainda pendentes. |
| CLOSE-09 | prior_module_tests_only | Adapter, dispatch, handshake e Swarm existentes; Core correlaciona hooks com bindings explícitos. Falta integrar despacho/identidade nativa canônicos e revisar ingressão e atribuição de hooks; mock não é execução real. |
| CLOSE-10 | integrated_subset_ci_verified | `ff8586d`, `619549f`: scope/fencing no fluxo real, inclusive ancestrais excluídos e caminhos canonicalizados; proteção cooperativa, não sandbox OS. Falta integração transversal de worktrees e executor. |
| CLOSE-11 | integrated_subset_ci_pending | `5d51341`, `ca45b37`, `42b90d6`: intent persistido antes do efeito, replay com CAS e chave vinculada, estado recovery_required sem retry cego; compensação real de reserva canônica via API autenticada e teste HTTP. Ubuntu verde; Windows pendente. Não desfaz alterações de workspace nem cancela host; executor DAG/failover integral pendente. |
| CLOSE-12 | integrated_subset_ci_pending | `e3daceb`: lock cooperativo por usuário do SO integra CLI Unity e Editor bridge, recusa segundo lançamento gerenciado e lockfile do Editor; não encerra processos humanos. Testes de fixture aprovados em Ubuntu; Windows do mesmo SHA falhou no CDP. Prova em Editor real pendente. |
| CLOSE-13 | integrated_subset_ci_verified | `fb4d62a`, `eb1460e`: validação não aceita critérios técnicos pendentes ou humanos sem evidência/aceite agrupado explícito; UI e regressões ajustadas. CI intermediário verde. Revisão independente autenticada e revalidação transversal de baseline ainda pendentes. |
| CLOSE-14 | integrated_subset_ci_verified | Fluxo sucessor preserva versão instalada sem gate. Testes canônicos de promoção cobrem instalação e rollback em fixtures. Falta reconciliar serviço graduation com instalação/ativação real e corrigir indicação isolada de independência/ativação sem evidência. |
| CLOSE-15 | partial_integrated | `26ee3fd`, `4c4bc73`, `c46a777`, `a453021`: CAS/integridade, proposta recorrente com vínculo transacional, API e UI reais. Aplicação, revisão, rollback e auditoria da jornada completa ainda pendentes. |
| CLOSE-16 | prior_module_tests_only | Arsenal/Forja/promoção existem; falta reutilização/trial com recibos canônicos e gate de sandbox BL01 comprovado. Não executar código sem sandbox. |
| CLOSE-17 | integrated_subset_ci_pending | `09f7f8e`, `e7c9f68`: journal antes de mutação, preview de recuperação, hash confirmado, restauração offline preservando bytes interrompidos; Core/export bloqueados com recovery pendente. CI 48574021000 verde e package ok; versão posterior passou Ubuntu, Windows pendente. Não é prova de perda de energia/segundo PC; portal visual pendente. |
| CLOSE-18 | integrated_subset_ci_verified | Mesa principal integrada, smoke navega Mesa/Biblioteca/Mesa. Falta completar priorização de todas as decisões e jornada UX. |
| CLOSE-19 | partial_integrated | `3b5338b`: painel temporários integrado a missão, API e recibos; prompts antigos e jornadas de instalação/Fundação/homologação/arquivo ainda não inteiramente substituídos. |
| CLOSE-20 | integrated_subset_ci_verified | Observatório passivo existente; quota fora de escopo, não inferir tokens ou economia. Falta auditoria no SHA candidato e prova de atribuição no host quando aplicável. |
| CLOSE-21 | partial_integrated | Biblioteca visual, CLI offline com recuperação; ainda falta Portal de Transferência visual seguro e paridade native/local. |
| CLOSE-22 | partial_ci_pending | CI intermediários 48573653820 e 48574021000 aprovaram ambos SO e package. Auditoria integral e CI final ainda pendentes. |
| CLOSE-23 | blocked_local_proof | Antigravity, Unity Editor e outro PC não acessíveis pelo executor. Fixtures não homologam host. Quota não é requisito desta V6. |
| CLOSE-24 | pending | Package intermediário não equivale a RC. Necessários fechamento de gates, pacote do SHA aceito, checksums e instalação isolada com rollback; não publicar release. |

## Próxima ordem executável
1. Ler resultados do CI do HEAD, corrigir falhas reais e preservar regressões (sem afrouxar gates); validar também CLOSE-14, CLOSE-17 e Mesa.
2. Fechar CLOSE-02/03/05/07: migrations e autoridade transversal, caminho legado help.*, recibos de identidade nativa, políticas/approvals no executor real; não expor mutações sem prova.
3. Fechar CLOSE-04/09/10/11/12/13: integração canônica de magos temporários e adapter, leases, DAG e handlers, guardas Unity, revisão independente e resume. Trabalhar por fatias com testes Core/MCP.
4. Fechar CLOSE-14/15/16: prova positiva da sucessora com gate real, rollback, materialização e descobertas reais; sinais -> proposta Foundation autorizada; Arsenal/Forja.
5. Fechar CLOSE-17/18/19/20/21: importação offline com recuperação durável, UX e E2E nativo/local, transferências controladas e verificação das métricas. A CLI é apenas uma primeira superfície segura, não solução completa.
6. CLOSE-22/23/24: regressões, gates 108/30/BL, candidato reproduzível, provas locais autorizadas e pacote/checksum. Preparar candidato isolado antes das provas reais, sem release/install ativo.

## CLI de transferência (somente ambiente isolado / teste)
```powershell
node scripts/library-transfer.mjs export --data "C:\\dados-teste-origem" --bundle "C:\\transferencia-teste"
node scripts/library-transfer.mjs preview --data "D:\\dados-novos-teste" --bundle "D:\\transferencia-teste" --roots "D:\\roots.json"
node scripts/library-transfer.mjs import --data "D:\\dados-novos-teste" --bundle "D:\\transferencia-teste" --roots "D:\\roots.json" --expected-preview-hash "<hash retornado pelo preview>"
```
O mapa JSON associa IDs de projeto às raízes clonadas. Ambos Core e demo devem estar parados, destino vazio, manter origem intacta. Arquivos de projeto não são sobrescritos, reconciliar separadamente. Não executar na Biblioteca real antes dos gates; conteúdo não passou por scanner integral de segredos. Este fluxo não é ainda um Portal visual nem prova de recuperação após queda de energia.

## Checkpoint de continuidade — escopo atualizado pelo criador (10/12/2026)

- A gestão de cotas/créditos do provedor foi retirada da V6 por decisão explícita do criador; ver emenda em V6_CLOSE_ROADMAP.md (`23bc500`). BL03 não é comprovado; não é mais gate desta V6. Preservar histórico e compatibilidade. Manter diferenciação de modelos/raciocínio, risco, concorrência, pausa segura e recuperação. Não investir em novos probes ou painéis de quota.
- CLOSE-01/18/21: CI anterior `5d48bd1` (48564461520) passou Windows mas falhou smoke Chromium Ubuntu por procurar 'Ajustar Tudo' enquanto a Mesa era a tela padrão. `1e0fd34` exercita a navegação Mesa -> Biblioteca visual -> Mesa, preserva as asserções de viewport e demais testes. [CI 48567592810](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48567592810): ambos jobs Windows/Ubuntu aprovados na última consulta, package em execução. Não equivale a CI final da V6.
- CLOSE-06: `f5f4abd`, `c9170eb`, `8ef4e7e`, `787d058`, `c3314be`: planejamento live independente da disponibilidade de quota, mantém fallback sequencial por falta de prova de capacidade/política; recomenda por tarefa perfil econômico/equilibrado/estratégico e raciocínio; UI mostra perfis sem inventar IDs de modelos ou troca automática; compatibilidade do contrato histórico preservada. Testes de override, risco e API/MCP adicionados. [CI 48567879224](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48567879224): Ubuntu aprovado, Windows em execução na consulta. Falta escolha efetiva dos modelos compatíveis com host e prova real.
- CLOSE-10: `4b68672`, `4764d46`, `82164b7`: as reservas canônicas em delegation/index.mjs usam safe-path já existente, bloqueiam traversal, ADS, aliases perigosos, symlink/junction/dangling link, validam par asset/.meta e arrays delimitados; extensão case-insensitive. Mantida natureza cooperativa, sem sandbox OS. Testes do store real adicionados. CI do SHA `82164b7` ainda em execução na consulta. Faltam integração de leases/worktrees no executor e recuperação transversal.
- CLOSE-15: outros commits chegaram à mesma branch enquanto esta rodada trabalhava (preservados, sem sobrescrever). `26ee3fd`, `4c4bc73`, `c46a777`, `a453021` e mudanças associadas endurecem CAS/integridade de evolução, ligação transacional e idempotente da evidência recorrente a proposta canônica e rota/interface de revisão. Avaliar CI e testes positivos/negativos antes de declarar concluído. Não confundir proposta com aplicação, nem compensação sem caminho comprovado com evidência de causa.
- HEAD anterior ao registro: `23bc5000929965c85f1df2cdd73aef280857ae1d`. Comparação `5d48bd1...23bc500`: 15 commits novos no conjunto, incluindo mudanças concorrentes. [CI 48568943658](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48568943658) em execução nos dois SO na consulta. Não alterar main, instalação, dados reais ou release. Próxima ação: conferir os resultados no HEAD, reconciliar changes concorrentes e integrar CLOSE-04/09/10/11/12/13 com segurança. CLOSE-23 continua dependente de host local autorizado (sem exigência de medição de cotas).

## Rodada de implementação — 10/12/2026

- Base `eb745e4f94e8eba389e6cf2eddd08a074e31dbb5`, 19 commits de código/testes e 43 arquivos alterados até `a854fd281c0a4ead19965bfbdf18b35143390735`. Alterações publicadas via GitHub com atualização fast-forward e CAS de HEAD. Nenhum checkout local ou acesso ao host de produção. Main, instalação e dados reais preservados.
- CI [48569072558](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48569072558): baseline aprovado. CI [48573653820](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48573653820) (`eb1460e`) e [48574021000](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48574021000) (`09f7f8e`): Windows e Ubuntu aprovados, package aprovado; release não publicado. CI [48574376995](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48574376995) (`e3daceb`): Ubuntu aprovado, Windows falhou na abertura de alvo Chrome CDP, package skipped. CI [48575861116](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48575861116) (`42b90d6`) e [48576254049](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48576254049) (`a29d113`): Ubuntu aprovado, Windows em execução na consulta. CI [48576656789](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48576656789) (`a854fd2`): ambos em execução na consulta; não declarar aprovado sem resultado.
- Recuperação offline em fixture: Core e demo parados, origem preservada; `node scripts/library-transfer.mjs recover-preview --data "D:\\dados-novos-teste"`, seguido de `node scripts/library-transfer.mjs recover --data "D:\\dados-novos-teste" --expected-preview-hash "<hash>"` somente após conferência. Não usar em dados reais antes da homologação. Uma interrupção durante publicação do marcador pode exigir recuperação manual; não há prova de sobrevivência a perda de energia.
- Escopo restante não concluído: revisar falsos indicadores no serviço isolado academy-graduation/evaluations, integração de execução/Conselho/Arsenal e UI de transferência, fechar auditoria transversal e validar candidato. A exigência de completar todos os marcos executáveis não foi satisfeita nesta rodada. Não classificar como RC nem transferir responsabilidade das pendências de código para o criador.

## Continuidade via chat — 10/12/2026

Base `d0149b9fded20ce6a1f665930db2fd43e862e6b9`; commits atômicos em fast-forward, sem tocar main, release, instalação real, biblioteca real ou Fragmentos. CI da base 48577464123 aprovado. Esta rodada acrescenta as seguintes integrações e regressões; nenhum marco integral é homologado apenas por esses commits.

| Commit | CLOSE | Alterações comprováveis no código |
|---|---|---|
| `4d7bb31` | 03/07/13/14 | Avaliações, Câmara e graduação: identidade declarada não é revisão independente; versão ativa e rollback exigem ativação/instalação canônicas, não simples alegação. Testes de regressão. |
| `2d7d9c8` | 09/11 | Dispatch persiste intenção antes do efeito; replay da mesma chave sem segundo despacho; conclusão e cancelamento só mediante recibos vinculados; resultado incerto requer recuperação. |
| `75d3984` | 13 | Fechamento relê critérios/evidências e baseline, reobserva hashes; critério humano reprovado não é convertido em aprovado por aceite agrupado. |
| `d079574` | 04/05/09/10 | Handoff cooperativo integrado Core/HTTP/MCP com plano, reserva, sessão, run, fencing, escopo read-only, catálogo/temporário e política. Sem transporte nativo ou alegação de agente lançado. Teste real Core/MCP com negativa de run e replay. |
| `fc72a6a` | 16 | Forja valida suite e recibos exatos de sandbox, cadeia de quatro revisões de uso, duas missões distintas no mínimo; recomendação Arsenal via HTTP local, sem promoção automática. Sandbox fixture não é BL01 comprovado. |
| `2683dd4` | 11 | Compensação sem confirmação afirmativa, com exceção ou recibo ambíguo exige recuperação; histórico incompleto não autoriza execução; testes de replay. |
| `05b1a2c` | 17/21 | Portal visual offline em loopback, sessão aleatória, POST autenticado/origin, caminhos absolutos, preview/hash, confirmação, recuperação, vínculos por UUID, launcher Windows incluído no staging do pacote. Teste HTTP em biblioteca descartável. Não prova Chromium click-through nem dois PCs. |
| `04efe5c` | 03/05/10 | Fingerprint próprio da política V6, aprovação e reserva vinculadas à versão vigente e plano; reserva antiga sem recibo atual exige re-reserva antes de handoff. Histórico preservado. |
| `6af891f` | 01/22 | Teste de Core aguarda health autenticado em vez de substring/5s; limite total da sequência de recuperação assíncrona ampliado de 90s para 150s, mantendo limites de latência e verificações do produto. |

Evidências CI na última consulta: 48586395224 (`4d7bb31`) e 48587232929 (`75d3984`) aprovados integralmente; 48586884691 (`2d7d9c8`) Ubuntu aprovado, Windows falhou timeout do teste async recovery e startup Core do hotfix; 48587657072 (`d079574`) Ubuntu aprovado, Windows falhou startup Core da missão sintética M9. Neste checkpoint M9 também passa a consultar health autenticado, sem retirar assert. 48588200017, 48588514790, 48588922152, 48589183342 e 48589348140 ainda em execução na última consulta. Não declarar HEAD verde antes da conclusão.

Acesso via GitHub; checkout local indisponível, não executados hosts reais. CI usa fixtures e ambientes de teste. Portal de transferência: `Transfer-MagicArchive-Library.cmd` no pacote Windows ou `npm run transfer:library`; fechar Core/demo antes de usar, escolher diretórios de teste explícitos; abrir URL local exibida. Não usar biblioteca real até homologação.

Pendências de código não encerradas: integrar revisão independente autenticada e ativação positiva canônica (03/04/07/13/14), política/grants/revogação em todas as mutações (05), execução nativa e atribuição de hooks mediante capacidade (06/09), escalonamento e retomada DAG com dependências (08/10/11), integração transversal Unity (12), aplicação/rollback seletivos Fundação (15), promoção humana efetiva do Arsenal com isolamento comprovado (16), jornada UX completa (18/19), auditoria Observatório (20), paridade portal nativo/Chromium e reconciliação de arquivos (17/21), auditoria 108/30/BL e pacote final (02/22/24). CLOSE-23 permanece dependente de host local autorizado. Cotas fora de escopo; diferenciação de modelos/raciocínio preservada. A V6 não está concluída, nem RC.

## Continuidade via chat — Conselho e Expedição

Base `b40b8d0941aa98d8519d6073a2344dd03c1d24c2`. O CI 48589618921 terminou com falha em ambos SO por regressão no consumidor de recibos de compensação; Windows também falhou no bind do portal Chromium. Nenhuma alteração no checkout ou host do usuário, instalação ativa, main, release, Fragmentos ou biblioteca real. Gestão de cotas permanece fora de escopo.

| Commit | CLOSE | Evidência de implementação |
|---|---|---|
| `c6e2a43` | 01/11/15/22 | Recibos de compensação exigem resultado afirmativo ou falha comprovadamente sem efeito; teste negativo de efeito ambíguo; descoberta Chromium por perfil único, DevToolsActivePort e URL exata. CI 48591943402: Windows/Ubuntu e package aprovados, release skipped. |
| `2ca700b` | 05/07/08/09/10/11 | Conselho com bloqueio explícito de tarefa e dependentes; renovação, running/waiting e handoff verificam plano, baseline, política, bloqueios; cancelamento cooperativo continua disponível. Teste HTTP/MCP. CI 48592240271: ambos jobs de teste aprovados, package em execução na consulta. |
| `4983369` | 08/11/19 | Consulta bloqueante não desaparece com replan: reemitida com novo hash e histórico preservado. Interface permite registrar bloqueio, mostra reemissão, atualiza estado da missão. Teste real Core/MCP verifica reemissão e decisão fundamentada. CI 48592515766: Ubuntu aprovado, Windows em execução. |
| `30e7c33` | 10/11/13 | Aceite de tarefa pelo criador com CAS, hash do plano, baseline, política, recibos técnicos e humanos reobservados e ausência de lease ativo. Predecessoras atuais aceitas liberam preparação de dependentes; novos bloqueios, evidências substituídas, arquivo alterado ou novo baseline invalidam autorização. Sem declaração de revisão independente nativa nem escrita. CI 48592874304: Ubuntu aprovado, Windows em execução. |
| `c6dd429` | 07/13/19 | Formulário de aceite no dashboard e atualização do Oráculo após alterações do Conselho; evidências do Conselho conferidas contra as colunas, critério e hashes. CI 48593120103 em execução. |
| `4498c27` | 13/19 | Evidência manual só para critério humano e baseline observado do plano atual; plano/hash registrados em novas evidências. UI não oferece ação manual em baseline stale. CI 48593354013 em execução. |
| `8b6bb41` | 06/09/10/11 | Limite de uma reserva cooperativa vigente ou incerta por missão efetivamente aplicado no gate de reserva, alinhado ao Oráculo, independente da cota. Não impede liberar reserva bloqueada. CI 48593679610 em execução. |

O aceite por tarefa é uma decisão humana explícita separada da homologação integral, não prova nativa de independência. Se a missão mudar o plano ou baseline, é necessária nova conferência dos recibos; não se promete transportar aceites automaticamente para um novo plano. A liberação é cooperativa e não controla alterações externas no disco. O serviço continua sem transporte nativo comprovado, e o limite sequencial é por missão, não uma medição da concorrência real do host.

Marcos ainda não integralmente encerrados: auditoria arquitetura e migrações/autoridade integral (02/03/05), materialização/genealogia de entidades (04/14), modelos e execução real mediante capability comprovada (06/09), revisão independente autenticada e resolução/retomada completa (07/08/13), worktrees/merge e failover/recovery transversal (10/11), Unity real (12), evolução seletiva e rollback (15), Forja/Arsenal e isolamento real (16), portabilidade física e UI nativa (17/21), jornada completa Mesa/interface (18/19), Observatório (20), auditoria final e pacote/instalador do SHA aceito (01/22/24). CLOSE-23 depende de host local autorizado. Nenhum destes marcos é declarado integralmente concluído por estes commits. CI intermediário verde não substitui CI final nem prova real.


## Grande Marco 1 — O Alicerce Arcano

Rodada de 10/12/2026: oito commits de código/testes publicados, base `baf303f`, SHA de código `7d08d8c`. Relatório, matriz, critérios restantes e CI por SHA em [V6_ALICERCE_REPORT.md](./V6_ALICERCE_REPORT.md). Cinco workflows intermediários aprovados integralmente na consulta; último workflow de código `48598233546` em execução. CLOSE-01/02/03/05 ainda não integralmente homologados; não declarar conclusão nem avançar formalmente ao Grande Marco 2. Cotas excluídas, main/release/instalação/Fragmentos/dados reais preservados.

Adendo: CI Ubuntu de `6420637` encontrou três regressões de fixture de identidade/escopo (P09, P11, O09). Fixtures corrigidas preservando negativas de segurança e teste de integração real. Novo CI necessário; não declarar verde.


## Replanejamento Antigravity First — 10/12/2026
Base 5f5992573536cb02c30e091983d8dddc6e08aea8; CI 48598678257 Ubuntu success, Windows em execução na consulta; CI 48597183020 verde em ambos SO e package. Novo plano [N1–N7](V6_ANTIGRAVITY_FIRST_ROADMAP.md), [matrizes de UX](V6_ANTIGRAVITY_FIRST_UX.md) e referência HTML original. Próxima ação N1: reconsultar CI, fechar autoridade humana da UI sem confiar em app-only, negociar capability explicitamente, inventário transversal e testes. Ainda não há nova implementação neste replanejamento. Não classificar nenhum grande marco como aceito por esta revisão documental.


## Encerramento de implementação N1 — 10/12/2026
N1 concluído para avanço de implementação, **homologation_pending** por decisão expressa do criador (testes finais no N7). Relatório [V6_N1_IMPLEMENTATION_CLOSE.md](V6_N1_IMPLEMENTATION_CLOSE.md), inventário [V6_N1_AUTHORITY_INVENTORY.md](V6_N1_AUTHORITY_INVENTORY.md). SHA de código `0bcbb4d9a6a264dcca0e316a22f46744ad5688f8`; baseline `7085aad` CI Windows/Ubuntu/package verde, final CI 48618385396 ainda em execução na última consulta. Schema 42, política 3, broker e fluxo task.authorize, proteção de jobs, inventário e contratos implementados. CLOSE-01/02/03/05 ainda sujeitos a aceite N7, nenhum requisito dispensado. Próxima etapa de implementação N2; nenhum release ou instalação real.


## Encerramento de implementação N2 — 10/12/2026
A Casa do Arquimago implementada no SHA `b812a922f53ec19e30c3c495fb8ce72c59256485`, relatório [V6_N2_IMPLEMENTATION_CLOSE.md](V6_N2_IMPLEMENTATION_CLOSE.md). Estado **implementation_complete / homologation_pending**: avanço permitido conforme a decisão de reservar testes finais ao N7; CLOSE-18, M6.3/M3.4, UI01–14 e R-V6-10 não aceitos por declaração. CI 48624367245 passou as etapas de compilação React/TS e geração/smoke do bundle nos dois sistemas; suíte completa em andamento na consulta. Não há prova real do Antigravity App, fidelidade visual por screenshots ou jornada integral ainda. Corrigida a regressão sintática do registro HTTP de N1 em `acf56fc`. Próxima etapa: N3; nenhum release, merge main, instalação real, alteração de biblioteca ou projeto de usuário.


## N5 — checkpoint N5.1–N5.4 (10/12/2026)

O desdobramento aprovado das cinco subetapas do N5 em N5.1–N5.12 preserva CLOSE-14/15/16. [Relatório de desenvolvimento N5.1–4](V6_N5_1_4_IMPLEMENTATION_CLOSE.md) e [inventário N5.1](V6_N5_1_INTEGRATION_INVENTORY.md). Código publicado até `a7b06e3b48195e81ecdf2b619047fe2e4aa16190`, acrescido deste ajuste de preflight. N5.1–4 têm entrega de implementação e regressões preparadas, homologação pendente. Core receipt e relato são distintos; curadoria e candidatura não são promoção. O serviço de sucessoras preserva bytes da predecessora, arquiva versão/hash, liga decisão e projeta Custom Agents documentados read-only sem escrever no host. Dossiês e Custom Agents nativos estão explicitamente bloqueados no instalador genérico até gate de domínio. Próxima etapa N5.5: avaliação e graduação; N5.6: ativação/rollback; N5.7–8 Fundação; N5.9–10 Arsenal/Forja; N5.11 UI/UX nativa; N5.12 auditoria. Não encerrar CLOSE-14/15/16 ou marcar PASS. CI `48662413376` em execução na consulta; homologação N7. Falha Chromium N4 continua pendente. Nenhum release, merge main ou alteração de dados reais.


## N5.5–N5.8 — checkpoint de implementação (10/12/2026)
Código publicado para avaliação/graduação, instalação/rollback, Fundação nativa e evolução incremental. Ver [relatório N5.5–8](V6_N5_5_8_IMPLEMENTATION_CHECKPOINT.md). Não declarar PASS/aceite: CI final e homologação do host pendentes; duas regressões do primeiro N5.8 corrigidas em `4fe48b3` e aguardam CI. O Chromium legado ainda falha. Nenhuma instalação real, alteração de projeto do usuário ou merge na main. N5.9 ainda não iniciado.


## N5.9–N5.12 — checkpoint de desenvolvimento (10/12/2026)
[Relatório N5 completo](V6_N5_IMPLEMENTATION_CLOSE.md). Arsenal, Forja, workbenches nativos, confirmação local, journals de recuperação e migração 43 publicados. CLOSE-14/15/16: implementação entregue, aceite pendente N7; nenhuma suíte executada nesta rodada por decisão do criador. BL01/BL06 e Chromium anterior permanecem pendentes. Próximo marco: N6; transportar novos recibos/journals no planejamento da biblioteca portátil, preservando a confidencialidade e a identidade de workspace. Não declarar PASS ou release.


## N6.1–N6.4 — desenvolvimento (10/12/2026)
[Relatório de implementação](V6_N6_1_4_IMPLEMENTATION_CHECKPOINT.md) e [inventário de paridade](V6_N6_1_PARITY_INVENTORY.md). Catálogo canônico, busca/Tear e Atlas nativo publicados; homologação integral N7. Próximo N6.5 Crônica/replay. Não declarar PASS nem encerrar CLOSE-17/19/20/21. Nenhum teste, build, release ou alteração de projeto real nesta rodada.


## N6.5–N6.8 — desenvolvimento (10/12/2026)
[Checkpoint de implementação](V6_N6_5_8_IMPLEMENTATION_CHECKPOINT.md). Crônica/replay, Observatório, preferências schema 44 e diagnóstico/recuperação nativos entregues em ordem. 8/16 subetapas N6; homologation_pending. CLOSE-17/19/20/21 e R-V6-10/11/12 aguardam aceite. Próximo N6.9; N6.10 deve incluir as revisões de preferências do schema 44. Sem testes/builds/probes reais ou consulta de CI nesta rodada; não declarar PASS.


## N6.9–N6.12 — desenvolvimento
[Checkpoint de implementação N6.9–12](V6_N6_9_12_IMPLEMENTATION_CHECKPOINT.md). Central local de manutenção, schema 44 e identidade portátil, transferência WinForms offline, recuperação e reconciliação por recibos/hashes integradas em ordem. 12/16 subetapas N6 com entrega de implementação; próxima N6.13. Estado homologation_pending; testes/builds/prova de host N7, sem PASS, release ou alteração real de dados. CLOSE-17/19/20/21 e J17/J19 aguardam aceite.


## N6.13–N6.16 — encerramento de desenvolvimento (11/12/2026)
[Checkpoint N6.13–16](V6_N6_13_16_IMPLEMENTATION_CHECKPOINT.md) e [matriz de jornadas N6.16](V6_N6_16_JOURNEY_AUDIT.md). 16/16 subetapas com entrega de implementação, **homologation_pending**. CLOSE-17/19/20/21, R-V6-01/10/11/12, UI01–14 e J01–19 aguardam prova e correções no N7. Nenhum teste, build, prova real ou release executado nesta rodada. Próxima etapa N7; nenhuma dispensa de requisitos.
