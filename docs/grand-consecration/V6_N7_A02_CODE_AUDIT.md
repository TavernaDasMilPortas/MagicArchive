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
