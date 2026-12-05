# MagicArchive v0.8.0 — Fundação Semântica e Qualidade das Entidades (Relatório Comparativo)

## 1. Resumo Executivo

A v0.8.0 transforma o processo de instalação e constituição da Guilda do MagicArchive de um inventário baseado em nomes de pastas/extensões e templates reduzidos para um pipeline fundamentado em **evidências estruturais reais**, **modelo intermediário unificado**, **geração contextualizada sem perda de informação**, **quality gates determinísticos**, **contratos Unity extensíveis com herança** e **regeneração controlada preservando personalizações**.

O estudo de caso **Fragmentos** (`migracao-magicarchive`) foi utilizado como fixture de regressão e validação externa em cópias temporárias isoladas (sem alterar gameplay nem o repositório de referência). Nenhuma exceção específica ao Fragmentos foi codificada no núcleo.

---

## 2. Achados da Auditoria S0 (v0.7.2) e Causas-Raiz

| Achado observado na v0.7.2 (`fragmentos-tcc` `migracao-magicarchive`) | Causa-raiz identificada | Correção generalizada na v0.8.0 |
| :--- | :--- | :--- |
| `SKILL.md` gerado (`artifice-jogador-habilidades`) com 35 linhas, gatilhos/exclusões vazios (`(nenhum declarado)`) e exemplos genéricos (`Contrato completo com evidências independentes.`) | `ritual.mjs` passava apenas 8 campos reduzidos para `prepareCandidate`, e `templates.mjs` preenchia campos ausentes com boilerplate genérico | `knowledge-model.mjs` gera contrato completo de 12 seções; `ritual.mjs` repassa o contrato completo a `prepareCandidate`; `templates.mjs` elimina boilerplate e exige referências MCP ao dossiê |
| `architecture-map.json` com `edges: []` apesar do acoplamento real entre sistemas (`PlayerCore` -> `ManaControl`, `GerenciarVida`, `PLayer : PlayerCore`, `Hitbox` -> `ValorDano`) | `discovery.mjs` buscava apenas `using ...` ou `import ...` em arquivos sem namespaces (padrão comum em Unity) e lia amostra alfabética limitada | `adapters/csharp-unity.mjs` + `evidence-engine.mjs` indexam tabela global de símbolos, herança, campos serializados e chamadas entre tipos sem exigir namespaces |
| Dossiê `jogador-habilidades.md` listava arquivos alfabéticos (`Andar.cs`, `AnimacaoJogador.cs`, ...) omitindo `PlayerCore.cs` e `PLayer.cs` | `sampleFiles` cortava os 8 primeiros arquivos após `entryPoints` por nome | `discovery.mjs` prioriza arquivos com invariantes, herança/interfaces e campos serializados |
| Divergência entre `MagicArchiveRequiredReferences.json` (`rules[]`) e `ColmeiaRequiredReferences.json` (`contracts[]`); `MagicArchiveReferenceChecker.cs` comparava `comp.GetType().Name == entry.component` | Schema v1 não normalizava `rules[]`, não usava `IsAssignableFrom`, não resolvia namespaces nem detectava coleções/runtime init | `contract-schema.mjs` e `MagicArchiveReferenceChecker.cs` v2 unificam `contracts[]` e `rules[]`, usam `IsAssignableFrom`, detectam ambiguidade homônima, avaliam `collection_non_empty` (`fragmentos[0]`) e reportam `MagicArchiveCoverage` |
| Falta de distinção entre campo obrigatório no Inspector (`fragmentos`) e campo inicializado em runtime (`fragmentoAtual = fragmentos[0]` em `Awake`) | Ausência de análise de inicialização em ciclo de vida | `csharp-unity.mjs` identifica atribuições em `Awake`/`Start`/`OnEnable` como `runtime_initialized` e acessos não protegidos `[0]` como `collection_non_empty` (`inspector_required`) |

---

## 3. Comparativo Quantitativo Observado: v0.7.2 vs v0.8.0 (Fixture Isolada do Fragmentos)

Medições executadas em cópia temporária isolada de `fragmentos-tcc` (`migracao-magicarchive`):

| Indicador | v0.7.2 (publicado) | v0.8.0 (gerado no mesmo código-fonte) | Observação |
| :--- | :---: | :---: | :--- |
| Sistemas descobertos (`nodes`) | 3 (após revisão manual) | 11 | Descoberta automática de `Momo`, `Hub`, `Controles`, `Oponentes`, `Poderes`, `Efeitos`, `GameManegment`, `Interfaces`, `NavMeshPlus-master`, etc. |
| Símbolos estruturais indexados | 0 | 139 | Classes, interfaces, structs, hooks de ciclo de vida e campos serializados |
| Evidências rastreáveis (`ev:*`) | 0 | 355 | Cada evidência com ID, tipo, caminho, símbolo, linha, revisão Git, fingerprint, método e confiança |
| Arestas no grafo (`edges`) | 0 | 49 | 49 `confirmed_semantic`, 0 `heuristic_unconfirmed` |
| Estado de investigação do grafo | Não declarado | `complete` | Distingue `complete`, `partial`, `not_analyzed` e `no_relations_in_scope` |
| Propostas de contrato derivadas de invariantes | 0 | 101 | Propostas com `evidenceIds`, separando `inspector_required`, `runtime_initialized` e `optional` |
| Quality Gates (bloqueios / avisos / lacunas) | Inexistente | 0 bloqueios / 1 aviso / 0 lacunas | Bloqueios impedem materialização; lacunas são explicitadas sem invenção de conteúdo |
| Exemplos genéricos na skill do jogador | Sim (2 frases boilerplate) | Não (0) | Cenários ancorados em símbolos/contratos reais |
| Cobertura do verificador `unity-contract-json` | Apenas validação sintática JSON | `passed` · avaliou `PLayer`, `PlayerCore`, `Hitbox` | Herança `PLayer : PlayerCore` e `rules[]` (`fragmentos[0]`) validados estaticamente |
| Bytes lidos na descoberta | N/D no artefato | 321.665 bytes | Dentro do orçamento padrão de 512 KB com cache incremental |

---

## 4. Critério Final de Aceite (Tarefa Representativa em `PlayerCore` / `PLayer`)

Validado de forma automatizada em `tests/v080-generalization-matrix.test.mjs`:

1. **Identificar arquivos e símbolos pertinentes:** A skill `.agents/skills/artifice-momo/SKILL.md` referencia explicitamente `Assets/Scripts/Momo/PlayerCore.cs`, `PLayer.cs`, `PlayerCore` e `PLayer` na seção `Escopo permitido`.
2. **Consultar conhecimentos necessários:** `search(root, 'PlayerCore fragmentos')` e `readKnowledge(..., { section: 'Contratos' })` recuperam seletivamente apenas a seção relevante de `docs/magicarchive/dossiers/momo.md` sem inflar contexto.
3. **Reconhecer dependências e contratos afetados:** `architecture-map.json` expõe a aresta tipada `momo -> controles`, e `suggestSpecialist` seleciona `artifice-momo` com justificativa determinística.
4. **Propor procedimento específico:** `SKILL.md` contém procedimento numerado contextualizado em `## Procedimento acionável` e cenários concretos vinculados a `PlayerCore.fragmentos`.
5. **Selecionar verificações adequadas:** `suggestCheckersWithReasons` recomenda `unity-contract-json`, `unity-duplicate-guid`, `unity-asmdef-dependencies` e `knowledge-integrity`.
6. **Registrar resultados e limitações:** `runChecker(root, 'unity-contract-json')` retorna `coverage.isCompleteProjectValidation = false` e lista explicitamente verificações não executadas (Unity Editor batchmode, compilação C#, EditMode/PlayMode).
7. **Sinalizar documentos que precisam de atualização:** Após alteração em `PlayerCore.cs`, `stale(root)` marca `docs/magicarchive/dossiers/momo.md` com `needsReview: true`, `stalenessKind: 'fingerprint_changed'` e nota de inspeção proporcional.

---

## 5. Generalização (Matriz de 11 Cenários)

Todos os 11 cenários em `tests/v080-generalization-matrix.test.mjs` passaram:
1. Projeto vazio (`compact`, 0 especialistas arbitrários).
2. Unity pequeno.
3. Unity multi-pasta com dependências cruzadas.
4. Unity com herança (`HeroUnit : BaseUnit`), coleção serializada e inicialização em `Awake`.
5. Aplicação TypeScript/React/Node com imports relativos resolvidos.
6. Projeto com skills pré-existentes (`skill_only` preservada sem conversão indevida).
7. Projeto com documentação incompleta (questões em aberto explícitas em vez de texto inventado).
8. Projeto com relações arquitetônicas ambíguas (`inferred_unconfirmed` + `heuristic_unconfirmed`).
9. Projeto parcialmente indexado (`maxTotalReadBytes: 512` -> `investigationState: 'partial'` e `acceptable_gap`).
10. Projeto com personalizações manuais (preservadas por padrão na regeneração controlada).
11. Regeneração a partir de Fundação v0.7.1/v0.7.2 (upgrade atômico via journal mantendo skills customizadas).

---

## 6. Limitações Honestas de Ambiente

- **Unity Editor (batchmode / GUI / cenas fechadas / EditMode / PlayMode):** Não há execução real do binário do Unity Editor neste ambiente; o pacote `integrations/unity/com.taverna.magicarchive.editor` foi validado por análise estática, inspeção de schema e testes do bridge Node (`not_executed` honesto quando o Editor está ausente). Compilação C# dentro do Unity Editor e execução de cenas/prefabs permanecem **pendentes de execução real no Unity**.
- **Descoberta ativa no Antigravity (host real):** O fluxo de confirmação no host (`confirmFoundationActivation`) exige evidência observável real no host; nenhuma ativação real do Antigravity foi simulada ou certificada sem execução no host.
