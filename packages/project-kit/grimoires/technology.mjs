import { defineCompetency } from './schema.mjs';

export const TECHNOLOGY_COMPETENCIES = [
  defineCompetency({
    id: 'tech:csharp',
    layer: 'technology',
    version: '1.0.0',
    title: 'C# 9.0 / .NET Standard 2.1 (Compatível com Unity LTS e .NET)',
    appliesTo: ['csharp', 'unity'],
    tags: ['csharp', 'dotnet', 'types', 'allocations', 'interfaces', 'events', 'unity'],
    provenance: {
      source: 'Microsoft C# Language Specification & Unity C# Scripting Reference',
      verifiedAgainst: 'C# 9.0 (Unity 2022.3 LTS / .NET Standard 2.1)',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Domínio prático de C# para motores de jogo e serviços: semântica valor vs referência, alocação em heap, interfaces e eventos, nullability e interação com runtime Unity (C# 9.0 / .NET Standard 2.1).',
    mentalModel:
      'Em C#, classes residem no heap gerenciado (GC) enquanto structs e tipos primitivos copiam por valor e podem viver na stack ou embutidos em arrays/objetos. Em Unity 2022.3 LTS, o compilador suporta até C# 9.0 (sem recursos exclusivos de C# 10/11/12 como file-scoped namespaces, global usings, required members ou primary constructors em classes).',
    implementationPatterns: [
      {
        name: 'Contratos por Interface e Desacoplamento de Eventos',
        guidance: 'Expor contratos pequenos (`IHabilidade`, `IDanoAplicavel`) e usar `event Action<T>` ou `UnityEvent` com assinatura/desinscrição simétrica.',
        whenToUse: 'Quando múltiplos scripts ou sistemas consomem uma capacidade sem conhecer a classe concreta.'
      },
      {
        name: 'Separação Lógica Pura vs Camada de Engine',
        guidance: 'Extrair regras puras (cálculo de dano, cooldown, validação de estado) para classes/structs C# sem herdar de `MonoBehaviour` quando precisarem de testes rápidos.',
        whenToUse: 'Quando regras de negócio precisam de testes determinísticos ou reutilização.'
      },
      {
        name: 'Guarda de Nulo e Contratos de Coleção',
        guidance: 'Validar arrays e coleções antes de indexar (`arr != null && arr.Length > index`) e documentar se o campo é obrigatório no Inspector ou inicializado em runtime.',
        whenToUse: 'Em coleções serializadas ou arrays configurados por cena/prefab.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'event Action<T> (C# puro)',
        alternative: 'UnityEvent (serializável)',
        criteria: 'Usar `event Action<T>` para comunicação entre scripts por código (menor alocação e refactor seguro via IDE); usar `UnityEvent` apenas quando designers precisam ligar callbacks no Inspector.'
      },
      {
        option: 'struct readonly',
        alternative: 'class imutável',
        criteria: 'Usar `struct` pequeno (<= 16–32 bytes) em dados transitórios frequentes (ex.: payload de dano/hit) para evitar pressão de GC; usar `class` para entidades com identidade mutável.'
      }
    ],
    examples: [
      {
        title: 'Contrato de evento com limpeza segura e compatível com C# 9.0',
        language: 'csharp',
        description: 'Evita leaks de assinatura em recargas de cena ou objetos destruídos.',
        code: [
          'using System;',
          '',
          'namespace Projeto.Contratos',
          '{',
          '    public interface IHabilidade',
          '    {',
          '        bool PodeExecutar(float manaAtual);',
          '        void Executar();',
          '    }',
          '',
          '    public readonly struct DanoPayload',
          '    {',
          '        public readonly int Quantidade;',
          '        public readonly bool Critico;',
          '        public DanoPayload(int quantidade, bool critico)',
          '        {',
          '            Quantidade = quantidade;',
          '            Critico = critico;',
          '        }',
          '    }',
          '}'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Recursos de C# 10+ em Unity 2022.3',
        risk: 'Uso de `namespace Foo;` (file-scoped), `required` ou `record struct` causa erro de compilação no Unity 2022.3 LTS.',
        remedy: 'Restringir sintaxe a C# 9.0 e APIs de .NET Standard 2.1 quando alvo for Unity 2022.3.'
      },
      {
        name: 'LINQ e Alocações em Loops por Frame',
        risk: '`.Where().ToList()`, closures e concatenação de strings dentro de `Update`/`FixedUpdate` geram coletas de GC e engasgos.',
        remedy: 'Usar loops `for`, coleções pré-alocadas (`Clear()` + reuso) ou buffers `NonAlloc`.'
      },
      {
        name: 'Operadores `?.` e `??` em UnityEngine.Object',
        risk: 'Em objetos destruídos pelo Unity, o wrapper C# ainda não é `null` CLR (`== null` retorna true, mas `?.` e `??` ignoram a sobrecarga de `UnityEngine.Object`).',
        remedy: 'Usar `if (obj != null)` ou `if (obj)` explícito para subclasses de `UnityEngine.Object`.'
      }
    ],
    performance: [
      'Evitar boxing de enums/structs em chamadas genéricas sem restrição ou `Dictionary<Enum, ...>` sem comparador customizado.',
      'Reutilizar `List<T>` e arrays em hot paths de gameplay e IA.'
    ],
    testing: [
      'Cobrir classes/structs C# puros com testes NUnit (EditMode no Unity ou `dotnet test` quando isolado da engine).',
      'Testar limites de coleção (vazia, nula, índice fora de faixa) e transições de estado.'
    ],
    limitations:
      'Versões mais novas do Unity (Unity 6+) ou projetos .NET 8/9 puros suportam recursos mais recentes de C#; confirmar versão do compilador detectada antes de usar sintaxe além de C# 9.0.',
    versionCompatibility: [
      'Unity 2022.3 LTS: C# 9.0 / .NET Standard 2.1 (sem C# 10+ file-scoped namespaces).',
      '.NET 6/8/9 standalone: C# 10–13 conforme TargetFramework.'
    ],
    technicalReferences: [
      {
        title: 'Unity 2022.3 — C# compiler & .NET profile support',
        source: 'Unity Documentation',
        note: 'Suporte oficial a C# 9.0 e .NET Standard 2.1 em Unity 2022.3 LTS.'
      },
      {
        title: 'C# 9.0 Language Specification',
        source: 'Microsoft Learn',
        note: 'Semântica de tipos, interfaces, delegates e compatibilidade.'
      }
    ]
  }),

  defineCompetency({
    id: 'tech:unity',
    layer: 'technology',
    version: '1.0.0',
    title: 'Unity Architecture, Serialização, GUIDs e Assembly Definitions',
    appliesTo: ['unity'],
    tags: ['unity', 'prefabs', 'serialization', 'meta', 'guid', 'asmdef', 'scriptableobject'],
    provenance: {
      source: 'Unity Manual (Serialization, Meta Files, Assembly Definitions)',
      verifiedAgainst: 'Unity 2022.3 LTS',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Fundamentos estruturais de projetos Unity: integridade de GUIDs em `.meta`, regras do serializador Unity, fronteiras `.asmdef`, ScriptableObjects vs MonoBehaviours e validação de referências.',
    mentalModel:
      'O Unity liga cenas e prefabs a scripts C# por GUID armazenado no arquivo `.cs.meta`, nunca pelo caminho do arquivo. Campos são serializados por nome exato e visibilidade (`public` ou `[SerializeField]`). Fronteiras de compilação e isolamento Runtime vs Editor dependem de `.asmdef` ou da pasta especial `Editor/`.',
    implementationPatterns: [
      {
        name: 'Evolução Segura de Campos Serializados',
        guidance: 'Ao renomear campo `[SerializeField]` já usado em cenas/prefabs, aplicar `[FormerlySerializedAs("nomeAntigo")]` do namespace `UnityEngine.Serialization`.',
        whenToUse: 'Sempre que renomear campo serializado em MonoBehaviour ou ScriptableObject existente.'
      },
      {
        name: 'Separação Runtime vs Editor por Pasta/Asmdef',
        guidance: 'Manter scripts que importam `UnityEditor` exclusivamente dentro de `Assets/.../Editor/` ou assembly `Editor` (`includePlatforms: ["Editor"]`).',
        whenToUse: 'Em qualquer ferramenta de validação, menu ou inspetor customizado.'
      },
      {
        name: 'ScriptableObject para Dados Imutáveis Compartilhados',
        guidance: 'Usar `ScriptableObject` para configurações/catálogos de leitura compartilhados entre prefabs; nunca guardar estado mutável de sessão neles sem reset explícito.',
        whenToUse: 'Para tabelas de habilidades, parâmetros de inimigos ou configs de nível.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'MonoBehaviour em Prefab',
        alternative: 'ScriptableObject de dados',
        criteria: 'Usar `MonoBehaviour` para comportamento acoplado a Transform/Cena/Ciclo de Vida; usar `ScriptableObject` para dados compartilháveis ou estratégias stateless.'
      },
      {
        option: 'Referência explícita no Inspector',
        alternative: 'GetComponent / resolução em Awake',
        criteria: 'Exigir no Inspector apenas dependências externas/assets (prefabs, sprites, dados); resolver componentes irmãos no mesmo GameObject via `GetComponent` em `Awake`.'
      }
    ],
    examples: [
      {
        title: 'Renomeação segura preservando dados de cena/prefab',
        language: 'csharp',
        description: 'Preserva valores já serializados em `.unity` e `.prefab`.',
        code: [
          'using UnityEngine;',
          'using UnityEngine.Serialization;',
          '',
          'public class ConfigPoder : MonoBehaviour',
          '{',
          '    [FormerlySerializedAs("custoMana")]',
          '    [SerializeField] private float manaCost = 10f;',
          '}'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Mover Script sem `.meta` ou Duplicar `.meta`',
        risk: 'Quebra silenciosamente referências em prefabs e cenas (`Missing (Mono Script)`).',
        remedy: 'Sempre mover/renomear o par `.cs` + `.cs.meta` e rodar `unity-duplicate-guid`.'
      },
      {
        name: 'Assumir Serialização de Interfaces ou Dicionários',
        risk: 'O serializador padrão do Unity não serializa interfaces C# diretamente nem `Dictionary<K,V>`.',
        remedy: 'Serializar `MonoBehaviour`/`ScriptableObject` ou usar `[SerializeReference]` apenas quando necessário e validado.'
      },
      {
        name: 'Usar `UnityEditor` em Script Runtime',
        risk: 'Compila no Editor mas falha ao gerar build standalone (`BuildPlayer`).',
        remedy: 'Isolar código de editor em `Assets/Editor/` ou proteger apenas se estritamente necessário com `#if UNITY_EDITOR`.'
      }
    ],
    performance: [
      'Cachear `GetComponent<T>()` em `Awake()` em vez de chamar em `Update()` ou colisões repetidas.',
      'Evitar `GameObject.Find` / `FindObjectOfType` em runtime frequente.'
    ],
    testing: [
      'Validar GUIDs duplicados (`unity-duplicate-guid`), dependências `.asmdef` (`unity-asmdef-dependencies`) e contratos JSON (`unity-contract-json`).',
      'Testar carregamento de cenas/prefabs no Unity Editor antes de declarar integridade de referências.'
    ],
    limitations:
      'Verificadores estáticos do MagicArchive inspecionam `.cs`, `.meta`, `.asmdef`, `.unity` e `.prefab` em texto/YAML, mas não executam compilação Roslyn/Unity Player ou PlayMode sem autorização e Unity Editor local.',
    versionCompatibility: ['Unity 2021.3 LTS / 2022.3 LTS / Unity 6 (YAML serialization v2, `.asmdef`, `.meta` GUIDs).'],
    technicalReferences: [
      {
        title: 'Unity Manual — Script Serialization & FormerlySerializedAs',
        source: 'Unity Documentation',
        note: 'Regras oficiais de serialização de campos e preservação de dados em cenas/prefabs.'
      },
      {
        title: 'Unity Manual — Assembly Definitions (.asmdef) & Special Folders',
        source: 'Unity Documentation',
        note: 'Isolamento de código Editor vs Runtime e prevenção de ciclos.'
      }
    ]
  }),

  defineCompetency({
    id: 'tech:unity-lifecycle',
    layer: 'technology',
    version: '1.0.0',
    title: 'Unity Execution Order, Ciclo de Vida e Estado de Runtime',
    appliesTo: ['unity'],
    tags: ['unity', 'lifecycle', 'awake', 'start', 'update', 'fixedupdate', 'coroutines', 'domain-reload'],
    provenance: {
      source: 'Unity Manual — Order of Execution for Event Functions',
      verifiedAgainst: 'Unity 2022.3 LTS',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Ordem determinística de callbacks Unity (`Awake` -> `OnEnable` -> `Start` -> `FixedUpdate` -> `Update` -> `LateUpdate` -> `OnDisable` -> `OnDestroy`), inicialização segura, física vs frame rate, corrotinas e recarga de domínio.',
    mentalModel:
      '`Awake` inicializa o estado interno e referências locais do próprio objeto antes que outros objetos rodem `Start`. `OnEnable`/`OnDisable` gerenciam assinaturas de eventos em ciclos de ativação/pooling. `FixedUpdate` avança em passo fixo de física, enquanto `Update` roda por frame de renderização.',
    implementationPatterns: [
      {
        name: 'Inicialização em Duas Fases (Awake interno, Start externo)',
        guidance: 'Resolver `GetComponent` e estruturas próprias em `Awake`; ler estado de outros componentes/singletons apenas em `Start` ou sob demanda.',
        whenToUse: 'Sempre que um componente depende de outro inicializado na mesma cena.'
      },
      {
        name: 'Assinatura Simétrica OnEnable / OnDisable',
        guidance: 'Inscrever listeners em `OnEnable` e remover obrigatoriamente em `OnDisable` (não apenas `OnDestroy`), suportando pooling e desativação.',
        whenToUse: 'Em qualquer `MonoBehaviour` que assine eventos C# ou estáticos.'
      },
      {
        name: 'Reset Explícito de Estado Estático para Reload Rápido',
        guidance: 'Evitar `static` mutável para estado de gameplay; quando inevitável, resetar via `[RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]`.',
        whenToUse: 'Em projetos que usam Enter Play Mode Options (Domain Reload desabilitado) ou recarregam cenas.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Corrotina (`StartCoroutine`)',
        alternative: 'Timer float em `Update` / Máquina de Estados',
        criteria: 'Usar `Update` + timer para cooldowns simples que precisam sobreviver à desativação parcial ou ser inspecionáveis; usar corrotinas para sequências temporizadas curtas atentando que param quando o GameObject é desativado.'
      },
      {
        option: 'FixedUpdate + Rigidbody2D/3D',
        alternative: 'Update + Transform.Translate',
        criteria: 'Usar `FixedUpdate` para forças, velocidades e colisões físicas (`Time.fixedDeltaTime`); nunca misturar manipulação direta de `Transform` com corpo físico dinâmico sem necessidade.'
      }
    ],
    examples: [
      {
        title: 'Limpeza de estado estático com Domain Reload desativado',
        language: 'csharp',
        description: 'Previne inventário ou placar residual entre sessões Play no Editor.',
        code: [
          'using UnityEngine;',
          '',
          'public class SessionState : MonoBehaviour',
          '{',
          '    public static int ActiveItems;',
          '',
          '    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]',
          '    private static void ResetStatics()',
          '    {',
          '        ActiveItems = 0;',
          '    }',
          '}'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Leitura de Dependência Externa em Awake',
        risk: 'A ordem de `Awake` entre GameObjects distintos não é garantida sem `[DefaultExecutionOrder]`, gerando `NullReferenceException` intermitente.',
        remedy: 'Mover leitura entre objetos para `Start` ou inicialização preguiçosa/evento.'
      },
      {
        name: 'Corrotina com `new WaitForSeconds(...)` em Loop',
        risk: 'Aloca objeto gerenciado a cada iteração; além disso, corrotinas não completam `finally` se o GameObject for desativado no meio.',
        remedy: 'Cachear `WaitForSeconds` ou usar timer simples em `Update` com limpeza garantida em `OnDisable`.'
      },
      {
        name: 'Physics/Input divididos de forma inconsistente',
        risk: 'Ler `Input.GetKeyDown` dentro de `FixedUpdate` perde cliques de um frame.',
        remedy: 'Capturar entradas instantâneas em `Update` e aplicar movimento físico em `FixedUpdate`.'
      }
    ],
    performance: [
      'Não manter `Update()` vazio em centenas de componentes (Unity ainda invoca o bridge nativo->gerenciado).',
      'Cachear `WaitForSeconds` ou preferir contadores escalares em estados frequentes.'
    ],
    testing: [
      'Testar sequência `Awake` -> `OnEnable` -> `Start` -> `OnDisable` -> `OnDestroy` em PlayMode Tests quando ambiente Unity estiver autorizado.',
      'Executar `unity-lifecycle-signals` para detectar padrões estáticos arriscados (`static`, `Awake` vs `Start`, `Input` em `FixedUpdate`).'
    ],
    limitations:
      'Inspeção estática detecta assinaturas de métodos e heurísticas de inicialização, mas não garante a ordem real de execução em cena sem Script Execution Order do projeto e PlayMode.',
    versionCompatibility: ['Unity 2020.3+ / 2022.3 LTS / Unity 6 (Enter Play Mode Options, RuntimeInitializeOnLoadMethod).'],
    technicalReferences: [
      {
        title: 'Unity Manual — Order of execution for event functions',
        source: 'Unity Documentation',
        note: 'Sequência oficial Awake, OnEnable, Start, FixedUpdate, Update, LateUpdate, OnDisable, OnDestroy.'
      },
      {
        title: 'Unity Manual — Configurable Enter Play Mode (Domain Reload)',
        source: 'Unity Documentation',
        note: 'Comportamento de campos static e RuntimeInitializeOnLoadMethod.'
      }
    ]
  }),

  defineCompetency({
    id: 'tech:unity-editor-tooling',
    layer: 'technology',
    version: '1.0.0',
    title: 'Unity Editor Tooling, AssetDatabase e Validadores Não-Destrutivos',
    appliesTo: ['unity', 'editor_tooling'],
    tags: ['unity-editor', 'assetdatabase', 'menuitem', 'editorwindow', 'prefabutility', 'validator'],
    provenance: {
      source: 'Unity Manual — Extending the Editor & AssetDatabase API',
      verifiedAgainst: 'Unity 2022.3 LTS',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Construção de ferramentas no Unity Editor: isolamento de `UnityEditor`, menus e janelas (`MenuItem`, `EditorWindow`), inspeção segura via `AssetDatabase` e `PrefabUtility`, regras declarativas em `ProjectSettings` e testes EditMode.',
    mentalModel:
      'Ferramentas de Editor operam sobre ativos persistidos (cenas, prefabs, ScriptableObjects, `.meta`) e NÃO devem entrar em builds de runtime. Um validador confiável separa leitura/diagnóstico (sempre seguro e idempotente) de mutação/correção automática (que exige Undo, `EditorUtility.SetDirty` e confirmação ou batch explícito).',
    implementationPatterns: [
      {
        name: 'Separação Modo Auditoria vs Modo Correção (Dry-Run Seguro)',
        guidance: 'Executar varreduras via `AssetDatabase.FindAssets` / `AssetDatabase.LoadAssetAtPath` em modo somente leitura antes de oferecer botão/comando de correção com `Undo.RecordObject`.',
        whenToUse: 'Em validadores de cena, prefab, GUID ou contratos de referência.'
      },
      {
        name: 'Regras Externas em JSON (`ProjectSettings/`)',
        guidance: 'Desacoplar listas de contratos/regras em `ProjectSettings/*.json` lidas pela ferramenta `Assets/Editor/`, permitindo evoluir regras sem recompilar ou acoplar a gameplay.',
        whenToUse: 'Para validadores reutilizáveis em múltiplos projetos ou times.'
      },
      {
        name: 'Construção de Novas Ferramentas (EditorWindow / CustomEditor / AssetPostprocessor)',
        guidance: 'Isolar lógica de análise em classes C# puras testáveis em EditMode e manter `EditorWindow`/`MenuItem` como camada fina de UI e orquestração.',
        whenToUse: 'Ao criar novos inspetores, assistentes de criação de prefabs, ou pipelines de importação.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'MenuItem estático + relatório no Console/Janela',
        alternative: 'AssetPostprocessor automático em todo import',
        criteria: 'Usar `MenuItem`/`EditorWindow` para auditorias sob demanda ou pesadas; usar `AssetPostprocessor` apenas para regras rápidas e determinísticas de importação sem bloquear o Editor.'
      },
      {
        option: 'PrefabUtility.LoadPrefabContents (isolado)',
        alternative: 'Abrir cena ativa no EditorSceneManager',
        criteria: 'Preferir `LoadPrefabContents` + `UnloadPrefabContents` para inspecionar prefabs sem sujar a cena aberta pelo desenvolvedor.'
      }
    ],
    examples: [
      {
        title: 'Estrutura de nova ferramenta EditMode segura (auditoria sem mutação acidental)',
        language: 'csharp',
        description: 'Padrão limpo para criar um novo validador ou janela no Unity Editor.',
        code: [
          '#if UNITY_EDITOR',
          'using System.Collections.Generic;',
          'using UnityEditor;',
          'using UnityEngine;',
          '',
          'public static class PrefabAuditTool',
          '{',
          '    [MenuItem("Tools/MagicArchive/Auditar Prefabs")]',
          '    public static void AuditAllPrefabs()',
          '    {',
          '        string[] guids = AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" });',
          '        var missing = new List<string>();',
          '        foreach (string guid in guids)',
          '        {',
          '            string path = AssetDatabase.GUIDToAssetPath(guid);',
          '            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(path);',
          '            if (prefab != null && GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(prefab) > 0)',
          '                missing.Add(path);',
          '        }',
          '        Debug.Log($"[Audit] {guids.Length} prefab(s) verificados, {missing.Count} com script ausente.");',
          '    }',
          '}',
          '#endif'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'AssetDatabase.Refresh() ou SaveAssets() em Loop',
        risk: 'Causa reimportações em cascata e trava o Unity Editor.',
        remedy: 'Agrupar edições com `AssetDatabase.StartAssetEditing()` / `StopAssetEditing()` e salvar uma vez ao final.'
      },
      {
        name: 'Alterar Cena Aberta Sem `Undo` ou Sem Avisar',
        risk: 'Destrói trabalho não salvo ou gera diffs sujos em `.unity`/`.prefab`.',
        remedy: 'Sempre usar `Undo.RecordObject` em mutações interativas e separar comandos de leitura de mutação.'
      },
      {
        name: 'Acoplar Validador de Editor a Scripts de Gameplay',
        risk: 'Quebra isolamento e impede reutilização ou builds.',
        remedy: 'Consultar tipos por reflexão/SerializedObject ou regras em `ProjectSettings/`.'
      }
    ],
    performance: [
      'Filtrar `AssetDatabase.FindAssets` por pastas (`new[] { "Assets/Prefabs" }`) e tipo (`t:Prefab`, `t:Scene`) para evitar varrer pacotes externos.',
      'Evitar carregar cenas pesadas quando análise YAML ou `SerializedObject` sobre prefabs resolver o diagnóstico.'
    ],
    testing: [
      'Testar parsers de regras JSON e lógica pura de validação com EditMode Tests (`UnityEngine.TestTools` / NUnit).',
      'Em scripts de Editor que leem `ProjectSettings/`, validar também com `unity-contract-json` e `knowledge-integrity`.'
    ],
    limitations:
      'APIs de `UnityEditor` (`AssetDatabase`, `PrefabUtility`, `EditorSceneManager`) exigem execução dentro do Unity Editor ou batchmode autorizado; fora do Unity só são verificáveis estaticamente.',
    versionCompatibility: ['Unity 2021.3 LTS / 2022.3 LTS / Unity 6 (`UnityEditor` namespace, `SerializedObject`, `PrefabUtility`).'],
    technicalReferences: [
      {
        title: 'Unity Scripting API — AssetDatabase & PrefabUtility',
        source: 'Unity Documentation',
        note: 'Inspeção segura de prefabs e ativos sem corromper cena ativa.'
      },
      {
        title: 'Unity Manual — Special Folders (Editor) & EditMode Tests',
        source: 'Unity Documentation',
        note: 'Isolamento de build e testes unitários no Editor.'
      }
    ]
  }),

  defineCompetency({
    id: 'tech:javascript',
    layer: 'technology',
    version: '1.0.0',
    title: 'JavaScript Moderno & Node.js ESM',
    appliesTo: ['javascript'],
    tags: ['javascript', 'nodejs', 'esm', 'async', 'testing'],
    provenance: {
      source: 'ECMAScript Specification & Node.js LTS Documentation',
      verifiedAgainst: 'Node.js >= 22 ESM',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Desenvolvimento modular em JavaScript/Node.js ESM: fronteiras síncrono/assíncrono, validação de entradas, atomicidade de I/O e testes nativos (`node:test`).',
    mentalModel:
      'Em Node.js, o event loop executa código JS em thread única: operações síncronas pesadas em rotas/serviços bloqueiam todos os clientes. Módulos ESM possuem grafo estático e imutável de importações.',
    implementationPatterns: [
      {
        name: 'Validação de Fronteira e Erros Tipados',
        guidance: 'Validar formatos e caminhos na entrada dos handlers, rejeitando traversal (`..`) e entradas fora do contrato com códigos explícitos.',
        whenToUse: 'Em APIs HTTP, CLIs e ferramentas MCP.'
      },
      {
        name: 'Escrita Atômica e Locks Cooperativos',
        guidance: 'Escrever em arquivo temporário e renomear atomicamente quando persistir estado JSON crítico.',
        whenToUse: 'Ao gravar manifests, catálogos ou bancos locais.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Job assíncrono em background / worker',
        alternative: 'Processamento síncrono no request',
        criteria: 'Usar fila durável/worker para tarefas > 100ms (discovery, análise pesada); manter consultas de status rápidas e não-bloqueantes.'
      }
    ],
    examples: [
      {
        title: 'Teste determinístico com diretório temporário isolado',
        language: 'javascript',
        description: 'Padrão seguro com `node:test` e limpeza garantida.',
        code: [
          "import test from 'node:test';",
          "import assert from 'node:assert/strict';",
          "import { mkdtempSync, rmSync } from 'node:fs';",
          "import { tmpdir } from 'node:os';",
          "import { join } from 'node:path';",
          '',
          "test('isolated workspace test', () => {",
          "  const dir = mkdtempSync(join(tmpdir(), 'ma-test-'));",
          '  try { assert.ok(dir.length > 0); } finally { rmSync(dir, { recursive: true, force: true }); }',
          '});'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Bloquear Event Loop em Endpoints de Status',
        risk: 'Causar timeouts em clientes MCP ou UI durante operações pesadas.',
        remedy: 'Despachar trabalho pesado para worker/fila assíncrona.'
      }
    ],
    performance: ['Evitar leitura repetida de arquivos grandes em loops; fazer cache por hash/mtime quando seguro.'],
    testing: ['Executar `node --test` com fixtures temporárias e asserções estritas (`node:assert/strict`).'],
    limitations: 'Ausência de tipagem estática em JS exige validação explícita de payloads em runtime ou JSDoc/TypeScript.',
    versionCompatibility: ['Node.js 22+ ESM (`node:sqlite`, `node:test`, `import/export`).'],
    technicalReferences: [
      { title: 'Node.js v22 Documentation — ESM & Test Runner', source: 'Node.js Foundation', note: 'Módulos ES e `node:test`.' }
    ]
  }),

  defineCompetency({
    id: 'tech:typescript',
    layer: 'technology',
    version: '1.0.0',
    title: 'TypeScript Strict Modeling & Build Boundaries',
    appliesTo: ['typescript'],
    tags: ['typescript', 'types', 'strict', 'tsconfig'],
    provenance: {
      source: 'TypeScript Handbook',
      verifiedAgainst: 'TypeScript 5.x',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Modelagem estrita com uniões discriminadas, narrowing seguro em fronteiras externas e separação entre tipos de compilação e validação em runtime.',
    mentalModel:
      'Tipos TypeScript desaparecem em runtime; fronteiras externas (APIs, JSON, inputs) ainda exigem validação explícita antes de confiar nos tipos.',
    implementationPatterns: [
      {
        name: 'Uniões Discriminadas para Estados',
        guidance: 'Representar estados mutuamente exclusivos via campo discriminante (`kind`/`status`) evitando flags booleanas combinatórias inválidas.',
        whenToUse: 'Em máquinas de estado, resultados de API e ações de UI.'
      }
    ],
    alternativesAndCriteria: [
      { option: '`unknown` + type guard', alternative: '`any` / type assertion `as`', criteria: 'Sempre usar `unknown` em entradas não confiáveis e estreitar com checagens reais.' }
    ],
    examples: [
      {
        title: 'Result discriminado sem exceções ocultas',
        language: 'typescript',
        description: 'Força tratamento explícito de erro.',
        code: "type Result<T> = { ok: true; value: T } | { ok: false; error: string };"
      }
    ],
    antiPatterns: [
      { name: 'Uso de `any` ou `!` sem guarda', risk: 'Anula segurança de tipos e gera falhas em runtime.', remedy: 'Usar `strict: true` e narrowing explícito.' }
    ],
    performance: ['Evitar tipos condicionais recursivos excessivos que degradam o `tsc`.'],
    testing: ['Executar `tsc --noEmit` além dos testes unitários de runtime.'],
    limitations: 'Typecheck positivo não garante que payloads externos respeitem o schema em runtime.',
    versionCompatibility: ['TypeScript 4.9 / 5.x (`tsconfig.json`).'],
    technicalReferences: [
      { title: 'TypeScript Handbook — Narrowing & Discriminated Unions', source: 'Microsoft', note: 'Modelagem segura de estados.' }
    ]
  }),

  defineCompetency({
    id: 'tech:python',
    layer: 'technology',
    version: '1.0.0',
    title: 'Python Modular, Tipagem e Testes Isolados',
    appliesTo: ['python'],
    tags: ['python', 'typing', 'pytest', 'packaging'],
    provenance: {
      source: 'Python 3 Documentation & PEP 484/621',
      verifiedAgainst: 'Python 3.10+',
      licenseOrOrigin: 'MagicArchive Technical Grimoire',
      authoritative: true
    },
    summary:
      'Estruturação modular em Python com type hints, dataclasses/protocols, ambientes virtuais isolados e suítes `pytest`.',
    mentalModel:
      'Python é dinamicamente tipado em runtime; type hints documentam contratos e permitem checagem estática opcional, enquanto isolamento de dependências e fixtures evita poluição global.',
    implementationPatterns: [
      {
        name: 'Dataclasses e Protocols para Fronteiras',
        guidance: 'Definir estruturas de dados explícitas com `@dataclass` e contratos estruturais com `typing.Protocol`.',
        whenToUse: 'Em pipelines, scripts de build e serviços.'
      }
    ],
    alternativesAndCriteria: [
      { option: '`pathlib.Path`', alternative: 'Manipulação manual de strings de caminho', criteria: 'Preferir `pathlib` para portabilidade Windows/Linux.' }
    ],
    examples: [
      {
        title: 'Contrato estrutural com Protocol',
        language: 'python',
        description: 'Desacopla consumidores sem herança rígida.',
        code: "from typing import Protocol\n\nclass Verifier(Protocol):\n    def run(self, path: str) -> bool: ..."
      }
    ],
    antiPatterns: [
      { name: 'Argumentos mutáveis padrão (`def f(x=[])`)', risk: 'Estado compartilhado entre chamadas.', remedy: 'Usar `None` e inicializar dentro da função.' }
    ],
    performance: ['Preferir geradores e compreensões em grandes volumes de dados.'],
    testing: ['Executar `pytest` com `tmp_path` para isolar sistema de arquivos.'],
    limitations: 'Compatibilidade depende da versão do interpretador e dependências declaradas em `pyproject.toml`.',
    versionCompatibility: ['Python 3.10+ (`pyproject.toml`, `pytest`).'],
    technicalReferences: [
      { title: 'Python 3 Standard Library & Typing', source: 'Python.org', note: 'Dataclasses, pathlib e typing.' }
    ]
  })
];
