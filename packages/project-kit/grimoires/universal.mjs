import { defineCompetency } from './schema.mjs';

export const UNIVERSAL_COMPETENCIES = [
  defineCompetency({
    id: 'universal:knowledge-and-verification',
    layer: 'universal',
    version: '1.1.0',
    title: 'Conhecimento Baseado em Evidência e Verificação Determinística',
    appliesTo: ['all'],
    tags: ['universal', 'verification', 'evidence', 'rollback', 'contracts', 'diagnostics'],
    provenance: {
      source: 'MagicArchive Core Normative Protocol',
      verifiedAgainst: 'AGENTS.md, decree-verify-before-close, deterministic checker registry',
      licenseOrOrigin: 'MagicArchive Core',
      authoritative: true
    },
    summary:
      'Disciplina universal de engenharia orientada por evidências reais: separar fatos observados de hipóteses, verificar contratos antes de editar, executar verificadores determinísticos e registrar limitações honestas de ambiente.',
    mentalModel:
      'Conhecimento operacional não é memorização estática: toda afirmação sobre símbolos, dependências ou comportamento em runtime exige lastro em arquivo lido, histórico verificado ou saída real de ferramenta. Análise estática nunca substitui compilação ou execução em runtime; lacunas de ambiente devem ser declaradas explicitamente em vez de inferidas como sucesso.',
    implementationPatterns: [
      {
        name: 'Leitura Mínima Antes de Editar',
        guidance: 'Consultar o dossiê do sistema e ler a declaração real dos símbolos e seus chamadores diretos antes de propor alterações.',
        whenToUse: 'Sempre antes de modificar qualquer arquivo ou contrato.'
      },
      {
        name: 'Separação Fato vs Hipótese',
        guidance: 'Classificar dependências confirmadas em código separadamente de pistas heurísticas ou hipóteses abertas.',
        whenToUse: 'Ao mapear impacto ou investigar falhas entre módulos.'
      },
      {
        name: 'Fechamento Proporcional por Evidência',
        guidance: 'Vincular critérios de aceite a saídas reais de testes ou checkers allowlisted e registrar exatamente o que não foi executado.',
        whenToUse: 'Antes de encerrar qualquer tarefa ou checkpoint.'
      },
      {
        name: 'Reversão Isolada ao Escopo',
        guidance: 'Manter alterações restritas ao OwnershipScope aprovado e reverter apenas edições próprias em caso de falha, preservando trabalho paralelo.',
        whenToUse: 'Quando uma mudança introduz regressão ou precisa de rollback.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Verificação determinística local',
        alternative: 'Apenas inspeção manual',
        criteria: 'Usar verificadores determinísticos sempre que existirem para o tipo de artefato (GUID, JSON, contratos, testes unitários); complementar com revisão manual apenas para semântica não coberta.'
      },
      {
        option: 'Consulta de leitura entre domínios',
        alternative: 'Edição direta em domínio alheio',
        criteria: 'Quando precisar entender consumidor externo sem alterar sua API, consultar em modo leitura; quando a alteração quebrar contrato compartilhado, escalar ao Conselho/usuário.'
      }
    ],
    examples: [
      {
        title: 'Registro honesto de verificação parcial',
        language: 'json',
        description: 'Como reportar validação estática quando o runtime/Editor não está disponível.',
        code: JSON.stringify({
          checksExecuted: ['knowledge-integrity', 'unity-contract-json'],
          checksPassed: ['knowledge-integrity', 'unity-contract-json'],
          notExecuted: ['unity-compile-editmode'],
          reason: 'Unity Editor batchmode não autorizado ou indisponível nesta sessão',
          runtimeProof: 'not_inferred'
        }, null, 2)
      }
    ],
    antiPatterns: [
      {
        name: 'Falsa Prova de Runtime',
        risk: 'Declarar que cena, prefab ou build funciona com base apenas em leitura estática de código.',
        remedy: 'Reportar exatamente os checkers executados e marcar o restante como não executado / limitação de ambiente.'
      },
      {
        name: 'Hash sem Conteúdo',
        risk: 'Tratar identificadores, metadados ou hashes simbólicos como prova de conhecimento utilizável.',
        remedy: 'Validar que a competência possui conteúdo recuperável cujo SHA-256 corresponde exatamente ao material entregue.'
      },
      {
        name: 'Captura Silenciosa de Domínio Alheio',
        risk: 'Editar arquivos fora do OwnershipScope por conveniência.',
        remedy: 'Restringir escritas ao escopo autorizado e coordenar mudanças de contrato entre proprietários.'
      }
    ],
    performance: [
      'Carregar sob demanda apenas as seções de dossiês e competências necessárias para a missão dentro do orçamento em bytes.',
      'Evitar duplicar documentação universal ou de tecnologia dentro de cada skill de projeto.'
    ],
    testing: [
      'Executar os verificadores determinísticos aplicáveis ao escopo modificado.',
      'Criar caso de regressão reproduzível para toda correção de bug quando não houver cobertura prévia.'
    ],
    limitations:
      'Este protocolo não valida lógica específica de engine ou linguagem isoladamente; deve ser combinado com as competências tecnológicas e de domínio pertinentes e com execução real de testes/verificadores.',
    versionCompatibility: ['Independente de linguagem ou engine (projetos Unity, JS/TS, Python, C#, etc.).'],
    technicalReferences: [
      {
        title: 'MagicArchive Normative Contracts',
        source: 'AGENTS.md & decree-verify-before-close',
        note: 'Separação entre execução declarada, evidência determinística e aprovação humana.'
      }
    ]
  }),

  defineCompetency({
    id: 'universal:software-engineering-architecture',
    layer: 'universal',
    version: '1.0.0',
    title: 'Engenharia de Software e Arquitetura Evolutiva',
    appliesTo: ['all'],
    tags: ['universal', 'architecture', 'modularity', 'contracts', 'refactoring', 'design'],
    provenance: {
      source: 'Software Engineering Body of Knowledge & Clean Architecture Trade-off Principles',
      verifiedAgainst: 'SWEBOK v4 / Parnas Modularity / Fowler Refactoring Principles',
      licenseOrOrigin: 'MagicArchive Core',
      authoritative: true
    },
    summary:
      'Fundamentos práticos de modularidade, fronteiras explícitas, acoplamento e coesão, estratégia de extensão e critérios de escolha arquitetural — aplicados de forma proporcional ao projeto sem impor dogmas.',
    mentalModel:
      'Arquitetura é a gestão de fronteiras e custo de mudança ao longo do tempo. Um módulo coeso encapsula decisões sujeitas a variação (estado interno, representação, I/O) atrás de contratos estáveis e mínimos. Boas práticas são ferramentas de decisão com custo e benefício — nunca dogmas obrigatórios para um projeto pequeno ou protótipo.',
    implementationPatterns: [
      {
        name: 'Extensão por Contrato Estável (Interface / Composição)',
        guidance: 'Ao adicionar novas variantes de comportamento, preferir compor implementações por interface ou dados em vez de ramificar condicionais em classes centrais.',
        whenToUse: 'Quando surgem 2+ variantes com o mesmo contrato de entrada/saída.'
      },
      {
        name: 'Fronteira Explícita entre Produtor e Consumidor',
        guidance: 'Separar estado autoritativo (quem altera) de projeções/observadores (quem lê ou exibe em UI/HUD/logs).',
        whenToUse: 'Sempre que UI, áudio ou telemetria dependem de estado de domínio.'
      },
      {
        name: 'Caminho de Migração Incremental (Strangler / Adapter)',
        guidance: 'Evoluir código legado introduzindo adaptadores ou contratos novos sem quebrar chamadores existentes de uma só vez.',
        whenToUse: 'Quando múltiplos módulos já consomem uma API legada.'
      }
    ],
    alternativesAndCriteria: [
      {
        option: 'Classe concreta simples / script único',
        alternative: 'Abstração com interface + fábrica + eventos',
        criteria: 'Usar código direto quando há apenas 1 implementação e baixo risco de variação; introduzir interface/evento apenas quando há múltiplos consumidores ou fronteira entre domínios.'
      },
      {
        option: 'Refatoração localizada',
        alternative: 'Reescrita arquitetural global',
        criteria: 'Em projetos em andamento, preservar decisões de design existentes e refatorar apenas o contorno necessário para eliminar acoplamento nocivo.'
      }
    ],
    examples: [
      {
        title: 'Critério de introdução de contrato explícito',
        language: 'text',
        description: 'Regra de decisão antes de criar novas abstrações.',
        code: [
          '1. Existe mais de um produtor ou consumidor em módulos distintos? -> Definir contrato explícito.',
          '2. O consumidor apenas lê estado sem mutar? -> Expor leitura/evento em vez de acoplamento bidirecional.',
          '3. É protótipo interno de um único módulo sem outros chamadores? -> Manter simples e local.'
        ].join('\n')
      }
    ],
    antiPatterns: [
      {
        name: 'Over-Engineering Prematuro',
        risk: 'Impor camadas, padrões ou abstrações pesadas em código simples contrariando a estrutura real do projeto.',
        remedy: 'Tratar padrões como opções de catálogo; justificar cada abstração por um ponto real de variação ou fronteira.'
      },
      {
        name: 'Dependência Circular / Estado Global Oculto',
        risk: 'Módulos alteram estado estático compartilhado sem contrato, tornando ordem de inicialização imprevisível.',
        remedy: 'Tornar dependências explícitas por parâmetro, injeção ou barramento controlado.'
      }
    ],
    performance: [
      'Evitar camadas de indireção em hot paths sem ganho claro de desacoplamento.',
      'Medir antes de otimizar; priorizar clareza de ownership de memória e ciclo de vida.'
    ],
    testing: [
      'Testar fronteiras públicas e invariantes (entradas válidas, nulas, limites e transições inválidas) antes de detalhes internos.',
      'Garantir que novos módulos sejam testáveis sem depender de todo o grafo da aplicação quando possível.'
    ],
    limitations:
      'Princípios arquiteturais orientam escolhas, mas não substituem decisões explícitas de produto/game design nem restrições reais da stack do projeto.',
    versionCompatibility: ['Aplicável a qualquer stack (C#/Unity, JS/TS, Python, serviços locais).'],
    technicalReferences: [
      {
        title: 'On the Criteria To Be Used in Decomposing Systems into Modules',
        source: 'D. L. Parnas (1972)',
        note: 'Critério clássico de encapsulamento de decisões de design sujeitas a mudança.'
      },
      {
        title: 'SWEBOK v4 — Software Design & Architecture',
        source: 'IEEE Computer Society',
        note: 'Coesão, acoplamento e análise de trade-offs arquiteturais.'
      }
    ]
  })
];
