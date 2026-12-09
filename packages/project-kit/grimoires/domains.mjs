import { defineCompetency } from './schema.mjs';

export const DOMAIN_COMPETENCIES = [
  defineCompetency({
    id: 'domain:unity-gameplay-abilities',
    layer: 'domain',
    version: '1.0.0',
    title: 'Domínio Unity: Gameplay, Jogador e Sistema de Habilidades',
    appliesTo: ['unity', 'gameplay', 'abilities', 'player'],
    tags: ['unity', 'gameplay', 'abilities', 'mana', 'cooldown', 'input', 'gdd'],
    provenance: {
      source: 'Unity Gameplay Patterns & MagicArchive Pilot Evidence',
      verifiedAgainst: 'Unity 2022.3 LTS / C# 9.0',
      licenseOrOrigin: 'MagicArchive Domain Grimoire',
      authoritative: true
    },
    summary:
      'Construção e evolução de sistemas de jogador e habilidades em Unity: contratos de habilidade, gestão de recursos (mana/cooldown), desacoplamento de input/animação/efeito e extensão para novos poderes respeitando o GDD.',
    mentalModel:
      'Um sistema de habilidades extensível separa: (1) intenção/input do jogador, (2) validação de pré-condições (estado, cooldown, mana/recursos), (3) contrato da habilidade (`IHabilidade` ou equivalente) e (4) execução + feedback (animação, VFX, áudio). Novas habilidades devem implementar o contrato ou estender dados sem transformar o controlador do jogador em um bloco monolítico.',
    implementationPatterns: [
      {
        name: 'Contrato Uniforme para Novas Habilidades',
        guidance: 'Implementar novas habilidades aderindo à interface/contrato de habilidade do projeto (validando custo, cooldown e estado antes do efeito) e registrá-las no catálogo/slot esperado.',
        whenToUse: 'Sempre que adicionar um novo poder, magia ou ação especial do jogador.'
      },
      {
        name: 'Consumo Atômico de Recursos e Cooldown',
        guidance: 'Verificar disponibilidade do recurso (ex.: mana) e estado de bloqueio antes de disparar o efeito; debitar o recurso uma única vez no ponto de confirmação.',
        whenToUse: 'Em habilidades contínuas, projéteis, escudos e teleporte.'
      },
      {
        name: 'Respeito às Decisões de Game Design (GDD)',
        guidance: 'Preservar mecânicas abertas ou decisões do criador (como fragmentos, retorno temporal, progressão) sem inventar regras não especificadas no GDD.',
        whenToUse: 'Sempre que houver lacunas ou decisões explícitas de design documentadas.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Interface de habilidade + MonoBehaviours modulares',
        alternative: 'ScriptableObject Strategy por habilidade',
        criteria: 'Se o projeto já organiza poderes como componentes no jogador/prefab atrás de interface (como `IHabilidade`), preservar essa convenção; usar `ScriptableObject` apenas para parâmetros compartilhados ou quando o projeto adotar essa arquitetura.'
      }
    ],
    examples: [
      {
        title: 'Template de nova habilidade respeitando contrato de mana e estado',
        language: 'csharp',
        description: 'Mostra como construir uma nova habilidade sem acoplar lógica ao loop de movimentação.',
        code: [
          'using UnityEngine;',
          '',
          'public class NovaHabilidadeExemplo : MonoBehaviour',
          '{',
          '    [SerializeField] private float custoMana = 15f;',
          '    [SerializeField] private float cooldownSegundos = 1.5f;',
          '    private float _proximoUso;',
          '',
          '    public bool PodeAtivar(float manaDisponivel)',
          '    {',
          '        return Time.time >= _proximoUso && manaDisponivel >= custoMana;',
          '    }',
          '',
          '    public bool TentarAtivar(ref float manaDisponivel)',
          '    {',
          '        if (!PodeAtivar(manaDisponivel)) return false;',
          '        manaDisponivel -= custoMana;',
          '        _proximoUso = Time.time + cooldownSegundos;',
          '        ExecutarEfeito();',
          '        return true;',
          '    }',
          '',
          '    private void ExecutarEfeito() { /* Efeito específico da habilidade */ }',
          '}'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Mega-Switch de Habilidades no PlayerCore',
        risk: 'Cada nova habilidade exige editar o script central do jogador, elevando regressões de input, animação e física.',
        remedy: 'Despachar via contrato/interface comum mantendo cada habilidade isolada.'
      },
      {
        name: 'Inventar Mecânicas Contrariando o GDD',
        risk: 'Preencher lacunas abertas (ex.: progressão ou mecânica temporal) com suposições não aprovadas.',
        remedy: 'Consultar o GDD/Creator Codex e abrir questão ao usuário quando faltar regra de design.'
      }
    ],
    performance: [
      'Evitar instanciar/destruir efeitos ou projéteis repetidamente sem necessidade quando um pool simples for viável.',
      'Não recalcular buscas de componentes ou `Camera.main` a cada frame de habilidade.'
    ],
    testing: [
      'Testar bordas: mana insuficiente, cooldown ativo, pausa/morte bloqueando ativação e desbloqueio após término.',
      'Ao alterar interface compartilhada entre jogador e outros sistemas, coordenar via Conselho e validar consumidores.'
    ],
    limitations:
      'Sensação de jogo (game feel), colisões reais, animações e triggers visuais exigem validação em PlayMode no Unity Editor.',
    versionCompatibility: ['Unity 2021.3+ / 2022.3 LTS / Unity 6 (C# 9.0+).'],
    technicalReferences: [
      {
        title: 'Game Programming Patterns — Command & State Patterns',
        source: 'Robert Nystrom',
        note: 'Desacoplamento de ações e estados do jogador.'
      }
    ]
  }),

  defineCompetency({
    id: 'domain:unity-combat-ai',
    layer: 'domain',
    version: '1.0.0',
    title: 'Domínio Unity: Combate, Hitboxes, Projéteis e IA de Oponentes',
    appliesTo: ['unity', 'combat', 'ai', 'enemies'],
    tags: ['unity', 'combat', 'ai', 'hitbox', 'projectile', 'navmesh', 'damage'],
    provenance: {
      source: 'Unity Navigation/Physics Manual & MagicArchive Pilot Evidence',
      verifiedAgainst: 'Unity 2022.3 LTS (NavMeshAgent, Physics2D/3D, Hitboxes)',
      licenseOrOrigin: 'MagicArchive Domain Grimoire',
      authoritative: true
    },
    summary:
      'Modelagem de combate e IA em Unity: separação Hitbox/Hurtbox e dono do dano, prevenção de auto-acerto e múltiplos acertos no mesmo ataque, ciclos de projétil, estados de IA e uso seguro de NavMeshAgent.',
    mentalModel:
      'Sistemas de combate confiáveis separam quem causa dano (Hitbox/Projétil com `owner` e `damage`), quem recebe (Hurtbox/Vida) e o cérebro de decisão da IA (percepção/agro -> escolha de ataque/movimento -> cooldown/recuperação). NavMeshAgent exige verificação de `isOnNavMesh` / ativação em `Awake`/`Start` antes de definir destinos.',
    implementationPatterns: [
      {
        name: 'Contrato Claro de Dano e Ownership de Hitbox',
        guidance: 'Registrar explicitamente o emissor (`owner`/`LayerMask`) em hitboxes e projéteis para impedir auto-dano e filtrar alvos válidos.',
        whenToUse: 'Em ataques melee, projéteis e armadilhas.'
      },
      {
        name: 'Janela de Invulnerabilidade / Deduplicação de Acerto',
        guidance: 'Controlar se um golpe contínuo ou colisão múltipla aplica dano uma vez por janela/ataque em vez de aplicar a cada frame de física.',
        whenToUse: 'Em ataques corpo-a-corpo, flashes de dano e projéteis lentos.'
      },
      {
        name: 'Máquina de Estados Coesa para Novos Inimigos/Chefes',
        guidance: 'Estruturar novos comportamentos (patrulha, agro, ataque, blink, recarga) com estados claros e timeouts garantidos para evitar travamento de estado.',
        whenToUse: 'Ao construir novos oponentes, sub-chefes ou variantes de ataque.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Máquina de estados explícita (enum + handlers ou classes de estado)',
        alternative: 'Corrotinas encadeadas para IA inteira',
        criteria: 'Usar máquina de estados explícita quando houver interrupções (stagger, morte, perda de agro); corrotinas curtas apenas para telegraphs simples com cancelamento em `OnDisable`/morte.'
      }
    ],
    examples: [
      {
        title: 'Guarda de NavMeshAgent e contrato de acerto único',
        language: 'csharp',
        description: 'Previne exceções de NavMesh e múltiplos hits acidentais.',
        code: [
          'using UnityEngine;',
          'using UnityEngine.AI;',
          '',
          'public class GuardaCombateExemplo : MonoBehaviour',
          '{',
          '    [SerializeField] private NavMeshAgent agent;',
          '',
          '    private void Awake()',
          '    {',
          '        if (agent == null) agent = GetComponent<NavMeshAgent>();',
          '    }',
          '',
          '    public bool TentarMoverPara(Vector3 destino)',
          '    {',
          '        if (agent == null || !agent.enabled || !agent.isOnNavMesh) return false;',
          '        return agent.SetDestination(destino);',
          '    }',
          '}'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'SetDestination Sem Verificar `isOnNavMesh`',
        risk: 'Lança erro em runtime quando o inimigo nasce fora do NavMesh ou está desativado.',
        remedy: 'Checar `agent != null && agent.enabled && agent.isOnNavMesh`.'
      },
      {
        name: 'Projétil Sem Timeout/Limpeza ou Sem Filtro de Dono',
        risk: 'Acerta o próprio atirador no spawn ou vaza objetos indefinidamente.',
        remedy: 'Definir `owner`/camadas de colisão e tempo máximo de vida.'
      }
    ],
    performance: [
      'Usar Layer Collision Matrix e `Physics2D`/`Physics` `NonAlloc` quando houver muitos projéteis ou checagens de agro.',
      'Não recalcular `SetDestination` a cada frame se o alvo mal se moveu; usar intervalo ou limiar de distância.'
    ],
    testing: [
      'Validar contrato entre emissor de dano e sistema de vida (dano positivo, zero, invulnerabilidade, morte).',
      'Testar transição de agro -> ataque -> perda de alvo -> retorno sem estado preso.'
    ],
    limitations:
      'Trajetórias, Navigation Mesh assado em cena e Layers/Colliders dependem de validação nas cenas e prefabs reais no Unity Editor.',
    versionCompatibility: ['Unity 2021.3+ / 2022.3 LTS / Unity 6 (`UnityEngine.AI`, `Physics`/`Physics2D`).'],
    technicalReferences: [
      {
        title: 'Unity Manual — Navigation & NavMeshAgent',
        source: 'Unity Documentation',
        note: 'Verificações de `isOnNavMesh` e ciclo de vida do agente.'
      }
    ]
  }),

  defineCompetency({
    id: 'domain:unity-inventory-ui-session',
    layer: 'domain',
    version: '1.0.0',
    title: 'Domínio Unity: Inventário, Objetos, UI/HUD e Estado de Sessão',
    appliesTo: ['unity', 'inventory', 'ui', 'hud', 'session'],
    tags: ['unity', 'inventory', 'ui', 'hud', 'pause', 'static-state', 'session'],
    provenance: {
      source: 'Unity UI/Scene Management Reference & MagicArchive Pilot Evidence',
      verifiedAgainst: 'Unity 2022.3 LTS',
      licenseOrOrigin: 'MagicArchive Domain Grimoire',
      authoritative: true
    },
    summary:
      'Gerenciamento seguro de inventário, objetos interativos, HUD/UI e estado de sessão (pausa, troca de cena, reset de estáticos) evitando acoplamento direto da UI na lógica de gameplay.',
    mentalModel:
      'Inventário e estado de sessão pertencem ao modelo de dados da partida; UI/HUD (textos, relógios, ícones) devem observar/projetar esse estado sem deter autoridade sobre regras de vida ou itens. Campos `static` sobrevivem a trocas de cena e ao Enter Play Mode sem Domain Reload, exigindo política clara de reset.',
    implementationPatterns: [
      {
        name: 'HUD Reativa / Observadora Sem Regra de Negócio',
        guidance: 'Atualizar elementos de HUD (vida, fragmentos, ícones) a partir de eventos ou leitura controlada do estado autoritativo, sem duplicar contadores na UI.',
        whenToUse: 'Ao conectar vida, inventário ou contadores de fase a `Text`/`TMP_Text`/imagens.'
      },
      {
        name: 'Ciclo Limpo de Pausa (`Time.timeScale` + Estado de Scripts)',
        guidance: 'Restaurar obrigatoriamente `Time.timeScale = 1f` ao sair do pause, trocar de cena ou destruir o gerenciador de pausa.',
        whenToUse: 'Em menus de pausa, diálogos ou telas de game over.'
      },
      {
        name: 'Política Explícita para Estado Estático / Persistência',
        guidance: 'Encapsular resets de inventário/progresso em método dedicado chamado no início de nova sessão e em `RuntimeInitializeOnLoadMethod`.',
        whenToUse: 'Sempre que houver estado compartilhado entre cenas.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Eventos de mudança de inventário/vida -> HUD',
        alternative: 'Polling em `Update()` da HUD',
        criteria: 'Preferir eventos ou atualização apenas quando o valor muda para evitar re-layout de Canvas a cada frame.'
      }
    ],
    examples: [
      {
        title: 'Contrato seguro de PauseManager ao trocar cena',
        language: 'csharp',
        description: 'Garante que `Time.timeScale` nunca fique preso em 0 após saída da cena.',
        code: [
          'using UnityEngine;',
          '',
          'public class SafePauseGuard : MonoBehaviour',
          '{',
          '    private void OnDestroy()',
          '    {',
          '        if (Time.timeScale == 0f) Time.timeScale = 1f;',
          '    }',
          '}'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Estado `static` Sem Reset Entre Cenas ou Play Sessions',
        risk: 'Itens coletados ou estado de pausa vazam para nova partida.',
        remedy: 'Resetar explicitamente no ciclo de sessão e via `RuntimeInitializeOnLoadMethod`.'
      },
      {
        name: 'HUD Mutando Vida/Inventário Diretamente',
        risk: 'Cria duas fontes de verdade e quebra contratos entre UI e gameplay.',
        remedy: 'HUD apenas lê/assina eventos do gerenciador autoritativo.'
      }
    ],
    performance: [
      'Evitar atualizar `TMP_Text.text` ou `Image.sprite` em `Update()` quando os valores não mudaram (evita rebuild de Canvas).'
    ],
    testing: [
      'Testar coleta -> uso -> descarte de item, pausa -> retomada -> troca de cena (`Time.timeScale == 1f`), e referências de HUD não nulas.'
    ],
    limitations:
      'Layout responsivo de Canvas, anchors e vínculos de botões/textos em cenas exigem inspeção visual no Unity Editor.',
    versionCompatibility: ['Unity 2021.3+ / 2022.3 LTS / Unity 6 (`UnityEngine.UI`, `TMPro`, `SceneManagement`).'],
    technicalReferences: [
      {
        title: 'Unity Manual — Optimizing Unity UI & SceneManager',
        source: 'Unity Documentation',
        note: 'Canvas rebuilds, ciclo de cenas e persistência de estado.'
      }
    ]
  }),

  defineCompetency({
    id: 'domain:module-maintenance-and-extension',
    layer: 'domain',
    version: '1.0.0',
    title: 'Manutenção, Diagnóstico e Construção Modular de Sistemas',
    appliesTo: ['all'],
    tags: ['general', 'extension', 'diagnostics', 'maintenance', 'new-feature'],
    provenance: {
      source: 'MagicArchive Core Domain Baseline',
      verifiedAgainst: 'General Software Engineering & Modular Extension Practices',
      licenseOrOrigin: 'MagicArchive Domain Grimoire',
      authoritative: true
    },
    summary:
      'Repertório construtivo e diagnóstico independente de engine para manter sistemas existentes, diagnosticar falhas e construir novos módulos ou ferramentas respeitando contratos.',
    mentalModel:
      'Manter código existente exige preservar invariantes e consumidores; construir novas capacidades exige identificar pontos de extensão, escolher a abstração mínima suficiente e validar fronteiras com testes reproduzíveis.',
    implementationPatterns: [
      {
        name: 'Extensão Aditiva Antes de Alteração Destrutiva',
        guidance: 'Ao construir nova funcionalidade ou ferramenta, introduzir módulos coesos que consumam contratos estáveis existentes em vez de reescrever assinaturas em uso.',
        whenToUse: 'Ao criar novos comandos, ferramentas ou fluxos sobre um domínio estável.'
      },
      {
        name: 'Isolamento de Diagnóstico por Fronteira',
        guidance: 'Reproduzir a falha na menor fronteira observável (entrada -> transformação -> saída) antes de editar código adjacente.',
        whenToUse: 'Durante investigação de bugs e regressões.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Novo módulo/adaptador separado',
        alternative: 'Expandir arquivo único existente',
        criteria: 'Criar novo módulo quando a responsabilidade nova tiver ciclo de mudança ou dependências distintas (ex.: tooling vs runtime); manter no módulo atual quando compartilhar o mesmo estado interno coeso.'
      }
    ],
    examples: [
      {
        title: 'Checklist de construção de nova capacidade em domínio fino',
        language: 'text',
        description: 'Aplicável mesmo quando o domínio possui apenas 1 arquivo inicial.',
        code: [
          '1. Mapear contrato de entrada/saída e limites de escrita.',
          '2. Separar núcleo lógico testável da camada de I/O ou host.',
          '3. Definir cenários de sucesso, entrada inválida e falha parcial.',
          '4. Adicionar teste reproduzível e rodar verificadores.'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Apenas Enumerar Arquivos Existentes',
        risk: 'Deixa o agente sem critério para projetar e construir novos recursos no domínio.',
        remedy: 'Fornecer padrões de extensão, critérios de escolha e cenários construtivos.'
      }
    ],
    performance: ['Evitar trabalho redundante de I/O ou varredura completa quando escopo delimitado for conhecido.'],
    testing: ['Criar caso de teste para cada novo fluxo construído e verificar não-regressão nos fluxos anteriores.'],
    limitations: 'Não assume convenções de frameworks específicos além das competências tecnológicas vinculadas ao projeto.',
    versionCompatibility: ['Universal across stacks.'],
    technicalReferences: [
      { title: 'Working Effectively with Legacy Code', source: 'Michael Feathers', note: 'Seam identification & safe extension.' }
    ]
  })
];
