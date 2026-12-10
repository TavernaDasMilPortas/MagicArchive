# V6 CLOSE — checkpoint de integração
Data: 2026-12-10. Branch: `magicarchive-post-pilot-v6`.
Roadmap original preservado: [V6_CLOSE_ROADMAP.md](V6_CLOSE_ROADMAP.md). Base desta rodada: `a9bb35399004f26ecbdbd97db28d6cf8080b9733`. Última alteração de código deste checkpoint: `032c2019c1b77815f23d1f48ea14db5c504d2b23`.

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
| CLOSE-01 | partial_ci_pending | 93e838b e 022dbe2: Chrome CDP com porta dinâmica, alvo exato, readiness e handshake; CI intermediário verde. Confirmar no SHA candidato, investigar eventual intermitência sem relaxar testes. |
| CLOSE-02 | partial | Inventário e reconciliação histórica; integrações usam stores existentes. Ainda falta auditoria de todas as rotas/consumidores e migrações versionadas das tabelas V6 criadas sob demanda. Não bump arbitrário de schema 40. |
| CLOSE-03 | integrated_subset_ci_verified | 4ad1bf2, 5953e9d: política vincula aprovação a principal autenticado, projeto, missão, plano, risco e hash; reload da aprovação persistida. CI 48562553752. Conectar demais operações reais e provar identidade nativa. |
| CLOSE-04 | partial_integrated_ci_verified | 83b1031, 64784fc: roteamento de catálogo real e tarefas com caminhos técnicos; skills/referências separadas de execução; lacunas explícitas. Falta integrar ciclo de temporários, ascensão e instâncias host. |
| CLOSE-05 | partial | Política mais estrita e Conselho local-user. Falta aplicar política central a operações reais, grants/revogação e checkpoints sem criar rotas paralelas inseguras. |
| CLOSE-06 | integrated_subset_ci_verified | 56ad123, 869df0f, 83b1031, 90fd65d, 64784fc, 5e01722, 1286779: Oráculo/DAG/recibos/catálogo na API e MCP, recomendação persistida, painel live; fallback conservador, teto real de reservas, desconhecido distinto de zero, sem despacho. CI intermediário verde; despacho, escolha autorizada de perfil/modelo e checkpoints reais pendentes. |
| CLOSE-07 | integrated_subset_ci_verified | 2f492de–c3e87ac: Conselho rejeita identidade declarada como independência, exige evidência atual do Core, decisões locais, CAS. Testes live passaram no CI intermediário. Auditar caminho help.* legado, revisar registros históricos e integrar prova de instância real. |
| CLOSE-08 | integrated_subset_ci_verified | 2ce1b92–ab1c92d, 20200d5, 5be710a, 1286779: API/MCP/UI de Conselho ligada a missão/plano e recibos. Consultas são consultivas, não aceitação. Falta escalonamento e bloqueio seletivo/retomada automática integrados à execução. |
| CLOSE-09 | prior_module_tests_only | Adapter/dispatch/handshake/swarm existem; ligar ao fluxo real sem confundir mock ou skill com host. |
| CLOSE-10 | prior_module_tests_only | Safe leases/worktrees existem; integrar guardas, conflitos, fencing e recuperação à execução real. |
| CLOSE-11 | partial | Hardening anterior contra sucesso sem handler. Ainda falta executor DAG canônico, intent/receipt, retomada e compensações reais idempotentes. |
| CLOSE-12 | prior_module_tests_only | Portal Unity/coordenação/meta existentes; falta ligar guards a toda operação e prova local Unity. |
| CLOSE-13 | prior_module_tests_only | Guardiões/Câmara/runner existentes; falta revisão independente autenticada e fechamento real sem falso sucesso. |
| CLOSE-14 | integrated_subset_ci_pending | e267425–f701a1f, d630870, 3de6c55: mesma identidade com candidata sucessora versionada, histórico separado de instalação/ativação; CAS de revisão, versão, hash; staging intacto e gate comportamental canônico obrigatório. UI/MCP atualizados; E2E verifica v1 preservada. Falta provar promoção positiva com gate real, rollback/reconciliação canônica e ativação host. |
| CLOSE-15 | partial_read_only | Sinais da melhoria contínua já integrados read-only; falta fluxo de proposta e evolução incremental autorizada. |
| CLOSE-16 | prior_module_tests_only | Forja/Arsenal/promoção existem; integrar reutilização/trial e receipts verificáveis, sem execução sem sandbox. |
| CLOSE-17 | integrated_subset_ci_pending | fa8b624, 032c2019: CLI offline export/preview/import com destino vazio, mapa de raízes completo e hash do preview, não mistura dados nem imprime credenciais novas. Teste negativo/positivo em fixtures. Falta journal durável contra morte abrupta, reconciliação de artefatos, consentimento e prova entre PCs. |
| CLOSE-18 | integrated_subset_ci_pending | 0221287, 1c56a6d: Mesa principal no modo real; consulta estado e gates de missão, links funcionais, Biblioteca opcional; demo/replay preservados. Falta E2E específico, métricas de UX, priorização completa de todas as decisões. |
| CLOSE-19 | partial_integrated | Conselho, Oráculo, Academia versionada e Mesa ligados ao dashboard; falta jornada completa de instalação/fundação/homologação/arquivo e trocar prompts fragmentados com E2E de cliques. |
| CLOSE-20 | integrated_subset_ci_verified | Observatório passivo integrado em rodada anterior, regressões verdes no checkpoint intermediário. Falta confirmar no candidato e prova host quando aplicável; não inferir tokens/quota. |
| CLOSE-21 | partial_integrated | Biblioteca visual opcional e replay; CLI offline funcional projetado. Falta Portal de Transferência visual seguro e paridade native/local. |
| CLOSE-22 | partial_ci_pending | Suíte e package verdes no commit intermediário 1286779; teste completo e auditoria do SHA final ainda pendentes. |
| CLOSE-23 | blocked_local_proof | Antigravity/Unity real e segundo PC indisponíveis ao executor; fixture não equivale a homologação. Não iniciar outra missão do Pixel Art Studio. |
| CLOSE-24 | pending | Empacotamento de CI intermediário não é RC V6 final; auditoria, build do SHA aceito, checksums, documentação, instalação isolada e rollback pendentes. |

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
