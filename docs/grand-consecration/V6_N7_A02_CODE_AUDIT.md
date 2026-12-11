# N7.A.02 — Auditoria da implementação N1–N6

Baseline `52adbfd81b28b3380d29e7a42d5cbe08819da1b5`, comparação a `7085aad`: 293 commits, 182 arquivos. Inventário de 147 fontes/testes alterados; leitura integral programática dos 124 arquivos de implementação (28.117 linhas, 550 imports relativos distintos por arquivo, nenhuma referência de caminho irresolvida, nenhum nome de import ausente entre módulos alterados pelo analisador lexical). Nove lotes `V6_N7_A02_SOURCE_BATCH_0–8.json` guardam SHA de blob, imports/exports e achados. 75/147 patches disponíveis na API; os demais não foram presumidos legíveis por diff. Testes e fontes antigas não alteradas não foram todos revistos semanticamente; essa análise não substitui AST/typecheck, execução ou auditoria de domínio.

## Defeitos e lacunas encaminhados

| ID | Achado e evidência | Dono |
|---|---|---|
| AUD-01 | CI 48708287065, jobs 149724881535/149724881959: LibraryWorkbench.tsx:46 TS18047, handler captura view possivelmente nulo. | Correção habilitadora neste commit, novo CI requerido |
| AUD-02 | CI Windows: gate check-portal-source rejeita literal de domínio academy.eval.trial, não código executável. | Corrigir falso positivo estritamente para literal exato; regressão negativa preserva proibição de sinks |
| AUD-03 | cli-transport.mjs usa busca de token em texto de discovery; mensagem de ausência pode coincidir. native-execution.mjs marca tentativa externa antes dos probes e não revalida modelo escolhido pelo perfil; artefato materializado não é discovery. | N7.A.03 |
| AUD-04 | agent-projections/mages/importer: catálogo/projeção/instância devem manter identidade, estado e escopo. Ausência de prova host não pode promover status. Conselho usa identidade autenticada e deve rejeitar falsa independência. | N7.A.03 |
| AUD-05 | native-execution.mjs limita workers por projeto, não total no Core. Corrida de cancelamento/processo, lease e capacidade de reexecução necessitam verificação. | N7.A.04 |
| AUD-06 | managed-worktrees.mjs:547 recusa check não suportado; unity-bridge.mjs:132 fallback UPM não executa testes Unity; integração de critérios deve falhar fechado, não converter not_executed em passed. | N7.A.04, A.07/B.07 |
| AUD-07 | Fundação: qualidade intelectual, cobertura, aliases, ownership, contratos e comparação de referências precisam de testes específicos além de contagens e materialização. | N7.A.05 |
| AUD-08 | Academia/Forja: sandbox, suites reservadas, ativação e duas missões distintas exigem prova e revisão de domínio. | N7.A.06/A.07 |
| AUD-09 | HTTP local e MCP compartilham nomes, mas igualdade textual não demonstra paridade de payload/autoridade/efeito; catálogo avançado inclui formulários JSON. | N7.A.08–09 |
| AUD-10 | Transferência/Setup: prova de update, journal, rebind, credenciais, revisão e reconciliação em crash real pendente. | N7.A.10 |
| AUD-11 | Métricas honestas, desempenho, limites e ausência de cota precisam de observação real. | N7.A.13 |
| AUD-12 | As 15 lacunas de referência direta na matriz histórica N7.A.01 permanecem para evidência específica, não dispensa. | A.03–14 |

O uso de window.open no transporte é a contingência explícita; o eval no benchmark Chromium é ferramenta de teste CDP, não runtime de aplicação. Não enfraquecer testes nem converter limitações em aprovação. Sem checkout local: rede do container não resolve github.com; edição via conexão GitHub, CI remoto é executor de testes. A auditoria transversal de código segue aprofundada nas respectivas etapas, com critérios normativos preservados. A.02 entrega inventário estrutural e triagem, não aceite semântico completo.

## Revisão complementar — 11/12/2026

Revisados os fluxos de autorização HTTP/MCP, intenção humana, jobs e materialização da Fundação, catálogo/projeção/execução de agentes, Conselho, Expedição e coordenação DAG. Correções `91e4f76`, `6926b69`, `64e5e5d`: integridade de decretos retidos, identidade e evidência de confirmação, paginação, identidade canônica de agente e proibição de fallback sem autoridade gerenciada. `78b58fb`: comparação normativa textual ampliada. `f2ead30`/`a7faf1f`: teste da navegação real da Expedição e interação do Atlas no iframe opaco. CI 48809320206 Ubuntu: 470 aprovados/0 falhas/2 skips; integração Chromium/Core/MCP/Git e dry-run aprovados. Windows ainda pendente na consulta. Essas evidências resolvem os bloqueios Ubuntu observados e ampliam a auditoria, mas não constituem revisão semântica exaustiva dos 124 arquivos nem homologação real. Achados com donos A.06–A.14 permanecem rastreados para as respectivas etapas.

## Consolidação de achados e evidências — 11/12/2026

SHA de código `178f93b1818645dfc49e11458b5dde87ba44e5ca`. Registro verificável: [V6_N7_A01_A05_TEST_EVIDENCE.json](V6_N7_A01_A05_TEST_EVIDENCE.json), com 60 IDs normativos (35 exclusivos deste bloco, 25 compartilhados com A.06/A.07), referências de código/teste preservadas e correspondência literal de 56 testes em 14 arquivos com as linhas de sucesso do runner Ubuntu. Associação de arquivo não implica cobertura integral de cada critério. A.14 mantém a verificação de rastreabilidade requisito → implementação → prova, inclusive os 48 requisitos fora deste recorte.

| Família revisada | Resultado técnico / evidência | Limite de aceite |
|---|---|---|
| AUD-01/02: build/UI e fonte de portal | Typecheck, bundle single-file, verificador de sinks e teste de navegação real Chromium aprovados em Ubuntu; CI anterior também aprovada em Windows. | A.08/09/11/12 retestam UI e integração final. |
| AUD-03/04: agentes e autoridade | Catálogo/projeções rejeitam definição ambígua/inativa/estrangeira; modelo explícito e listagem positiva; revalidação de lease, política, hash, autorização no ponto de invocação. Conselho exige ator/evidência e não infere independência de simulação. Regressões N3/A.03 aprovadas. | Descoberta efetiva e execução CLI/IDE no host: B; integração de aprendizagem: A.06. |
| AUD-05/06: coordenação | Capacidade global do Core, contratos gerenciados sem fallback, ownership/escopo, DAG e worktrees; cancelamento tardio fica incerto; integração preserva HEAD; evidência Unity ausente falha fechada; E2E SQLite/Git e regressões N4/A.04 aprovadas. | Unity real, sandbox de SO e jornadas de host não provados; critérios adicionais P01–12 mantêm A.06/07/B. |
| AUD-07: Fundação | Jobs protegidos por autorização da sessão; qualidade/coverage semântico-determinística, referências seguras, proposta/preview CAS; skill e decreto retidos ligados a hash dos bytes; rota nativa e legada compartilham verificador. Testes de cobertura, regeneração e hardening aprovados. | Avaliação intelectual no projeto real e descoberta das entidades: B; promoção e evolução posteriores A.06. |
| AUD-08: Academia/Forja | Revisão de interfaces de autoridade, staging e recibos; regressões existentes indexadas. | A.06/A.07: não dispensar prova de avaliação, sandbox, promoção e reutilização. |
| AUD-09: paridade | Inventário de consumidores HTTP/MCP, negativa de caminhos indevidos, E2E nativo em Ubuntu. | A.08/09: paridade de todas as jornadas, não inferida por igualdade de nomes. |
| AUD-10: manutenção | Inventário de setup/transferência, identidade e recuperação; provas sintéticas anteriores preservadas. | A.10: upgrades, transferência, rollback, recuperação e privacidade; testes em dois PCs na fase B. |
| AUD-11: métricas | Não promover quota/observação reportada a telemetria verificada. | A.13: desempenho, limites e cobertura. |
| AUD-12: referências | Matriz de IDs/textos canônicos, 60 requisitos no ledger atual. | A.14: reconciliar todos os critérios e evidências sem aceitar por referência. |

Os achados confirmados deste bloco foram corrigidos, com regressões aprovadas no Ubuntu no SHA acima. Não há neste relatório novo defeito reproduzido de A.01–05 sem correção; isso não é prova de ausência de defeitos. A entrega de auditoria é análise estrutural dos 124 arquivos inventariados e revisão semântica dirigida aos fluxos críticos descritos, não certificação linha a linha de todo o código. Não confundir consolidação desta auditoria com aceitação normativa de N7 inteiro. CI final ainda pendente: Windows in_progress; pacote aguarda testes. A.06 não iniciado.

## Gate de avanço confirmado — 11/12/2026

SHA de código `178f93b1818645dfc49e11458b5dde87ba44e5ca`, [CI 48811801464](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48811801464): Windows 473 PASS/0 FAIL/1 SKIP (estudo de caso real Fragmentos), Ubuntu 472 PASS/0 FAIL/2 SKIP (mesmo estudo e Setup Windows), package success, release skipped. Documentação subsequente não altera código. A.01–05 liberados para avanço de implementação: inventário e revisão crítica consolidados, defeitos reproduzidos corrigidos e regressões verificadas nos dois SO. Não implica certificação semântica linha a linha nem aceite de requisitos compartilhados com A.06–14; todos os gates restantes, rastreabilidade A.14 e provas de host B permanecem obrigatórios. Próxima etapa A.06, em ordem. Sem release ou instalação real.
