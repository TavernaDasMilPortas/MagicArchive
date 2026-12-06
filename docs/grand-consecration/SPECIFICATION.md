## Anexo N — Especificação Mestre normativa integral

O texto abaixo é preservado byte a byte. Comandos nele contidos são instruções futuras e não autorização nesta sessão.

# MagicArchive — Especificação Mestre da Grande Consagração

**Documento de passagem de contexto, visão de produto e requisitos para planejamento técnico**  
**Data:** 5 de dezembro de 2026 | **Revisão:** 1.0 | **Idioma:** português do Brasil  
**Base:** MagicArchive v0.8.2, branch `main`, commit `4446df18c833afd8dbe9251663dbe8982e3f8dca` (verificado no diálogo anterior).  
**Meta proposta:** v1.0.0 — Grande Consagração, antes do desenvolvimento oficial do TCC Fragmentos.  
**Estado:** requisitos e decisões consolidados; não é uma declaração de implementação ou validação.  
**Repositório:** https://github.com/TavernaDasMilPortas/MagicArchive (privado).  
**Piloto de referência:** https://github.com/TavernaDasMilPortas/fragmentos-tcc (não confundir com o repositório `fragmentos`).

> Instrução de uso: entregar este arquivo integralmente ao modelo planejador, com acesso ao repositório. As 17 decisões aprovadas são requisitos do produto. Nomes internos, versões intermediárias, modelos de dados sugeridos e detalhes operacionais são propostas a confirmar por inspeção técnica. O planejador deve transformar este documento em um plano implementável, não apenas repetir a visão. Não reduzir o escopo para um MVP sem autorização.

## Sumário

1. Visão, motivação e escopo pré-TCC
2. As 17 decisões aprovadas (fonte de verdade)
3. Estado atual e inventário de reaproveitamento
4. Arquitetura-alvo e limites do sistema
5. Missões e MagicArchive Companion
6. Fundação, Oráculo, Tear Arcano e conhecimento
7. Aprendizado contínuo, curadoria, Academia e evolução
8. Grande Biblioteca, Códice e Scriptorium
9. Portal Unity, Forja e orquestração dinâmica
10. Observatório: modelos, cota e avaliação
11. Santuário: segurança, permissões e recuperação
12. Biblioteca Arcana: centro de comando e experiência visual
13. Dados, interfaces e migração
14. Roadmap detalhado por fases e critérios de aceite
15. Prova de Consagração e métricas de sucesso
16. Estratégia de entrega, continuidade e riscos
17. Comando único para o modelo planejador
18. Comando único para o executor

---

# 1. Visão, motivação e escopo pré-TCC

MagicArchive é uma camada local de organização, memória, especialização, coordenação e qualidade para desenvolvimento assistido por IA. Sua representação é uma biblioteca de magos em pixel art, mas seus estados, atividades e métricas devem derivar de trabalho efetivamente observado, não de simulação de produtividade. O Antigravity é o executor de IA; a Biblioteca Arcana é o centro de comando; o Core é a infraestrutura persistente; cada repositório possui sua Fundação e seus conhecimentos específicos.

O usuário possui Antigravity Pro de estudante e deseja aproveitar o que já possui. Não adicionar outro executor de IA, API externa de inferência, modelos próprios, banco vetorial remoto ou assinatura obrigatória. Ferramentas determinísticas locais (Git, Node, Unity CLI, Roslyn, verificadores, SQLite) são permitidas. Pesquisa web/documentação pelo host é distinta de contratar inferência externa. O próprio desenvolvimento do MagicArchive pode ser realizado por ChatGPT ou Antigravity, mas o produto entregue não deve depender do ChatGPT para funcionar.

O problema principal é preservar e aproveitar o conhecimento desde o primeiro dia do desenvolvimento do Fragmentos (TCC Unity, jogo 2D com sistemas de jogador, habilidades, combate, inventário, mundo e outros). O produto deve melhorar a qualidade do código, reduzir reincidência de erros e retrabalho, encaminhar as tarefas aos especialistas pertinentes e administrar o contexto sem desperdiçar cota. Benefícios de desempenho e economia devem ser medidos, não prometidos sem dados.

O Arquimago coordena e evolui a organização. Os Artífices constroem sistemas; Guardiões identificam e previnem falhas; skills fornecem procedimentos; grimórios/dossiês descrevem sistemas e conhecimento; decretos estabelecem regras; contratos estabelecem invariantes verificáveis. Não criar magos novos simplesmente para representar funcionalidades ou aumentar a população da interface. A lógica de cada área pode ser determinística.

## 1.1. Meta decidida

O usuário escolheu a opção C, **Ecossistema completo**, para o Marco Zero do TCC. Todos os mecanismos dos níveis I e II precisam estar funcionalmente implementados, integrados e validados antes de começar oficialmente o desenvolvimento do Fragmentos. A quantidade de aprendizado real obviamente crescerá durante o TCC. Não exigir anos de amostras para lançar o produto; exigir que o mecanismo de coleta, avaliação, evolução e recuperação funcione de verdade.

**Nível I — indispensável:** instalador, atualizador, recuperação; Grande Fundação autossuficiente; Companion e `/mission`; contexto e impacto; missões persistentes e ramificáveis; aprendizado contínuo e histórico; orquestração dinâmica; contratos; integração essencial Unity CLI; modelos, resultados e cota observável; consultas; Santuário.

**Nível II — também completo antes do TCC (decisão 17):** guilda persistente; Academia com avaliações adaptativas e comparação de versões; Forja autoevolutiva; Scriptorium; Códice; curadoria e evolução orgânica; Câmara de Experimentação; Observatório; Portal Unity extensível. Incluir mecanismos avançados de avaliação, experimentação, compartilhamento e evolução dentro da capacidade efetiva do host.

**Nível III — não bloqueia o TCC:** otimização de skills em escala muito grande, pesquisas extensas sobre o próprio produto, recomendações estatísticas maduras (dependentes de amostra real), suporte aprofundado a outras engines, conversação independente completa pela Biblioteca, expansões estéticas e modo companhia sofisticado. A arquitetura deve permitir esses recursos, sem apresentar placeholders como funcionalidades concluídas.

# 2. As 17 decisões aprovadas

Esta seção prevalece sobre sugestões anteriores contraditórias. As citações curtas abaixo reproduzem a intenção declarada pelo usuário; os detalhes explicam sua concretização.

| ID | Decisão | Resolução normativa |
|---|---|---|
| D01 | C — Modelo híbrido | Observação passiva contínua; `/mission` inicia um marco significativo, normalmente (mas não exclusivamente) um por chat; prompts subsequentes continuam, ampliam ou ramificam a missão. Não transformar todo prompt em missão nem obrigar um ritual para perguntas triviais. |
| D02 | C — Autonomia proporcional ao risco | Arquimago organiza, executa e replaneja tarefas técnicas dentro do escopo; decisões criativas centrais, alterações de alto risco e ampliação de escopo relevante exigem consulta/autorização. |
| D03 | C, próximo de B — Gestão adaptativa de modelos | Priorizar recomendações e controle humano. Modelo principal escolhido pelo usuário; seleção automática delegada apenas se suportada pelo host e autorizada. Considerar reservas e orçamento; nunca fingir controle direto da cota. |
| D04 | C, com pé em D — Aprendizado contínuo com promoção controlada | Capturar experiências durante a missão, consolidar na saída e evoluir autonomamente quando seguro. Para decisões que dependem do usuário, oferecer card de alternativas, recomendação e campo de observações como neste grill-me. Promoção verificável e rollback. |
| D05 | D — Ecossistema orgânico | Magos podem surgir, evoluir, fundir-se, dividir-se e aposentar-se autonomamente dentro da política; preservar genealogia, versões, evidências e histórico. Não inflar a guilda. |
| D06 | D — Guilda persistente | Magos universais acompanham múltiplos projetos e ganham competências, com adaptações locais, identidades globais e isolamento de dados. Generalizar apenas conhecimento reutilizável e validado. |
| D07 | C — Formação adaptativa | Missões reais são evidência principal; provas direcionadas para competências, erros e mudanças importantes; orçamento experimental limitado; possibilidade de treinamento manual na Academia. |
| D08 | D — Arsenal autoevolutivo | Magos propõem, criam, testam, atualizam, utilizam e aposentam ferramentas sob política do Core; jamais elevam suas próprias permissões. |
| D09 | D — Orquestração dinâmica | Arquimago pode reorganizar especialistas, redistribuir tarefas, parar abordagens improdutivas e experimentar alternativas isoladas; paralelismo só quando de fato suportado e vantajoso. |
| D10 | C — Perfil adaptativo | Códice aprende com instruções, correções e decisões relevantes para desenvolvimento; separa inferências de preferências explícitas, regras e decisões locais. Editável e desativável. |
| D11 | D — Desenvolvimento orientado por contratos | Definir aceite antes da implementação; verificações proporcionais ao risco, regressões, revisão e evidências; separar implementação de validação prática e criativa. |
| D12 | D — Integração profunda e extensível com Unity | Usuário ressalta: aproveitar o Unity CLI para facilitar. Priorizar capacidades existentes do CLI, complementar com UPM/Editor e Forja; inspeção, testes e operações autorizadas. |
| D13 | D — Sistema imunológico proativo | Checkpoints, detecção de regressão, quarentena, restauração e investigação automáticas dentro de escopos autorizados; não descartar trabalho humano. |
| D14 | C, preparando D — Centro de comando integrado | Biblioteca administra projetos, missões, perguntas, entidades e ferramentas; prepara e encaminha solicitações ao Antigravity. Preparar evolução para conversação imersiva se host permitir; sem novo executor. |
| D15 | D modificada — Grande Fundação evolutiva | Deve ser autossuficiente usando apenas o repositório, sem entrevista, GDD ou documentos finais obrigatórios. Usuário não enviará esses materiais na Fundação do Fragmentos. Entrevistas e documentos podem ser adicionados posteriormente; `/foundation-grill` é opcional. Regeneração preserva aprendizados existentes. |
| D16 | D — Guilda de pesquisa | Scriptorium com pesquisa proativa, fila, fontes, experimentação e orçamento controlado; propõe melhorias do próprio MagicArchive sem alterar autonomamente o núcleo de segurança. |
| D17 | C — Ecossistema completo | Implementar integralmente os níveis I e II e validar antes do TCC; não reduzir a meta para a opção B (versões mínimas dos subsistemas). Nível III pode ser posterior. |

## 2.1. Resolução de tensões entre as decisões

Autonomia orgânica não equivale a permissões ilimitadas. O Core aplica políticas, aprovações, verificações, escopo, orçamento, histórico e recuperação. Evolução de baixo risco pode ser promovida automaticamente quando os critérios objetivos forem cumpridos; risco elevado, mudança de segurança, compartilhamento sensível, conflito de interesse, alteração criativa central ou ampliação de permissões exigem autorização. O agente não pode autoaprovar uma ferramenta, reescrever sua prova para fazê-la passar ou declarar um resultado inexistente. A autoridade de uma preferência inferida é menor que a de uma regra explícita. A arquitetura deve promover aprendizado com pouca burocracia, não exigir aprovação para todo fato observado.

A meta completa não implica depender de APIs não existentes. Capacidade nativa indisponível deve ser explicitada e substituída por fluxo suportado quando possível. Qualquer lacuna que afete requisito obrigatório precisa de decisão explícita do usuário antes da Consagração. Não simular telemetria real ou prometer equivalência onde não existe.

# 3. Estado atual e inventário de reaproveitamento

Base confirmada no diálogo anterior: main na v0.8.2, commit `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Integração por fast-forward de 11 commits a partir da v0.7.2. Último CI verificado da branch integrada: https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47574311736 — Windows e Ubuntu: 97 aprovados, 0 falhas, 1 skip (piloto Fragmentos opcional). Não equivale a validação na instalação real do usuário. Reconfirmar tudo no repositório atual antes de planejar.

| Área | Base conhecida a preservar | Lacuna a investigar |
|---|---|---|
| Serviço / Core | Node.js, SQLite nativo (Node >=22.13, CI em 22.18), serviço local, MCP, fila e eventos | Migrações, versionamento transversal, identificação de runs/missões e isolamento |
| Fundação | Motor de evidências e adaptadores C#/Unity, JS/TS e genérico; mapa, dossiês, skills, 15 gates, candidatos a contrato | Análise mais profunda, evidências incompletas, contratos ativos, Roslyn e dependências semânticas |
| Regeneração | Planos imutáveis, hashes e revisão; inventário, reconciliação, arquivo histórico de versões | Continuidade semântica, cobertura de todos os artefatos relevantes, recuperação e staleness |
| Companion | `plugins/antigravity/plugin.json`, `hooks.json`, `scripts/observe.mjs`, skill `magicarchive-mission` | Comando `/mission`, correlação, captura de modelo, integração nativa verificada |
| Orquestração | `start_run`, `register_plan`, `suggest_specialist`, `reserve_task`, `record_delegation`; leases cooperativos (2 trabalhadores, 1 camada, até 2 rodadas) | Missão persistente, worktrees e adaptatividade; não confundir lease com sandbox |
| Conselho | `open_question`, `list_answers`, `acknowledge_answer`, pareceres e resoluções | Cards ricos, risco, políticas e reaproveitamento de decisões |
| Academia | `propose_candidate`, `prepare_candidate`, `record_candidate_trial`, `record_review`, instalação e rollback transacionais | Avaliações versionadas, promoções automáticas por política, graduação e genealogia |
| Guardiões Unity | UPM, schema de contratos v2, verificação por `IsAssignableFrom`, coleções e cobertura | Contratos ativos, testes reais, semântica, cobertura de cenas/prefabs e CLI |
| Conhecimento | `get_catalog`, `get_system_context`, `buscar_conhecimento`, `ler_conhecimento`, `search_incidents`, revisões de dossiês | Seleção de contexto, histórico por versão, conhecimento global e pessoal |
| Métricas | `record_outcome` opt-in; tokens apenas se fornecidos pelo host | Atribuição de modelo/invocação, qualidade de dados, cota e avaliação |
| Interface | React/TS/Canvas, Biblioteca Arcana, mapas, Academia, Fundação, Forja visual, Edições | Centro de comando e ambientes funcionais, sem telemetria fictícia |
| Distribuição | `Install-MagicArchive.cmd`, `Update-MagicArchive.cmd`, scripts de instalação, release ZIP, GitHub CLI, atualização/rollback | Primeira release real, autenticação, atualização do plugin, crash recovery e teste browser real |

Arquivos e documentos úteis para começar a auditoria (confirmar existência/versão, não assumir que a lista é completa):
- `README.md`, `CHANGELOG.md`, `package.json`, `.github/workflows/ci.yml`, `docs/manual.md`, `docs/compatibility.md`, `docs/architecture.md`, `docs/foundation-ritual.md`, `docs/agent-evolution.md`, `docs/magicarchive-v0.8.0-semantic-foundation-report.md`.
- `apps/local-service/server.mjs`, `packages/mcp-server/index.mjs`, `packages/project-kit/foundation/`, `packages/pixel-assets/forge/`, `apps/dashboard/src/`.
- `packages/project-kit/foundation/learning-continuity.mjs`, `regeneration.mjs`, `quality-gates.mjs`, `evidence-engine.mjs`, adaptadores C#/Unity, `contract-schema.mjs` (localização precisa a verificar).
- `scripts/auto-update.mjs`, `scripts/update.mjs`, `scripts/quick-install.ps1`, `scripts/quick-update.ps1`, `scripts/install.ps1`, `scripts/compare-evals.mjs`, `scripts/diagnose.mjs`, `scripts/backup.mjs`, `scripts/restore.mjs`.

Em 0.8.2, o observador do plugin registra SessionStart, PreToolUse, PostToolUse e Stop, com IDs de conversa, ferramenta e step; atribuição de run e agente ainda pode ficar `unattributed`. Não captura modelName atualmente. O protocolo de missão existente prevê contexto mínimo, plano, reservas, verificação e aprendizado. A instalação nativa ainda exige validação real. O atualizador portátil Windows usa GitHub CLI autenticado, releases, SHA-256, worker independente, backup e restauração; não atualizar checkout Git via ZIP. Não houve publicação de uma release oficial nesta integração anterior.

## 3.1. Lições do primeiro caso de Fundação (Fragmentos)

A auditoria anterior de uma instalação antiga identificou especialistas excessivamente genéricos, mapa com poucas relações, competências que apenas repetiam o ID da entidade, critérios de aceite vagos e risco de referências incompatíveis. Exemplo: `PlayerCore.Awake` acessava `fragmentos[0]`; `PLayer` herdava de `PlayerCore`, e as regras precisavam reconhecer a herança e a coleção vazia. Isso exemplifica por que um verificador textual, uma classe exata ou um resultado de ausência de referências não bastam. Não presumir que o código continue idêntico nem que as falhas antigas permaneçam na versão atual; reconfirmar e transformar exemplos em testes isolados. A melhoria deve valer para qualquer instalação e não apenas corrigir manualmente o Fragmentos.

A evolução semântica relatada em v0.8.0 melhorou a identificação de sistemas, evidências e relações, mas a execução real do piloto não foi reproduzida integralmente nesta conversa. O foco atual é consolidar mecanismos gerais robustos e completos.

# 4. Arquitetura-alvo e limites do sistema

```text
Desenvolvedor (objetivos, preferências, aprovações)
    ├── Antigravity (único motor de inferência e execução IA)
    │   └── MagicArchive Companion (plugin global, skills, hooks, MCP)
    └── Biblioteca Arcana (centro de comando local)
                 │
           MagicArchive Core (política, persistência, eventos, MCP)
                 ├── Arquimago / coordenação de missões
                 ├── Oráculo / análise de impacto
                 ├── Tear Arcano / engenharia de contexto
                 ├── Conselho / decisões e estratégias
                 ├── Fundação / descoberta e geração de entidades
                 ├── Academia + Alquimia / avaliação e evolução
                 ├── Forja / ferramentas e verificadores
                 ├── Observatório / modelos e métricas
                 ├── Scriptorium / pesquisa
                 ├── Códice do Criador / preferências
                 ├── Grande Biblioteca / identidades e conhecimento global
                 ├── Santuário / políticas, recuperação, auditoria
                 └── Portal Arcano / Unity CLI, UPM, Roslyn, Git, testes
                         └── projetos isolados e worktrees
```

Separar plugin global, kit específico do projeto, armazenamento local e dashboard. O Core concentra autorização e validação; o agente propõe ações, não escreve diretamente no banco nem fabrica eventos de aprovação. Hooks devem ser baratos, tolerar falhas e registrar apenas dados permitidos. Processamento determinístico não consome inferência. Não confundir entidades do catálogo (definições) com processos efetivamente executados (runs), nem representar um módulo determinístico como um agente ativo.

Estados observáveis das entidades: proposta, criada/materializada, descoberta pelo host, invocada/utilizada, avaliada, validada (adaptar ao esquema existente); registrar versão/hash, cobertura e fonte. Arquivo criado não significa skill reconhecida; uso declarado pelo agente não significa observação independente; teste estático não significa compilação ou execução Unity.

# 5. Missões e MagicArchive Companion

## 5.1. Comandos e fluxo de entrada

- `/mission <objetivo>`: inicia uma unidade de desenvolvimento significativa. Primeiro identifica projeto, escopo e baseline Git; depois recupera contexto pertinente, analisa impactos, estabelece contratos, risco e estratégia. Perguntas simples podem seguir fora de missão.
- `/mission-resume`: retoma ID existente em outro chat; recupera checkpoint, tarefas, escopo, decisões, baseline e alterações pendentes. Não duplicar missão nem assumir mesma conversa quando ID não for observável.
- `/mission-branch`: cria submissão vinculada, não necessariamente branch Git; escopo/parent ID próprios. Diferenciar ramificação lógica da worktree de execução.
- `/mission-review`, `/mission-close`: revisão, aceite técnico, evidências e fechamento. Registrar aprendizado mesmo se playtest ou aprovação criativa ainda estiver pendente.
- `/oracle`, `/guild`, `/grimoire`, `/academy`, `/forge`, `/foundation`, `/foundation-grill`, `/ledger`, `/research`: comandos complementares. `/foundation-grill` opcional; não exigir GDD ou entrevista. Aproveitar comandos nativos do host quando pertinentes, sem substituí-los ou depender de nomes não confirmados.
- Nomes de comandos dependem de capacidade, conflito e versão do Antigravity. Testar skill invocável, workflow ou mecanismo nativo oficial. Fallback com namespace `/magicarchive-mission`, comando reconhecido ou prompt explicitamente preparado. Não declarar `/mission` nativo funcional sem evidência do host.

Instalação do Companion uma vez por host, Fundação por projeto. Detectar compatibilidade, descobrir plugin/MCP/skills, expor diagnóstico e fluxo seguro de atualização de versões. Não exigir reinstalação destrutiva da biblioteca. Observar hooks de sessão, invocação de modelo e ferramentas conforme capacidade real do host. Correlacionar apenas IDs confiáveis; não inventar autoria ou token.

## 5.2. Modelo de missão

Hierarquia: projeto → missão → submissão → tarefa → run/interação → evidência/aprendizado. Missão tem identidade independente do chat; uma conversa pode ter uma missão principal e outras explicitamente ligadas. Prompts posteriores continuam a missão se compatíveis; ampliação relevante exige revisão de escopo; trabalho independente torna-se outra missão. Ambiguidade deve ser resolvida por pergunta curta ou escolha explícita, não por correlação arbitrária.

Contrato mínimo: objetivo, escopo incluído/excluído, riscos, baseline commit e worktree, critérios de aceite versionados, sistemas impactados, tarefas e dependências, especialistas com versões, contexto utilizado, limites de orçamento, permissões, decisões, eventos, resultados, evidências, erros, alterações, aprendizados. Plano ponderado tem dependências acíclicas e pesos que somam 1; distinguir porcentagem de marcos relatados de porcentagem validada. Atualização do plano exige versionamento e justificativa, não remoção silenciosa de testes falhos.

Estados: preparação, planejada, em execução, bloqueada, revisão, implementada, aguardando criador, validada, suspensa, arquivada; estabelecer transições permitidas, idempotência, retomada após crash e conflitos de sessão. Status implementada não equivale a validada. Aceite técnico pode ser concluído enquanto playtest criativo permanece pendente.

## 5.3. Consulta ao Conselho

Quando uma decisão precisa do usuário, apresentar card na interface: pergunta, contexto, alternativas reais (com diferenças), impactos, custo/risco, recomendação, observações livres, opção de adiar/rejeitar quando aplicável. Persistir questionId, missionId, taskId, planVersion, blocking, opções, resposta, observações, autor, instante, validade, escopo e confirmação de recebimento. Invalidar decisões que ficaram desatualizadas por mudança de plano/escopo. Não bloquear trabalho independente; retomada somente com resposta válida. Aprender preferências sem transformar toda autorização pontual em autorização universal. Se host não aceita UI nativa, usar painel da Biblioteca e fluxo MCP/cópia de prompt verificável.

# 6. Fundação, Oráculo, Tear Arcano e conhecimento

## 6.1. Grande Fundação evolutiva

Fluxo: explorar repositório e tecnologias → arqueologia Git relevante e limitada → cartografia de sistemas, símbolos, relações e contratos → identificar lacunas → selecionar guilda global/local → gerar entidades contextualizadas → identificar ferramentas e verificadores → estabelecer baseline → revisar e consagrar. Aprofundar progressivamente à medida que o projeto muda. Entrevista/GDD opcionais, anexáveis depois. Distinguir código real, inferências, decisões do usuário, arquitetura planejada e desconhecido. Para projetos menores, permitir perfis rápido/completo/grande/contínuo com orçamento configurável, mantendo autossuficiência.

Entidades devem conter responsabilidades, limites, gatilhos, exclusões, competências específicas, exemplos reais com referências, contratos, dependências, erros recorrentes, procedimentos, verificações, critérios de aceite e links a dossiês. Evitar boilerplate genérico, excesso de especialistas, dependências inexistentes e duplicação do dossiê na skill. Criar skill em vez de agente quando suficiente. Mapear evidências por caminho/símbolo/commit e explicitar cobertura incompleta. Suportar relações semânticas verificadas e hipóteses separadas.

Regeneração: nunca reconstruir do zero ignorando o histórico. Inventariar agentes, skills, regras, dossiês, incidentes, ferramentas, contratos, avaliações, decisões, preferências, pesquisas e demais artefatos relevantes; preservar personalizados e dados fora do escopo. Reconciliar fato atual com aprendizado antigo. Manter identidade, versões, genealogia, métricas e decisões, marcar conflitos e staleness, preservar versão anterior e recuperar conteúdos. Revisar alterações com diff, hashes, plano imutável e justificativas de integrar/substituir/preservar; não usar revisão superficial como prova de entendimento. Gate de cobertura para lacunas e exclusões, sem descartar dados silenciosamente.

## 6.2. Oráculo — análise de impacto

Identificar sistemas, símbolos, assets, dependências diretas e indiretas, contratos, especialistas e verificações potencialmente afetados. Sinalizar alterações de alto risco (serialização, multiplayer, arquitetura, savegame, assets compartilhados) e dependências incertas. Diferenciar evidência confirmada de inferência. Considerar também mudanças manuais e mudanças Git fora de missão; invalidar contexto quando o baseline mudar. Exibir análise sem editar via `/oracle`.

## 6.3. Tear Arcano — engenharia de contexto

Selecionar contexto por relevância, vigência, dependência, escopo, risco e orçamento; combinar fatos, contratos ativos, skills, incidentes, símbolos, decisões, preferências, ferramentas e conhecimento global aprovado. Fornecer pacote mínimo suficiente com manifesto de fontes, hash/versão, motivo da seleção, lacunas e links recuperáveis sob demanda. Incluir contratos obrigatórios mesmo sob pressão de contexto; se exceder orçamento, pedir expansão ou reorganizar em vez de removê-los. Evitar carregar toda a biblioteca. Usar índice determinístico/local existente antes de adicionar tecnologia; não exigir embeddings remotos. Medir bytes/itens recuperados como métricas de contexto, separadas de tokens reais do host.

# 7. Aprendizado contínuo, curadoria, Academia e evolução

## 7.1. Ciclo de aprendizado

Experiência observada → hipótese de aprendizado → candidata com evidência, escopo e limites → avaliação → promoção controlada → monitoramento de regressões → recuperação se necessário. Capturar durante checkpoints, encerramento, falhas ou suspensão; não depender apenas do fim da conversa. Registrar erros reais, tentativas relevantes, causa, correção, teste de reprodução, evidência e limites, sem armazenar cadeia de pensamento nem transcript completo. Reflexão/autodeclaração não é evidência independente.

Destinos: fato arquitetônico → grimório; procedimento → skill; falha comprovada → incidente; regra → decreto; invariante verificável → contrato; falha automatizável → Guardião/Forja; lacuna de especialização → mago (se justificado); decisão → registro arquitetônico/Códice. Propor mudanças pequenas, comparar com baseline, preservar histórico. A promoção de baixo risco pode ser automática pela política do Core, após validação; consultar usuário em casos relevantes.

## 7.2. Curadoria orgânica

Estados do conhecimento: vigente, experimental, desatualizado, redundante, contraditório, obsoleto/arquivado. Busca normal privilegia conhecimento vigente; versões históricas podem ser recuperadas quando úteis. Aposentadoria não apaga evidências; conflitos importantes seguem ao Conselho. Detectar sobreposição de competências, dividir mago sobrecarregado, fundir redundantes, criar especialista apenas para necessidade real e aposentar entidades obsoletas. Preservar identidade global/local, árvore genealógica com predecessores/sucessores, snapshots, relações, competências e avaliações por versão. Não somar artificialmente métricas de antecessores nem promover apenas por quantidade de missões.

## 7.3. Arena de Provação e Alquimia

Formação adaptativa: experiência real principal, provas direcionadas para novas competências, erros recorrentes e alterações importantes; treinamento manual disponível na Academia. Graus sugeridos: Aprendiz, Adepto, Mestre, Grão-Mestre, baseados em evidências, diversidade de contextos e competência validada, nunca apenas contagem de missões. Autonomia técnica cresce conforme política, nunca supera risco/escopo.

Avaliações: casos reproduzíveis de regressão, provas sintéticas, tarefas reais, casos negativos e reservados, comparação baseline/candidata e com/sem skill. Controlar modelo/versão observada, ambiente, commit, permissões, tarefas, critérios e testes; repetir quando viável; separar sucesso da skill, do mago, do modelo e da estratégia. Registrar amostra, falhas, não executado, resultados inconclusivos, custo disponível. Não permitir promoção com regressão crítica, cobertura insuficiente ou prova modificada indevidamente. Guardar versões e permitir rollback. Avaliações independentes (verificador determinístico, humano ou revisão explicitamente marcada; não presumir independência de duas chamadas do mesmo modelo).

Alquimia: gerar alternativas de instrução (mais contexto, melhores testes, concisão etc.), comparar com baseline sob condições equivalentes e selecionar melhor candidata validada; limitar iterações e custo. Adaptar princípios de avaliação/reflexão de agentes (e.g. Reflexion, Voyager, DSPy/GEPA) ao runtime Antigravity sem instalar outros executores ou presumir ganhos. Aproveitar `docs/agent-evolution.md` e `scripts/compare-evals.mjs` existentes. Casos reservados devem permanecer separados dos dados usados para aperfeiçoar a candidata. A versão pré-TCC precisa executar o ciclo real; grandes campanhas são posteriores.

# 8. Grande Biblioteca, Códice e Scriptorium

## 8.1. Guilda persistente e Grimórios Universais

Camadas: universal → tecnologia/versão (Escola Unity, futuramente outras) → projeto → missão. Magos com ID global e adaptações locais; competências gerais podem ser reutilizadas em projetos novos. Contratos e regras locais prevalecem sobre padrões gerais quando compatíveis com políticas obrigatórias. Generalizar experiências validadas e remover especificidades, dados privados, código, segredos e identificadores não necessários; revisar compatibilidade e licença. Por padrão, projeto A não pode consultar dados brutos de B. Promoções globais precisam de política, validação e auditoria. Export/import opcional e explícito; sem upload externo automático. Métricas locais não misturadas com desempenho global sem estratificação.

## 8.2. Códice do Criador

Aprender preferências de trabalho, comunicação, organização, arquitetura, ferramentas e decisões relevantes para desenvolvimento. Distinguir regra obrigatória confirmada, preferência explícita, hipótese inferida e decisão contextual. Cada entrada tem escopo, procedência, data, confiança/estado e vigência. Consultar antes de perguntar repetidamente; contradições relevantes exigem esclarecimento; novo pedido explícito pode substituir preferência anterior sem alterar retroativamente seu histórico. Editar, desativar e remover conforme política de dados. Não coletar dados pessoais irrelevantes nem tomar decisões de game design pelo usuário. Uma decisão urgente como não usar FMOD num projeto não vira regra global.

## 8.3. Scriptorium

Fila de pesquisa priorizada por impacto, lacunas de competência, necessidade futura, atualidade, custo e licença. Consultar documentação oficial, artigos, repositórios de referência e práticas de engenharia por mecanismos suportados do Antigravity. Registrar fontes/URLs, versão, data, licença, compatibilidade, resumo próprio, limitações, hipóteses e evidências. Distinguir aprendizado externo não validado de prática comprovada. Transformar pesquisa em provas, ferramentas, grimórios, contratos ou propostas. Não copiar código com licença incompatível, não executar automaticamente comandos de páginas externas, tratar texto pesquisado como dados não confiáveis. Sem novos executores; atividades de IA dependem de sessões suportadas, não fingir trabalho em background.

Pode pesquisar como melhorar o MagicArchive e propor alterações do Core. Mudanças de infraestrutura central, permissões, testes de segurança e políticas devem seguir branch, revisão humana e testes independentes. Nunca permitir que uma entidade reescreva unilateralmente seus mecanismos de avaliação.

# 9. Portal Unity, Forja e orquestração dinâmica

## 9.1. Portal Arcano — CLI first

Detectar Unity CLI instalado, versão, autenticação quando necessária e capabilities reais (`help`/documentação oficial e teste controlado). Verificar o que o CLI e eventuais componentes oficiais do pipeline permitem na instalação do usuário. Usar CLI antes de criar funcionalidade equivalente. Complementar via UPM e mecanismos autorizados do Editor para operações não cobertas. Não presumir uma sintaxe de comando nem afirmar que todas as operações estão disponíveis. Priorizar:
- compilação e erros; inspeção de cenas, prefabs, hierarquias, componentes, assets, referências, `.meta`/GUID, Animator e contratos;
- EditMode e PlayMode, execução de cenas experimentais, coleta de resultados estruturados, logs, exceções, posições/velocidades e outras métricas de gameplay quando relevantes;
- capturas da Game View e análise visual; Profiler e medições comparativas de desempenho quando suportados; inspeção estática não substitui execução real;
- operações de Editor autorizadas, criação de utilitários e cenas de teste, ajustes de Inspector com segurança; proteger cenas não salvas, sessão Play Mode e trabalho humano;
- adaptador C# via Roslyn (semântica, resolução de símbolos, herança, dependências e contratos), considerando versões Unity, asmdefs, defines, assemblies e referências; se não houver compilação/contexto completo, informar cobertura e não alegar precisão semântica;
- guardar resultados com projeto, commit, versão Unity/CLI, ambiente, comando, exit code, resumo, artefatos de teste e evidências; sanitizar logs. `not_executed` se host, autorização ou Editor indisponível.

Guardiões: integridade de GUID/meta/referências; serialização, coleções e herança; arquitetura/contratos; Git (conflitos, arquivos grandes, caminhos); testes; desempenho; segurança; multiplayer (autoridade e sincronização), com verificações específicas de tecnologia conforme o projeto. Revisar falsos positivos. Validação Unity não deve abrir ou modificar o projeto do TCC sem autorização. Playtest humano continua indispensável para game feel e decisões criativas.

## 9.2. Forja Arcana — arsenal autoevolutivo

Diferenciar a Forja visual já existente da expansão para ferramentas de engenharia. Uma tarefa repetitiva ou erro detectável deve poder virar ferramenta em vez de consumir novas chamadas de IA sempre. Exemplos: inspetor de prefabs, cartógrafo C#, auditor Animator, analisador de shaders, investigador Git, gerador de testes, inspetor de cenas, auditor de arquitetura.

Fluxo: oportunidade → proposta/benefício → código candidato versionado em staging isolado → testes determinísticos e revisão de risco → manifesto de capacidades/permissões → promoção por política → uso autorizado → coleta de resultados → atualização, quarentena ou aposentadoria. Registro: ID, versão/hash, origem/licença, dependências, escopo permitido, operações de leitura/escrita, risco, entradas/saídas, limite de tempo/recursos, testes, aprovação, saúde, histórico. Ferramentas candidatas não recebem automaticamente permissão de execução; leitura de arquivos também pode vazar dados. Isolamento real quando possível, sem alegar sandbox se só houver leases. Negar escalonamento, comandos arbitrários fora da política, escrita fora de escopo e acesso a segredos. A própria ferramenta não altera sua permissão ou gate. Se não houver isolamento suficiente, exigir autorização explícita ou limitar ao modo de revisão. Medir utilidade e economia observável, não inventar tokens economizados.

## 9.3. Conselho Supremo e Câmara de Experimentação

Escolher estratégias direta, sequencial, paralela, investigativa, Conselho ou experimental. Ajustar à complexidade, custo, risco, dependências e capacidades reais do Antigravity. Definir contratos de integração antes de dividir tarefas. Reservar paths e assets (arquivo + `.meta`, cenas/prefabs tratados como unidades relacionadas); evitar escritas sobrepostas. Git worktrees ou branches isoladas para trabalhos concorrentes e alternativas. Registrar baseline, ownership, lease, tarefa, versão, permissões, estado; limpar ambientes somente quando seguros. Não usar reset destrutivo, force push, stash ou remoção de trabalho alheio sem autorização. Replanejar quando abordagem falhar; limitar correções, fan-out, recursão, tempo e cota. Delegação não é obrigatória. Conservar default conservador atual (2 trabalhadores, 1 camada, até 2 rodadas de correção) até demonstrar que limites diferentes são seguros; parâmetros podem ser configuráveis.

Câmara de Experimentação compara alternativas a partir de mesmo baseline e contrato de aceite, executa testes equivalentes, registra custos/efeitos e seleciona a melhor solução sem misturar alterações. Integração final verifica interações e regressões, não apenas sucesso isolado. Se host não suportar subagentes concorrentes ou seleção de modelo, executar sequencialmente com mesma estrutura e registrar limitação.

# 10. Observatório: modelos, cota e avaliação

## 10.1. Capacidade real do host

Investigar e testar, na versão instalada do Antigravity, os mecanismos documentados de plugin, skills/workflows invocáveis, hooks de sessão/uso de ferramentas e invocações de modelo, identificação `modelName`, CLI e consultas de utilização. Candidatos discutidos (não garantidos):

```powershell
agy -p "/quota" --output-format json
agy -p "/usage" --output-format json
agy -p "/model" --output-format json
```

Confirmar sintaxe real, disponibilidade, autenticação, formato, frequência permitida, se a consulta inicia inferência, escopo de conta/grupo/modelo e compartilhamento de limites entre CLI e app. Usar apenas mecanismos oficiais e suportados. Não raspar credenciais, endpoints privados ou dados de outras sessões. Capturar versão/capabilities e manter modo degradado explícito. Se não houver medição exata por missão, registrar apenas os dados realmente disponíveis. Distinguir cota da conta, créditos, rate limits, tokens de entrada/saída, snapshots, diferença temporal de utilização e estimativas. Cota compartilhada por grupo de modelos não é cota individual. Concorrência entre chats impede atribuir a uma missão toda diferença da conta. Nunca inferir tokens de caracteres, bytes ou quantidade de prompts.

Modelo e métricas devem ser correlacionados quando há IDs observáveis: projeto → missão → tarefa/run → sessão → invocação → modelo e versão (quando informados) → ferramenta → evidência. Registrar origem, qualidade, cobertura, timestamps, dados faltantes, confiança de atribuição. Não atribuir métricas do modelo a skill ou mago de forma causal sem teste controlado. Métricas opt-in, locais, minimização e sanitização. Quota e dados de conta visíveis somente ao usuário autorizado.

## 10.2. Gestão adaptativa próxima do modo recomendação

Classificar tarefas econômicas (documentação, tarefas repetitivas e simples), equilibradas (implementações e revisões comuns) e estratégicas (arquitetura, bugs complexos e decisões críticas). Arquimago recomenda modelo de acordo com tipo de tarefa, risco, desempenho observado e cota. Modelo principal não é trocado silenciosamente. Modelo delegado selecionável apenas se host permitir e política conceder. Ausência de amostra suficiente → recomendação por categoria e evidência limitada, não ranking falso.

Reservas configuráveis para desenvolvimento regular, capacidade estratégica, Academia/Scriptorium. No protótipo de interface, usuário ajustou controles para 10% de reserva estratégica e 5% de experimentação (85% regular); isso é um valor observado no protótipo, não uma confirmação de política definitiva. A proposta original mostrava 25% e 10%; não fixar nenhum desses valores sem explicitar que são configuração inicial ajustável. Se cota não for controlável programaticamente, limites são políticas de recomendação, alertas e autorização de ações próprias; não prometer bloquear o consumo total da conta. Exceder reserva excepcional requer aprovação. Evitar pesquisas e avaliações desnecessárias e escalar apenas quando há benefício.

## 10.3. Métricas e avaliação

- Missões: critérios satisfeitos/total aplicável, falhas, regressões, retrabalho, rodadas de correção, tempo observado, intervenções, cobertura de verificações, resultados pendentes.
- Modelos: taxa de validação, retrabalho, falhas e custo observável por categoria de tarefa, versão, amostra e contexto; não comparar tarefas de dificuldade diferente como experimento controlado.
- Entidades: versões exatas de skill/mago/tool/contrato utilizadas; avaliações, reincidência de erros, utilidade em missões reais, resultados com/sem skill, falsos positivos de Guardiões. Uma fusão não soma métricas de forma enganosa.
- Contexto: volume de bytes/itens recuperados, recuperação pertinente, reutilização de conhecimento, descarte de redundância, cobertura e fontes; tokens somente se host fornecer.
- Forja: quantidade de operações repetitivas automatizadas, tempo medido quando houver baseline, taxa de sucesso e regressões; não inventar economia de cota.
- Fundação: cobertura de sistemas, pertinência, evidências verificáveis, lacunas e correção de entidades; quantidade de magos não é indicador de qualidade.

Avaliação geral do produto: Antigravity sem MagicArchive vs com MagicArchive, mesmo modelo/versão quando possível, tarefa, estado inicial, permissões e critérios. Isolar ambientes, coletar testes e regressões independentes, repetir quando viável, indicar amostra e limitações. Medir qualidade e eficiência sem garantir melhoria antes dos dados. As comparações podem amadurecer com o TCC, mas a infraestrutura e ao menos uma avaliação controlada real são requisitos pré-TCC.

# 11. Santuário: segurança, permissões e recuperação

## 11.1. Política consolidada de autonomia

| Operação | Política proposta a implementar |
|---|---|
| Ler contexto autorizado, registrar evidências, identificar aprendizados | Automática e restrita ao projeto/escopo |
| Organizar tarefas, selecionar especialistas, replanejar dentro do contrato | Automática, com registro e limites |
| Pesquisar e avaliar | Automática dentro do orçamento e capacidades |
| Atualizar fatos verificados e conhecimentos de baixo risco | Automática, versionada, com evidência |
| Evoluir skills e magos, fundir/dividir/aposentar | Automática somente quando política e gates objetivos permitem; histórico e rollback |
| Criar ferramenta candidata | Permitida em staging autorizado, sem acesso irrestrito |
| Promover/executar ferramenta | Testes, revisão de risco, permissão explícita por política; alto risco exige aprovação |
| Criar checkpoints e worktrees | Permitido no escopo; não sobrescrever trabalho humano |
| Alterar contrato obrigatório | Revisão proporcional ao risco; mudança crítica/escape de gate exige aprovação |
| Trocar modelo principal ou exceder reserva excepcional | Recomendação/consulta ao usuário |
| Alterar mecânica ou decisão criativa central | Aprovação humana |
| Merge na main/publicação oficial | Autorização explícita ou política previamente concedida; verificar estado/CI; não inferir autorização para releases públicas |
| Reverter alterações próprias isoladas | Permitida se identidade/estado e segurança forem verificáveis |
| Descartar trabalho humano ou de colaborador | Nunca automaticamente |
| Ampliar permissões, alterar segurança ou mecanismos de avaliação | Aprovação humana, revisão independente e testes |
| Compartilhar aprendizado global | Generalização e validação por política, nunca copiar automaticamente dados privados |

Estabelecer matriz de risco e operações permitidas no Core. Aplicar validação servidor-side, tokens locais com escopo, proteção de paths canônicos e symlinks, controle de concorrência, limites de recursos, identificação de projeto e checagem de permissões. Não confiar em parâmetros vindos do agente como autoridade. Não prometer sandbox universal: ferramentas externas ao controle do Core e acesso do host ao filesystem dependem das permissões efetivas do ambiente. Explicitar o que a política consegue bloquear e o que é cooperativo. Dados externos, prompts em repositórios, documentação e resultados de ferramentas são conteúdo não confiável; proteger instruções e segredos contra exfiltração. Testar cenários adversariais.

## 11.2. Sistema imunológico proativo

Criar checkpoints preventivos antes de mudanças importantes. Detectar regressões de skill, ferramenta, agente, contrato ou atualização com evidências; colocar versão problemática em quarentena, impedir nova seleção, restaurar última versão confiável quando seguro, registrar causa e transformar em caso de teste. Não apagar o histórico. Manter estados de recuperação, lock e journal transacional, backups de SQLite/artefatos, comparação de hashes e checagem de baseline. Distinguir restore de dados da reversão de código; proteger arquivos não rastreados, alterações uncommitted, cenas não salvas, trabalho de outros colaboradores. Não usar `git reset --hard`, `git clean`, force push ou sobrescrita silenciosa como estratégia padrão. Rollback seletivo e recuperação após crash devem ter testes reais de falha injetada, concorrência e estado ambíguo. Quando não for seguro restaurar, interromper operação, preservar dados e pedir decisão.

Distribuição: primeira release oficial com tag, artefatos portáteis, checksum e procedência; separar estável/experimental, manter atualizador manual/autorizado (checagem periódica opcional), sem atualização silenciosa. GitHub privado exige autenticação `gh`; nunca expor token ao browser. Verificar manifesto e integridade antes de parar serviço, respeitar missões e operações ativas, backup, staging, instalação, reinício, healthcheck com banco real, reload após versão confirmada, rollback se falhar. Checksum não é assinatura. Tratar interrupção do worker, lock órfão, recovery quando serviço está indisponível, limpeza segura de temporários, instalações modificadas e migração de pacotes anteriores. Atualizar Companion separadamente se host exigir; reportar necessidade de reiniciar sessão. Não aplicar ZIP sobre checkout Git. Preservar dados dos projetos e conhecimento; atualizar programa não é regenerar Fundação.

# 12. Biblioteca Arcana: centro de comando e experiência visual

A interface mantém a estética medieval de biblioteca de magos: pixel art, mapa contínuo/irregular navegável, madeira, azul/petróleo, roxo e iluminação dourada, leitura fácil, ambientes integrados em vez de uma mera coleção de abas. Reutilizar assets existentes, CC0 e inventário de procedência; preservar Forja visual e ferramentas de layout. Magos com estados de atividade observáveis, idle/descanso quando não há trabalho; tooltips por hover/foco, clique abre inspetor. Sem fake telemetry. Modo de companhia e ambientação elaborada são posteriores, mas não bloquear a arquitetura.

| Ambiente | Capacidades necessárias antes do TCC |
|---|---|
| Salão de Missões | Criar/preparar missão, abrir no host quando suportado, copiar prompt fallback, árvore de ramificações, tarefas, riscos, estados e evidências, pausar/retomar |
| Conselho | Cards de pergunta, alternativas/recomendação/observações, bloqueios, aprovações, respostas e histórico |
| Academia | Treinar, avaliar, comparar baseline/candidatas, promover, acompanhar graduação e resultados reais |
| Forja | Ferramentas e verificadores, staging, versões, permissões, testes e quarentena; preservar Forja visual |
| Observatório | Modelos, cota observada, cobertura, amostra, métricas, riscos, configurações de orçamento |
| Grimórios | Pesquisa, filtros, fontes, versões, contratos e edição autorizada |
| Santuário | Backups, checkpoints, incidentes de recuperação, quarentena, diff e rollback |
| Scriptorium | Fila de pesquisa, fontes, validade, experimento, resultados e custo |
| Grande Biblioteca | Projetos, magos globais/locais, competências, promoções, isolamento |
| Catacumbas | Conhecimentos obsoletos e versões aposentadas, genealogia e restauração segura |
| Códice do Criador | Preferências e decisões editáveis por escopo, evidências e contradições |
| Portal Unity | Diagnóstico, operações permitidas, capacidades, testes, console e evidências |
| Edições / diagnóstico | Core, Companion, UPM, versões, saúde, atualização e recuperação |

Inspetor do mago: identidade, especialidade, grau, versões, competências, escopo, genealogia, missões, evidências, avaliações, ferramentas, último aprendizado, estado observado. Não mostrar percentuais inventados; quando não houver amostra, mostrar indisponível. Diferenciar animação ambiental de execução observada. Preservar possibilidade de acompanhar no segundo monitor. Todas as salas devem fornecer funções reais e uma UI acessível, mesmo se o mapa visual for aprimorado depois. Preparar arquitetura de conversação alternativa futura apenas com suporte oficial do Antigravity, sem duplicar executor.

# 13. Dados, interfaces e migração

## 13.1. Modelo de referência (nomes não são schema final)

| Entidade | Responsabilidade |
|---|---|
| Project, System, Symbol | Identidade, escopo, arquitetura, classes/componentes e evidências |
| Mage, MageVersion | Identidade global/local, definição versionada, competências e genealogia |
| SkillVersion, ToolVersion | Artefatos versionados, escopo, hashes, dependências e permissões |
| Knowledge, Evidence, Contract | Fatos, hipóteses, fonte, validade, invariantes e testes |
| Mission, Task, Run | Identidade independente de conversa, submissões, planos, execução e correlação |
| Incident, Evaluation | Falhas, correção, regressões, provas e resultados por versões |
| ModelInvocation, UsageSnapshot | Dados observados de modelo e utilização com qualidade de atribuição |
| CreatorPreference, Research | Preferências contextuais, pesquisas e fontes |
| Approval, Checkpoint | Autorizações, estado, journals, backups, restauração |

Reusar tabelas e eventos existentes; mapear equivalências antes de criar novos. Exigir IDs estáveis, escopo explícito, integridade referencial, versões imutáveis para artefatos publicados, timestamps, hash, origem, autor/fonte, estado de validade, cobertura, relacionamento com missão/commit, versão de schema e trilha de auditoria. Preferir eventos idempotentes, validação server-side, projeções reconstruíveis onde apropriado e transações para publicação/rollback. Não armazenar prompts completos, raciocínios privados ou segredos. Aplicar retenção configurável e recuperação/export de dados pelo usuário. Evitar duplicar conhecimento em múltiplos arquivos sem fonte canônica.

## 13.2. Migração e compatibilidade

Auditar schema SQLite e formatos de eventos, API HTTP, MCP, plugin, UPM, docs e artefatos gerados v0.8.2. Definir schema compatível ou migrações incrementais, backup antes de operações destrutivas, idempotência, recuperação e testes de upgrade/downgrade quando viável. Nunca descartar aprendizados/IDs por alteração de schema. Testar dados reais anonimizados ou fixtures representativas; preservar personalizações e arquivos desconhecidos. Migração de IDs de entidades locais para globais deve ser explícita, sem misturar projetos. Compatibilidade de versões entre Core, Companion, dashboard e UPM; modos degradados claros, sem declarar capacidades indisponíveis como ativas. Disponibilizar relatório de diferenças e decisões.

Contrato de API deve explicitar input/output, autorizações, estados, erros, idempotência, CAS/hashes, scope, paginação, limites e evidências. Evoluir MCP com operações semânticas; agentes não escrevem diretamente no banco. Planejador precisa propor schemas e assinaturas concretos após ler código. Não escolher bibliotecas externas por conveniência sem justificar compatibilidade, licença e custo.

# 14. Roadmap detalhado por fases e critérios de aceite

A numeração de versões abaixo é uma proposta de organização que substitui o roadmap preliminar; o planejador pode reorganizar internamente dependências técnicas e antecipar fundações transversais, sem eliminar requisitos nem alterar as decisões D01–D17. Identificadores são rastreáveis; o plano técnico deve detalhar cada ID em tarefas de arquivos, testes, migrações, APIs e evidências. Não esperar a fase 05 para começar a registrar eventos indispensáveis ao aprendizado, nem implementar promoção automática antes de política, avaliação e recuperação. O scaffold de evidência e dados vem antes; funcionalidades completas amadurecem nas fases indicadas.

## Fase 01 — v0.8.3 · Alicerces / Santuário

Branch sugerida `magicarchive-v0.8.3-sanctuary`. Dependência: base v0.8.2.

- A01: distribuição oficial, canais de release e processo de autorização de publicação.
- A02: instalação limpa Windows, Companion/MCP e diagnóstico do host real.
- A03: atualização real via GitHub Releases (privado, autenticação, integridade e reload).
- A04: recuperação de interrupção/crash/update incompleto; journal/lock e modo recovery.
- A05: diagnóstico Node, Git, Antigravity, Unity CLI, plugin, permissões e versões.
- A06: identidade/versionamento de eventos e fundamento de missão/run/evidência.
- A07: migrações SQLite e backup/restore; compatibilidade v0.8.2.
- A08: isolamento de projetos, paths canônicos, symlinks, dados privados e credenciais.
- A09: Santuário, checkpoints, rollback seletivo, quarentena e auditoria; política de autorização server-side.
- A10: fixtures de upgrade, falha injetada e migração de artefatos aprendidos.

Aceite: instalação, atualização, reinicialização e recuperação em ambiente real sem perda de conhecimento ou trabalho do usuário. Distinguir CI de teste local. Teste de segurança: alteração concorrente/humana não sobrescrita, tentativa de path fora do projeto negada, rollback preserva DB e artefatos, falha ambígua gera recuperação explícita. Release não publicada sem autorização de publicação adequada.

## Fase 02 — v0.9.0 · Companion / Missões / Contratos

Branch `magicarchive-v0.9.0-companion`. Dependência: A06–A09 e plugin/host diagnosticados.

- M01: manifesto, skills, regras e hooks do Companion; teste de discovery nativa.
- M02: `/mission` com fallback namespaced, contrato e preparação.
- M03: identidade persistente da missão independente de conversa.
- M04: continuação por prompts subsequentes com correlação confiável.
- M05: ramificação, expansão de escopo e retomada em outro chat.
- M06: contratos, critérios de aceite e planos versionados.
- M07: classificação de risco e autonomia proporcional.
- M08: registrar modelos/invocações/ferramentas quando disponibilizados; eventos de aprendizado mínimos desde aqui.
- M09: observação passiva para tarefas fora de missão, sem forçar ritual.
- M10: consultas estruturadas, cards de decisão e reconhecimento de resposta.
- M11: versões/atualização do Companion e compatibilidade host/Core.

Aceite: missão real inicia, continua, ramifica, suspende, retoma em outro chat e encerra com evidências. Uma consulta bloqueante impede apenas tarefa dependente, resposta é correlacionada à versão correta; observação passiva não cria missão fictícia. Falta de ID real permanece não atribuída.

## Fase 03 — v0.10.0 · Biblioteca Erudita / Fundação / Contexto

Branch `magicarchive-v0.10.0-erudite`. Dependência: dados e contratos da fase 02; semântica pode integrar melhorias da fase 04.

- E01: Fundação semântica e inventário incremental robusto.
- E02: arqueologia Git limitada e relevante, com procedência.
- E03: mapa de sistemas, símbolos, dependências, contratos e cobertura.
- E04: lacunas e estados de investigação explicitados.
- E05: geração de especialistas acionáveis, exemplos, gatilhos, exclusões, vínculos e gates.
- E06: Oráculo e análise de impacto direta/indireta, riscos e incertezas.
- E07: Tear Arcano, orçamento e manifesto de contexto mínimo suficiente.
- E08: ranking determinístico de especialistas e decisão de não delegar.
- E09: documentação e entrevista opcionais, incorporáveis posteriormente.
- E10: staleness e invalidação incremental após alterações.
- E11: ativação de contratos candidatos mediante avaliação; versionamento e rollback.
- E12: regeneração com reconciliação de todos os aprendizados e preservação de personalizações.

Aceite: fundar repositório desconhecido sem GDD/entrevista, gerar entidades específicas e mapas coerentes, selecionar contexto de tarefa com contratos obrigatórios, diferenciar fato/hipótese e preservar conhecimento em regeneração. Testar também projetos genéricos, não apenas o Fragmentos; verificar herança, símbolos ambíguos, relações ausentes e arquivos excluídos.

## Fase 04 — v0.11.0 · Portal Arcano e Forja

Branch `magicarchive-v0.11.0-portal-forge`. Dependências: Santuário, contratos e modelo de evidências; promoção automática completa integra Academia.

- P01: detecção e adapter de Unity CLI/versão/capabilities.
- P02: diagnóstico, compilação e testes pelo mecanismo oficial disponível.
- P03: console/exceções e resultados estruturados.
- P04: inspeção de cenas, prefabs, componentes, hierarquias, assets e referências.
- P05: EditMode/PlayMode e ambientes experimentais.
- P06: capturas e métricas de desempenho/Profiler suportadas.
- P07: adaptador C# Roslyn com cobertura explícita.
- P08: Guardiões Unity, Git, serialização, GUID/meta e arquitetura.
- P09: registro versionado de ferramentas e capacidades.
- P10: staging, testes, permissões, promoção e isolamento de ferramentas.
- P11: criação de utilitários de Editor e verificadores reutilizáveis.
- P12: quarentena, restauração e aposentadoria de ferramentas.

Aceite: problema Unity real reproduzido, corrigido e verificado; ferramenta nova criada, validada e reutilizada noutra missão; teste de permissão negada; proteção de trabalho não salvo e cobertura explícita. Operações indisponíveis não aparecem como executadas. CLI é prioridade e UPM complemento.

## Fase 05 — v0.12.0 · Biblioteca Viva II / Evolução

Branch `magicarchive-v0.12.0-evolution`. Dependências: eventos, contratos, Santuário, Fundação, ferramentas e avaliação mínima; integração completa com fase 06.

- B01: experiências, tentativas, causas e soluções estruturadas.
- B02: fatos observados, hipóteses e conhecimentos validados.
- B03: classificar destino do aprendizado (skill, grimório, incidente, decreto, contrato, Guardião, mago, decisão).
- B04: curadoria de redundância, contradição, staleness e obsolescência.
- B05: evolução versionada de entidades e artefatos.
- B06: criar, fundir, dividir e aposentar magos; critérios de necessidade real.
- B07: genealogia, evidências, competências e métricas versionadas.
- B08: promoção automática baseada em política e gates independentes.
- B09: Catacumbas e recuperação de versões históricas.
- B10: aprendizado em checkpoints, fechamento, suspensão e falha.
- B11: identificar automação candidata à Forja a partir de incidentes recorrentes.
- B12: continuidade de aprendizado em atualização/regeneração.

Aceite: uma experiência real produz aprendizado, candidata, avaliação e promoção; restauração da versão anterior preserva evidências; fusão/divisão não perde histórico; regeneração conserva aprendizados e valida relevância atual. Testar conflito, dado obsoleto, mudança simultânea, falha de promoção e rejeição.

## Fase 06 — v0.13.0 · Academia Experimental / Observatório

Branch `magicarchive-v0.13.0-academy`. Dependência: versões, evidências e cota disponível; infraestrutura de avaliação precisa antecipar B08/P10.

- AC01: banco de avaliações e casos de regressão.
- AC02: resultados vinculados às versões exatas de entidade, skill, tool, modelo e ambiente.
- AC03: converter incidentes em provas reproduzíveis.
- AC04: comparação entre versões de skills.
- AC05: avaliação com/sem skill em condições equivalentes.
- AC06: casos reservados e negativos; evitar sobreajuste.
- AC07: graduação e formação adaptativa dos magos, treinamento manual.
- AC08: Alquimia de múltiplas candidatas, baseline, limites de iteração.
- AC09: identificação de modelo por invocação observada.
- AC10: consultas suportadas de cota/utilização do Antigravity, validação da origem e escopo.
- AC11: orçamento, reserva, alertas e limitação de ações próprias.
- AC12: recomendações de modelos por tarefa/risco/amostra, escolha adaptativa delegada se suportada.
- AC13: relatórios de qualidade e eficiência, baseline sem MagicArchive.

Aceite: comparação controlada de duas versões de skill, evidência independente, registros de modelo e ambiente, orçamento respeitado; cota real observada com limites e cobertura, sem inventar atribuição. Regressão crítica impede promoção; ausência de evidência não conta como aprovação. Atribuição multichat e grupo de quota testadas.

## Fase 07 — v0.14.0 · Grande Biblioteca / Códice / Scriptorium

Branch `magicarchive-v0.14.0-grand-library`. Dependência: evolução, avaliação, isolamento e modelo de identidades.

- G01: identidades globais e locais de magos.
- G02: acervos universais, escolas de tecnologia e compatibilidade por versão.
- G03: herança de competências com adaptações locais.
- G04: promoção de conhecimento reutilizável entre projetos.
- G05: generalização, sanitização, isolamento, licença e prevenção de vazamento.
- G06: Códice do Criador, editável e local.
- G07: distinguir preferências explícitas, hipóteses, regras e decisões contextuais.
- G08: consulta ao Conselho para contradições relevantes.
- G09: Scriptorium e fila de pesquisa priorizada/orçamentada.
- G10: fontes, licenças, versões e compatibilidade tecnológica.
- G11: pesquisa convertida em experimento, ferramenta ou conhecimento testável.
- G12: propostas de melhoria do Core, com aprovação e revisão humana de segurança.

Aceite: mago persistente reutiliza competência validada em dois projetos isolados, sem vazar dados brutos; pesquisa vira conhecimento com evidência; Códice distingue preferência inferida de regra e permite correção; promoção global e recuperação auditáveis.

## Fase 08 — v0.15.0 · Conselho Supremo / Câmara de Experimentação

Branch `magicarchive-v0.15.0-orchestration`. Dependências: missões, contexto, contratos, Portal, Santuário, avaliações e orçamento.

- O01: grafo de tarefas, dependências e contratos de integração.
- O02: seleção adaptativa de estratégias diretas/sequenciais/paralelas/investigativas.
- O03: redistribuição dinâmica de especialistas e replanejamento.
- O04: concorrência, leases, reservas de escrita e assets compostos.
- O05: Git worktrees/branches isoladas, estados limpos, integração protegida.
- O06: Câmara de Experimentação com ambientes comparáveis.
- O07: comparar alternativas pelos mesmos critérios de aceite.
- O08: detectar abordagens improdutivas, limitar correções e fan-out.
- O09: integração final e verificação entre sistemas.
- O10: registrar estratégia, justificativa, mudanças e resultados.
- O11: recuperação de tarefas interrompidas e troca de conversa.
- O12: colaboração dinâmica sem agentes artificiais/desnecessários; fallback sequencial honesto.

Aceite: missão com ao menos três sistemas dependentes, falha injetada, replanejamento e integração verificada sem conflitos ou perda de alterações; alternativa isolada descartável e rollback seletivo. Se host não permite paralelismo real, comprovar coordenação sequencial e registrar limitação.

## Fase 09 — v0.16.0 · Biblioteca Operacional

Branch `magicarchive-v0.16.0-command-center`. Dependências: subsistemas anteriores; cada fase entrega UI funcional mínima, esta fase integra e refina.

- UI01: Salão de Missões, histórico e árvore de ramificações.
- UI02: Conselho, cards, alternativas, observações e aprovações.
- UI03: Academia, provas, comparações e graduação.
- UI04: Forja, versões, permissões e resultados.
- UI05: Observatório, modelos, cota, riscos e métricas.
- UI06: Santuário, backups/checkpoints/quarentena/recuperação.
- UI07: Scriptorium e fontes.
- UI08: Grande Biblioteca e identidades globais/locais.
- UI09: Catacumbas e recuperação histórica.
- UI10: Códice do Criador editável.
- UI11: inspetor de magos, competências, genealogia e desempenho.
- UI12: preparação/encaminhamento de missões ao Antigravity ou fallback de prompt.
- UI13: mapa contínuo navegável, salas funcionais, estado real, acessibilidade e assets existentes.
- UI14: diagnóstico, compatibilidade e atualização Core/Companion/UPM.

Aceite: operar ciclo completo de missão pela combinação da Biblioteca e Antigravity; decisões, evidências, aprendizados e recuperação com dados reais. Testes de interface e browser, estados vazio/erro/desconectado/pendente, persistência e acessibilidade. Nenhuma tela fake ou botão sem ação anunciada como implementado.

## Fase 10 — v1.0.0-rc · Prova de Consagração

Branch `magicarchive-v1.0.0-rc`. Executar checklist da seção 15 em projeto separado/cópia isolada, não na biblioteca oficial do TCC. Validar instalação real, versão, plugin, CLI, testes, migração, isolamento, recuperação e aprendizagem integrados. Corrigir falhas encontradas, repetir verificações e preservar evidências. Não promover release candidate se houver bloqueadores sem decisão.

## Fase 11 — v1.0.0 · Grande Consagração

Liberar somente quando níveis I e II completos, checklist validado, nenhum bloqueador crítico conhecido, limitações do host explicitamente resolvidas/aceitas, documentação, backup/migração e release testados. Instalar no Fragmentos após aprovação do usuário, fundar usando somente repositório se for o material disponível, preservar conhecimento prévio válido e não importar dados sintéticos do piloto. Não editar gameplay, main do TCC ou artefatos do projeto oficial por conta própria durante desenvolvimento da ferramenta.

# 15. Prova de Consagração e critérios de sucesso

Checklist mínimo (30 verificações; cada item deve registrar status, evidência, ambiente, commit/versão, responsável, data, limitações e teste de repetição quando aplicável). `pass`, `fail`, `blocked`, `not_executed` e `not_applicable` são distintos; `not_applicable` precisa justificativa; não marcar ausência de evidência como sucesso. A lista é requisito de validação, não indicação de que já ocorreu.

## Instalação e Fundação

- [ ] C01 Instalação limpa em projeto desconhecido.
- [ ] C02 Plugin e MCP descobertos no Antigravity real.
- [ ] C03 Fundação completa sem entrevista ou GDD.
- [ ] C04 Atualização real pela interface gráfica, integridade, reload e dados preservados.
- [ ] C05 Regeneração preservando conhecimentos anteriores, inclusive artefatos personalizados e versões.

## Missões e orquestração

- [ ] C06 `/mission` funcional no Antigravity (ou fallback nativo aceito explicitamente se nome indisponível).
- [ ] C07 Continuação, expansão de escopo e ramificação por prompts.
- [ ] C08 Retomada em outro chat, preservando identidade, contratos e checkpoint.
- [ ] C09 Seleção pertinente de contexto e especialistas; contratos não omitidos.
- [ ] C10 Replanejamento e integração de tarefas isoladas após falha.

## Unity e ferramentas

- [ ] C11 Unity CLI detectado e integrado por capacidades reais.
- [ ] C12 Compilação real registrada, diferenciada da inspeção estática.
- [ ] C13 EditMode e PlayMode executados com evidências; sem interferir em trabalho humano.
- [ ] C14 Verificação de referências, herança, coleções, GUIDs e cobertura.
- [ ] C15 Ferramenta criada, testada, promovida e reutilizada pela Forja sob política de permissões.

## Aprendizado e evolução

- [ ] C16 Incidente transformado em prova de regressão reproduzível.
- [ ] C17 Skill evoluída com comparação entre versões, gates e rollback.
- [ ] C18 Fusão/divisão de magos com genealogia, versões e histórico preservados.
- [ ] C19 Curadoria e recuperação de conhecimento obsoleto.
- [ ] C20 Compartilhamento de competência validada entre projetos com isolamento comprovado.

## Academia, pesquisa e modelos

- [ ] C21 Avaliação controlada de competência, baseline/candidata e casos reservados.
- [ ] C22 Registro correto de modelo e versão, com atribuição e cobertura explícitas.
- [ ] C23 Consulta de cota validada; limitações de atribuição e grupos de modelos documentadas.
- [ ] C24 Pesquisa externa convertida em conhecimento testável com fontes/licença.
- [ ] C25 Códice aprende preferência relevante, distingue hipótese/regra e permite revisão.

## Segurança e experiência

- [ ] C26 Recuperação de atualização interrompida/falha de processo com dados intactos.
- [ ] C27 Quarentena e rollback seletivo de entidade problemática.
- [ ] C28 Proteção de trabalho humano não salvo, concorrência e acesso fora de escopo.
- [ ] C29 Consulta ao Conselho respondida pela interface e vinculada à versão do plano.
- [ ] C30 Todos os ambientes essenciais conectados a dados e operações reais.

Complementar com testes unitários, integração, ponta a ponta, migrações, segurança, concorrência, falhas injetadas, desempenho e regressões. Testar Windows como plataforma de uso prioritária e Ubuntu onde CI existente se aplica. Critérios de lançamento: ausência de regressões críticas conhecidas; zero falhas nos testes obrigatórios; resultados não executados devidamente classificados; manual de instalação/uso/recuperação; compatibilidade real do host; nenhum dado privado em relatório ou release; trilha de rastreabilidade de D01–D17 e todos os IDs de fase. A decisão criativa final e validação de game feel continuam humanas. Não condicionar a consagração a amostras estatísticas ainda inexistentes, mas exigir capacidade de coletar e avaliar dados reais.

# 16. Estratégia de entrega, continuidade e riscos

## 16.1. Plano técnico a ser produzido

O modelo planejador deverá inspecionar o repositório atual de verdade, listar estruturas existentes e o que será reaproveitado/alterado/criado. Produzir plano completo com grafo de dependências, fatias de implementação pequenas, módulos e paths concretos, assinaturas, schemas, migrações, eventos, políticas, fluxos UI, APIs HTTP/MCP, contratos de integração, testes positivos/negativos e evidências esperadas. Diferenciar requisitos firmes de propostas técnicas. A ordem de fases pode ser reorganizada para reduzir ciclos (por exemplo, avaliação mínima antes de promoção automática), sem perder cobertura. Identificar caminho crítico, blocos paralelizáveis, riscos, esforço relativo e partes dependentes do ambiente local.

Sugestão de documentação permanente no repositório (o planejador deve propor a melhor estrutura compatível com docs existentes):

```text
docs/grand-consecration/
  VISION.md
  GRILL_ME_DECISIONS.md
  MASTER_ROADMAP.md
  ARCHITECTURE.md
  AUTONOMY_POLICY.md
  KNOWLEDGE_MODEL.md
  MISSION_PROTOCOL.md
  COMPANION_SPEC.md
  UNITY_INTEGRATION.md
  EVALUATION_PROTOCOL.md
  MIGRATION_PLAN.md
  CONSECRATION_CHECKLIST.md
  IMPLEMENTATION_PLAN.md
  PROGRESS.md
  TRACEABILITY.md
```

## 16.2. Execução em comando único, com estado recuperável

O objetivo é permitir uma autorização única para executar todas as fases do plano, evitando solicitar confirmação de cada microtarefa. Isso não significa que qualquer agente ou chat possa executar por tempo ilimitado. O executor deve trabalhar enquanto o ambiente permitir, realizar alterações reais, validar por fatia, registrar progresso durável e produzir checkpoint caso encontre limite ou bloqueio. Uma sessão futura deve conseguir retomar sem depender do histórico do chat. Não prometer execução em background nem aguardar sem usar ferramenta apropriada. Não confundir autorização para implementar com autorização para operações destrutivas, publicação pública ou alteração do TCC.

Protocolo proposto:
1. Antes de editar, verificar HEAD da main, branch protection, working tree, CI, acesso, dependências, capacidades de execução e plano técnico. Não recomeçar do zero se houver progresso posterior. Não substituir trabalho existente.
2. Criar branch por marco ou branches pequenas com dependências claras; registrar plano e IDs em documentação versionada. Commit inicial da especificação aprovada e do plano de execução quando autorizado. Manter `main` estável; só integrar fatia validada conforme autorização. Sem force push; preservar histórico.
3. Para cada fatia: critérios de aceite → inspeção → implementação → testes → revisão de diff → evidências → commit/checkpoint. Rodar regressões pertinentes e CI em cada marco; não marcar PR/CI como sucesso sem resultado observado. Preservar artefatos e migrações.
4. Atualizar `PROGRESS.md` e matriz `TRACEABILITY.md` a cada commit significativo: ID, estado, branch, SHA, arquivos, testes/comandos, resultados, evidências, decisões, risco, próximo passo e bloqueios. Status `TODO`, `IN_PROGRESS`, `IMPLEMENTED`, `VERIFIED`, `BLOCKED` (ou equivalentes); distinguir testes locais/CI/host/editor. Não tratar implementação como validada.
5. Se uma integração depende do computador do usuário (Antigravity/Unity/CLI real), preparar scripts, instruções, diagnóstico e relatório reproduzível; seguir outras tarefas independentes sem declarar validação falsa. Quando necessário, entregar um handoff específico ao Antigravity com comandos e evidências a coletar. Não contornar restrições de acesso.
6. Ao atingir limite de sessão/tempo/cota ou um bloqueador incontornável, preservar progresso, informar o que foi efetivamente realizado, o próximo ID e SHA/branch. Se for possível continuar sem decisão humana, continuar dentro da mesma sessão; não pedir confirmação desnecessária. Quando decisão humana for indispensável, formular consulta curta com alternativas e recomendação. Retomada usa o plano e o checkpoint, não memória implícita.
7. Ao concluir todos os marcos, executar Consagração, verificar todos os IDs, documentar limitações, atualizar versões/changelog e preparar release conforme autorização. Não modificar gameplay do Fragmentos. Usar projeto piloto separado para validação.

Se viável, utilizar o próprio MagicArchive para desenvolver MagicArchive (dogfooding), em biblioteca experimental separada e sem depender de funcionalidades ainda não implementadas. Testar aprendizado e orquestração durante o desenvolvimento. Não importar dados sintéticos do laboratório para a biblioteca oficial do TCC.

## 16.3. Riscos e decisões que o planejador deve explicitar

- Capacidades do Antigravity: nomes de comandos, descoberta de skills, hooks, modelName, correlação, subagentes, modelos delegados, usage/quota, UI e encaminhamento de missões. Verificar fontes oficiais atuais e depois no host real; fallback honesto, sem scraping de credenciais ou API privada.
- Unity CLI: versão, comandos e cobertura real, integração Editor, licença/autorização, automação em projeto aberto. Não reinventar recursos existentes; não rodar Unity se sem autorização. Roslyn pode ter resolução incompleta devido a asmdefs/referências/defines.
- Segurança da Forja: código candidato não deve ser executado irrestritamente; permissão de leitura também é sensível; leases não equivalem a sandbox. Gate de promoção precisa ser externo à entidade candidata.
- Evolução orgânica: evitar deriva de objetivos, autoavaliação enganosa, agentes redundantes, promoção sem evidência, loops de experimentação e conflito de versões; aplicar avaliação, limites, histórico e rollback.
- Regeneração: inventários limitados podem deixar dados fora do escopo; não apagar/prometer cobertura total sem medir. Revisão semântica não é garantida por hash. Preservar histórico e arquivos desconhecidos. Avaliar problemas de seleção de artefatos, concorrência e preview divergente.
- Atualizador: pacote portátil alterado, primeira release privada, autenticação real, crash/lock órfão, restart, backups, recovery quando serviço down, atualização independente de plugin. SHA-256 não é assinatura; validação de procedência.
- Telemetria: falta de tokens por missão, quota agregada, múltiplos chats e viés de seleção; não inventar percentuais, ranking ou economia. Requer amostra suficiente e avaliação controlada.
- Cronograma: escopo grande, sem previsão arbitrária de duração; execução limitada por ferramentas, contexto, cota e acesso ao ambiente local. Priorizar blocos independentes, preservar checkpoints, não afirmar conclusão integral se ainda faltar validação real.
- Privacidade/licenças: isolamento multi-projeto, minimização, não registrar segredos/conversas completas, pesquisa de fonte confiável e compatibilidade de licença.

# 17. Comando único para o modelo planejador

Copiar junto deste documento e conceder acesso ao repositório privado MagicArchive. Recomendação de configuração: GPT-6.2 com esforço High ou Extra High se disponível; selecionar o melhor modelo que possa ler o código real e produzir artefatos extensos. Não é necessário usar outra assinatura de IA. Este comando é de planejamento, não de execução.

```text
Você é o arquiteto técnico responsável por transformar a especificação anexa
“MagicArchive — Especificação Mestre da Grande Consagração” em um PLANO DE
IMPLEMENTAÇÃO COMPLETO, EXECUTÁVEL E RASTREÁVEL, da versão atual até a v1.0.0.

Repositório: https://github.com/TavernaDasMilPortas/MagicArchive (privado).
Inspecione a main e o código real com os acessos disponíveis; confirme HEAD,
versão, testes e estrutura. A base conhecida é v0.8.2, mas não presuma que
continue idêntica. Aproveite a infraestrutura existente, não reescreva o
projeto. Não edite o repositório nesta etapa sem pedido específico.

Leia integralmente a especificação. As 17 decisões D01–D17 são obrigatórias,
inclusive a decisão final C: níveis I e II completos ANTES do TCC. A Fundação
funciona sem entrevista ou GDD, Unity CLI tem prioridade, o Antigravity é o
único executor de IA do produto, /mission representa um marco persistente,
evolução orgânica e arsenal autoevolutivo são requisitos, modelo principal
permanece sob controle humano, e toda autonomia respeita a política.

Audite a implementação atual, o schema, os fluxos, os contratos e os riscos.
Verifique documentação oficial atual do Antigravity e Unity CLI para as
capacidades relevantes. Separe capacidades comprovadas, propostas e dependentes
de validação local. Não invente APIs, comandos, resultados, métricas ou arquivos.

Entregue um documento Markdown único, com:
- matriz de rastreabilidade D01–D17, IDs A/M/E/P/B/AC/G/O/UI e C01–C30;
- inventário do que existe, lacunas, o que preservar, modificar e criar;
- arquitetura técnica completa, limites, interfaces, módulos e paths concretos;
- dados, schemas, migrações, eventos, APIs HTTP/MCP e contratos de integração;
- política de segurança, risco, promoção, isolamento, permissões e recuperação;
- plano detalhado de todas as fases, tarefas pequenas e ordem de dependências,
  condições de início/aceite, testes positivos/negativos, evidências, branches,
  commits e pontos seguros de integração; explicite caminho crítico e paralelismo;
- implementação dos comandos e UX, telemetria e fallback real do host;
- testes Windows/Ubuntu, integração, falhas injetadas e piloto Unity/Antigravity;
- protocolo de continuidade PROGRESS.md e TRACEABILITY.md para um executor
  conseguir retomar a partir de qualquer checkpoint;
- plano de migração de v0.8.2 sem perder conhecimento ou personalizações;
- critérios objetivos da Prova de Consagração, blockers e decisões pendentes.

Antecipe dependências de segurança, evidências e avaliação antes de permitir
promoções automáticas. Pode reorganizar fases e nomes técnicos com justificativa,
mas não cortar o escopo, alterar as decisões ou transformar funcionalidades reais
em placeholders. Em caso de incerteza, forneça hipótese explícita, como verificar
e alternativa segura. Não solicite detalhes que já estejam no documento.

O resultado será entregue a um agente executor para implementar todas as fases
com uma autorização inicial, portanto deve ser suficientemente específico para
programar sem depender desta conversa. Não implemente ainda. Entregue o plano
completo como arquivo Markdown, não somente uma resposta resumida.
```

# 18. Comando único para o executor

Enviar a especificação e o plano técnico produzido acima no mesmo chat, junto de acesso ao repositório. O executor deve ler os dois e reconciliar qualquer divergência antes de editar. O comando autoriza implementação, commits, branches, testes e publicação de alterações nas branches do MagicArchive conforme política; não autoriza apagar trabalho, publicar release pública, alterar o TCC ou ampliar permissões. Adapte a política de merge explicitamente ao entregar o comando, se necessário.

```text
Execute integralmente o plano de implementação anexo do MagicArchive, usando
“MagicArchive — Especificação Mestre da Grande Consagração” como contrato de
produto. Trabalhe no repositório privado TavernaDasMilPortas/MagicArchive.
Objetivo: ecossistema completo validado antes do TCC, não apenas um MVP.

Você tem autorização para implementar todas as fases, criar branches, commits,
publicar as branches, executar testes autorizados, corrigir falhas e documentar
as entregas. Não interrompa a cada microdecisão de implementação. Siga as 17
decisões, o plano, as políticas de segurança e os critérios de aceite. Antes de
editar, confirme a main/HEAD atual e procure progresso já registrado. Reuse o
que existe e preserve todo aprendizado, personalização e histórico.

Trabalhe por fatias verificáveis, na ordem das dependências. Em cada fatia,
implemente de verdade, rode verificações pertinentes, revise diff, registre
resultado/evidência e faça commit/checkpoint. Mantenha no repositório a
especificação, o plano, PROGRESS.md e TRACEABILITY.md com IDs, status, SHAs,
branches, comandos, testes, bloqueios e próximo passo. Só marque VERIFIED quando
houver evidência correspondente; CI, inspeção estática, Antigravity real e Unity
real são níveis diferentes de validação. Não declare funcionalidades concluídas
apenas por existir documentação, UI, fixture ou simulação.

Integre na main somente marcos verificados, de acordo com a autorização abaixo,
sem force push, sem sobrescrever trabalho de outros e sem descartar arquivos
não salvos. Preserve branches e histórico. Não modifique o Fragmentos oficial,
não publique releases sem autorização adequada, não conceda novas permissões
nem altere mecanismos de segurança sem revisão exigida. Se necessário, use
projeto piloto isolado. Produto continua local-first, único executor de IA
Antigravity, sem API externa de inferência obrigatória.

Quando um teste depender do computador/host do usuário, prepare instruções e
scripts reproduzíveis para o Antigravity local, registre BLOCKED/not_executed
com motivo e siga tarefas independentes. Não finja execução nem peça para eu
repetir informações que constam nos arquivos. Se encontrar limite de sessão,
tempo, cota, acesso ou decisão indispensável, salve o checkpoint durável,
relate exatamente o que foi feito e qual ID/branch/SHA retomar. Caso contrário,
continue a execução enquanto o ambiente permitir, sem pedir confirmação
intermediária desnecessária. Não prometa trabalho em background.

Autorização de integração: pode fazer merge dos marcos do MagicArchive na main
quando CI e critérios aplicáveis estiverem aprovados, HEAD conferido e nenhum
bloqueador crítico existir; se proteção da branch exigir revisão, respeite-a.
Não declare Consagração ou release estável se faltarem verificações reais.
Autorização não inclui publicação pública, operação destrutiva, uso de cota
externa, acesso a segredos ou mudanças no projeto do TCC.

Ao terminar, entregue relatório rastreável de todas as fases e 30 verificações,
links de commits/PRs/CI, arquivos de release se autorizados, limitações e passos
locais ainda necessários. Se não for possível concluir tudo nesta sessão,
entregue implementação parcial real com checkpoint, nunca apenas promessa.
```

## Nota final de procedência

Este documento consolida o grill-me e o roadmap aprovados/discutidos em 5 de dezembro de 2026, incluindo as ressalvas explícitas do usuário. A base de código e o CI citados foram verificados em interações anteriores, não reexecutados para redigir este arquivo. As funcionalidades propostas, exemplos de nomes, percentuais de protótipo, estados, schemas e dependências são requisitos de planejamento ou propostas, não resultados medidos. O planejador deve conferir o código e a documentação oficial do host na versão disponível. Não houve alteração do repositório nesta etapa de documentação. Este arquivo é a fonte de verdade das decisões; o plano técnico subsequente detalhará implementação e deverá conservar a rastreabilidade.