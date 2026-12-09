import {applyBoundaryRefinement,bindBoundaryContract,boundaryDescription,BOUNDARY_CHECKER,BOUNDARY_FILE} from './boundary-contracts.mjs';
import {expandSplitParts} from './split-partition.mjs';
import { hash } from '../../domain/index.mjs';
import { findSimilarSpecialists } from '../academy/staging.mjs';
import { normalizeSafeRelPath } from '../safe-path.mjs';
import { listCheckers, suggestCheckersWithReasons } from '../checkers/registry.mjs';
import {existingOwnerCovers, buildCompetencyPlan, boundaryInvestigationLeads, significantGuildSystems} from './guild-plan.mjs';
import {validateVerificationReferences} from './verification-references.mjs';
import { buildSemanticGraph, createSemanticEdge, createSemanticNode, createEvidenceRecord } from './model/semantic-graph.mjs';
import { resolveSymbolReference, identifyEntryPointsAndConsumers } from './model/symbol-resolver.mjs';
import { classifyArtifactPath } from './model/artifact-classifier.mjs';
import { computeSystemCoverageAxes, buildFourAxisSummary } from './model/coverage-axes.mjs';
import {
  resolveSkillBindings,
  deduplicateSkillContent,
  sanitizeEntityForCrossProjectLeaks
} from './model/entity-composition.mjs';
import { normalizeOwnershipScope, validateOwnershipScopes } from './model/ownership-scope.mjs';
import { buildUniversalRoleProtocols } from './universal-protocols.mjs';
import { getCompetency, verifyCompetencyBinding } from '../grimoires/registry.mjs';

export {
  buildSemanticGraph,
  createSemanticEdge,
  createSemanticNode,
  createEvidenceRecord,
  resolveSymbolReference,
  identifyEntryPointsAndConsumers,
  classifyArtifactPath,
  computeSystemCoverageAxes,
  buildFourAxisSummary
};

export function formatFamilyTitle(familyPrefix, rawName) {
  const cleanPrefix = String(familyPrefix ?? 'Artífice').trim();
  const cleanName = String(rawName ?? '').trim();
  if (!cleanName) return cleanPrefix;
  const normPrefix = cleanPrefix.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const normName = cleanName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (normName.startsWith(normPrefix + ' ·') || normName.startsWith(normPrefix + ' -') || normName.startsWith(normPrefix + ' ') || normName === normPrefix) {
    return cleanName;
  }
  return `${cleanPrefix} · ${cleanName}`;
}

export const RELATION_KINDS = new Set([
  'static_code_dependency',
  'inheritance',
  'composition',
  'interface_consumption',
  'serialized_dependency',
  'runtime_integration',
  'documented_dependency',
  'subscribes_event',
  'emits_event',
  'editor_tooling_for',
  'collaborates_with',
  'inferred_unconfirmed'
]);

export const INVESTIGATION_STATES = new Set([
  'complete',
  'partial',
  'not_analyzed',
  'no_relations_in_scope'
]);

function slugifyId(text) {
  return String(text ?? 'sistema').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'sistema';
}

function makeRelationId(from, to, kind, symbolTo = '') {
  return 'rel:' + hash(`${from}->${to}:${kind}:${symbolTo}`).slice(0, 14);
}

function normalizeRelationKind(kind) {
  if (RELATION_KINDS.has(kind)) return kind;
  if (kind === 'asmdef_reference' || kind === 'source_import') return 'static_code_dependency';
  return 'inferred_unconfirmed';
}

function representativeProcedureHints(contracts) {
  const hints=[];
  const collections=contracts.filter(c=>c.kind==='collection_non_empty');
  const runtime=contracts.filter(c=>c.bindingMode==='runtime_initialized');
  if(collections.length) hints.push('Verificar os caminhos de coleção vazia/curta e elementos ausentes nos candidatos: '+collections.slice(0,3).map(c=>c.component+'.'+c.property).join(', ')+'.');
  if(runtime.length) hints.push('Inspecionar a ordem de inicialização e uso em runtime: '+runtime.slice(0,3).map(c=>c.component+'.'+c.property).join(', ')+'.');
  return hints;
}
// A document is relevant only when its observed mentions or its own path
// associate it with the domain. Global README/GDD is not mandatory by default.
function relevantDocuments(docs,systems){
 const ids=new Set(systems.map(s=>s.id));
 const roots=systems.map(s=>s.rootPath).filter(p=>p&&p!=='.');
 return docs.filter(d=>d.path&&!d.path.startsWith('docs/magicarchive/dossiers/'))
  .map(d=>({doc:d,score:(d.mentionedSystems??[]).some(id=>ids.has(id))?2:roots.some(p=>d.path.startsWith(p+'/'))?1:0}))
  .filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.doc.path.localeCompare(b.doc.path)).map(x=>x.doc);
}
function buildContextualSkillContract(spec, sys, modelContext) {
  const { systemsById, typedRelations, contractsBySys, docs, isUnity } = modelContext;
  const scopedSystems=(spec.systems??[]).map(id=>systemsById?.get(id)).filter(Boolean);
  const systems=scopedSystems.length?scopedSystems:(sys?[sys]:[]);
  const systemIds=new Set(systems.map(s=>s.id));
  const sysName = systems.length>1?[...new Set(systems.map(s=>s.name))].join(' + '):sys?.name??systems[0]?.name??spec.title;
  const scopedUnity = isUnity && (spec.paths??systems.map(s=>s.rootPath)).some(p=>/^(Assets|ProjectSettings)(\/|$)/.test(p));
  const sysRoot = (spec.paths?.length?spec.paths:systems.map(s=>s.rootPath)).join(', ')||'.';
  const allSymbols=systems.flatMap(s=>s.keySymbols??[]);
  const keySymbols = [...new Set(allSymbols.map(k=>k.qualifiedName??k.name))];
  const sampleFiles = [...new Set([...systems.map(s=>s.sampleFiles?.[0]).filter(Boolean),...systems.flatMap(s=>s.sampleFiles??[])])].slice(0,24);
  const outgoingRels = typedRelations.filter(r => systemIds.has(r.from) && r.kind !== 'inferred_unconfirmed');
  const incomingRels = typedRelations.filter(r => systemIds.has(r.to) && r.kind !== 'inferred_unconfirmed');
  const sysContracts = systems.flatMap(s=>contractsBySys.get(s.id)??[]).filter(c=>c.status!=='rejected');
  const boundaries=(modelContext.boundaryContracts??[]).filter(c=>systemIds.has(c.producer.systemId)||systemIds.has(c.consumer.systemId));
  const generatedDossiers=spec.role==='builder'?systems.map(s=>({id:'dossier-'+slugifyId(s.id),path:modelContext.dossiersBySystem?.get(s.id)?.dossierPath??'docs/magicarchive/dossiers/'+slugifyId(s.id)+'.md',hint:'Consultar responsabilidades, símbolos e contratos deste sistema antes de editar.'})):[];
  const relatedDocs = [
    ...generatedDossiers,
    ...(spec.dossier&&!generatedDossiers.some(d=>d.path===spec.dossier) ? [{ id: `dossier-${slugifyId(sys?.id ?? spec.id)}`, path: spec.dossier, hint: 'Ler seções relevantes via MCP ler_conhecimento ou get_system_context.' }] : []),
    ...(boundaries.length?[{id:'boundary-contracts',path:BOUNDARY_FILE,hint:'Consultar contratos entre sistemas, estado de evidência e verificações antes de alterar a fronteira.'}]:[]),
    ...relevantDocuments(docs,systems).slice(0, 2).map(d => ({
      id: d.path,
      path: d.path,
      hint: `Intenção documentada a confrontar com o código (não é invariante): ${d.title}`
    }))
  ];

  const relevantSymbols=[...new Map(allSymbols.filter(k=>k.path&&keySymbols.includes(k.qualifiedName??k.name)).map(k=>[k.path+'#'+(k.qualifiedName??k.name),k])).values()].slice(0,12);
  const firstSymbol = relevantSymbols[0]?.qualifiedName??relevantSymbols[0]?.name??null;
  const firstFile = relevantSymbols[0]?.path??sampleFiles[0]??sysRoot;
  const incomingNames=[...new Set(incomingRels.map(r=>systemsById.get(r.from)?.name??r.from))].slice(0,6);
  const outgoingNames=[...new Set(outgoingRels.map(r=>systemsById.get(r.to)?.name??r.to))].slice(0,6);
  const observedTests=[...new Set(systems.flatMap(s=>s.testFiles??[]))].slice(0,6);
  const unresolved=typedRelations.filter(r=>(systemIds.has(r.from)||systemIds.has(r.to))&&(r.kind==='inferred_unconfirmed'||r.resolution==='external_unresolved'));
  const firstContract = sysContracts[0] ?? null;
  const firstOutTarget = outgoingRels[0] ? (systemsById.get(outgoingRels[0].to)?.name ?? outgoingRels[0].to) : null;

  const whenToUse = [
    `Alterações em arquivos dentro de ${sysRoot}${keySymbols.length ? ` ou nos símbolos ${keySymbols.slice(0, 4).join(', ')}` : ''}.`,
    ...(incomingRels.length ? [`Mudanças de API/contrato em ${sysName} que impactam consumidores (${[...new Set(incomingRels.map(r => r.from))].join(', ')}).`] : [])
  ];

  const adjacentSysNames = [...new Set([...incomingNames, ...outgoingNames])].slice(0, 4);
  const observedInterfaces = [...new Set(allSymbols.flatMap(k => k.interfaces ?? []))].slice(0, 6);
  const observedBaseTypes = [...new Set(allSymbols.flatMap(k => k.baseTypes ?? []))].slice(0, 6);
  const observedHooks = [...new Set(systems.flatMap(s => s.lifecycleHooks ?? []))].slice(0, 8);
  const observedSerialized = systems.flatMap(s => s.serializedFields ?? []).slice(0, 6);

  const whenNotToUse = [
    `Tarefas restritas a sistemas alheios fora de ${sysRoot} sem impacto em ${sysName}${adjacentSysNames.length ? ` (ex.: lógica interna de ${adjacentSysNames.join(', ')})` : ''}.`,
    'Coordenação global da Guilda, mudanças transversais multi-domínio sem contrato definido ou aprovação de políticas (escalar ao Conselho/usuário).'
  ];

  const architecturalContext = [
    `Domínio ${sysName} (${sysRoot}): ${relevantSymbols.length} símbolo(s) principal(is) observado(s), ${outgoingRels.length} dependência(s) de saída e ${incomingRels.length} consumidor(es) de entrada.`,
    ...(observedInterfaces.length || observedBaseTypes.length
      ? [`Hierarquia e contratos de tipo observados: ${[...observedBaseTypes, ...observedInterfaces].slice(0, 6).join(', ')}.`]
      : []),
    ...(observedHooks.length
      ? [`Ciclo de vida observado em código: ${observedHooks.join(', ')}.`]
      : []),
    ...(adjacentSysNames.length
      ? [`Fronteiras imediatas com: ${adjacentSysNames.join(', ')} (leitura permitida; escrita exige coordenação/Conselho).`]
      : [])
  ];

  const extensionStrategy = [
    ...(observedInterfaces.length
      ? [`Estender comportamentos implementando as interfaces observadas (${observedInterfaces.slice(0, 3).join(', ')}) em vez de acoplar diretamente a classes concretas.`]
      : [`Estender ${sysName} por módulos coesos dentro de ${sysRoot}, preservando assinaturas públicas consumidas por ${incomingNames.join(', ') || 'módulos adjacentes'}.`]),
    ...(observedTests.length
      ? [`Adicionar casos de teste junto à suíte observada (${observedTests.slice(0, 2).join(', ')}) para cada novo ramo ou invariante.`]
      : ['Como não há suíte local confirmada na amostra, introduzir verificação reproduzível e contrato verificável antes de expandir novas funcionalidades.'])
  ];

  const knownPitfalls = [
    ...(observedSerialized.length
      ? [`Campos serializados (${observedSerialized.slice(0, 3).map(f => `${f.component}.${f.name}`).join(', ')}) podem perder vínculo em prefabs/cenas se renomeados sem migração ou [FormerlySerializedAs].`]
      : []),
    ...(observedHooks.length
      ? [`Ordem de execução de hooks (${observedHooks.slice(0, 4).join(', ')}) e inicialização em runtime exigem cuidado contra referências nulas antes de Awake/Start.`]
      : []),
    ...(scopedUnity
      ? ['Mover ou renomear scripts em Assets/ sem acompanhar o arquivo .meta correspondente quebra GUIDs em cenas e prefabs.']
      : ['Alterar exports públicos ou contratos sem auditar consumidores estáticos causa regressões silenciosas.']),
    ...(unresolved.length
      ? [`Existem ${unresolved.length} referência(s) não confirmada(s); não assumir ausência de impacto sem inspeção direta.`]
      : [])
  ];

  const preconditions = [
    `Consultar contexto mínimo de ${sysName} via get_system_context ou ler_conhecimento antes de editar.`,
    ...(sysContracts.length ? [`Inspecionar contratos vinculados em ${sysContracts.map(c => `${c.component}.${c.property}`).slice(0, 3).join(', ')}.`] : []),
    ...(scopedUnity ? ['Verificar arquivos .meta correspondentes antes de mover ou renomear scripts em Assets/.'] : [])
  ];

  const procedure = [
    `Localizar os módulos afetados em ${sysRoot} (priorizando ${sampleFiles.slice(0, 3).join(', ') || sysRoot}).`,
    ...(firstSymbol
      ? [`Mapear herança, interfaces e dependências de ${firstSymbol} (${outgoingRels.length} relação(ões) de saída, ${incomingRels.length} de entrada).`]
      : [`Mapear dependências declaradas e pontos de entrada em ${sysRoot}.`]),
    ...(sysContracts.some(c => c.bindingMode === 'inspector_required')
      ? ['Preservar campos obrigatórios no Inspector e evitar promover campos inicializados em runtime para obrigatórios sem evidência.']
      : [scopedUnity?'Conferir assinaturas públicas, campos serializados e inicialização de ciclo de vida antes da alteração.':'Conferir assinaturas públicas, consumidores e contratos de entrada/saída antes da alteração; não assumir lifecycle Unity.']),
    ...representativeProcedureHints(sysContracts),
    ...boundaries.slice(0,6).map(c=>['security_risk','technical_debt','obsolete_behavior','hypothesis'].includes(c.claimRole)?'Não preservar como obrigação; investigar e escalar: '+boundaryDescription(c):'Investigar fronteira e preservar apenas invariantes legítimas verificadas (não perpetuar riscos observados): '+boundaryDescription(c)),
    ...relevantSymbols.slice(0,6).map(k=>`Localizar a declaração de ${k.qualifiedName??k.name} em ${k.path}; conferir assinatura, chamadores e cobertura antes de propor mudança.`),
    ...(incomingNames.length?[`Verificar regressões nos consumidores observados: ${incomingNames.join(', ')}. Separar impacto confirmado de hipótese.`]:[]),
    ...(outgoingNames.length?[`Conferir contratos das dependências observadas: ${outgoingNames.join(', ')}. Não editar outro domínio por delegação implícita.`]:[]),
    ...(observedTests.length?[`Reexecutar os testes identificados em ${observedTests.join(', ')} quando houver ambiente e autorização; registrar resultado e lacunas.`]:['Nenhum teste local foi identificado na amostra: propor caso de regressão reproduzível antes de declarar comportamento corrigido.']),
    ...(unresolved.length?[`Investigar ${unresolved.length} relação(ões) não confirmada(s); não tratá-las como fatos nem conceder escopo a partir delas.`]:[]),
    `Executar os verificadores aplicáveis (${(spec.mandatoryCheckers ?? ['knowledge-integrity']).join(', ')}) após a edição e registrar evidências reais.`
  ];

  const concreteScenarios = [];
  const representativeContracts = [];
  const contractKinds = new Set();
  for (const c of sysContracts) {
    const key = c.kind + ':' + c.bindingMode;
    if (!contractKinds.has(key)) { contractKinds.add(key); representativeContracts.push(c); }
  }
  for (const c of representativeContracts.slice(0,4)) {
    concreteScenarios.push({
      situation: `Alteração em ${c.component} (${c.path}) envolvendo ${c.property}`,
      validAction: c.kind === 'collection_non_empty'
        ? `Inspecionar inicialização e testar comprimento mínimo ${c.minLength ?? 1}, elementos nulos e fluxo de falha: ${c.reason}`
        : c.bindingMode === 'runtime_initialized'
        ? `Verificar ordem de inicialização e consumidores de ${c.component}.${c.property}; não exigir Inspector sem evidência: ${c.reason}`
        : `Inspecionar atribuições e consumidores de ${c.component}.${c.property}; testar condição válida e inválida: ${c.reason}`,
      invalidAction: `Quebrar ou ignorar ${c.component}.${c.property} sem revisar o contrato candidato e sua cobertura.`
    });
  }
  if (firstSymbol && firstOutTarget) {
    concreteScenarios.push({
      situation: `Alteração em ${firstSymbol} (${firstFile}) num domínio com relação observada sobre ${firstOutTarget}`,
      validAction: `Confirmar se a declaração e usos de ${firstSymbol} participam da relação com ${firstOutTarget}; identificar contrato legítimo antes de editar e verificar consumidores observados (${incomingRels.map(r => r.from).join(', ') || 'não identificados'}).`,
      invalidAction: `Assumir que uma relação do domínio prova dependência deste símbolo ou preservar comportamento sem investigar intenção, risco e cobertura.`
    });
  } else if (firstSymbol && relevantSymbols.length) {
    const observed=relevantSymbols[0];
    concreteScenarios.push({situation:`Alteração de ${firstSymbol} em ${observed.path} sem dependência externa confirmada`,validAction:`Conferir declaração e usos de ${firstSymbol}, criar caso de regressão específico e observar resultado. Ausência de aresta não comprova isolamento.`,invalidAction:`Assumir que ${firstSymbol} não tem consumidores ou testes apenas porque a descoberta não os encontrou.`});
  } else if (!concreteScenarios.length) {
    concreteScenarios.push({
      situation: `Edição modular em ${firstFile}`,
      validAction: `Aplicar mudança escopada em ${sysRoot}, atualizar ${spec.dossier ?? 'dossiê do sistema'} se contratos mudarem e rodar ${(spec.mandatoryCheckers ?? ['knowledge-integrity'])[0]}.`,
      invalidAction: `Editar arquivos fora de ${sysRoot} ou encerrar missão sem evidência de verificador.`
    });
  }

  // Prefer different observed source locations for additional cases. These are
  // investigation/verification procedures, not claims of runtime behavior.
  if(spec.role==='builder'&&concreteScenarios.length<2){
    const other=relevantSymbols.find(k=>k.path!==firstFile&&!concreteScenarios.some(c=>c.situation.includes(k.path)))??relevantSymbols.find(k=>(k.qualifiedName??k.name)!==firstSymbol&&!concreteScenarios.some(c=>c.situation.includes(k.qualifiedName??k.name)));
    if(other){
      const symbol=other.qualifiedName??other.name;
      concreteScenarios.push({situation:'Alteração de '+symbol+' em '+other.path,validAction:'Ler a declaração e usos de '+symbol+'; identificar entradas, saídas e consumidores observáveis. Criar casos reproduzíveis para entrada válida, inválida e regressão do consumidor; executar o teste adequado quando autorizado e registrar lacunas.',invalidAction:'Alterar '+symbol+' por semelhança de nome sem verificar chamadores, ou declarar comportamento aprovado apenas por sinais estáticos.'});
    } else {
      const isEditorScope = systems.some(s => s.scopeKind === 'editor_tooling') || /(?:^|\/)Editor(?:\/|$)/i.test(sysRoot);
      concreteScenarios.push(isEditorScope
        ? {
            situation: `Evolução de ferramenta de Editor em ${sysRoot} que interage com contratos de runtime`,
            validAction: `Manter dependências UnityEditor isoladas em ${sysRoot}, validar contratos afetados com ${(spec.mandatoryCheckers ?? ['knowledge-integrity']).join(', ')} e escalar alterações no código runtime ao especialista dono ou ao Conselho.`,
            invalidAction: `Importar UnityEditor em scripts de runtime ou editar diretamente módulos fora de ${sysRoot} sem coordenação.`
          }
        : {
            situation: `Solicitação transversal envolvendo ${sysName} (${sysRoot}) e módulo externo`,
            validAction: `Restringir escrita a ${sysRoot}, registrar contrato de fronteira quando houver dependência compartilhada e escalar coordenação multi-domínio ao Conselho.`,
            invalidAction: `Editar arquivos fora de ${sysRoot} por conveniência ou encerrar a tarefa sem executar ${(spec.mandatoryCheckers ?? ['knowledge-integrity'])[0]}.`
          });
    }
  }
  const contractsToPreserve = [...sysContracts.map(c => `${c.component}.${c.property} [${c.kind}, ${c.bindingMode}]: ${c.reason}`),...boundaries.filter(c=>!['security_risk','technical_debt','obsolete_behavior','hypothesis'].includes(c.claimRole)).map(c=>'Candidato a contrato; verificar intenção, risco e cobertura antes de tratar como invariante: '+boundaryDescription(c))];
  if(!contractsToPreserve.length)contractsToPreserve.push(`Contratos e fronteiras de ${sysRoot} registrados em ${spec.dossier ?? 'docs/magicarchive/'}`);

  const acceptanceCriteria = [
    `Verificadores executados com resultado real (${(spec.mandatoryCheckers ?? ['knowledge-integrity']).join(', ')}), sem forjar validação quando ambiente estiver ausente.`,
    ...(sysContracts.length ? [`Invariantes preservados para ${sysContracts.slice(0, 3).map(c => `${c.component}.${c.property}`).join(', ')}.`] : []),
    `Sinalizar atualização em ${spec.dossier ?? `docs/magicarchive/dossiers/${slugifyId(sys?.id ?? spec.id)}.md`} se símbolos ou dependências mudarem.`
  ];

  const limitationsAndEscalation = [
    ...boundaries.filter(c=>['security_risk','technical_debt','obsolete_behavior','hypothesis'].includes(c.claimRole)).map(c=>'Não converter em regra a preservar. '+boundaryDescription(c)+'; encaminhar ao coordenador e verificar em ambiente autorizado.'),
    ...systems.filter(s=>s.investigationState&&s.investigationState!=='complete').map(s=>`Investigação de ${s.name} (${s.rootPath}): ${s.investigationState}; inspecionar arquivos adicionais antes de assumir ausência de dependências.`),
    ...(scopedUnity ? ['Análise estática não comprova compilação nem cena/prefab no Unity Editor; escalar para verificação autorizada no Editor quando necessário.'] : []),
    'Escalar ao coordenador (Arquimago/Rainha) se a mudança exigir alteração em sistema externo ou quebra de contrato entre domínios.'
  ];

  const corpusParts = [
    ...(systems ?? []).flatMap(s => [s.name, s.rootPath, ...(s.files ?? [])]),
    ...(docs ?? []).map(d => `${d.title ?? ''} ${d.path ?? ''}`),
    ...(sysContracts ?? []).flatMap(c => [c.component, c.property, c.reason]),
    ...keySymbols
  ];
  const allowedCorpus = corpusParts.join(' ');

  const isEditorScope = systems.some(s => s.scopeKind === 'editor_tooling') || /(?:^|\/)Editor(?:\/|$)/i.test(sysRoot);
  const stackSummary = [
    ...(modelContext?.stack?.engines ?? []).map(e => `${e.name}${e.version ? ' ' + e.version : ''}`),
    ...(modelContext?.stack?.languages ?? [])
  ].filter(Boolean);
  const boundTechIds = (spec.skillBindings ?? []).filter(b => b.layer === 'technology').map(b => b.skillId);
  const boundDomainIds = (spec.skillBindings ?? []).filter(b => b.layer === 'domain').map(b => b.skillId);
  const techNotes = boundTechIds
    .map(id => getCompetency(id))
    .filter(Boolean)
    .map(c => `${c.id} (${c.versionCompatibility[0] ?? c.version}): ${c.summary}`);

  // Ensure constructive/extension capability scenario exists when domain is thin (e.g. 1-file editor tooling)
  if (spec.role === 'builder' && concreteScenarios.length < 3 && !concreteScenarios.some(c => /nova ferramenta|novo recurso|extens[aã]o|evolu[cç][aã]o|build/i.test(c.situation ?? ''))) {
    concreteScenarios.push(isEditorScope
      ? {
          situation: `Construção de nova ferramenta de validação ou janela EditMode em ${sysRoot}`,
          validAction: `Isolar lógica pura testável de análise e leitura AssetDatabase/ProjectSettings em ${sysRoot}, expor MenuItem/EditorWindow somente leitura por padrão e validar regras com ${(spec.mandatoryCheckers ?? ['knowledge-integrity']).join(', ')}.`,
          invalidAction: `Importar UnityEditor em scripts de runtime, salvar alterações em prefabs/cenas sem Undo ou misturar lógica de ferramenta em scripts de gameplay.`
        }
      : {
          situation: `Construção de nova capacidade ou variante modular em ${sysName} (${sysRoot}) respeitando contratos existentes`,
          validAction: `Projetar a nova capacidade sobre ${observedInterfaces.length ? observedInterfaces.slice(0, 2).join(', ') : `módulo coeso em ${sysRoot}`}, preservar decisões explícitas de design/GDD sem inventar mecânicas não aprovadas e adicionar teste reproduzível.`,
          invalidAction: `Acoplar lógica transversal diretamente em classes centrais ou alterar contratos consumidos por ${incomingNames.join(', ') || 'outros domínios'} sem coordenação.`
        }
    );
  }

  const intellectualProfile = {
    existingCodeKnowledge: [
      `Arquivos amostrados em ${sysRoot}: ${sampleFiles.slice(0, 6).join(', ') || sysRoot}.`,
      ...(keySymbols.length ? [`Símbolos observados: ${keySymbols.slice(0, 8).join(', ')}.`] : []),
      ...(sysContracts.length ? [`Contratos locais observados: ${sysContracts.slice(0, 4).map(c => `${c.component}.${c.property} (${c.bindingMode})`).join(', ')}.`] : [])
    ],
    technologyKnowledge: techNotes.length
      ? techNotes
      : (stackSummary.length ? [`Stack detectada: ${stackSummary.join(', ')}.`] : ['Competência tecnológica associada sob demanda via skillBindings.']),
    architecturalKnowledge: [
      ...architecturalContext,
      'Respeitar integralmente decisões de game design e produto documentadas (GDD/Creator Codex); nunca preencher lacunas abertas por suposição.'
    ],
    constructiveCapability: [
      ...extensionStrategy,
      ...(boundDomainIds.length ? [`Aplicar repertório construtivo de ${boundDomainIds.join(', ')} (recuperável via ler_conhecimento) ao criar novos fluxos, componentes ou ferramentas.`] : [])
    ],
    diagnosticCapability: [
      ...knownPitfalls,
      'Isolar falhas na menor fronteira observável (entrada -> contrato -> estado/lifecycle) separando causa comprovada de hipótese.'
    ],
    verificationCapability: [
      `Verificadores obrigatórios: ${(spec.mandatoryCheckers ?? ['knowledge-integrity']).join(', ')}.`,
      ...(scopedUnity ? ['Análise estática não comprova Unity Editor/PlayMode; registrar lacunas honestamente.'] : ['Validar fronteiras e regressões com testes automatizados reproduzíveis.'])
    ],
    gameDesignRespect: true
  };

  const rawSkill = {
    id: spec.id,
    skillPath: spec.skillPath ?? `.agents/skills/${spec.id}/SKILL.md`,
    role: spec.role,
    title: spec.title,
    scope: spec.scope ?? 'project',
    lifecycleState: spec.lifecycleState ?? 'active',
    systemId: sys?.id ?? null,
    whenToUse,
    whenNotToUse,
    objective: spec.objective,
    allowedScope: {
      systems: spec.systems ?? [],
      paths: spec.paths ?? [],
      keySymbols: keySymbols.slice(0, 12)
    },
    ...(spec.grimoireLayers ? { grimoireLayers: spec.grimoireLayers } : {}),
    ...(spec.skillBindings ? { skillBindings: spec.skillBindings } : {}),
    intellectualProfile,
    knowledgeToConsult: relatedDocs,
    architecturalContext,
    extensionStrategy,
    knownPitfalls,
    preconditions,
    procedure,
    concreteScenarios,
    contractsToPreserve,
    requiredVerifications: [...new Set([...(spec.mandatoryCheckers??['knowledge-integrity']),...(boundaries.some(c=>c.verification.kind!=='manual_runtime')?[BOUNDARY_CHECKER]:[])])],
    acceptanceCriteria,
    exclusions: spec.boundaries ?? [],
    limitationsAndEscalation,
    evidenceIds: spec.evidenceIds ?? [],
    evidence: spec.evidence ?? [],
    rollbackPlan: 'Registrar diff e estado inicial; reverter somente alterações próprias por patch ou backup autorizado, preservar mudanças alheias. Journal da Academia cobre apenas operações que ele registrou.'
  };
  return sanitizeEntityForCrossProjectLeaks(deduplicateSkillContent(rawSkill), allowedCorpus).entity;
}

function buildRichDossier(sys, modelContext) {
  const { typedRelations, contractsBySys, evidencesByPath, docs, reviewedCommit, testFiles } = modelContext;
  const slug = slugifyId(sys.id ?? sys.name);
  const incomingRels = typedRelations.filter(r => r.to === sys.id && r.kind !== 'inferred_unconfirmed');
  const outgoingRels = typedRelations.filter(r => r.from === sys.id && r.kind !== 'inferred_unconfirmed');
  const unconfirmedRels = typedRelations.filter(r => (r.from === sys.id || r.to === sys.id) && r.kind === 'inferred_unconfirmed');
  const sysContracts = contractsBySys.get(sys.id) ?? [];
  const sysEvidences = sys.files.flatMap(f => evidencesByPath.get(f) ?? []);
  const sysTestCases = sysEvidences.filter(e => e.type === 'test_case');
  const keySymbols = (sys.keySymbols ?? []).map(k => ({
    name: k.qualifiedName ?? k.name,
    kind: k.kind,
    path: k.path,
    range: k.range,
    baseTypes: k.baseTypes ?? [],
    interfaces: k.interfaces ?? []
  }));

  const responsibilities = [
    `Implementar e encapsular a lógica do módulo ${sys.name} em ${sys.rootPath}.`,
    ...(keySymbols.length ? [`Expor e manter os símbolos principais: ${keySymbols.slice(0, 5).map(k => k.name).join(', ')}.`] : [])
  ];

  const flowsAndLifecycle = [
    ...((sys.lifecycleHooks ?? []).length
      ? [`Hooks de ciclo de vida observados: ${sys.lifecycleHooks.join(', ')}.`]
      : ['Nenhum hook explícito de ciclo de vida detectado na amostra analisada; não prova ausência de fluxo.']),
    ...((sys.runtimeInits ?? []).slice(0, 6).map(r => `Inicialização/evento em runtime: ${r.summary} (${r.path}).`))
  ];

  const observedFacts = [
    `Diretório raiz observado: ${sys.rootPath} (${sys.fileCount} arquivo(s) de código).`,
    ...(sys.asmdef ? [`Assembly Definition identificado: ${sys.asmdef}.`] : []),
    ...(sys.entryPoints?.length ? [`Pontos de entrada observados: ${sys.entryPoints.join(', ')}.`] : ['Nenhum ponto de entrada padrão identificado por nome.']),
    ...(keySymbols.filter(k => k.baseTypes.length || k.interfaces.length).map(
      k => `Herança/interface em ${k.name}: ${[...k.baseTypes, ...k.interfaces].join(', ')} (${k.path}).`
    )),
    ...((sys.serializedFields ?? []).slice(0, 5).map(
      f => `Campo serializado observado: ${f.component}.${f.name} (${f.type}) em ${f.path}:${f.line}.`
    )),
    `Testes detectados neste escopo: ${(sys.testFiles?.length ?? 0) + sysTestCases.length}.`,
    `Estado de investigação neste escopo: ${sys.investigationState ?? 'not_analyzed'}.`
  ];

  const documentedIntentions = relevantDocuments(docs,[sys])
    .slice(0, 4)
    .map(d => `Referência documental existente: ${d.title} (${d.path}).`);

  const risks = [];
  if ((sys.testFiles?.length ?? 0) === 0 && sysTestCases.length === 0) {
    risks.push('Nenhum teste automatizado foi localizado na amostra; cobertura de testes ainda não confirmada.');
  }
  if (sysContracts.some(c => c.bindingMode === 'inspector_required')) {
    risks.push('Presença de referências ou coleções obrigatórias no Inspector sujeitas a NullReference/IndexOutOfRange se não vinculadas em prefab/cena.');
  }
  if (unconfirmedRels.length > 0) {
    risks.push(`Existem ${unconfirmedRels.length} relação(ões) ambígua(s) ou heurística(s) aguardando confirmação.`);
  }

  const hypotheses = [];
  const lifecycleHints=(sys.files??[]).filter(p=>/(?:^|\/)(?:legacy|deprecated|obsolete|archive|archived|discarded|trash|lixeira|obsoleto|descontinuado|tmp|temp|scratch)(?:\/|$)|(?:^|\/)\.?(?:tmp|temp)[_-]/i.test(p));
  if(lifecycleHints.length)hypotheses.push('Possível código legado/temporário (nome não comprova descarte): '+lifecycleHints.slice(0,8).join(', ')+'. Verificar compilação, referências e histórico antes de excluir ou preservar contratos.');
  if ((sys.testFiles?.length ?? 0) === 0 && sysTestCases.length === 0) {
    hypotheses.push('Hipótese de risco: ausência de testes locais aumenta chance de regressão silenciosa.');
  }
  if (outgoingRels.length > 0) {
    observedFacts.push(`Referências entre sistemas observadas estaticamente: ${[...new Set(outgoingRels.map(r => r.to))].join(', ')}. Não comprovam fluxo em runtime.`);
  }
  if (sys.investigationState === 'partial' || sys.investigationState === 'not_analyzed') {
    hypotheses.push(`Lacuna de cobertura: investigação está em estado "${sys.investigationState}"; pode haver dependências não amostradas.`);
  }

  const openQuestions = [];
  if (unconfirmedRels.length > 0) {
    openQuestions.push(`Confirmar alvo real das referências ambíguas: ${unconfirmedRels.map(r => `${r.symbolFrom} -> ${r.symbolTo}`).slice(0, 3).join('; ')}.`);
  }
  if (!documentedIntentions.length) {
    openQuestions.push(`Documentar intenções arquitetônicas de ${sys.name} (nenhum GDD/README específico referenciou este módulo).`);
  }

  return {
    id: `dossier-${slug}`,
    systemId: sys.id,
    slug,
    title: `Dossiê · ${sys.name}`,
    dossierPath: `docs/magicarchive/dossiers/${slug}.md`,
    reviewedCommit,
    investigationState: sys.investigationState ?? 'not_analyzed',
    responsibilities,
    keySymbols,
    flowsAndLifecycle,
    observedFacts,
    documentedIntentions,
    designDecisions: [],
    risks,
    tests: [
      ...(sys.testFiles ?? []).map(t => ({ path: t, kind: 'test_file' })),
      ...sysTestCases.map(t => ({ path: t.path, symbol: t.symbol, kind: 'test_case' }))
    ],
    invariantsAndContracts: sysContracts,
    hypotheses,
    openQuestions,
    dependencies: {
      incoming: [...new Set(incomingRels.map(r => r.from))],
      outgoing: [...new Set(outgoingRels.map(r => r.to))],
      typedIncoming: incomingRels,
      typedOutgoing: outgoingRels,
      unconfirmed: unconfirmedRels,
      investigationState: sys.investigationState ?? 'not_analyzed'
    },
    dependsOn: [...new Set(outgoingRels.map(r => r.to))],
    entryPoints: [...new Set([...(sys.entryPoints ?? []), ...keySymbols.filter(k => k.isEntryPoint).map(k => k.name)])],
    evidenceIds: [...new Set(sysEvidences.slice(0, 25).map(e => e.id))],
    paths: [sys.rootPath],
    sampleFiles: sys.sampleFiles ?? []
  };
}

// A name or technology overlap is not evidence that a definition covers a
// system. Preserve exact identity collisions, but distinguish them from coverage.
function existingSystemCoverage(definitions,sys,candidateId){
 const identity=definitions.find(d=>d.id===candidateId);
 if(identity)return {definition:identity,reason:'existing_identity_requires_review'};
 for(const d of definitions){
  if(!['builder','specialist','constructor'].includes(d.role)||d.entityKind==='skill_only')continue;
  const explicitlyScoped=(d.systems??[]).includes(sys.id)||(d.competencies??[]).includes(sys.id);
  for(const p of d.paths??[]){
   let normalized;try{normalized=normalizeSafeRelPath(p)}catch{continue}
   if(normalized===sys.rootPath||(explicitlyScoped&&sys.rootPath.startsWith(normalized+'/')))
    return {definition:d,reason:'existing_scoped_definition_requires_review'};
  }
 }
 return null;
}
export function buildUnifiedKnowledgeModel(discovery, existingCatalog, opts = {}) {
  const existingAgents = Array.isArray(existingCatalog?.agents) ? existingCatalog.agents : [];
  const projectAgents = existingAgents.filter(
    a => a.scope === 'project' || a.origin?.includes('colmeia') || a.origin === 'docs/magicarchive/guild-catalog.json'
  );
  const colmeiaPresent = Boolean(discovery.existingAgents?.colmeiaPresent);
  const isUnity = discovery.stack.engines.some(e => e.name === 'unity');
  const reviewedCommit = discovery.git?.headCommit ?? 'nogit';

  const affectedPaths = [
    ...discovery.systems.flatMap(s => (s.sampleFiles ?? []).slice(0, 3)),
    ...discovery.configs.slice(0, 5)
  ];
  const rawGuardians = suggestCheckersWithReasons(
    affectedPaths.length ? affectedPaths : ['docs/'],
    { closing: false }
  );
  const registeredIds = new Set(listCheckers().map(c => c.checkerId));
  const selectedGuardians = (isUnity
    ? rawGuardians
    : rawGuardians.filter(g => !g.checkerId.startsWith('unity-'))
  ).filter(g => registeredIds.has(g.checkerId));

  if (!selectedGuardians.some(g => g.checkerId === 'regression-incidents') && !discovery.isEmptyProject) {
    selectedGuardians.push({
      checkerId: 'regression-incidents',
      category: 'regression',
      priority: 2,
      reason: 'Verificação de regressões e incidentes conhecidos no fechamento'
    });
  }

  // Systems & typed relations derived once as single source of truth
  const systems = (discovery.systems ?? []).map(s => ({
    id: s.id,
    persistentId: `sys:${s.id}`,
    name: s.name,
    rootPath: s.rootPath,
    scopeKind: s.scopeKind ?? 'runtime',
    ...(s.ownershipMode ? { ownershipMode: s.ownershipMode } : {}),
    ...(s.looseParentContainer ? { looseParentContainer: true } : {}),
    ...(Array.isArray(s.explicitFiles) && s.explicitFiles.length ? { explicitFiles: s.explicitFiles } : {}),
    fileCount: s.fileCount,
    classification: s.classification ?? 'unknown',
    classificationEvidence: s.classificationEvidence ?? [],
    files: s.files ?? [],
    sampleFiles: s.sampleFiles ?? [],
    entryPoints: s.entryPoints ?? [],
    asmdef: s.asmdef ?? null,
    testFiles: s.testFiles ?? [],
    keySymbols: s.keySymbols ?? [],
    lifecycleHooks: s.lifecycleHooks ?? [],
    serializedFields: s.serializedFields ?? [],
    runtimeInits: s.runtimeInits ?? [],
    invariants: s.invariants ?? [],
    investigationState: s.investigationState ?? discovery.evidenceIndex?.systemInvestigationStates?.[s.id] ?? 'not_analyzed'
  }));
  const systemsById = new Map(systems.map(s => [s.id, s]));

  const evidences = discovery.evidenceIndex?.evidences ?? [];
  const evidencesByPath = new Map();
  for (const ev of evidences) {
    if (!evidencesByPath.has(ev.path)) evidencesByPath.set(ev.path, []);
    evidencesByPath.get(ev.path).push(ev);
  }

  const typedRelations = [];
  const seenRel = new Set();
  for (const e of discovery.dependencyGraph?.edges ?? []) {
    const kind = normalizeRelationKind(e.kind);
    const rid = makeRelationId(e.from, e.to, kind, e.symbolTo ?? '');
    if (seenRel.has(rid)) continue;
    seenRel.add(rid);
    typedRelations.push({
      id: rid,
      from: e.from,
      to: e.to,
      kind,
      confidence: e.confidence ?? (kind === 'inferred_unconfirmed' ? 'heuristic_unconfirmed' : 'observed_structural'),
      symbolFrom: e.symbolFrom ?? null,
      symbolTo: e.symbolTo ?? null,
      evidence: e.evidence ?? null,
      evidenceIds: Array.isArray(e.evidenceIds) ? e.evidenceIds : [],
      ...(e.legacyKind?{legacyKind:e.legacyKind}:{}),
      ...(e.resolution?{resolution:e.resolution}:{}),
      discoveryMethod: e.discoveryMethod ?? 'structural_discovery'
    });
  }

  const contracts = (discovery.evidenceIndex?.contractCandidates ?? []).map(c => ({ ...c, ...(['external_dependency','example','generated'].includes(systemsById.get(c.systemId)?.classification)?{status:'rejected',classification:'external_advisory',reason:'External/example source; retained as discovery evidence, not a project invariant'}:{}) }));
  const contractsBySys = new Map();
  for (const c of contracts) {
    if (!contractsBySys.has(c.systemId)) contractsBySys.set(c.systemId, []);
    contractsBySys.get(c.systemId).push(c);
  }

  const modelContext = {
    systemsById,
    typedRelations,
    contractsBySys,
    evidencesByPath,
    docs: discovery.docs ?? [],
    reviewedCommit,
    isUnity,
    stack: discovery.stack ?? { languages: [], engines: [], frameworks: [], dependencies: [] },
    projectRoot: discovery.rootPath ?? null,
    testFiles: discovery.testsAndTools?.sampleTests ?? []
  };

  // Reused project agents & pre-existing skills
  const isRegeneration = opts.isRegeneration === true;
  const reusedDefinitions = [];
  for (const a of projectAgents) {
    if (
      a.origin === 'docs/magicarchive/guild-catalog.json' &&
      String(a.id).startsWith('guild.')
    ) {
      // Universal guild.* definitions are always projected/upgraded into universalCore with canonical active protocols.
      continue;
    }
    if (
      isRegeneration &&
      a.origin === 'docs/magicarchive/guild-catalog.json' &&
      (String(a.id).startsWith('artifice-') || a.id === 'guardiao-unity-contratos')
    ) {
      continue;
    }
    reusedDefinitions.push({
      id: a.id,
      family: a.family ?? a.role,
      role: a.role,
      title: a.title,
      scope: a.scope,
      origin: a.origin,
      lifecycleState: a.lifecycleState ?? 'reused',
      entityKind: a.entityKind ?? 'agent_definition',
      executionMode: a.executionMode ?? (a.role === 'coordinator' ? 'colmeia_coordinator' : 'specialist_definition'),
      skillPath: a.skillPath ?? null,
      hostAvailability: a.hostAvailability ?? 'registered_not_confirmed_in_host',
      objective: a.description || `Preservar especialista existente "${a.title}" do projeto.`,
      responsibilities: Array.isArray(a.responsibilities) && a.responsibilities.length ? a.responsibilities : [`Atuar em ${(a.paths ?? []).join(', ') || 'escopo declarado no catálogo do projeto'}`],
      boundaries: Array.isArray(a.exclusions) && a.exclusions.length ? a.exclusions : ['Não alterar sistemas fora dos caminhos declarados.'],
      competencies: a.competencies ?? [],
      triggers: a.triggers ?? [],
      systems: Array.isArray(a.systems) && a.origin === 'docs/magicarchive/guild-catalog.json' ? a.systems : (a.systems?.length ? a.systems : (a.paths ?? [])),
      symbols: a.symbols ?? [],
      paths: a.paths ?? [],
      dependencies: a.dependencies ?? [],
      relatedSkills: Array.isArray(a.relatedSkills) && a.origin === 'docs/magicarchive/guild-catalog.json' ? a.relatedSkills : (a.relatedSkills?.length ? a.relatedSkills : (a.skillPath ? [a.id] : [])),
      relatedDecrees: a.relatedDecrees ?? [],
      relatedKnowledge: a.relatedKnowledge ?? [],
      risks: a.risks ?? [],
      delegationCriteria: a.delegationCriteria ?? 'Delegar respeitando escopo declarado no catálogo existente e limite de 2 trabalhadores.',
      mandatoryCheckers: a.tests?.length ? a.tests : ['knowledge-integrity'],
      acceptanceCriteria: ['Alterações verificadas por guardiões aplicáveis.'],
      dossier: a.dossier ?? null,
      evidence: [`Importado de ${a.origin}`],
      evidenceIds: a.evidenceIds ?? [],
      reusedFromExisting: true
    });
  }

  for (const skillPath of discovery.existingAgents?.installedSkills ?? []) {
    const skillId = skillPath.split('/').slice(-2, -1)[0];
    if (!skillId || reusedDefinitions.some(d => d.id === skillId)) continue;
    if (isRegeneration && (skillId.startsWith('artifice-') || skillId === 'guardiao-unity-contratos')) continue;
    reusedDefinitions.push({
      id: skillId,
      family: 'skill',
      role: 'skill',
      entityKind: 'skill_only',
      executionMode: 'skill_reference_only',
      skillPath,
      title: `Skill · ${skillId}`,
      scope: 'project',
      origin: skillPath,
      hostAvailability: 'registered_not_confirmed_in_host',
      objective: `Preservar skill pré-instalada em ${skillPath} (não convertida automaticamente em mago executável).`,
      responsibilities: [`Executar protocolo definido em ${skillPath} quando referenciada explicitamente`],
      boundaries: ['Não sobrescrever skill existente durante a fundação; não registrar como subagente executável sem definição explícita.'],
      competencies: [skillId],
      triggers: [`Referência explícita à skill ${skillId}`],
      systems: [],
      symbols: [],
      paths: [skillPath],
      dependencies: [],
      relatedSkills: [skillId],
      relatedDecrees: [],
      risks: [],
      delegationCriteria: 'Skill de referência apenas; não delegável como subagente nativo.',
      mandatoryCheckers: ['knowledge-integrity'],
      acceptanceCriteria: [`Protocolo em ${skillPath} seguido.`],
      dossier: null,
      evidence: [`Descoberto em ${skillPath}`],
      evidenceIds: [],
      lifecycleState: 'reused',
      reusedFromExisting: true
    });
  }

  // Universal core roles (active primary-agent / local-service protocols, never inactive without subagents)
  const hasCoordinator = colmeiaPresent || reusedDefinitions.some(d => d.role === 'coordinator' || d.id === 'abelha-rainha' || d.id === 'guild.archmage');
  const universalSpecs = buildUniversalRoleProtocols({
    discoverySystems: discovery.systems,
    selectedGuardians
  }).map(u => ({
    ...u,
    skipIf: u.id === 'guild.archmage' ? hasCoordinator : false
  }));

  const universalCore = [];
  for (const u of universalSpecs) {
    if (u.skipIf) continue;
    universalCore.push({
      id: u.id,
      family: u.family,
      role: u.role,
      title: u.title,
      scope: 'general',
      origin: 'universal-foundation',
      lifecycleState: u.lifecycleState ?? 'active',
      state: u.state ?? 'active',
      entityKind: 'agent_definition',
      executionMode: u.executionMode ?? 'primary_agent_role',
      skillPath: null,
      hostAvailability: u.hostAvailability ?? 'primary_agent_role',
      objective: u.objective,
      inputs: u.inputs ?? [],
      responsibilities: u.responsibilities,
      outputs: u.outputs ?? [],
      executionEvidence: u.executionEvidence ?? [],
      boundaries: u.boundaries,
      competencies: u.competencies,
      triggers: u.triggers,
      systems: [],
      symbols: [],
      paths: u.paths ?? discovery.systems.slice(0, 3).map(s => s.rootPath),
      dependencies: [],
      relatedSkills: [],
      relatedDecrees: [],
      risks: [],
      delegationCriteria: 'Papel universal operacional da Guilda (sem subagente independente obrigatório).',
      mandatoryCheckers: u.mandatoryCheckers,
      ...(u.convocationCriteria ? { convocationCriteria: u.convocationCriteria } : {}),
      ...(u.expectedOutputs ? { expectedOutputs: u.expectedOutputs } : {}),
      ...(u.escalationPolicy ? { escalationPolicy: u.escalationPolicy } : {}),
      acceptanceCriteria: ['Evidência independente registrada.'],
      dossier: null,
      evidence: u.evidence,
      evidenceIds: [],
      reusedFromExisting: false
    });
  }

  // Adaptive specialists justified by real discovered systems (single source of truth with significantGuildSystems)
  const significantSystems = significantGuildSystems(systems);
  const maxSpecialists = Math.min(64, Math.max(1, Number(opts.maxSpecialists ?? 24) || 24));
  const mergedCatalogForSimilarity = [...reusedDefinitions, ...universalCore];
  const proposedSpecialists = [];
  const proposedSkills = [];
  const omittedSystems = [];

  const runtimeDiscoveredRoots = systems.filter(s => s.scopeKind !== 'editor_tooling' && s.rootPath && s.rootPath !== '.').map(s => s.rootPath);
  const isAncestorSystemRoot = rp => Boolean(rp && rp !== '.' && runtimeDiscoveredRoots.some(other => other !== rp && other.startsWith(rp + '/')));
  const pathsForSystem = s => {
    if (s.ownershipMode === 'explicit_files' || s.looseParentContainer || isAncestorSystemRoot(s.rootPath)) {
      return [...(s.files ?? [])];
    }
    return [...new Set([s.rootPath, ...(s.explicitFiles ?? [])].filter(Boolean))];
  };

  const entries=opts.guildPlan?opts.guildPlan.groups.map(group=>({group,members:group.systemIds.map(id=>systemsById.get(id))})):significantSystems.map(sys=>({group:null,members:[sys]}));
  for (const {group,members} of entries) {
    if(members.some(s=>!s))throw Error('Guild plan references an unknown system');
    const sys=members[0], memberIds=new Set(members.map(s=>s.id)), paths=[...new Set(members.flatMap(pathsForSystem))];
    const groupName=group?.name??sys.name;
    const slug = slugifyId(sys.id ?? sys.name);
    const candidateId = group?.id??`artifice-${slug}`;
    if(group?.reuseExisting===true){
      const mode=group.reuseMode??'adopt';
      const proof=opts.guildPlan.reuseProofs?.[group.id];
      const owner=reusedDefinitions.find(a=>a.id===group.id);
      if(mode==='adopt'){
        if(!owner||!proof||members.some(sys=>!existingOwnerCovers(owner,sys)))throw Error('Existing guild owner changed: '+group.id);
        continue;
      }
      if(!proof)throw Error('Existing guild owner lacks verified reuse proof: '+group.id);
      // upgrade / merge / replace: allow composing a modernized specialist preserving legacy ID & rollback provenance
    }
    if(group&&group.reuseExisting!==true&&[...reusedDefinitions,...universalCore,...proposedSpecialists].some(s=>s.id===candidateId))throw Error('Guild plan conflicts with an existing definition; preserve it and use a distinct reviewed group ID');
    const coverage=group?null:existingSystemCoverage(reusedDefinitions,sys,candidateId);
    if(coverage){
      omittedSystems.push({id:sys.id,name:sys.name,rootPath:sys.rootPath,reason:coverage.reason,definitionId:coverage.definition.id,requiresReview:true});
      continue;
    }
    const similar = findSimilarSpecialists(mergedCatalogForSimilarity, {
      role: 'builder',
      title: formatFamilyTitle('Artífice', sys.name),
      competencies: [slug, ...(isUnity ? ['unity'] : [])],
      paths: [sys.rootPath]
    });
    // Similarity remains a review hint, never automatic proof of coverage.

    if (!group && proposedSpecialists.length >= maxSpecialists) {
      omittedSystems.push({ id: sys.id, name: sys.name, rootPath: sys.rootPath, reason: `Limite maxSpecialists (${maxSpecialists}) atingido` });
      continue;
    }

    const scopedUnity = isUnity && paths.some(p=>/^(Assets|ProjectSettings)(\/|$)/.test(p));
    const sysCheckers = suggestCheckersWithReasons(members.flatMap(s=>s.sampleFiles), { closing: false })
      .map(c => c.checkerId)
      .filter(cid => registeredIds.has(cid) && (scopedUnity || !cid.startsWith('unity-')));
    const sysDeps = [...new Set(typedRelations.filter(r => memberIds.has(r.from) && !memberIds.has(r.to) && r.kind !== 'inferred_unconfirmed').map(r => r.to))];
    const sysSymbols = members.flatMap(s=>s.keySymbols??[]).map(k => k.qualifiedName ?? k.name);
    const sysContracts = members.flatMap(s=>contractsBySys.get(s.id)??[]);
    const sysEvIds = [...new Set(members.flatMap(s=>s.files).flatMap(f => (evidencesByPath.get(f) ?? []).map(e => e.id)))].slice(0, 20);

    const spec = {
      id: candidateId,
      family: 'artifice',
      role: 'builder',
      title: formatFamilyTitle('Artífice', groupName),
      scope: 'project',
      origin: 'foundation-proposal',
      entityKind: 'agent_definition',
      executionMode: 'specialist_definition',
      skillPath: `.agents/skills/${candidateId}/SKILL.md`,
      hostAvailability: 'registered_not_confirmed_in_host',
      objective: `Manter e evoluir ${groupName} (${paths.join(', ')}) preservando símbolos, invariantes e contratos com ${sysDeps.join(', ') || 'módulos adjacentes'}.`,
      responsibilities: [
        ...members.map(s=>`Implementar e corrigir ${s.name} em ${s.rootPath}`),
        ...(group?[group.justification]:[]),
        ...(sysSymbols.length ? [`Manter coesão de ${sysSymbols.slice(0, 5).join(', ')}`] : []),
        `Preservar contratos com ${sysDeps.join(', ') || 'sistemas vizinhos'}`
      ],
      boundaries: [
        `Não modificar diretamente código fora de ${paths.join(', ')} sem coordenação.`,
        ...(scopedUnity?['Não alterar arquivos .meta manualmente sem preservar GUIDs.']:['Não introduzir dependência ou alterar configuração de build sem revisar o contrato do módulo.'])
      ],
      competencies: [...new Set([slug,...members.flatMap(s=>(s.files??[]).map(p=>({cs:'csharp',js:'javascript',mjs:'javascript',cjs:'javascript',ts:'typescript',tsx:'typescript',py:'python',java:'java',rs:'rust',go:'go',cpp:'cpp',c:'c'}[p.split('.').pop()?.toLowerCase()])).filter(Boolean)),...(scopedUnity?['unity']:[]),...(scopedUnity&&members.some(s=>s.lifecycleHooks?.length)?['unity-lifecycle']:[])])],
      triggers: [
        ...paths.map(p=>`Tarefa altera arquivos em ${p}`),
        ...(sysSymbols.length ? [`Tarefa referencia ${sysSymbols.slice(0, 4).join(', ')}`] : [])
      ],
      systems: [...memberIds],
      symbols: [...new Set(sysSymbols)].slice(0, 15),
      paths,
      dependencies: sysDeps,
      relatedSkills: [candidateId],
      reuseCandidates: similar.slice(0,5).map(({id,score,reasons})=>({id,score,reasons})),
      relatedDecrees: scopedUnity ? ['decree-unity-meta-integrity', 'decree-verify-before-close'] : ['decree-verify-before-close'],
      relatedKnowledge: members.map(s=>`dossier-${slugifyId(s.id)}`),
      risks: [
        ...(sysContracts.length ? [`${sysContracts.length} invariante(s) de contrato observado(s) em ${sys.name}.`] : []),
        ...((sys.testFiles?.length ?? 0) === 0 ? ['Nenhum teste automatizado local identificado na amostra.'] : [])
      ],
      delegationCriteria: `Delegar quando o escopo afetar ${paths.join(', ')}${sysSymbols.length ? ` (${sysSymbols.slice(0, 3).join(', ')})` : ''}, respeitando limite máximo de 2 trabalhadores.`,
      mandatoryCheckers: sysCheckers.length ? sysCheckers : ['knowledge-integrity'],
      acceptanceCriteria: [
        `Verificadores aplicáveis (${(sysCheckers.length ? sysCheckers : ['knowledge-integrity']).join(', ')}) executados após mudança.`,
        `Dossiê docs/magicarchive/dossiers/${slug}.md revisado quando símbolos ou contratos mudarem.`
      ],
      dossier: `docs/magicarchive/dossiers/${slug}.md`,
      evidence: [
        ...members.map(s=>`Sistema detectado com ${s.fileCount} arquivos em ${s.rootPath}`),
        ...(group?group.evidenceRefs.map(p=>'Evidência do planejamento: '+p):[]),
        ...(sys.asmdef ? [`Assembly Definition: ${sys.asmdef}`] : []),
        ...(sysSymbols.length ? [`Símbolos principais: ${sysSymbols.slice(0, 4).join(', ')}`] : []),
        ...(sys.entryPoints.length ? [`Pontos de entrada: ${sys.entryPoints.slice(0, 3).join(', ')}`] : [])
      ],
      evidenceIds: sysEvIds,
      lifecycleState: 'active',
      reusedFromExisting: false
    };
    const bindingInfo = resolveSkillBindings(spec, sys, existingCatalog, modelContext);
    spec.grimoireLayers = bindingInfo.grimoireLayers;
    spec.skillBindings = bindingInfo.skillBindings;
    const reusedProjectSkill = bindingInfo.skillBindings.find(b => b.layer === 'project' && b.reused);
    if (reusedProjectSkill) {
      spec.relatedSkills = [...new Set([reusedProjectSkill.skillId, ...spec.relatedSkills])];
    }
    proposedSpecialists.push(spec);
    const contextualSkill = buildContextualSkillContract(spec, sys, modelContext);
    if (reusedProjectSkill) {
      contextualSkill.reusedFromExisting = true;
      contextualSkill.reusedSkillId = reusedProjectSkill.skillId;
      contextualSkill.skillBindings = bindingInfo.skillBindings;
      contextualSkill.grimoireLayers = bindingInfo.grimoireLayers;
    } else {
      contextualSkill.skillBindings = bindingInfo.skillBindings;
      contextualSkill.grimoireLayers = bindingInfo.grimoireLayers;
    }
    proposedSkills.push(contextualSkill);
  }

  // Specialized Unity Guardian when Unity multi-system is confirmed
  if (isUnity && significantSystems.length >= 2 && !reusedDefinitions.some(d => d.id.includes('guardiao-unity'))) {
    const guardianSpec = {
      id: 'guardiao-unity-contratos',
      family: 'guardiao',
      role: 'checker',
      title: 'Guardião · Contratos Unity',
      scope: 'project',
      origin: 'foundation-proposal',
      entityKind: 'agent_definition',
      executionMode: 'specialist_definition',
      skillPath: '.agents/skills/guardiao-unity-contratos/SKILL.md',
      hostAvailability: 'registered_not_confirmed_in_host',
      objective: 'Proteger GUIDs .meta, dependências .asmdef, referências serializadas no Inspector e execução EditMode/PlayMode autorizada.',
      responsibilities: [
        'Verificar duplicidade de GUIDs em Assets/',
        'Detectar ciclos ou ausências em .asmdef',
        'Validar contratos em ProjectSettings/*RequiredReferences.json respeitando herança e inicialização em runtime'
      ],
      boundaries: [
        'Nunca executar Unity batchmode sem autorização explícita persistida no projeto',
        'Não alterar código de gameplay diretamente'
      ],
      competencies: ['unity', 'guid', 'asmdef', 'serialized-references'],
      triggers: [
        'Alterações em Assets/, prefabs, cenas ou ProjectSettings/*RequiredReferences.json',
        'Adição ou remoção de scripts .cs e arquivos .meta'
      ],
      systems: significantSystems.map(s => s.id),
      symbols: contracts.map(c => `${c.component}.${c.property}`).slice(0, 12),
      paths: ['Assets', 'ProjectSettings'],
      dependencies: [],
      relatedSkills: ['guardiao-unity-contratos'],
      relatedDecrees: ['decree-unity-meta-integrity'],
      relatedKnowledge: ['docs/magicarchive/architecture-map.json'],
      risks: contracts.length ? [`${contracts.length} contrato(s) candidato(s) identificado(s) estaticamente.`] : [],
      delegationCriteria: 'Delegar para inspeção estática ou verificação autorizada de contratos Unity antes de encerrar missões em Assets/.',
      mandatoryCheckers: ['unity-duplicate-guid', 'unity-asmdef-dependencies', 'unity-contract-json'],
      acceptanceCriteria: ['Checkers estáticos aprovados e limitações de cobertura do Unity Editor registradas honestamente.'],
      dossier: 'docs/magicarchive/architecture-map.json',
      evidence: [`Projeto Unity detectado (versão ${discovery.stack.engines.find(e => e.name === 'unity')?.version ?? 'desconhecida'}) com ${significantSystems.length} sistemas`],
      evidenceIds: contracts.flatMap(c => c.evidenceIds).slice(0, 20),
      lifecycleState: 'active',
      reusedFromExisting: false
    };
    const guardianBindings = resolveSkillBindings(guardianSpec, { id: 'unity-contracts', rootPath: 'Assets', files: [] }, existingCatalog, modelContext);
    guardianSpec.grimoireLayers = guardianBindings.grimoireLayers;
    guardianSpec.skillBindings = guardianBindings.skillBindings;
    proposedSpecialists.push(guardianSpec);
    const guardianSkill = buildContextualSkillContract(guardianSpec, {
      id: 'unity-contracts',
      name: 'Contratos Unity',
      rootPath: 'Assets',
      sampleFiles: [...significantSystems.flatMap(s => s.sampleFiles).slice(0, 5)],
      keySymbols: contracts.map(c => ({ qualifiedName: `${c.component}.${c.property}` })),
      investigationState: discovery.evidenceIndex?.investigationState ?? 'partial'
    }, modelContext);
    guardianSkill.grimoireLayers = guardianBindings.grimoireLayers;
    guardianSkill.skillBindings = guardianBindings.skillBindings;
    proposedSkills.push(guardianSkill);
  }

  // Rich decrees
  const proposedDecrees = [];
  if (isUnity) {
    proposedDecrees.push({
      id: 'decree-unity-meta-integrity',
      title: 'Preservar GUIDs .meta e Contratos Serializados Unity',
      rationale: 'Evitar quebra silenciosa de referências em prefabs e cenas durante edições, renomeações ou movimentações em Assets/.',
      reason: 'Evitar quebra de referências em prefabs e cenas durante edições em Assets/.',
      trigger: 'glob',
      hostTriggerMode: 'glob',
      globs: ['Assets/**/*.cs', 'Assets/**/*.meta', 'ProjectSettings/*RequiredReferences.json'],
      scope: 'Assets/ e ProjectSettings/',
      paths: ['Assets', 'ProjectSettings'],
      expectedBehavior: [
        'Preservar arquivos .meta ao mover ou renomear scripts e prefabs.',
        'Usar [FormerlySerializedAs] ao renomear campos [SerializeField] já vinculados em cenas/prefabs.',
        'Distinguir referências obrigatórias no Inspector de campos inicializados em runtime (Awake/Start).'
      ],
      violations: [
        'Deletar ou recriar .meta alterando o GUID de um script referenciado.',
        'Renomear campo [SerializeField] sem migração ou marcação.'
      ],
      exceptions: [
        'Scripts novos ainda não vinculados a nenhum prefab ou cena.'
      ],
      concreteExamples: {
        valid: 'Mover script acompanhado de seu .meta e executar unity-duplicate-guid + unity-contract-json.',
        invalid: 'Renomear campo [SerializeField] em MonoBehaviour sem [FormerlySerializedAs] nem verificação de prefabs.'
      },
      verification: 'Executar unity-duplicate-guid, unity-asmdef-dependencies e unity-contract-json.',
      evidenceIds: evidences.filter(e => e.type === 'contract_invariant').slice(0, 6).map(e => e.id),
      rollbackPlan: 'Reverter arquivo de regra via journal da Academia sem alterar ativos em Assets/.'
    });
  }
  proposedDecrees.push({
    id: 'decree-verify-before-close',
    title: 'Encerramento Proporcional com Evidência Independente',
    rationale: 'Garantir que conclusões de tarefas e atualizações de documentação distingam relatos de agentes de verificações determinísticas reais.',
    reason: 'Separar marcos relatados pelo agente de validações executadas por guardiões ou usuário.',
    trigger: 'always_on',
    hostTriggerMode: 'always_on',
    globs: [],
    scope: 'Todo o repositório (docs/, código e verificadores)',
    paths: ['docs/'],
    expectedBehavior: [
      'Executar ao menos um verificador aplicável antes de declarar tarefa validada.',
      'Registrar explicitamente limitações quando Editor, runtime ou testes não forem executados.'
    ],
    violations: [
      'Declarar build, Unity Editor ou teste como aprovado sem saída real observada.'
    ],
    exceptions: [
      'Consultas puramente exploratórias sem alteração de arquivos.'
    ],
    concreteExamples: {
      valid: 'Reportar checkpoint com evidenceRefs apontando para saída real do checker executado.',
      invalid: 'Marcar marco como validado com base apenas em inspeção visual de código.'
    },
    verification: 'Executar knowledge-integrity e regression-incidents no fechamento.',
    evidenceIds: [],
    rollbackPlan: 'Reverter arquivo de regra via journal da Academia.'
  });

  // Rich system dossiers (include all significant systems AND any system owned by an active builder, including 1-file systems)
  const ownedSystemIds = new Set(proposedSpecialists.filter(s => ['builder', 'specialist', 'constructor'].includes(s.role)).flatMap(s => s.systems ?? []));
  const dossierSystems = [...new Map(
    [...significantSystems, ...systems.filter(s => ownedSystemIds.has(s.id))].map(s => [s.id, s])
  ).values()];
  const systemDossiers = dossierSystems.map(sys => buildRichDossier(sys, modelContext));

  // Total visible agents & library profile
  const totalVisibleAgents = reusedDefinitions.length + universalCore.length + proposedSpecialists.length;
  const libraryProfile = discovery.isEmptyProject || totalVisibleAgents <= 4
    ? 'compact'
    : totalVisibleAgents <= 9
    ? 'standard'
    : 'expanded';

  let competencyPlan = null;
  try {
    competencyPlan = buildCompetencyPlan(discovery, opts.guildPlan ?? null, {
      existingCatalog: { skills: existingCatalog?.skills ?? [] },
      projectRoot: discovery.rootPath ?? null
    });
  } catch (err) {
    competencyPlan = { schemaVersion: 1, profiles: [], ownershipScopes: [], ownershipValidation: { valid: false, resolved: [], conflicts: [{ code: err.code || 'COMPETENCY_PLAN_ERROR', message: err.message, owners: [] }] }, reusedSkillsCount: 0 };
  }

  // M6: Bind reusedDefinitions operationally to active specialists & workflows (not passive file preservation)
  const activeBuilderSpecs = proposedSpecialists.filter(s => ['builder', 'specialist', 'constructor'].includes(s.role));
  for (const reused of reusedDefinitions) {
    const idLower = String(reused.id ?? '').toLowerCase();
    const isSentinel = /sentinela|sentinel|reviewer/i.test(idLower) || reused.role === 'reviewer';
    const isGuardian = /guardiao|guardian|checker/i.test(idLower) || reused.role === 'checker';
    const matchedSpecs = activeBuilderSpecs.filter(sp => {
      if (isSentinel || isGuardian) return true;
      const spPaths = sp.paths ?? [];
      const rPaths = reused.paths ?? [];
      return rPaths.some(rp => spPaths.some(p => p === rp || p.startsWith(rp + '/') || rp.startsWith(p + '/')));
    });
    reused.operationalBinding = {
      workflowStage: isGuardian ? 'post_edit_verification' : isSentinel ? 'pre_or_post_semantic_review' : 'domain_execution',
      boundSpecialistIds: matchedSpecs.map(s => s.id),
      activeInGuildWorkflow: matchedSpecs.length > 0
    };
    for (const sp of matchedSpecs) {
      sp.relatedReusedDefinitions = [...new Set([...(sp.relatedReusedDefinitions ?? []), reused.id])];
    }
  }

  // M6: Propose non-destructive refresh for stale knowledge on disk without modifying project files before approval
  const staleKnowledgeRefreshProposals = (discovery.staleInfo?.dossiers ?? [])
    .filter(sd => sd.needsReview)
    .map(sd => ({
      id: sd.stableId ?? sd.id ?? sd.path,
      path: sd.path,
      reason: sd.reviewReason ?? 'stale_on_disk',
      proposedAction: 'refresh_on_approved_materialization',
      diskModifiedBeforeApproval: false
    }));

  // M3: Synthesize evidence-backed cross-system boundary contracts from confirmed observed edges (never conflating with serialized Inspector fields)
  const ownerBySystemId = new Map();
  for (const sp of activeBuilderSpecs) {
    for (const sid of sp.systems ?? []) ownerBySystemId.set(sid, sp.id);
  }
  const synthesizedBoundaryContracts = [];
  const leads = boundaryInvestigationLeads(discovery)?.items ?? [];
  const seenBoundaryIds = new Set();
  for (const lead of leads.slice(0, 24)) {
    const producerSys = systems.find(s => s.id === lead.toSystemId);
    const consumerSys = systems.find(s => s.id === lead.fromSystemId);
    if (!producerSys || !consumerSys || producerSys.id === consumerSys.id) continue;
    if (['external_dependency', 'example', 'generated'].includes(producerSys.classification) ||
        ['external_dependency', 'example', 'generated'].includes(consumerSys.classification)) continue;
    const toSlug = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const rawId = `bc-${toSlug(lead.fromSystemId)}-${toSlug(lead.toSystemId)}`.slice(0, 60);
    if (seenBoundaryIds.has(rawId)) continue;
    const producerSymbol = lead.targetSymbol || producerSys.keySymbols?.[0]?.qualifiedName || producerSys.keySymbols?.[0]?.name || producerSys.name;
    const consumerSymbol = lead.sourceSymbol || consumerSys.keySymbols?.[0]?.qualifiedName || consumerSys.keySymbols?.[0]?.name || consumerSys.name;
    const evidenceRefs = [...new Set([lead.targetPath, lead.sourcePath].filter(Boolean))];
    if (!evidenceRefs.length) continue;
    const kind = lead.relationKind === 'interface_impl' || lead.relationKind === 'type_reference'
      ? 'shared_model'
      : lead.relationKind === 'event_subscription'
        ? 'runtime_integration'
        : 'api_call';
    const producerOwner = ownerBySystemId.get(producerSys.id) ?? 'unassigned';
    const consumerOwner = ownerBySystemId.get(consumerSys.id) ?? 'unassigned';
    const draft = {
      id: rawId,
      name: `${consumerSys.name} -> ${producerSys.name} (${producerSymbol})`,
      scope: 'inter_domain',
      kind,
      state: 'observed_static',
      claimRole: 'observed_behavior',
      claimRationale: `Observed ${lead.relationKind} from ${lead.sourcePath} to ${producerSymbol} in ${lead.targetPath}.`,
      claimVerification: 'behavioral_test_required',
      producer: { systemId: producerSys.id, path: lead.targetPath, symbol: producerSymbol },
      consumer: { systemId: consumerSys.id, path: lead.sourcePath, symbol: consumerSymbol },
      invariant: `${consumerSymbol} (${consumerSys.id}) depends on ${producerSymbol} (${producerSys.id}); signature or behavioral changes require coordination between ${producerOwner} and ${consumerOwner}.`,
      changeResponsibility: {
        producerOwner,
        consumerOwner,
        coordinationRequired: producerOwner !== consumerOwner
      },
      evidenceRefs,
      verification: {
        kind: 'manual_runtime',
        notes: `Static cross-system reference observed (${lead.relationKind}); runtime interaction requires behavioral verification.`
      }
    };
    const effectiveRoot = opts.projectRoot ?? discovery.projectRoot ?? discovery.rootPath ?? null;
    if (!effectiveRoot) continue;
    try {
      const bound = bindBoundaryContract(effectiveRoot, draft, systems);
      seenBoundaryIds.add(rawId);
      synthesizedBoundaryContracts.push(bound);
    } catch {
      // Skip any lead that fails strict boundary contract validation or file binding
    }
  }

  const builtModel = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    reviewedCommit,
    colmeiaPreserved: colmeiaPresent,
    libraryProfile,
    investigationState: discovery.evidenceIndex?.investigationState ?? (discovery.isEmptyProject ? 'not_analyzed' : 'partial'),
    systemInvestigationStates: discovery.evidenceIndex?.systemInvestigationStates ?? {},
    stack: discovery.stack,
    systems,
    symbols: discovery.evidenceIndex?.symbols ?? [],
    dependencies: typedRelations,
    evidences,
    contracts,
    boundaryContracts: synthesizedBoundaryContracts,
    verifiers: selectedGuardians,
    universalCore,
    reusedDefinitions,
    staleKnowledgeRefreshProposals,
    legacyMigrations: opts.guildPlan?.legacyMigrations ?? [],
    specialists: proposedSpecialists,
    skills: proposedSkills,
    dossiers: systemDossiers,
    decrees: proposedDecrees,
    omittedSystems,
    competencyPlan,
    ownershipScopes: opts.ownershipScopes ?? competencyPlan?.ownershipScopes ?? [],
    ...(opts.guildPlan?{guildPlan:opts.guildPlan}:{}),
    completeness: discovery.completeness,
    risks: discovery.risksAndGaps ?? [],
    gaps: (discovery.risksAndGaps ?? []).filter(g => String(g.id).startsWith('gap:')),
    designDecisions: []
  };
  return reconcileKnowledgeModelIntegrity(builtModel, null, { projectRoot: discovery.rootPath ?? null });
}

export function projectArchitectureMap(model) {
  const sysById = new Map((model.systems ?? []).map(s => [s.id, s]));
  const nodes = (model.systems ?? []).map(s => ({
    id: s.id,
    persistentId: s.persistentId ?? `sys:${s.id}`,
    label: s.name,
    rootPath: s.rootPath,
    fileCount: s.fileCount,
    classification:s.classification??'unknown',
    investigationState: model.systemInvestigationStates?.[s.id] ?? s.investigationState ?? 'not_analyzed',
    keySymbols: (s.keySymbols ?? []).slice(0, 8).map(k => k.qualifiedName ?? k.name)
  }));
  const edges = (model.dependencies ?? [])
    .map(e => ({ ...e }));

  return {
    schemaVersion: 2,
    reviewedCommit: model.reviewedCommit ?? 'nogit',
    investigationState: model.investigationState ?? 'not_analyzed',
    stack: model.stack ?? { languages: [], engines: [], frameworks: [], dependencies: [] },
    nodes,
    edges
  };
}

export function projectSystemDossiers(model) {
  return (model.dossiers ?? []).map(d => {
    const outgoing = (model.dependencies ?? []).filter(r => r.from === d.systemId && r.kind !== 'inferred_unconfirmed');
    const incoming = (model.dependencies ?? []).filter(r => r.to === d.systemId && r.kind !== 'inferred_unconfirmed');
    const unconfirmed = (model.dependencies ?? []).filter(r => (r.from === d.systemId || r.to === d.systemId) && r.kind === 'inferred_unconfirmed');
    return {
      ...d,
      boundaryContracts:(model.boundaryContracts??[]).filter(c=>c.producer.systemId===d.systemId||c.consumer.systemId===d.systemId),
      dependencies: {
        incoming: [...new Set(incoming.map(r => r.from))],
        outgoing: [...new Set(outgoing.map(r => r.to))],
        typedIncoming: incoming,
        typedOutgoing: outgoing,
        unconfirmed,
        investigationState: model.systemInvestigationStates?.[d.systemId] ?? d.investigationState ?? 'not_analyzed'
      }
    };
  });
}


// Derived omission view: a guardian or a name collision is not a builder owner.
export function hasReusedOwner(model,sys){return (model.guildPlan?.groups??[]).some(g=>g.reuseExisting===true&&g.systemIds.includes(sys.id)&&model.guildPlan.reuseProofs?.[g.id]&&existingOwnerCovers((model.reusedDefinitions??[]).find(a=>a.id===g.id),sys));}
export function specialistCoversSystem(specialist,sys){
  if(!specialist||!['builder','specialist','constructor'].includes(specialist.role)||specialist.entityKind==='skill_only'||!(specialist.systems??[]).includes(sys.id))return false;
  const safePaths=(specialist.paths??[]).map(p=>{try{return normalizeSafeRelPath(p);}catch{return null;}}).filter(Boolean);
  if(safePaths.some(safe=>sys.rootPath===safe||sys.rootPath.startsWith(safe+'/')))return true;
  if((sys.ownershipMode==='explicit_files'||sys.looseParentContainer)&&(sys.files??[]).length){
    return sys.files.every(f=>{
      let safeFile=f;
      try{safeFile=normalizeSafeRelPath(f);}catch{/* keep raw */}
      return safePaths.some(safe=>safeFile===safe||safeFile.startsWith(safe+'/'));
    });
  }
  return false;
}
export function deriveOmittedSystems(model,opts={}){
 const selectedIds=opts.selectedSpecialistIds?new Set(opts.selectedSpecialistIds):null;
 const specialists=selectedIds?(model.specialists??[]).filter(s=>selectedIds.has(s.id)):(model.specialists??[]);
 const historical=new Map((model.omittedSystems??[]).map(s=>[s.id,s]));
 const justifiedBySys=new Map((model.guildPlan?.justifiedOmissions??[]).map(om=>[om.systemId,om]));
 return significantGuildSystems(model.systems??[]).filter(sys=>!specialists.some(s=>specialistCoversSystem(s,sys))&&!hasReusedOwner(model,sys)).map(sys=>{
   const justified=justifiedBySys.get(sys.id);
   if(justified){
     return {id:sys.id,name:sys.name,rootPath:sys.rootPath,reason:justified.reason,evidenceRefs:justified.evidenceRefs??[],justifiedOmission:true,requiresReview:false};
   }
   const prior=historical.get(sys.id);
   return prior??{id:sys.id,name:sys.name,rootPath:sys.rootPath,reason:'No explicitly scoped proposed builder; review existing definitions or assign responsibility',requiresReview:true};
 });
}
export function validateGuildCoverageSelection(model,{approvedSpecialistIds=null,approvedDossierIds=null}={}){
  const omittedSystems=deriveOmittedSystems(model,approvedSpecialistIds?{selectedSpecialistIds:approvedSpecialistIds}:{});
  const justifiedIds=new Set((model.guildPlan?.justifiedOmissions??[]).map(om=>om.systemId));
  const uncoveredOwnerSystemIds=omittedSystems.filter(om=>om.justifiedOmission!==true).map(om=>om.id);
  const missingDossierSystemIds=[];
  if(approvedDossierIds){
    const dossiers=new Set(approvedDossierIds);
    for(const sys of significantGuildSystems(model.systems??[])){
      if(justifiedIds.has(sys.id))continue;
      if(!dossiers.has(sys.id))missingDossierSystemIds.push(sys.id);
    }
  }
  const blockingSystemIds=[...new Set([...uncoveredOwnerSystemIds,...missingDossierSystemIds])];
  return {omittedSystems,uncoveredOwnerSystemIds,missingDossierSystemIds,blockingSystemIds};
}

export function projectProposalFromModel(model) {
  return {
    schemaVersion: 2,
    generatedAt: model.generatedAt,
    colmeiaPreserved: model.colmeiaPreserved,
    libraryProfile: model.libraryProfile,
    universalCore: model.universalCore,
    reusedDefinitions: model.reusedDefinitions,
    staleKnowledgeRefreshProposals: model.staleKnowledgeRefreshProposals ?? [],
    legacyMigrations: model.legacyMigrations ?? [],
    proposedSpecialists: model.specialists,
    proposedSkills: model.skills,
    selectedGuardians: model.verifiers,
    proposedDecrees: model.decrees,
    proposedContracts: model.contracts,
    proposedBoundaryContracts:model.boundaryContracts??[],
    systemDossiers: projectSystemDossiers(model),
    omittedSystems: deriveOmittedSystems(model),
    completeness: model.completeness,
    architectureMap: projectArchitectureMap(model),
    risksAndGaps: model.risks ?? [],
    designDecisions: model.designDecisions ?? [],
    knowledgeModel: model
  };
}

const BROAD_ROOT_PATHS = new Set(['.', './', 'assets', 'src', 'lib', 'app', 'packages', 'scripts']);
const SUPERSESSION_STOP_WORDS = new Set([
  'artifice', 'specialist', 'builder', 'skill', 'manter', 'evoluir', 'implementar',
  'corrigir', 'preservar', 'contratos', 'assets', 'scripts', 'componentes', 'sistema',
  'sistemas', 'modulo', 'modulos', 'module', 'service', 'core', 'para', 'com', 'sem'
]);

function supersessionTokens(entity) {
  const raw = [
    entity?.id,
    entity?.title,
    entity?.objective,
    ...(entity?.responsibilities ?? []).filter(r => !/^preservar contratos com/i.test(String(r)))
  ].filter(Boolean).join(' ');
  return new Set(
    raw
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 3 && !SUPERSESSION_STOP_WORDS.has(t))
  );
}

function isSpecificPath(p) {
  const norm = String(p ?? '').replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
  return Boolean(norm) && !BROAD_ROOT_PATHS.has(norm);
}

export function resolveLegacySupersession(legacyEntity, activeBuilders = [], specialistHistory = []) {
  if (!legacyEntity || !Array.isArray(activeBuilders) || !activeBuilders.length) {
    return { supersededBy: null, supersededByAll: [], relation: 'none', confidence: 0, candidates: [] };
  }
  const legacyId = String(legacyEntity.id ?? '');
  const legacyPaths = (legacyEntity.paths ?? []).filter(isSpecificPath);
  const legacySystems = new Set(legacyEntity.systems ?? []);
  const legacySymbols = new Set((legacyEntity.symbols ?? []).map(s => String(s).toLowerCase()));
  const legacyTokens = supersessionTokens(legacyEntity);

  const explicitTargets = new Set(
    (specialistHistory ?? [])
      .filter(h => (h.action === 'replace' || h.action === 'split' || h.action === 'merge') && (h.replacedId === legacyId || h.specialistId === legacyId))
      .flatMap(h => [h.replacementId, h.newId, h.targetSpecialistId, ...(h.parts ?? []).map(p => p.id)])
      .filter(Boolean)
  );

  const scored = [];
  for (const builder of activeBuilders) {
    if (!builder || builder.id === legacyId) continue;
    let score = 0;
    const reasons = [];
    const matchedPaths = [];
    const matchedSystems = [];

    if (explicitTargets.has(builder.id)) {
      score += 100;
      reasons.push('explicit_history');
    }

    if ((builder.relatedSkills ?? []).includes(legacyId)) {
      score += 40;
      reasons.push('related_skill');
    }

    const bPaths = (builder.paths ?? []).filter(isSpecificPath);
    for (const lp of legacyPaths) {
      const lpLow = lp.toLowerCase();
      const exact = bPaths.some(bp => bp.toLowerCase() === lpLow);
      const sub = !exact && bPaths.some(bp => {
        const bpLow = bp.toLowerCase();
        return lpLow.startsWith(bpLow + '/') || bpLow.startsWith(lpLow + '/');
      });
      if (exact) {
        score += 30;
        matchedPaths.push(lp);
      } else if (sub) {
        // Shared interface/header subpaths carry less exclusive ownership weight than exact owned dirs
        const isSharedInterface = /\/interfaces?(?:\/|$)/i.test(lpLow);
        score += isSharedInterface ? 12 : 20;
        matchedPaths.push(lp);
      }
    }
    if (matchedPaths.length) reasons.push(`paths:${matchedPaths.length}`);

    for (const sysId of builder.systems ?? []) {
      if (legacySystems.has(sysId)) {
        score += 25;
        matchedSystems.push(sysId);
      }
    }
    if (matchedSystems.length) reasons.push(`systems:${matchedSystems.length}`);

    let symHits = 0;
    for (const sym of builder.symbols ?? []) {
      if (legacySymbols.has(String(sym).toLowerCase())) symHits += 1;
    }
    if (symHits) {
      score += Math.min(24, symHits * 8);
      reasons.push(`symbols:${symHits}`);
    }

    const bTokens = supersessionTokens(builder);
    let tokenHits = 0;
    for (const t of legacyTokens) {
      if (bTokens.has(t)) tokenHits += 1;
    }
    if (tokenHits) {
      score += Math.min(24, tokenHits * 6);
      reasons.push(`semantic_tokens:${tokenHits}`);
    }

    const reuseEntry = (builder.reuseCandidates ?? []).find(rc => rc.id === legacyId);
    if (reuseEntry && typeof reuseEntry.score === 'number' && reuseEntry.score > 0) {
      score += Math.min(20, reuseEntry.score);
      reasons.push(`reuse_score:${reuseEntry.score}`);
    }

    if (score > 0) {
      scored.push({
        id: builder.id,
        score,
        matchedPaths,
        matchedSystems,
        reasons
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.matchedPaths.length - a.matchedPaths.length || a.id.localeCompare(b.id));
  const qualifying = scored.filter(c => c.score >= 25);
  if (!qualifying.length) {
    return { supersededBy: null, supersededByAll: [], relation: 'none', confidence: 0, candidates: scored.slice(0, 5) };
  }

  const top = qualifying[0];
  // Check for 1:N split: multiple qualifying builders cover distinct non-overlapping paths/systems of the legacy entity
  const splitMembers = [top];
  const coveredUnits = new Set([...top.matchedPaths, ...top.matchedSystems]);
  for (const cand of qualifying.slice(1)) {
    const candUnits = [...cand.matchedPaths, ...cand.matchedSystems];
    const hasDistinctCoverage = candUnits.some(u => !coveredUnits.has(u));
    if (hasDistinctCoverage && cand.score >= Math.max(25, top.score * 0.55)) {
      splitMembers.push(cand);
      for (const u of candUnits) coveredUnits.add(u);
    }
  }

  if (splitMembers.length >= 2) {
    return {
      supersededBy: top.id,
      supersededByAll: splitMembers.map(m => m.id),
      relation: 'split',
      confidence: top.score,
      candidates: qualifying.slice(0, 5)
    };
  }

  return {
    supersededBy: top.id,
    supersededByAll: [top.id],
    relation: '1:1',
    confidence: top.score,
    candidates: qualifying.slice(0, 5)
  };
}

export function reconcileKnowledgeModelIntegrity(next, priorModel = null, { projectRoot = null } = {}) {
  const activeSpecs = Array.isArray(next.specialists) ? next.specialists : [];
  const activeSpecIds = new Set(activeSpecs.map(s => s.id));
  const activeBuilders = activeSpecs.filter(s => ['builder', 'specialist', 'constructor'].includes(s.role) && s.entityKind !== 'skill_only');
  const activeBuilderIds = new Set(activeBuilders.map(s => s.id));
  const activeSystemIds = new Set((next.systems ?? []).map(s => s.id));
  if (Array.isArray(next.boundaryContracts) && next.boundaryContracts.length) {
    next.boundaryContracts = next.boundaryContracts.filter(c => {
      const pId = c?.producer?.systemId;
      const cId = c?.consumer?.systemId;
      if (!activeSystemIds.has(pId) || !activeSystemIds.has(cId)) return false;
      if ((c.scope ?? 'inter_domain') === 'inter_domain' && pId === cId) return false;
      return true;
    });
  }

  // 0. Upgrade universalCore to canonical active operational protocols (preserving Colmeia coordinator rule)
  const hasColmeiaCoordinator = Boolean(next.colmeiaPreserved) ||
    (next.reusedDefinitions ?? []).some(d => d.id === 'abelha-rainha' || (d.role === 'coordinator' && !String(d.id).startsWith('guild.')));
  const canonicalProtocols = buildUniversalRoleProtocols({
    discoverySystems: next.systems ?? [],
    selectedGuardians: next.verifiers ?? []
  });
  const existingUniversalById = new Map((next.universalCore ?? []).map(u => [u.id, u]));
  next.universalCore = canonicalProtocols
    .filter(p => !(p.id === 'guild.archmage' && hasColmeiaCoordinator))
    .map(p => {
      const prev = existingUniversalById.get(p.id) ?? {};
      return {
        ...prev,
        ...p,
        scope: 'general',
        origin: 'universal-foundation',
        entityKind: 'agent_definition',
        skillPath: null,
        systems: [],
        symbols: [],
        paths: prev.paths?.length ? prev.paths : p.paths,
        dependencies: [],
        relatedSkills: [],
        relatedDecrees: [],
        risks: [],
        delegationCriteria: prev.delegationCriteria ?? 'Papel universal operacional da Guilda (sem subagente independente obrigatório).',
        acceptanceCriteria: prev.acceptanceCriteria ?? ['Evidência independente registrada.'],
        dossier: null,
        evidenceIds: prev.evidenceIds ?? [],
        reusedFromExisting: false
      };
    });
  // Drop redundant legacy guild.* entries from reusedDefinitions when universalCore carries them
  if (Array.isArray(next.reusedDefinitions)) {
    next.reusedDefinitions = next.reusedDefinitions.filter(r => !String(r.id).startsWith('guild.'));
  }

  // 0b. Ensure explicit lifecycleState & real 3-layer skillBindings on every specialist, skill, and reusedDefinition
  const sysMap = new Map((next.systems ?? []).map(s => [s.id, s]));
  const skillsById = new Map((next.skills ?? []).map(sk => [sk.id, sk]));
  const isUnityModel = Boolean(next.stack?.engines?.some(e => e.name === 'unity')) ||
    (next.systems ?? []).some(s => Boolean(s.asmdef) || /^(Assets|ProjectSettings)(\/|$)/.test(String(s.rootPath ?? '')));
  const bindingModelContext = {
    systemsById: sysMap,
    stack: next.stack ?? { languages: [], engines: [], frameworks: [], dependencies: [] },
    projectRoot
  };
  const existingCatalogProxy = {
    skills: (next.reusedDefinitions ?? [])
      .filter(r => r.entityKind === 'skill_only' || String(r.skillPath ?? '').includes('.agents/skills/'))
      .map(r => ({
        id: r.id,
        path: r.skillPath ?? `.agents/skills/${r.id}/SKILL.md`,
        systems: r.systems ?? [],
        paths: r.paths ?? [],
        objective: r.objective ?? ''
      }))
  };

  for (const spec of activeSpecs) {
    spec.lifecycleState = 'active';
    const sys = (spec.systems ?? []).map(id => sysMap.get(id)).find(Boolean) ?? null;
    const currentBindings = Array.isArray(spec.skillBindings) ? spec.skillBindings : [];
    const needsBindingDiscriminatingRefresh =
      !Array.isArray(spec.grimoireLayers?.primary) ||
      currentBindings.some(b => b.layer !== 'project' && !b.bindingRole);
    const hasUnverifiedBindings =
      currentBindings.length < 2 ||
      !spec.grimoireLayers ||
      needsBindingDiscriminatingRefresh ||
      currentBindings.some(b => {
        if (b.layer === 'project') return false;
        const v = verifyCompetencyBinding(b, { projectRoot, proposedSkills: next.skills ?? [], reusedDefinitions: next.reusedDefinitions ?? [] });
        return !v.valid;
      });
    if (hasUnverifiedBindings) {
      const resolved = resolveSkillBindings(spec, sys, existingCatalogProxy, bindingModelContext);
      spec.grimoireLayers = resolved.grimoireLayers;
      spec.skillBindings = resolved.skillBindings;
    }
    const sk = skillsById.get(spec.id);
    if (sk) {
      sk.lifecycleState = 'active';
      sk.grimoireLayers = spec.grimoireLayers;
      sk.skillBindings = spec.skillBindings;
      if (!sk.intellectualProfile || !Array.isArray(sk.architecturalContext) || !Array.isArray(sk.extensionStrategy) || !Array.isArray(sk.knownPitfalls)) {
        const contractsBySys = new Map();
        for (const c of next.contracts ?? []) {
          if (c.status === 'rejected') continue;
          if (!contractsBySys.has(c.systemId)) contractsBySys.set(c.systemId, []);
          contractsBySys.get(c.systemId).push(c);
        }
        const regenerated = buildContextualSkillContract(spec, sys, {
          systemsById: sysMap,
          dossiersBySystem: new Map((next.dossiers ?? []).map(d => [d.systemId, d])),
          typedRelations: next.dependencies ?? [],
          contractsBySys,
          boundaryContracts: next.boundaryContracts ?? [],
          docs: [],
          isUnity: isUnityModel,
          stack: bindingModelContext.stack,
          projectRoot
        });
        if (!Array.isArray(sk.architecturalContext) || !sk.architecturalContext.length) sk.architecturalContext = regenerated.architecturalContext;
        if (!Array.isArray(sk.extensionStrategy) || !sk.extensionStrategy.length) sk.extensionStrategy = regenerated.extensionStrategy;
        if (!Array.isArray(sk.knownPitfalls) || !sk.knownPitfalls.length) sk.knownPitfalls = regenerated.knownPitfalls;
        if (!sk.intellectualProfile) sk.intellectualProfile = regenerated.intellectualProfile;
        if ((!sk.concreteScenarios || sk.concreteScenarios.length < 2) && regenerated.concreteScenarios?.length) {
          sk.concreteScenarios = regenerated.concreteScenarios;
        }
      }
    }
  }

  // 0c. Reconcile lifecycleState on reusedDefinitions using evidence-based supersession (1:1, split, merge; never arbitrary .find())
  const replacedIds = new Set(
    (next.specialistHistory ?? [])
      .filter(h => h.action === 'replace' || h.action === 'remove')
      .map(h => h.replacedId ?? h.specialistId)
      .filter(Boolean)
  );
  const mergeTracker = new Map();
  for (const reused of next.reusedDefinitions ?? []) {
    const isSentinelOrGuardian = /sentinela|sentinel|guardiao|guardian/i.test(String(reused.id ?? '')) || ['reviewer', 'checker', 'council'].includes(reused.role);
    let resolution = { supersededBy: null, supersededByAll: [], relation: 'none' };
    if (!isSentinelOrGuardian && (replacedIds.has(reused.id) || ['builder', 'specialist', 'constructor', 'skill'].includes(reused.role))) {
      resolution = resolveLegacySupersession(reused, activeBuilders, next.specialistHistory ?? []);
    }
    if (resolution.supersededBy) {
      reused.lifecycleState = 'superseded';
      reused.supersededBy = resolution.supersededBy;
      reused.supersededByAll = resolution.supersededByAll;
      reused.supersessionRelation = resolution.relation;
      reused.routingEligible = false;
      if (resolution.relation === '1:1') {
        const list = mergeTracker.get(resolution.supersededBy) ?? [];
        list.push(reused);
        mergeTracker.set(resolution.supersededBy, list);
      }
    } else {
      reused.lifecycleState = reused.lifecycleState === 'historical' ? 'historical' : (reused.lifecycleState === 'active' ? 'active' : 'reused');
    }
  }
  for (const [, legacyGroup] of mergeTracker.entries()) {
    if (legacyGroup.length >= 2) {
      for (const r of legacyGroup) {
        r.supersessionRelation = 'merge';
      }
    }
  }

  // 0d. Ensure every system owned by an active builder has a rich dossier (including 1-file systems like assets-editor)
  next.dossiers = Array.isArray(next.dossiers) ? next.dossiers : [];
  const existingDossierSysIds = new Set(next.dossiers.map(d => d.systemId));
  const contractsBySysForDossier = new Map();
  for (const c of next.contracts ?? []) {
    if (c.status === 'rejected') continue;
    if (!contractsBySysForDossier.has(c.systemId)) contractsBySysForDossier.set(c.systemId, []);
    contractsBySysForDossier.get(c.systemId).push(c);
  }
  const dossierCtx = {
    typedRelations: next.dependencies ?? [],
    contractsBySys: contractsBySysForDossier,
    evidencesByPath: new Map(),
    docs: [],
    reviewedCommit: next.reviewedCommit ?? 'nogit',
    testFiles: []
  };
  for (const spec of activeBuilders) {
    for (const sid of spec.systems ?? []) {
      if (existingDossierSysIds.has(sid)) continue;
      const sysObj = sysMap.get(sid);
      if (!sysObj) continue;
      next.dossiers.push(buildRichDossier(sysObj, dossierCtx));
      existingDossierSysIds.add(sid);
    }
  }

  const reusedIds = new Set((next.reusedDefinitions ?? []).map(r => r.id));
  const activeReusedGroupIds = new Set(
    (next.guildPlan?.groups ?? [])
      .filter(g => g.reuseExisting === true && reusedIds.has(g.id))
      .map(g => g.id)
  );
  const validOwnerIds = new Set([...activeBuilderIds, ...activeReusedGroupIds]);

  // 1. Purge ghost skills belonging to removed specialists
  if (Array.isArray(next.skills)) {
    next.skills = next.skills.filter(sk => activeSpecIds.has(sk.id));
  }

  // 2. Clean guildPlan groups & reuseProofs for removed specialists
  if (next.guildPlan && Array.isArray(next.guildPlan.groups)) {
    next.guildPlan.groups = next.guildPlan.groups.filter(g => validOwnerIds.has(g.id));
    if (next.guildPlan.reuseProofs && typeof next.guildPlan.reuseProofs === 'object') {
      for (const k of Object.keys(next.guildPlan.reuseProofs)) {
        if (!activeReusedGroupIds.has(k)) delete next.guildPlan.reuseProofs[k];
      }
    }
  }

  // 3. Reconcile ownershipScopes atomically & selectively (preserving untouched scopes)
  const systemsById = new Map((next.systems ?? []).map(s => [s.id, s]));
  const priorSpecsById = new Map((priorModel?.specialists ?? []).map(s => [s.id, s]));
  const existingScopes = Array.isArray(next.ownershipScopes) ? next.ownershipScopes : [];
  const retainedByOwner = new Map();
  const hygieneScopes = [];

  for (const sc of existingScopes) {
    if (!sc || typeof sc !== 'object') continue;
    if (sc.scopeKind === 'workspace_hygiene') {
      hygieneScopes.push(sc);
      continue;
    }
    if (!validOwnerIds.has(sc.primaryOwner)) continue;
    retainedByOwner.set(sc.primaryOwner, {
      ...sc,
      collaborators: (sc.collaborators ?? []).filter(id => validOwnerIds.has(id) && id !== sc.primaryOwner),
      dependsOn: (sc.dependsOn ?? []).filter(id => validOwnerIds.has(id) && id !== sc.primaryOwner)
    });
  }

  const ownerBySystem = new Map();
  for (const spec of activeBuilders) {
    for (const sid of spec.systems ?? []) ownerBySystem.set(sid, spec.id);
  }

  const reconciledScopes = [...hygieneScopes];
  const seenOwners = new Set();

  for (const spec of activeBuilders) {
    seenOwners.add(spec.id);
    const prevScope = retainedByOwner.get(spec.id);
    const priorSpec = priorSpecsById.get(spec.id);
    const specPaths = (spec.paths ?? []).filter(Boolean);
    const unchanged = Boolean(
      prevScope &&
      priorSpec &&
      JSON.stringify([...(priorSpec.paths ?? [])].sort()) === JSON.stringify([...specPaths].sort()) &&
      JSON.stringify([...(priorSpec.systems ?? [])].sort()) === JSON.stringify([...(spec.systems ?? [])].sort()) &&
      priorSpec.role === spec.role
    );
    if (unchanged) {
      reconciledScopes.push(prevScope);
      continue;
    }
    const ownedSystems = (spec.systems ?? []).map(id => systemsById.get(id)).filter(Boolean);
    const inferredKind = prevScope?.scopeKind ??
      (ownedSystems.some(s => s.scopeKind === 'editor_tooling') || (specPaths.length > 0 && specPaths.every(p => /(?:^|\/)Editor(?:\/|$)|^ProjectSettings(?:\/|$)/i.test(p)))
        ? 'editor_tooling'
        : 'runtime');
    const dependsOn = [...new Set(
      (next.dependencies ?? [])
        .filter(e => (spec.systems ?? []).includes(e.from) && e.kind !== 'inferred_unconfirmed')
        .map(e => ownerBySystem.get(e.to))
        .filter(target => target && target !== spec.id)
    )];
    const exclude = [...new Set([
      ...(prevScope?.exclude ?? []),
      ...(next.systems ?? [])
        .filter(s => s.scopeKind === 'editor_tooling' && inferredKind !== 'editor_tooling' && specPaths.some(inc => s.rootPath && s.rootPath.startsWith(inc + '/')))
        .map(s => s.rootPath)
    ])];

    if (!specPaths.length) continue;
    const rawScope = {
      schemaVersion: 1,
      systemId: spec.systems?.[0] ?? prevScope?.systemId ?? null,
      primaryOwner: spec.id,
      collaborators: prevScope?.collaborators ?? [],
      dependsOn,
      include: [...new Set(specPaths)],
      exclude,
      writableAuthority: prevScope?.writableAuthority ?? 'primary_exclusive',
      scopeKind: inferredKind
    };
    try {
      reconciledScopes.push(normalizeOwnershipScope(rawScope, { projectRoot }));
    } catch {
      // Do not silence invalid scopes (e.g. root "." or traversal); preserve so QualityGates catches them.
      reconciledScopes.push(rawScope);
    }
  }

  // Keep verified reused-owner scopes that are still active
  for (const [ownerId, sc] of retainedByOwner.entries()) {
    if (!seenOwners.has(ownerId) && activeReusedGroupIds.has(ownerId)) {
      reconciledScopes.push(sc);
    }
  }

  next.ownershipScopes = reconciledScopes;

  // 4. Reconcile competencyPlan profiles & ownershipValidation
  const scopeByOwner = new Map(reconciledScopes.filter(s => s.primaryOwner).map(s => [s.primaryOwner, s]));
  const filesUniverse = [...new Set([
    ...(next.systems ?? []).flatMap(s => s.files ?? []),
    ...reconciledScopes.flatMap(sc => (sc.include ?? []).filter(p => /\.[a-z0-9]+$/i.test(p)))
  ])];
  let ownershipValidation;
  try {
    ownershipValidation = reconciledScopes.length
      ? validateOwnershipScopes(reconciledScopes, { filesUniverse, projectRoot })
      : { valid: true, resolved: [], conflicts: [] };
  } catch (err) {
    ownershipValidation = {
      valid: false,
      resolved: [],
      conflicts: [{ code: err.code || 'OWNERSHIP_SCOPE_INVALID', message: err.message, owners: [] }]
    };
  }

  if (next.competencyPlan || reconciledScopes.length) {
    const prevProfiles = new Map((next.competencyPlan?.profiles ?? []).map(p => [p.specialistId, p]));
    const nextProfiles = [];
    for (const spec of activeBuilders) {
      const prev = prevProfiles.get(spec.id);
      const sc = scopeByOwner.get(spec.id) ?? null;
      const ownedSystems = (spec.systems ?? []).map(id => systemsById.get(id)).filter(Boolean);
      const technologies = prev?.technologies?.length
        ? prev.technologies
        : [...new Set(ownedSystems.map(s => s.language || (s.asmdef ? 'unity-csharp' : 'generic')).filter(Boolean))];
      nextProfiles.push({
        ...(prev ?? {}),
        specialistId: spec.id,
        title: spec.title || prev?.title || spec.id,
        scopeKind: sc?.scopeKind ?? prev?.scopeKind ?? 'runtime',
        systemIds: [...(spec.systems ?? [])],
        technologies,
        dependsOn: sc?.dependsOn ?? (prev?.dependsOn ?? []).filter(id => validOwnerIds.has(id)),
        collaborators: sc?.collaborators ?? (prev?.collaborators ?? []).filter(id => validOwnerIds.has(id)),
        reusedSkills: prev?.reusedSkills ?? [],
        proposedLayers: prev?.proposedLayers ?? ['universal', ...technologies, ...(spec.systems ?? []).slice(0, 3)],
        ownershipScope: sc,
        justification: spec.revisionJustification || spec.objective || prev?.justification || `Scoped boundary for ${spec.id}`
      });
    }
    for (const [ownerId, prev] of prevProfiles.entries()) {
      if (!activeBuilderIds.has(ownerId) && activeReusedGroupIds.has(ownerId)) {
        nextProfiles.push({
          ...prev,
          dependsOn: (prev.dependsOn ?? []).filter(id => validOwnerIds.has(id)),
          collaborators: (prev.collaborators ?? []).filter(id => validOwnerIds.has(id)),
          ownershipScope: scopeByOwner.get(ownerId) ?? prev.ownershipScope ?? null
        });
      }
    }
    next.competencyPlan = {
      ...(next.competencyPlan ?? { schemaVersion: 1, createdAt: new Date().toISOString() }),
      profiles: nextProfiles,
      ownershipScopes: reconciledScopes,
      ownershipValidation,
      reusedSkillsCount: nextProfiles.reduce((n, p) => n + (p.reusedSkills?.length ?? 0), 0)
    };
  }

  return next;
}

export function applyModelRevision(model, input = {}) {
  const next = JSON.parse(JSON.stringify(model));
  const registeredCheckerIds = new Set(listCheckers().map(c => c.checkerId));

  const requireTarget = (target, label) => { if (!target) throw new Error('Unknown revision target: '+label); return target; };
  const context = () => ({typedRelations:next.dependencies,contractsBySys:new Map(),evidencesByPath:new Map(),docs:[],reviewedCommit:next.reviewedCommit,testFiles:[]});
  // 1. System refinements, applied to an isolated copy before publication.
  for (const ref of Array.isArray(input.systemRefinements) ? input.systemRefinements : []) {
    const sysId = String(ref.systemId ?? '');
    if (!sysId) throw new Error('systemRefinements.systemId is required');
    if (!['add','ignore','remove','merge','split','externalize','update'].includes(ref.action)) throw new Error('Unsupported system action: '+ref.action);
    if (ref.action === 'add') {
      if (next.systems.some(s=>s.id===sysId)) throw new Error('Duplicate system: '+sysId);
      if (!ref.name || !ref.rootPath || !ref.files?.length) throw new Error('Adding system requires name, rootPath and observed files');
      normalizeSafeRelPath(ref.rootPath);
      for (const path of ref.files) normalizeSafeRelPath(path);
      const sys={id:sysId,name:ref.name,rootPath:ref.rootPath,files:ref.files,fileCount:ref.files.length,sampleFiles:ref.files.slice(0,12),keySymbols:[],entryPoints:[],testFiles:[],classification:ref.classification??'unknown',investigationState:'partial',discoveryMethod:'archmage_semantic_review',evidenceIds:input.evidenceRefs??[]};
      next.systems.push(sys);
      next.dossiers.push(buildRichDossier(sys,context()));
      continue;
    }
    requireTarget(next.systems.find(s=>s.id===sysId),sysId);
    if (['ignore','remove','merge','split'].includes(ref.action)) {
      next.systemHistory=next.systemHistory??[];
      next.systemHistory.push({action:ref.action,system:structuredClone(next.systems.find(s=>s.id===sysId)),evidenceRefs:input.evidenceRefs??[]});
    }
    if(ref.action==='externalize'){
      const sys=next.systems.find(s=>s.id===sysId);sys.classification='external_dependency';
      sys.classificationEvidence={source:'archmage_review',evidenceRefs:input.evidenceRefs??[]};
      const removed=new Set(next.specialists.filter(s=>(s.systems??[]).length===1&&s.systems[0]===sysId).map(s=>s.id));
      next.specialists=next.specialists.filter(s=>!removed.has(s.id));
      for(const spec of next.specialists)spec.systems=(spec.systems??[]).filter(id=>id!==sysId);
      next.skills=next.skills.filter(s=>!removed.has(s.id));
      for(const skill of next.skills)if(skill.allowedScope)skill.allowedScope.systems=(skill.allowedScope.systems??[]).filter(id=>id!==sysId);
      next.dossiers=next.dossiers.filter(d=>d.systemId!==sysId);
      next.contracts=(next.contracts??[]).map(c=>c.systemId===sysId?{...c,status:'rejected',classification:'external_advisory'}:c);
      continue;
    }
    if(ref.action==='split'){
      const source=next.systems.find(s=>s.id===sysId);const parts=expandSplitParts(source,ref.parts);
      const ids=parts.map(p=>p.systemId);
      if(new Set(ids).size!==ids.length||ids.some(id=>next.systems.some(s=>s.id===id)))throw new Error('Split system IDs must be new and unique');
      const affected=next.dependencies.filter(r=>r.from===sysId||r.to===sysId);
      for(const r of affected){const assignment=ref.relationAssignments?.find(a=>a.relationId===r.id);if(!assignment||!ids.includes(assignment.systemId))throw new Error('Split needs explicit relation assignment: '+r.id);if(r.from===sysId)r.from=assignment.systemId;if(r.to===sysId)r.to=assignment.systemId;}
      for(const c of next.contracts??[])if(c.systemId===sysId){const part=parts.find(p=>p.files.includes(c.path));if(!part)throw new Error('Split cannot assign contract without observed path: '+c.id);c.systemId=part.systemId;}
      next.systems=next.systems.filter(s=>s.id!==sysId);next.dossiers=next.dossiers.filter(d=>d.systemId!==sysId);
      for(const part of parts){const sys={...source,id:part.systemId,persistentId:'sys:'+part.systemId,name:part.name,rootPath:part.rootPath,files:part.files,fileCount:part.files.length,sampleFiles:part.files.slice(0,12),keySymbols:(source.keySymbols??[]).filter(k=>part.files.includes(k.path)),entryPoints:(source.entryPoints??[]).filter(p=>part.files.includes(p)),testFiles:(source.testFiles??[]).filter(p=>part.files.includes(p)),serializedFields:(source.serializedFields??[]).filter(p=>part.files.includes(p.path)),runtimeInits:(source.runtimeInits??[]).filter(p=>part.files.includes(p.path)),invariants:(source.invariants??[]).filter(p=>part.files.includes(p.path)),semanticSourceHashes:null,investigationState:'partial',discoveryMethod:'archmage_semantic_review'};next.systems.push(sys);next.dossiers.push(buildRichDossier(sys,context()));}
      for(const spec of next.specialists)spec.systems=(spec.systems??[]).flatMap(id=>id===sysId?ids:[id]);
      for(const skill of next.skills)if(skill.allowedScope)skill.allowedScope.systems=(skill.allowedScope.systems??[]).flatMap(id=>id===sysId?ids:[id]);
      continue;
    }
    if (ref.action === 'merge') { requireTarget(next.systems.find(s=>s.id===ref.targetSystemId),ref.targetSystemId); if(sysId===ref.targetSystemId) throw new Error('Cannot merge system into itself'); }
    if (ref.action === 'ignore' || ref.action === 'remove') {
      next.systems = next.systems.filter(s => s.id !== sysId);
      next.dependencies = next.dependencies.filter(e => e.from !== sysId && e.to !== sysId);
      next.dossiers = next.dossiers.filter(d => d.systemId !== sysId);
      next.specialists = next.specialists.filter(
        s => !((s.systems ?? []).includes(sysId) && s.id === `artifice-${sysId}`)
      );
      next.skills = (next.skills ?? []).filter(sk => sk.id !== `artifice-${sysId}`);
      for(const spec of next.specialists)spec.systems=(spec.systems??[]).filter(id=>id!==sysId);
      for(const skill of next.skills)if(skill.allowedScope)skill.allowedScope.systems=(skill.allowedScope.systems??[]).filter(id=>id!==sysId);
      next.contracts=(next.contracts??[]).map(c=>c.systemId===sysId?{...c,systemId:null,status:'system_retired_requires_review'}:c);
    } else if (ref.action === 'merge' && ref.targetSystemId) {
      const targetId = String(ref.targetSystemId);
      const sourceSys = next.systems.find(s => s.id === sysId);
      const targetSys = next.systems.find(s => s.id === targetId);
      if (sourceSys && targetSys) {
        targetSys.files = [...new Set([...(targetSys.files ?? []), ...(sourceSys.files ?? [])])];
        targetSys.fileCount = targetSys.files.length;
        if(sourceSys.semanticSourceHashes||targetSys.semanticSourceHashes){
          const sourceHashes=sourceSys.semanticSourceHashes??{},targetHashes=targetSys.semanticSourceHashes??{};
          for(const path of Object.keys(sourceHashes))if(targetHashes[path]&&sourceHashes[path]!==targetHashes[path])throw Error('Merge contains conflicting semantic evidence: '+path);
          targetSys.semanticSourceHashes={...sourceHashes,...targetHashes};
        }
        targetSys.sampleFiles = [...new Set([...(targetSys.sampleFiles ?? []), ...(sourceSys.sampleFiles ?? [])])].slice(0, 12);
        targetSys.keySymbols = [...(targetSys.keySymbols ?? []), ...(sourceSys.keySymbols ?? [])].slice(0, 25);
      }
      const sourceDos = next.dossiers.find(d => d.systemId === sysId);
      const targetDos = next.dossiers.find(d => d.systemId === targetId);
      if (sourceDos && targetDos) {
        targetDos.paths = [...new Set([...(targetDos.paths ?? []), ...(sourceDos.paths ?? [])])];
        targetDos.sampleFiles = [...new Set([...(targetDos.sampleFiles ?? []), ...(sourceDos.sampleFiles ?? [])])].slice(0, 12);
        targetDos.observedFacts = [...new Set([...(targetDos.observedFacts ?? []), ...(sourceDos.observedFacts ?? []), `Fundido por análise do Arquimago com "${sysId}"`])];
        targetDos.keySymbols = [...(targetDos.keySymbols ?? []), ...(sourceDos.keySymbols ?? [])].slice(0, 20);
      }
      const targetSpec = next.specialists.find(s => s.id === `artifice-${targetId}` || (s.systems ?? []).includes(targetId));
      if (targetSpec && sourceDos) {
        targetSpec.paths = [...new Set([...(targetSpec.paths ?? []), ...(sourceDos.paths ?? [])])];
        targetSpec.systems = [...new Set([...(targetSpec.systems ?? []), sysId])];
      }
      const targetSkill = (next.skills ?? []).find(sk => sk.id === (targetSpec?.id ?? `artifice-${targetId}`));
      if (targetSkill && sourceDos) {
        targetSkill.allowedScope.paths = [...new Set([...(targetSkill.allowedScope?.paths ?? []), ...(sourceDos.paths ?? [])])];
        targetSkill.allowedScope.systems = [...new Set([...(targetSkill.allowedScope?.systems ?? []), sysId])];
      }
      for(const spec of next.specialists)spec.systems=[...new Set((spec.systems??[]).map(id=>id===sysId?targetId:id))];
      for(const skill of next.skills)if(skill.allowedScope)skill.allowedScope.systems=[...new Set((skill.allowedScope.systems??[]).map(id=>id===sysId?targetId:id))];
      for(const contract of next.contracts??[])if(contract.systemId===sysId)contract.systemId=targetId;
      next.systems = next.systems.filter(s => s.id !== sysId);
      next.dependencies = next.dependencies
        .map(e => ({ ...e, from: e.from === sysId ? targetId : e.from, to: e.to === sysId ? targetId : e.to }))
        .filter(e => e.from !== e.to);
      next.dossiers = next.dossiers.filter(d => d.systemId !== sysId);
      next.specialists = next.specialists.filter(s => s.id !== `artifice-${sysId}`);
      next.skills = (next.skills ?? []).filter(sk => sk.id !== `artifice-${sysId}`);
    } else if (ref.action === 'update') {
      const sys = next.systems.find(s => s.id === sysId);
      if (sys && ref.name) sys.name = String(ref.name);
      if(ref.classification)sys.classification=ref.classification;
      if(ref.rootPath)sys.rootPath=normalizeSafeRelPath(ref.rootPath);
      if(ref.files){sys.files=ref.files.map(normalizeSafeRelPath);sys.fileCount=sys.files.length;sys.sampleFiles=sys.files.slice(0,12);}
      const dos = next.dossiers.find(d => d.systemId === sysId);
      if (dos) {
        if (Array.isArray(ref.paths)) dos.paths = ref.paths.map(String);
        if (Array.isArray(ref.dependencies)) {
          for (const depTarget of ref.dependencies.map(String)) {
            if (!next.dependencies.some(e => e.from === sysId && e.to === depTarget)) {
              next.dependencies.push({
                id: makeRelationId(sysId, depTarget, 'static_code_dependency'),
                from: sysId,
                to: depTarget,
                kind: 'static_code_dependency',
                confidence: 'confirmed_semantic',
                evidence: 'archmage-revision',
                evidenceIds: input.evidenceRefs ?? []
              });
            }
          }
        }
      }
    }
  }

  // 2. Specialist overrides
  for (const ov of Array.isArray(input.specialistOverrides) ? input.specialistOverrides : []) {
    const specId = String(ov.id ?? '').trim();
    const action = String(ov.action ?? 'update');
    if (!specId) throw new Error('specialistOverrides.id is required');
    if(!['add','update','remove','reuse','rename','replace','split','merge'].includes(action)) throw new Error('Unsupported specialist action: '+action);
    if(action==='add' && next.specialists.some(s=>s.id===specId)) throw new Error('Duplicate specialist: '+specId);
    if(action!=='add') requireTarget(next.specialists.find(s=>s.id===specId),specId);
    if(action==='reuse') requireTarget(next.reusedDefinitions.find(s=>s.id===ov.reuseExistingId),ov.reuseExistingId);

    if (action === 'remove' || action === 'reuse') {
      const removedSpec = next.specialists.find(s => s.id === specId);
      if (removedSpec) {
        next.specialistHistory = next.specialistHistory ?? [];
        next.specialistHistory.push({
          action,
          specialistId: specId,
          specialist: structuredClone(removedSpec),
          reuseExistingId: ov.reuseExistingId ?? null,
          evidenceRefs: input.evidenceRefs ?? [],
          at: new Date().toISOString()
        });
      }
      next.specialists = next.specialists.filter(s => s.id !== specId);
      next.skills = (next.skills ?? []).filter(sk => sk.id !== specId);
      if (action === 'reuse' && ov.reuseExistingId) {
        const reused = next.reusedDefinitions.find(r => r.id === ov.reuseExistingId);
        if (reused && Array.isArray(ov.paths)) {
          reused.paths = [...new Set([...(reused.paths ?? []), ...ov.paths.map(String)])];
        }
      }
      continue;
    }

    const justification = String(ov.justification ?? '').trim();
    const ev = Array.isArray(ov.evidence) ? ov.evidence.map(String).filter(Boolean) : [];
    if (!justification || !ev.length) {
      throw new Error(`Specialist revision for "${specId}" requires justification and evidence`);
    }

    if (action === 'rename') {
      const newId = String(ov.newId ?? '').trim();
      if (!newId) throw new Error('Specialist rename requires newId');
      if (next.specialists.some(s => s.id === newId)) throw new Error('Duplicate specialist target ID: ' + newId);
      const target = next.specialists.find(s => s.id === specId);
      next.specialistHistory = next.specialistHistory ?? [];
      next.specialistHistory.push({ action: 'rename', fromId: specId, toId: newId, justification, evidence: ev, at: new Date().toISOString() });
      target.id = newId;
      if (ov.title) target.title = String(ov.title);
      target.skillPath = `.agents/skills/${newId}/SKILL.md`;
      target.relatedSkills = [...new Set((target.relatedSkills ?? []).map(id => id === specId ? newId : id))];
      target.evidence = [...new Set([...(target.evidence ?? []), ...ev])];
      target.revisionJustification = justification;
      const targetSkill = (next.skills ?? []).find(sk => sk.id === specId);
      if (targetSkill) {
        targetSkill.id = newId;
        targetSkill.skillPath = target.skillPath;
        if (ov.title) targetSkill.title = target.title;
      }
      if (Array.isArray(next.ownershipScopes)) {
        next.ownershipScopes = next.ownershipScopes.map(sc => ({
          ...sc,
          primaryOwner: sc.primaryOwner === specId ? newId : sc.primaryOwner,
          collaborators: (sc.collaborators ?? []).map(c => c === specId ? newId : c),
          dependsOn: (sc.dependsOn ?? []).map(d => d === specId ? newId : d)
        }));
      }
      continue;
    }

    if (action === 'replace') {
      const newId = String(ov.newId ?? '').trim();
      if (!newId) throw new Error('Specialist replace requires newId');
      if (newId !== specId && next.specialists.some(s => s.id === newId)) throw new Error('Duplicate specialist target ID: ' + newId);
      const prevSpec = next.specialists.find(s => s.id === specId);
      next.specialistHistory = next.specialistHistory ?? [];
      next.specialistHistory.push({ action: 'replace', replacedId: specId, replacementId: newId, specialist: structuredClone(prevSpec), justification, evidence: ev, at: new Date().toISOString() });
      next.specialists = next.specialists.filter(s => s.id !== specId);
      next.skills = (next.skills ?? []).filter(sk => sk.id !== specId);
      const replacement = {
        ...structuredClone(prevSpec),
        id: newId,
        title: formatFamilyTitle('Artífice', String(ov.title ?? prevSpec.title ?? newId)),
        objective: ov.objective ? String(ov.objective) : justification,
        skillPath: `.agents/skills/${newId}/SKILL.md`,
        systems: Array.isArray(ov.systems) ? ov.systems.map(String) : [...(prevSpec.systems ?? [])],
        paths: Array.isArray(ov.paths) ? ov.paths.map(String) : [...(prevSpec.paths ?? [])],
        responsibilities: Array.isArray(ov.responsibilities) ? ov.responsibilities.map(String) : [...(prevSpec.responsibilities ?? [])],
        boundaries: Array.isArray(ov.boundaries) ? ov.boundaries.map(String) : [...(prevSpec.boundaries ?? [])],
        competencies: Array.isArray(ov.competencies) ? ov.competencies.map(String) : [...(prevSpec.competencies ?? [])],
        triggers: Array.isArray(ov.triggers) ? ov.triggers.map(String) : [...(prevSpec.triggers ?? [])],
        symbols: Array.isArray(ov.symbols) ? ov.symbols.map(String) : [...(prevSpec.symbols ?? [])],
        mandatoryCheckers: Array.isArray(ov.mandatoryCheckers) ? ov.mandatoryCheckers.map(String) : [...(prevSpec.mandatoryCheckers ?? ['knowledge-integrity'])],
        acceptanceCriteria: Array.isArray(ov.acceptanceCriteria) ? ov.acceptanceCriteria.map(String) : [...(prevSpec.acceptanceCriteria ?? [])],
        relatedSkills: [newId],
        evidence: [...new Set([...(prevSpec.evidence ?? []), ...ev])],
        revisionJustification: justification,
        lifecycleState: 'active'
      };
      const repSys = next.systems.find(s => replacement.systems.includes(s.id)) ?? null;
      const repBindings = resolveSkillBindings(replacement, repSys, {}, { systemsById: new Map(next.systems.map(s => [s.id, s])), stack: next.stack ?? {} });
      replacement.grimoireLayers = repBindings.grimoireLayers;
      replacement.skillBindings = repBindings.skillBindings;
      next.specialists.push(replacement);
      next.skills.push(buildContextualSkillContract(replacement, repSys, {
        systemsById: new Map(next.systems.map(s => [s.id, s])),
        dossiersBySystem: new Map(next.dossiers.map(d => [d.systemId, d])),
        typedRelations: next.dependencies,
        contractsBySys: new Map(),
        boundaryContracts: next.boundaryContracts ?? [],
        docs: [],
        isUnity: next.stack?.engines?.some(e => e.name === 'unity'),
        stack: next.stack ?? {}
      }));
      continue;
    }

    if (action === 'split') {
      const parts = Array.isArray(ov.parts) ? ov.parts : [];
      if (parts.length < 2) throw new Error('Specialist split requires at least 2 parts');
      const prevSpec = next.specialists.find(s => s.id === specId);
      const partIds = parts.map(p => String(p.id ?? '').trim());
      if (new Set(partIds).size !== partIds.length || partIds.some(id => !id || (id !== specId && next.specialists.some(s => s.id === id)))) {
        throw new Error('Specialist split part IDs must be unique and not collide with existing specialists');
      }
      next.specialistHistory = next.specialistHistory ?? [];
      next.specialistHistory.push({ action: 'split', sourceId: specId, partIds, specialist: structuredClone(prevSpec), justification, evidence: ev, at: new Date().toISOString() });
      next.specialists = next.specialists.filter(s => s.id !== specId);
      next.skills = (next.skills ?? []).filter(sk => sk.id !== specId);
      for (const part of parts) {
        const pid = String(part.id).trim();
        const child = {
          ...structuredClone(prevSpec),
          id: pid,
          title: formatFamilyTitle('Artífice', String(part.title ?? pid)),
          objective: String(part.objective ?? justification),
          skillPath: `.agents/skills/${pid}/SKILL.md`,
          systems: Array.isArray(part.systems) ? part.systems.map(String) : [],
          paths: Array.isArray(part.paths) ? part.paths.map(String) : [],
          responsibilities: Array.isArray(part.responsibilities) ? part.responsibilities.map(String) : [String(part.objective ?? justification)],
          boundaries: Array.isArray(part.boundaries) ? part.boundaries.map(String) : [...(prevSpec.boundaries ?? ['Atuar exclusivamente nos caminhos aprovados.'])],
          triggers: Array.isArray(part.triggers) ? part.triggers.map(String) : [`Tarefa envolve ${(part.paths ?? [pid]).join(', ')}`],
          symbols: Array.isArray(part.symbols) ? part.symbols.map(String) : [],
          competencies: Array.isArray(part.competencies) ? part.competencies.map(String) : [...(prevSpec.competencies ?? [pid])],
          relatedSkills: [pid],
          evidence: [...new Set([...(prevSpec.evidence ?? []), ...ev])],
          revisionJustification: justification,
          lifecycleState: 'active'
        };
        const childSys = next.systems.find(s => child.systems.includes(s.id)) ?? null;
        const childBindings = resolveSkillBindings(child, childSys, {}, { systemsById: new Map(next.systems.map(s => [s.id, s])), stack: next.stack ?? {} });
        child.grimoireLayers = childBindings.grimoireLayers;
        child.skillBindings = childBindings.skillBindings;
        next.specialists.push(child);
        next.skills.push(buildContextualSkillContract(child, childSys, {
          systemsById: new Map(next.systems.map(s => [s.id, s])),
          dossiersBySystem: new Map(next.dossiers.map(d => [d.systemId, d])),
          typedRelations: next.dependencies,
          contractsBySys: new Map(),
          boundaryContracts: next.boundaryContracts ?? [],
          docs: [],
          isUnity: next.stack?.engines?.some(e => e.name === 'unity'),
          stack: next.stack ?? {}
        }));
      }
      continue;
    }

    if (action === 'merge') {
      const targetId = String(ov.targetSpecialistId ?? '').trim();
      if (!targetId || targetId === specId) throw new Error('Specialist merge requires distinct targetSpecialistId');
      const sourceSpec = next.specialists.find(s => s.id === specId);
      const targetSpec = requireTarget(next.specialists.find(s => s.id === targetId), targetId);
      next.specialistHistory = next.specialistHistory ?? [];
      next.specialistHistory.push({ action: 'merge', sourceId: specId, targetId, specialist: structuredClone(sourceSpec), justification, evidence: ev, at: new Date().toISOString() });
      targetSpec.systems = [...new Set([...(targetSpec.systems ?? []), ...(sourceSpec.systems ?? [])])];
      targetSpec.paths = [...new Set([...(targetSpec.paths ?? []), ...(sourceSpec.paths ?? [])])];
      targetSpec.symbols = [...new Set([...(targetSpec.symbols ?? []), ...(sourceSpec.symbols ?? [])])].slice(0, 25);
      targetSpec.triggers = [...new Set([...(targetSpec.triggers ?? []), ...(sourceSpec.triggers ?? [])])];
      targetSpec.competencies = [...new Set([...(targetSpec.competencies ?? []), ...(sourceSpec.competencies ?? [])])];
      targetSpec.responsibilities = [...new Set([...(targetSpec.responsibilities ?? []), ...(sourceSpec.responsibilities ?? [])])];
      targetSpec.evidence = [...new Set([...(targetSpec.evidence ?? []), ...(sourceSpec.evidence ?? []), ...ev])];
      targetSpec.revisionJustification = justification;
      next.specialists = next.specialists.filter(s => s.id !== specId);
      next.skills = (next.skills ?? []).filter(sk => sk.id !== specId);
      continue;
    }

    if (action === 'add') {
      if (ov.role === 'coordinator') {
        const err = new Error('Cannot add a second coordinator via foundation revision');
        err.code = 'DUPLICATE_COORDINATOR_BLOCKED';
        throw err;
      }
      if ((ov.role === 'narrative' || /narrat/i.test(specId)) && ov.allowNarrative !== true) {
        const err = new Error('Narrative specialist blocked by default unless explicitly justified and allowed');
        err.code = 'NARRATIVE_SPECIALIST_BLOCKED';
        throw err;
      }
      if (!next.specialists.some(s => s.id === specId)) {
        const newSpec = {
          id: specId,
          family: String(ov.family ?? 'artifice'),
          role: String(ov.role ?? 'builder'),
          title: formatFamilyTitle('Artífice', String(ov.title ?? specId)),
          scope: 'project',
          origin: 'archmage-revision',
          entityKind: 'agent_definition',
          executionMode: 'specialist_definition',
          skillPath: `.agents/skills/${specId}/SKILL.md`,
          objective: ov.objective??justification,
          responsibilities: Array.isArray(ov.responsibilities) ? ov.responsibilities.map(String) : [justification],
          boundaries: Array.isArray(ov.boundaries) ? ov.boundaries.map(String) : ['Atuar exclusivamente nos caminhos aprovados.'],
          competencies: Array.isArray(ov.competencies) ? ov.competencies.map(String) : [specId],
          triggers: Array.isArray(ov.triggers) ? ov.triggers.map(String) : [`Tarefa envolve ${(ov.paths ?? [specId]).join(', ')}`],
          systems: Array.isArray(ov.systems) ? ov.systems.map(String) : [],
          symbols: Array.isArray(ov.symbols) ? ov.symbols.map(String) : [],
          paths: Array.isArray(ov.paths) ? ov.paths.map(String) : [],
          dependencies: Array.isArray(ov.dependencies) ? ov.dependencies.map(String) : [],
          relatedSkills: [specId],
          relatedDecrees: Array.isArray(ov.relatedDecrees) ? ov.relatedDecrees.map(String) : [],
          risks: Array.isArray(ov.risks) ? ov.risks.map(String) : [],
          delegationCriteria: String(ov.delegationCriteria ?? 'Delegar quando escopo envolver arquivos do sistema.'),
          mandatoryCheckers: Array.isArray(ov.mandatoryCheckers) ? ov.mandatoryCheckers.map(String) : ['knowledge-integrity'],
          acceptanceCriteria: Array.isArray(ov.acceptanceCriteria) ? ov.acceptanceCriteria.map(String) : ['Verificadores aplicáveis executados após edição.'],
          dossier: ov.dossier ?? `docs/magicarchive/dossiers/${slugifyId(specId)}.md`,
          evidence: ev,
          evidenceIds: Array.isArray(ov.evidenceIds) ? ov.evidenceIds.map(String) : [],
          hostAvailability: 'registered_not_confirmed_in_host',
          lifecycleState: 'active',
          reusedFromExisting: false
        };
        const addSys = next.systems.find(s => newSpec.systems.includes(s.id)) ?? null;
        const addBindings = resolveSkillBindings(newSpec, addSys, {}, { systemsById: new Map(next.systems.map(s => [s.id, s])), stack: next.stack ?? {} });
        newSpec.grimoireLayers = addBindings.grimoireLayers;
        newSpec.skillBindings = addBindings.skillBindings;
        next.specialists.push(newSpec);
        next.skills = next.skills ?? [];
        next.skills.push(buildContextualSkillContract(newSpec, addSys, {
          systemsById: new Map(next.systems.map(s => [s.id, s])),
          dossiersBySystem: new Map(next.dossiers.map(d => [d.systemId, d])),
          typedRelations: next.dependencies,
          contractsBySys: new Map(),
          docs: [],
          isUnity: next.stack?.engines?.some(e => e.name === 'unity'),
          stack: next.stack ?? {}
        }));
      }
    } else if (action === 'update') {
      const target = next.specialists.find(s => s.id === specId);
      if (!target) throw new Error(`Unknown specialist in proposal: ${specId}`);
      if (ov.title) target.title = String(ov.title);
      for(const key of ['family','role'])if(ov[key])target[key]=String(ov[key]);
      if(Array.isArray(ov.evidenceIds))target.evidenceIds=[...new Set([...(target.evidenceIds??[]),...ov.evidenceIds])];
      for(const key of ['systems','relatedDecrees','risks'])if(Array.isArray(ov[key]))target[key]=ov[key].map(String);
      for(const key of ['delegationCriteria','dossier'])if(ov[key])target[key]=String(ov[key]);
      // Preserve authored objective when caller submits a scoped field patch (e.g. paths-only update).
      if (ov.objective) target.objective = String(ov.objective);
      else if (!target.objective) target.objective = justification;
      if (Array.isArray(ov.responsibilities)) target.responsibilities = ov.responsibilities.map(String);
      if (Array.isArray(ov.boundaries)) target.boundaries = ov.boundaries.map(String);
      if (Array.isArray(ov.dependencies)) target.dependencies = ov.dependencies.map(String);
      if (Array.isArray(ov.paths)) {
        target.paths = ov.paths.map(String);
        if (Array.isArray(next.ownershipScopes)) {
          next.ownershipScopes = next.ownershipScopes.map(sc => sc.primaryOwner === specId ? { ...sc, include: [...target.paths] } : sc);
        }
      }
      if (Array.isArray(ov.competencies)) target.competencies = ov.competencies.map(String);
      if (Array.isArray(ov.triggers)) target.triggers = ov.triggers.map(String);
      if (Array.isArray(ov.symbols)) target.symbols = ov.symbols.map(String);
      if (Array.isArray(ov.mandatoryCheckers)) target.mandatoryCheckers = ov.mandatoryCheckers.map(String);
      if (Array.isArray(ov.acceptanceCriteria)) target.acceptanceCriteria = ov.acceptanceCriteria.map(String);
      target.evidence = [...new Set([...(target.evidence ?? []), ...ev])];
      target.revisionJustification = justification;

      const targetSkill = (next.skills ?? []).find(sk => sk.id === specId);
      if (targetSkill) {
        const authoredSkillPatch = {};
        if (ov.title) { targetSkill.title = target.title; authoredSkillPatch.title = target.title; }
        if (ov.objective) { targetSkill.objective = target.objective; authoredSkillPatch.objective = target.objective; }
        if (Array.isArray(ov.paths)) targetSkill.allowedScope.paths = [...target.paths];
        if (Array.isArray(ov.boundaries)) { targetSkill.exclusions = [...target.boundaries]; authoredSkillPatch.exclusions = [...target.boundaries]; }
        if (Array.isArray(ov.mandatoryCheckers)) targetSkill.requiredVerifications = [...target.mandatoryCheckers];
        if (Array.isArray(ov.acceptanceCriteria)) { targetSkill.acceptanceCriteria = [...target.acceptanceCriteria]; authoredSkillPatch.acceptanceCriteria = [...target.acceptanceCriteria]; }
        if (Array.isArray(ov.whenToUse)) { targetSkill.whenToUse = ov.whenToUse.map(String); authoredSkillPatch.whenToUse = targetSkill.whenToUse; }
        if (Array.isArray(ov.whenNotToUse)) { targetSkill.whenNotToUse = ov.whenNotToUse.map(String); authoredSkillPatch.whenNotToUse = targetSkill.whenNotToUse; }
        if (Array.isArray(ov.preconditions)) { targetSkill.preconditions = ov.preconditions.map(String); authoredSkillPatch.preconditions = targetSkill.preconditions; }
        if (Array.isArray(ov.procedure)) { targetSkill.procedure = ov.procedure.map(String); authoredSkillPatch.procedure = targetSkill.procedure; }
        if (Array.isArray(ov.concreteScenarios)) { targetSkill.concreteScenarios = ov.concreteScenarios; authoredSkillPatch.concreteScenarios = ov.concreteScenarios; }
        if (Object.keys(authoredSkillPatch).length) {
          targetSkill.semanticOverrides = { ...(targetSkill.semanticOverrides ?? {}), ...authoredSkillPatch };
        }
      }
    }
  }

  // 3. Dossier refinements (materialize rich dossier on demand if system exists in model without dossier yet)
  for (const dr of Array.isArray(input.dossierRefinements) ? input.dossierRefinements : []) {
    let dos = next.dossiers.find(d => d.systemId === dr.systemId);
    if (!dos) {
      const sysObj = next.systems.find(s => s.id === dr.systemId);
      if (sysObj) {
        dos = buildRichDossier(sysObj, context());
        next.dossiers.push(dos);
      }
    }
    requireTarget(dos, dr.systemId);
    if (dr.title) dos.title = String(dr.title);
    if (Array.isArray(dr.paths)) dos.paths = dr.paths.map(String);
    if (Array.isArray(dr.responsibilities)) dos.responsibilities = dr.responsibilities.map(String);
    if (Array.isArray(dr.flowsAndLifecycle)) dos.flowsAndLifecycle = dr.flowsAndLifecycle.map(String);
    if (Array.isArray(dr.observedFacts)) dos.observedFacts = dr.observedFacts.map(String);
    if (Array.isArray(dr.documentedIntentions)) dos.documentedIntentions = dr.documentedIntentions.map(String);
    if (Array.isArray(dr.designDecisions)) dos.designDecisions = dr.designDecisions.map(String);
    if (Array.isArray(dr.risks)) dos.risks = dr.risks.map(String);
    if (Array.isArray(dr.hypotheses)) dos.hypotheses = dr.hypotheses.map(String);
    if (Array.isArray(dr.openQuestions)) dos.openQuestions = dr.openQuestions.map(String);
    if (dr.dependencies && typeof dr.dependencies === 'object') {
      if (Array.isArray(dr.dependencies.removeOutgoing) && dr.dependencies.removeOutgoing.length) {
        const toRemove = new Set(dr.dependencies.removeOutgoing.map(String));
        next.dependencies = (next.dependencies ?? []).filter(
          e => !(e.from === dr.systemId && toRemove.has(e.to))
        );
      }
      if (Array.isArray(dr.dependencies.outgoing)) {
        const desiredOutgoing = [...new Set(dr.dependencies.outgoing.map(String).filter(Boolean))];
        const desiredSet = new Set(desiredOutgoing);
        // Remove confirmed outgoing edges omitted from the explicit target list
        next.dependencies = (next.dependencies ?? []).filter(
          e => !(e.from === dr.systemId && e.kind !== 'inferred_unconfirmed' && !desiredSet.has(e.to))
        );
        for (const depTarget of desiredOutgoing) {
          if (!next.dependencies.some(e => e.from === dr.systemId && e.to === depTarget && e.kind !== 'inferred_unconfirmed')) {
            next.dependencies.push({
              id: makeRelationId(dr.systemId, depTarget, 'static_code_dependency'),
              from: dr.systemId,
              to: depTarget,
              kind: 'static_code_dependency',
              confidence: 'confirmed_semantic',
              evidence: 'dossier-revision',
              evidenceIds: input.evidenceRefs ?? []
            });
          }
        }
      }
    }
  }

  // 4. Relation refinements (typed dependencies)
  for (const rr of Array.isArray(input.relationRefinements) ? input.relationRefinements : []) {
    const action = String(rr.action ?? 'add');
    const from = String(rr.from ?? '');
    const to = String(rr.to ?? '');
    const kind = normalizeRelationKind(rr.kind);
    if(!['add','remove','reclassify','confirm'].includes(action)) throw new Error('Unsupported relation action: '+action);
    if(action!=='add') requireTarget(next.dependencies.find(e=>e.id===rr.id || (from&&to&&e.from===from&&e.to===to)),rr.id??from+'->'+to);
    if(action==='add' && (!from||!to)) throw new Error('Relation add requires from and to');
    if (action === 'remove') {
      next.dependencies = next.dependencies.filter(
        e => !(e.id === rr.id || (from && to && e.from === from && e.to === to && (!rr.kind || e.kind === kind)))
      );
      continue;
    }
    const evIds = Array.isArray(rr.evidenceIds) ? rr.evidenceIds.map(String).filter(Boolean) : (input.evidenceRefs ?? []);
    if (!evIds.length) throw new Error('Relation revision requires evidenceIds or evidenceRefs');
    if (action === 'add' && from && to) {
      const id = makeRelationId(from, to, kind, rr.symbolTo ?? '');
      if (next.dependencies.some(e => e.id === id)) throw new Error('Duplicate relation: '+id);
      if (!next.dependencies.some(e => e.id === id)) {
        next.dependencies.push({
          id,
          from,
          to,
          kind,
          confidence: rr.confidence ?? (kind === 'inferred_unconfirmed' ? 'heuristic_unconfirmed' : 'confirmed_semantic'),
          symbolFrom: rr.symbolFrom ?? null,
          symbolTo: rr.symbolTo ?? null,
          evidence: rr.evidence ?? 'archmage-revision',
          evidenceIds: evIds,
          discoveryMethod: 'archmage_semantic_review'
        });
      }
    } else if (action === 'reclassify' || action === 'confirm') {
      const target = next.dependencies.find(e => e.id === rr.id || (from && to && e.from === from && e.to === to));
      if (target) {
        if (rr.kind) target.kind = kind;
        target.confidence = action === 'confirm' ? 'confirmed_semantic' : (rr.confidence ?? target.confidence);
        target.evidenceIds = [...new Set([...(target.evidenceIds ?? []), ...evIds])];
      }
    }
  }

  // 5. Skill refinements
  for (const sr of Array.isArray(input.skillRefinements) ? input.skillRefinements : []) {
    const skillId = String(sr.id ?? '').trim();
    const sk = (next.skills ?? []).find(x => x.id === skillId);
    requireTarget(sk,skillId);
    sk.semanticOverrides={...(sk.semanticOverrides??{}),...Object.fromEntries(Object.entries(sr).filter(([k])=>k!=='id'))};
    if (Array.isArray(sr.whenToUse)) sk.whenToUse = sr.whenToUse.map(String);
    if (Array.isArray(sr.whenNotToUse)) sk.whenNotToUse = sr.whenNotToUse.map(String);
    if (sr.objective) sk.objective = String(sr.objective);
    if (Array.isArray(sr.preconditions)) sk.preconditions = sr.preconditions.map(String);
    if (Array.isArray(sr.procedure)) sk.procedure = sr.procedure.map(String);
    if (Array.isArray(sr.concreteScenarios)) sk.concreteScenarios = sr.concreteScenarios;
    if (Array.isArray(sr.contractsToPreserve)) sk.contractsToPreserve = sr.contractsToPreserve.map(String);
    if (Array.isArray(sr.requiredVerifications)) {
      validateVerificationReferences([{id:skillId,requiredVerifications:sr.requiredVerifications}]);
      sk.requiredVerifications = [...new Set(sr.requiredVerifications)];
    }
    if (Array.isArray(sr.acceptanceCriteria)) sk.acceptanceCriteria = sr.acceptanceCriteria.map(String);
    if (Array.isArray(sr.limitationsAndEscalation)) sk.limitationsAndEscalation = sr.limitationsAndEscalation.map(String);
  }

  // 6. Contract refinements (must carry evidence)
  for (const cr of Array.isArray(input.contractRefinements) ? input.contractRefinements : []) {
    const action = String(cr.action ?? 'update');
    const evIds = Array.isArray(cr.evidenceIds) ? cr.evidenceIds.map(String).filter(Boolean) : [];
    if (action === 'add') {
      if (!evIds.length) throw new Error('Adding contract via revision requires evidenceIds');
      if (!cr.component||!cr.property||!cr.reason) throw new Error('Contract add requires component, property and reason');
      if(cr.id && next.contracts.some(c=>c.id===cr.id)) throw new Error('Duplicate contract: '+cr.id);
      next.contracts = next.contracts ?? [];
      next.contracts.push({
        id: cr.id ?? ('contract:' + hash(`${cr.component}:${cr.property}:${cr.kind}`).slice(0, 12)),
        systemId: cr.systemId ?? null,
        path: cr.path ?? null,
        component: String(cr.component),
        qualifiedComponent: String(cr.qualifiedComponent ?? cr.component),
        property: String(cr.property),
        kind: String(cr.kind ?? 'required_reference'),
        bindingMode: String(cr.bindingMode ?? 'inspector_required'),
        minLength: cr.minLength ?? null,
        alsoChecksNullElements: Boolean(cr.alsoChecksNullElements),
        reason: String(cr.reason),
        evidenceIds: evIds,
        status: 'reviewed_proposal'
      });
    } else {
      const target = (next.contracts ?? []).find(c => c.id === cr.id || (c.component === cr.component && c.property === cr.property));
      requireTarget(target,cr.id??cr.component);
      if (target) {
        if (cr.bindingMode) target.bindingMode = String(cr.bindingMode);
        if (cr.kind) target.kind = String(cr.kind);
        if (cr.reason) target.reason = String(cr.reason);
        if (action === 'approve_proposal') target.status = 'reviewed_proposal';
        if (action === 'reject_proposal') target.status = 'rejected';
        if (action === 'mark_runtime') target.bindingMode = 'runtime_initialized';
        if (action === 'mark_optional') target.bindingMode = 'optional';
        if (evIds.length) target.evidenceIds = [...new Set([...(target.evidenceIds ?? []), ...evIds])];
      }
    }
  }

  // Cross-system contracts use their own evidence and verification model.
  for(const ref of input.boundaryContractRefinements??[])applyBoundaryRefinement(next,ref);
  if((next.boundaryContracts??[]).some(c=>c.verification.kind!=='manual_runtime')&&!next.verifiers.some(v=>v.checkerId===BOUNDARY_CHECKER))next.verifiers.push({checkerId:BOUNDARY_CHECKER,category:'boundary',priority:2,reason:'Verificação estática explícita de fronteiras entre sistemas; não comprova runtime'});

  // 7. Verifier refinements
  for (const vr of Array.isArray(input.verifierRefinements) ? input.verifierRefinements : []) {
    const cid = String(vr.checkerId ?? '').trim();
    if (!cid || !registeredCheckerIds.has(cid)) {
      throw new Error(`Cannot bind unregistered checker in foundation revision: ${cid}`);
    }
    if (vr.action === 'remove') {
      requireTarget(next.verifiers.find(v=>v.checkerId===cid),cid);
      next.verifiers = next.verifiers.filter(v => v.checkerId !== cid);
    } else if (!next.verifiers.some(v => v.checkerId === cid)) {
      next.verifiers.push({
        checkerId: cid,
        category: String(vr.category ?? 'custom'),
        priority: Number(vr.priority ?? 2),
        reason: String(vr.reason ?? 'Adicionado por revisão semântica do Arquimago')
      });
    }
  }

  // 8. Decree refinements
  for (const decr of Array.isArray(input.decreeRefinements) ? input.decreeRefinements : []) {
    const decId = String(decr.id ?? '').trim();
    if (!decId) throw new Error('decreeRefinements.id is required');
    if(decr.action==='add' && next.decrees.some(d=>d.id===decId)) throw new Error('Duplicate decree: '+decId);
    if(['remove','update'].includes(decr.action)) requireTarget(next.decrees.find(d=>d.id===decId),decId);
    if (decr.action === 'remove') {
      next.decrees = next.decrees.filter(d => d.id !== decId);
      continue;
    }
    const existing = next.decrees.find(d => d.id === decId);
    if (existing) {
      if (decr.title) existing.title = String(decr.title);
      if (decr.rationale) existing.rationale = String(decr.rationale);
      if (decr.reason) existing.reason = String(decr.reason);
      if (Array.isArray(decr.paths)) existing.paths = decr.paths.map(String);
      if (Array.isArray(decr.expectedBehavior)) existing.expectedBehavior = decr.expectedBehavior.map(String);
      if (Array.isArray(decr.violations)) existing.violations = decr.violations.map(String);
      if (Array.isArray(decr.exceptions)) existing.exceptions = decr.exceptions.map(String);
      if (decr.verification) existing.verification = String(decr.verification);
      for(const key of ['trigger','hostTriggerMode','scope'])if(decr[key])existing[key]=String(decr[key]);
      for(const key of ['globs','evidenceIds'])if(Array.isArray(decr[key]))existing[key]=decr[key].map(String);
      if(decr.concreteExamples)existing.concreteExamples=decr.concreteExamples;
    } else {
      next.decrees.push({
        id: decId,
        title: String(decr.title ?? decId),
        rationale: String(decr.rationale ?? decr.reason ?? ''),
        reason: String(decr.reason ?? decr.rationale ?? ''),
        trigger: String(decr.trigger ?? (decr.paths?.length ? 'glob' : 'always_on')),
        hostTriggerMode: String(decr.hostTriggerMode ?? decr.trigger ?? (decr.paths?.length ? 'glob' : 'always_on')),
        globs: Array.isArray(decr.globs) ? decr.globs.map(String) : [],
        scope: String(decr.scope ?? ((decr.paths ?? []).join(', ') || 'Projeto')),
        paths: Array.isArray(decr.paths) ? decr.paths.map(String) : [],
        expectedBehavior: Array.isArray(decr.expectedBehavior) ? decr.expectedBehavior.map(String) : [],
        violations: Array.isArray(decr.violations) ? decr.violations.map(String) : [],
        exceptions: Array.isArray(decr.exceptions) ? decr.exceptions.map(String) : [],
        concreteExamples: decr.concreteExamples ?? { valid: 'Seguir regra documentada.', invalid: 'Desrespeitar regra aprovada.' },
        verification: String(decr.verification ?? 'knowledge-integrity'),
        evidenceIds: Array.isArray(decr.evidenceIds) ? decr.evidenceIds.map(String) : (input.evidenceRefs ?? []),
        rollbackPlan: 'Reverter arquivo de regra via journal da Academia.'
      });
    }
  }

  // 9. Design decisions
  for (const dd of Array.isArray(input.designDecisions) ? input.designDecisions : []) {
    if (!dd?.summary) continue;
    next.designDecisions = next.designDecisions ?? [];
    next.designDecisions.push({
      id: dd.id ?? ('dec:' + hash(String(dd.summary)).slice(0, 10)),
      systemId: dd.systemId ?? null,
      summary: String(dd.summary),
      rationale: String(dd.rationale ?? ''),
      evidenceIds: Array.isArray(dd.evidenceIds) ? dd.evidenceIds.map(String) : (input.evidenceRefs ?? []),
      at: new Date().toISOString()
    });
    if (dd.systemId) {
      const dos = next.dossiers.find(d => d.systemId === dd.systemId);
      if (dos) {
        dos.designDecisions = [...(dos.designDecisions ?? []), `${dd.summary}${dd.rationale ? ` — ${dd.rationale}` : ''}`];
      }
    }
  }

  // Reproject derived context after any semantic operation; explicit skill edits remain separate.
  const scopeKey=s=>JSON.stringify({systems:[...(s?.systems??[])].sort(),paths:[...(s?.paths??[])].sort()});
  const originalById=new Map((model.specialists??[]).map(s=>[s.id,s]));
  const explicitSkills=new Map((input.skillRefinements??[]).map(s=>[s.id,Object.fromEntries(Object.entries(s).filter(([k])=>k!=='id'))]));
  const explicitSpecs=new Map((input.specialistOverrides??[]).map(s=>[s.id,s]));
  const changedScopes=new Set();
  for(const spec of next.specialists){
    const original=originalById.get(spec.id);
    if(!original||scopeKey(original)===scopeKey(spec))continue;
    changedScopes.add(spec.id);
    if(spec.role!=='builder')continue;
    const members=next.systems.filter(s=>(spec.systems??[]).includes(s.id));
    const memberIds=new Set(members.map(s=>s.id));
    const override=explicitSpecs.get(spec.id)??{};
    // Rebuild derived references, not authority. Paths are still explicitly set
    // by the approved revision; a missing path remains a coverage failure.
    const dossiers=next.dossiers.filter(d=>memberIds.has(d.systemId));
    spec.relatedKnowledge=[...new Set([...(spec.relatedKnowledge??[]).filter(k=>!String(k).startsWith('dossier-')),...dossiers.map(d=>d.id??'dossier-'+slugifyId(d.systemId))])];
    if(!override.dossier&&(!spec.dossier||spec.dossier.startsWith('docs/magicarchive/dossiers/')))spec.dossier=dossiers[0]?.dossierPath??null;
    if(!override.symbols)spec.symbols=[...new Set(members.flatMap(s=>(s.keySymbols??[]).map(k=>k.qualifiedName??k.name)))].slice(0,15);
    if(!override.dependencies)spec.dependencies=[...new Set(next.dependencies.filter(r=>memberIds.has(r.from)&&!memberIds.has(r.to)&&r.kind!=='inferred_unconfirmed').map(r=>r.to))];
  }
  if(['systemRefinements','specialistOverrides','relationRefinements','contractRefinements','boundaryContractRefinements','skillRefinements'].some(k=>input[k]?.length)){
    const contractsBySys=new Map();for(const c of next.contracts??[])if(c.status!=='rejected'){if(!contractsBySys.has(c.systemId))contractsBySys.set(c.systemId,[]);contractsBySys.get(c.systemId).push(c);}
    next.skills=next.skills.map(previous=>{
      const spec=next.specialists.find(s=>s.id===previous.id);if(!spec)return previous;
      const sys=next.systems.find(s=>(spec.systems??[]).includes(s.id));
      const bindingInfo=resolveSkillBindings(spec,sys,{},{systemsById:new Map(next.systems.map(s=>[s.id,s])),stack:next.stack??{}});
      spec.grimoireLayers=bindingInfo.grimoireLayers;
      spec.skillBindings=bindingInfo.skillBindings;
      const generated=buildContextualSkillContract(spec,sys,{systemsById:new Map(next.systems.map(s=>[s.id,s])),dossiersBySystem:new Map(next.dossiers.map(d=>[d.systemId,d])),typedRelations:next.dependencies,contractsBySys,boundaryContracts:next.boundaryContracts??[],docs:[],isUnity:next.stack?.engines?.some(e=>e.name==='unity'),stack:next.stack??{}});
      let overrides=previous.semanticOverrides;
      if(changedScopes.has(spec.id)){
        const oldSkill=(model.skills??[]).find(s=>s.id===spec.id);
        const origSys=JSON.stringify([...(originalById.get(spec.id)?.systems??[])].sort());
        const nextSys=JSON.stringify([...(spec.systems??[])].sort());
        if(oldSkill){next.skillScopeHistory??=[];next.skillScopeHistory.push({id:spec.id,reason:'scope_changed_requires_review',priorScope:oldSkill.allowedScope,priorSkill:oldSkill});}
        // Preserve authorial refinements on pure path refinements within the same owned system(s) (P38).
        overrides=origSys===nextSys?{...(previous.semanticOverrides??{}),...(explicitSkills.get(spec.id)??{})}:explicitSkills.get(spec.id);
        if(overrides&&!Object.keys(overrides).length)overrides=undefined;
      }
      const priorDocs=(previous.knowledgeToConsult??[]).filter(d=>!String(d.path).startsWith('docs/magicarchive/dossiers/')&&d.path!==BOUNDARY_FILE);
      const result={...generated,grimoireLayers:spec.grimoireLayers,skillBindings:spec.skillBindings,knowledgeToConsult:[...new Map([...priorDocs,...generated.knowledgeToConsult].map(d=>[d.path,d])).values()],...(overrides??{}),...(overrides?{semanticOverrides:overrides}:{})};
      // A semantic override cannot silently erase a mandatory checker.
      result.requiredVerifications=[...new Set([...(generated.requiredVerifications??[]),...(result.requiredVerifications??[])])];
      return result;
    });
  }

  // Reconcile transactional referential integrity across ownershipScopes, competencyPlan, skills & guildPlan
  reconcileKnowledgeModelIntegrity(next, model);

  const previousOmissions=next.omittedSystems??[];
  next.omittedSystems=deriveOmittedSystems(next);
  const currentIds=new Set(next.omittedSystems.map(s=>s.id));
  const resolved=previousOmissions.filter(s=>!currentIds.has(s.id));
  if(resolved.length)next.omissionHistory=[...(next.omissionHistory??[]),...resolved.map(s=>({...s,resolution:'no_longer_omitted_after_revision'}))];
  return next;
}
