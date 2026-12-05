# MagicArchive — auditoria do último commit e plano de estabilização v0.7.2
Data: 04/12/2026, horário de São Paulo.
Estado: plano de implementação; nenhuma correção aplicada ao repositório nesta auditoria.

## 1. Base e continuidade

Repositório: https://github.com/TavernaDasMilPortas/MagicArchive
Branch mais recente encontrada: `magicarchive-v0.7.1`.
Commit auditado: [5c7e3d4a5289909feb4a65630e8d69a001d67202](https://github.com/TavernaDasMilPortas/MagicArchive/commit/5c7e3d4a5289909feb4a65630e8d69a001d67202), “F: Library Foundation Ritual, discovery engine, adaptive Guild, architecture map and incremental reconnaissance”, de 04/12/2026 às 22:12:53 BRT.
A `main` está em `e100de2` (merge da 0.2.0); não confundir com o trabalho recente.

Foi lido o conteúdo atual do plano `MagicArchive_Plano_Final_UIUX_Procedural_v0.7.1.md`, além do código e documentos da branch. O contexto recuperado do outro chat confirma o pedido: ao instalar num projeto, o Arquimago deve examiná-lo e formar a base necessária de magos/componentes. A proposta anterior chamou esse fluxo de Ritual de Fundação. O histórico recuperado é parcial, não uma leitura integral da conversa; o commit atual é a evidência de implementação.

Este plano complementa a v0.7.1. Preserva biblioteca contínua, arte temática, crescimento automático, repouso decorativo, Antigravity como único executor, ausência de APIs de inferência externas, IDs da Colmeia e gameplay intacta. Não autoriza merge automático na main.

## 2. O que já existe — não reconstruir

- Serviço local Node/SQLite, HTTP/SSE autenticados, MCP, catálogo, histórico, missões, perguntas, Academia, verificadores e delegações cooperativas.
- Dashboard React/TypeScript com mundo contínuo, câmera, minimapa, inspetor, busca, camadas e replay.
- Gerador procedural, máscaras, expansão incremental e simulação visual separada de fatos de execução.
- Forja determinística, atlas, animações e ferramentas de validação. O relatório do repositório declara 890 sprites e 224 sequências; isso não substitui aprovação artística.
- Fundação com inventário, composição heurística, propostas, aprovação local, materialização, reconhecimento e painel próprio.
- Correções RC.2, empacotador/atualização e smoke Windows.

A Fundação já foi implementada; o trabalho necessário é corrigir e completar seu ciclo. Seu motor atual identifica estruturas por caminhos, nomes e amostras limitadas. Isso ajuda o Arquimago, mas não comprova compreensão semântica completa do projeto.

## 3. Evidências de testes

[CI do commit auditado](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47459853766): Ubuntu e Windows concluídos com sucesso. No log Windows: **65 testes, 65 passaram, zero falhas**; typecheck/build, empacotador dry-run e smoke do instalador também passaram. Esse smoke explicitamente não usa o host Antigravity.

Nesta auditoria, numa cópia isolada dos arquivos do commit:
- 24 testes de Fundação, domínio, importador, conhecimento e lifecycle: passaram.
- Quatro testes procedurais: passaram, incluindo 100 seeds × cinco populações.
- Na primeira execução conjunta de 19 testes, 18 passaram e um de empacotamento falhou porque a cópia parcial da auditoria não continha `apps/dashboard/dist/index.html`. Isso é limitação da preparação local, não regressão atribuída ao commit; o CI completo passou.
- Foram executadas reproduções adicionais em pastas temporárias, descritas abaixo.

Não executei Antigravity, Unity, inspeção visual interativa da nova UI ou instalação Windows local nesta rodada. O relatório visual existente é evidência produzida anteriormente, não teste repetido aqui.

## 4. Achados e lacunas

### P0 — escrita fora da raiz selecionada

**Reproduzido.** Criar projeto com dois arquivos em `src/inventory`, propor/aprovar Fundação e colocar um link `docs/magicarchive/dossiers` apontando para pasta externa. `materializeFoundation` grava `inventory.md` na pasta externa.

Fonte: [ritual.mjs](https://github.com/TavernaDasMilPortas/MagicArchive/blob/5c7e3d4a5289909feb4a65630e8d69a001d67202/packages/project-kit/foundation/ritual.mjs#L252).
A verificação lexical de `resolve`/prefixo não resolve links intermediários. A Academia tem proteção própria, mas os documentos são escritos diretamente antes dela.

**Correção:** validar raiz canônica e ancestrais reais antes de leitura, backup, escrita e rollback; bloquear links/reparse points que escapem do projeto. Reutilizar uma única primitiva segura, tratando destinos ainda inexistentes.

**Aceite:** symlink Linux e junction Windows não produzem nenhuma escrita externa, nem durante rollback.

### P0 — personalizações sobrescritas e recuperação incompleta da Fundação

**Sobrescrita reproduzida.** Materializar, editar manualmente o dossiê e chamar materialização novamente: a edição desaparece.

**Risco de crash identificado por código.** Os backups de documentos ficam no array em memória `fileBackups`; há rollback para exceção capturada, mas não um journal durável abrangendo documentos + Academia + sessão. Matar o processo no meio não equivale ao teste atual de lançar exceção.

Fonte: `ritual.mjs:247–351`.

**Correção:** preparar preview completo antes da aprovação; registrar hashes de base, proposta, raiz e versão; journal durável antes de escrever; aplicar por operação idempotente e recuperar interrupções na inicialização. Alteração externa exige conflito explícito, nunca sobrescrita automática. Não registrar “rollback concluído” quando alguma reversão falhou.

**Aceite:** preservação de dossiê personalizado, crash real de subprocesso entre arquivos, falha durante instalação de skill, conflito de rollback e recuperação após reinício.

### P1 — novos especialistas invisíveis na Colmeia

**Reproduzido.** Com catálogo Colmeia existente e um sistema inventory novo, `artifice-inventory` é proposto e instalado em `.agents/skills`, mas não aparece em `loadCatalog(root).agents`.

Fontes: `ritual.mjs:205–245`; `importer.mjs`.
A preservação do catálogo original funciona, mas falta uma composição de catálogos que inclua as novas definições aprovadas.

**Correção:** acervo complementar versionado com precedência explícita, aliases e conflitos; unir Colmeia + extensões + núcleo geral sem alterar os IDs originais. Separar skill, definição de agente e instância. Não transformar qualquer skill importada automaticamente em mago executável.

**Aceite:** original byte a byte preservado, um coordenador, novo especialista visível na busca/painel/delegação, origem e disponibilidade corretas; reimportação sem duplicatas.

### P1 — dossiês novos não carregam metadados operacionais

**Reproduzido.** Dossiê gerado pela Fundação entra no índice com `paths: []` e `reviewedCommit: null`, embora o Markdown contenha caminhos e revisão descritivos.

Fontes: `ritual.mjs:formatDossierMarkdown`; `knowledge.mjs:index`, que faz associação específica com o catálogo Colmeia.

**Correção:** contrato canônico JSON/sidecar ou frontmatter realmente interpretado; incluir systemId, paths, dependências, revisão Git e fingerprint do trabalho inspecionado. O índice deve consumir o mesmo contrato para todos os catálogos.

**Aceite:** mudar arquivo do sistema marca somente dossiês relacionados; rename/delete/untracked e dependência transitiva cobertos; revisão exige evidência; reindexação mantém equivalência.

### P1 — Fundação concluída sem discovery no host

**Reproduzido.** `confirmFoundationActivation` sem IDs retorna `stage: completed`. A UI envia apenas uma nota padrão de confirmação. As disponibilidades individuais continuam “não confirmadas”, mas o estágio geral comunica conclusão prematura.

Também observado: o núcleo universal entra no catálogo, mas não é materializado pelo mesmo loop de especialistas. No projeto vazio, não é criado `.agents/skills/guild.archmage/SKILL.md`. Isso pode ser política de execução pelo agente principal, mas precisa estar explícito e verificado.

Fontes: `ritual.mjs:354–375`; `FoundationPanel.tsx`.

**Correção:** separar `materialized`, `awaiting_host_discovery`, `partially_confirmed` e `completed`; IDs confirmados devem pertencer ao conjunto instalado, com versão/hash e evidência. Definir quando Arquimago é papel do agente principal e quando é definição própria do host. Uma skill não comprova subagente disponível.

**Aceite:** zero IDs não conclui; ID desconhecido rejeitado; mudança de versão invalida confirmação; UI mostra cobertura e evidência, sem texto automático falso.

### P1 — inventário incompleto ou incorreto sem sinalização suficiente

**Reproduzido:** `src/core` e `packages/core` são agrupados no mesmo ID `core`, mantendo só uma raiz. Regra `.gitignore` `src/private/**` não exclui o arquivo dessa pasta.

**Código:** `readBounded` usa `readFileSync` no arquivo inteiro antes de cortar o buffer. O orçamento limita o trecho devolvido, não a leitura física. O compositor usa `significantSystems.slice(0, 12)`. Reconhecimento chama descoberta novamente; comparação com baseline não significa varredura incremental com cache.

Fonte: `foundation/discovery.mjs`, `guild-composer.mjs:195–198`, `reconnaissance.mjs`.

**Correção:** IDs por caminho/namespace, parser de ignore confiável, leitura limitada por descritor, limites validados na API, status de truncamento e paginação. Priorizar pontos de entrada; limitar saída sem ocultar sistemas. Cache por hash e invalidação seletiva; ausência numa amostra truncada não deve sugerir aposentadoria.

**Aceite:** monorepo homônimo, glob/nested ignore, arquivo grande, limite de memória, 13+ sistemas, orçamento esgotado e ausência de falsos retiros.

### P1 — falta um contrato para incorporar a análise do Arquimago

**Lacuna funcional identificada.** A skill orienta investigação, mas `propose_foundation` recompõe a proposta por heurística. Falta interface estruturada para registrar refinamentos semânticos do Arquimago com evidências e revisão.

**Correção:** adicionar revisão de proposta: responsabilidades, fronteiras, contratos, relações e justificativa de cada especialista; registrar autor, evidências, hash-base e versão. Permitir atualizar/reutilizar antes de criar. Não executar modelo no serviço.

**Aceite:** Arquimago corrige um agrupamento equivocado por meio do MCP; diff chega à aprovação e à materialização; nenhuma edição manual paralela se perde.

### P1/P2 — persistência visual, replay e respostas atrasadas

**Riscos identificados por leitura; não reproduzidos no navegador nesta rodada.**
- `POST /api/world/layout` faz upsert sem comparar revisão anterior; duas abas podem substituir layout novo por antigo.
- `App.tsx` mantém catálogo/conhecimento/layout atuais ao carregar snapshot histórico; falta versão histórica ou aviso inequívoco.
- Callback SSE busca snapshot sem vincular resposta ao projeto/geração de requisição; uma resposta atrasada pode chegar após troca de projeto ou entrada em replay.
- Fundação em replay consulta estado atual, apesar de desabilitar botões.

**Correção:** compare-and-swap por revisão, schema e projeto; histórico de layouts ou identificação explícita da diferença histórica; guards de projeto/cursor/geração e cancelamento em todas as consultas relevantes. Persistência não pode ser acionada por replay.

**Aceite:** duas abas concorrentes, resposta lenta do projeto A após selecionar B, evento em voo ao entrar no replay, Fundação histórica e retorno ao vivo.

## 5. Plano executável

| Etapa | Implementação | Critério para avançar |
|---|---|---|
| A — contenção | proteção de caminhos, preview/hash da proposta, conflito de personalizações e journal completo da Fundação | reproduções P0 viram testes verdes em Linux/Windows; nenhuma escrita externa |
| B — acervo único | composição Colmeia/extensões, identidade agente/skill/run, dossiês indexáveis e núcleo universal explícito | especialista instalado aparece em todos os consumidores; zero coordenadores duplicados |
| C — descoberta e análise | IDs sem colisão, ignore completo, orçamento real, cache/paginação e revisão semântica via MCP | inventário parcial é declarado; Arquimago refina proposta com evidência |
| D — ativação real | lifecycle de host, confirmação por IDs/versões, seleção/diff na UI e retomada idempotente | nenhum completed sem critérios; progresso mostra a etapa pendente |
| E — coerência visual | layout com revisão, projeto/cursor em respostas, replay histórico e erros de persistência visíveis | testes concorrentes e E2E não misturam estados nem projetos |
| F — assets e QA | incorporar ZIPs fornecidos, harmonizar semanticamente, validar animações/atlas e revisar amostras | fontes rastreáveis e sprites realmente usados pelo renderer; aprovação visual |
| G — piloto e release | Antigravity real, Fundação no Fragmentos, missão, pergunta/ack, Academia, reinício, instalação/update/rollback | evidência do host + CI verde + revisão antes de merge/release |

Ordem: A → B → C → D; E pode avançar após os contratos de A; F não bloqueia correções técnicas; G somente após A–F. Cada etapa deve gerar PR curto ou commit revisável, testes e atualização factual do checklist. Branch sugerida: `magicarchive-v0.7.2-foundation-hardening`, baseada no HEAD atual da v0.7.1, conferido novamente antes de começar.

## 6. Assets enviados — já disponíveis, não pedir novamente

Foram fornecidos neste chat:
- `kenney_tiny-dungeon.zip`
- `0x72_DungeonTilesetII_v1.7.zip`
- `kenney_tiny-town.zip`

O relatório atual da branch afirma que esses ZIPs não estavam no ambiente do Antigravity e que o novo acervo foi produzido deterministicamente pela Forja. Portanto, existir uma Forja não significa que os sprites enviados tenham sido incorporados.

Transferir os originais ao ambiente de implementação, registrar SHA-256/licença/proveniência, executar o importador e conferir se os assets entram no atlas consumido pelo renderer. Manter fontes intactas. Preservar a direção aprovada no plano mais recente: 0x72 como base de personagens animados/arquitetura, Kenney como suprimento de objetos/exterior, com harmonização. Não misturar estilos apenas para usar todos os arquivos.

QA: oito famílias reconhecíveis por silhueta/acessório, leitura/escrita sem animação fictícia de trabalho, pivôs e footprints, ausência de cortes/bleed, exemplos em 1x/2x/3x, controles temáticos legíveis, teclado/toque/200% de zoom. Contagem de frames não é aprovação de qualidade. Não são necessários outros assets ou compras neste momento.

## 7. Piloto real e medição

1. Instalar numa pasta de teste Windows com espaços/acentos; manter backups e validar atualização/rollback.
2. Registrar versão do Antigravity; validar plugin, MCP e discovery pelo mecanismo efetivamente suportado.
3. Executar `/magicarchive-bootstrap` em cópia do Fragmentos. Examinar Colmeia existente, proposta adaptada e mapa; não mudar gameplay.
4. Conferir diff, aprovar a proposta concreta, materializar, reiniciar e retomar. Confirmar apenas definições encontradas no host.
5. Fazer missão curta com busca seletiva → tarefa → checker pertinente → evidência → revisão → atualização do dossiê → fechamento.
6. Exercitar pergunta/resposta/ack sem dupla execução, candidata/instalação/ativação, projeto secundário isolado e replay.
7. Unity real somente quando configurado: compilação e testes/contratos separados; indisponível nunca conta como passou.
8. Medir geração, simulação e renderização separadamente; o tempo do step da simulação não prova FPS de render. Medir também p95 evento→UI, memória, 30/100 avatares e baixo movimento.
9. Benchmark de eficiência com tarefas comparáveis, correções e revisão humana. Tokens apenas se o host informar; sem inferir custo por bytes.

MCP App e elicitation nativos continuam condicionados à capacidade real do host. Outros executores permanecem fora do escopo.

## 8. Definição de pronto e instrução para o Antigravity

Pronto para piloto: P0 corrigidos; Colmeia/extensões/dossiês coerentes; proposta revisável e recuperável; estados de disponibilidade honestos; CI Ubuntu/Windows e regressões verdes.
Pronto para release estável: piloto documentado, host real, QA visual/acessível, instalação e rollback reais, limites conhecidos publicados. Não atribuir percentual global de conclusão com base em contagem de arquivos ou testes.

### Prompt de execução

> Continue o MagicArchive a partir da branch magicarchive-v0.7.1, conferindo o HEAD antes de alterar. Use esta auditoria e o plano v0.7.1 como contratos complementares. Crie uma branch de estabilização v0.7.2; não faça merge automático na main. Comece reproduzindo a escrita via symlink, sobrescrita de dossiê, especialista ausente da Colmeia, dossiê sem paths/revisão e completed sem discovery. Implemente as etapas A–G por entregas pequenas com testes positivos/negativos. Preserve o mundo contínuo, a Forja, os IDs existentes e a gameplay. Integre os ZIPs já fornecidos sem substituir a procedência dos originais. O Arquimago faz a análise semântica no Antigravity; o serviço local só inventaria, persiste e verifica. Mostre diff da proposta antes de aplicar, preserve personalizações, registre recuperação e confirme apenas capacidades observadas. Atualize checklist e documentação com testes realmente executados; mantenha pendentes os aceites de host que não puder executar.
