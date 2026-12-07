// Shared wire contract: Core validation is authoritative even if a host ignores JSON Schema.
const text = {type:'string', minLength:1};
const strings = {type:'array', items:text};
const object = (properties, required=[]) => ({type:'object',properties,required,additionalProperties:false});
const fields = names => Object.fromEntries(names.split(' ').filter(Boolean).map(k=>[k,text]));
const lists = names => Object.fromEntries(names.split(' ').filter(Boolean).map(k=>[k,strings]));
const action = values => ({type:'string',enum:values.split(' ')});
export const semanticReviewSchema = object({entityId:text,status:action('reviewed limited'),summary:text,scenarios:{...strings,minItems:1},evidenceRefs:strings,gaps:strings},['entityId','status','summary','scenarios']);
semanticReviewSchema.examples=[{entityId:'artifice-core',status:'reviewed',summary:'Inspected public API and consumer',scenarios:['Change API and verify consumer'],evidenceRefs:['src/core.js']},{entityId:'artifice-core',status:'limited',summary:'Runtime unavailable',scenarios:['Verify runtime in host'],gaps:['Runtime test environment is unavailable']}];
const system = object({action:action('add update ignore remove merge split externalize'),...fields('systemId targetSystemId name rootPath classification'),...lists('paths files dependencies')},['action','systemId']);
system.properties.parts={type:'array',minItems:2,items:object({...fields('systemId name rootPath'),files:{...strings,minItems:1},pathPrefixes:{...strings,minItems:1}},['systemId','name','rootPath'])};
system.properties.relationAssignments={type:'array',items:object({relationId:text,systemId:text},['relationId','systemId'])};
const specialist = object({action:{...action('add update remove reuse'),description:'Updates/additions require evidence and justification; removal/reuse obey Core validation.'},...fields('id family role title objective justification delegationCriteria dossier reuseExistingId'),...lists('evidence evidenceIds responsibilities boundaries competencies triggers systems symbols paths dependencies relatedDecrees risks mandatoryCheckers acceptanceCriteria'),allowNarrative:{type:'boolean'}},['id','action']);
const dossier = object({...fields('systemId'),...lists('responsibilities observedFacts documentedIntentions designDecisions risks hypotheses openQuestions'),dependencies:object({outgoing:strings})},['systemId']);
const relation = object({action:action('add remove reclassify confirm'),...fields('id from to kind confidence symbolFrom symbolTo evidence'),evidenceIds:strings},['action']);
const skill = object({...fields('id objective'),...lists('whenToUse whenNotToUse preconditions procedure contractsToPreserve requiredVerifications acceptanceCriteria limitationsAndEscalation'),concreteScenarios:{type:'array',items:object({situation:text,validAction:text,invalidAction:text},['situation','validAction','invalidAction'])}},['id']);
const contract = object({action:action('add update approve_proposal reject_proposal mark_runtime mark_optional'),...fields('id systemId path component qualifiedComponent property kind bindingMode reason'),evidenceIds:strings,minLength:{type:'number'},alsoChecksNullElements:{type:'boolean'}},['action']);
const endpoint=object(fields('systemId path symbol'),['systemId','path','symbol']);
const boundary=object({action:action('add update remove'),id:text,name:text,kind:action('data_exchange api_call shared_model runtime_integration'),state:action('observed_static documented_intent hypothesis'),producer:endpoint,consumer:endpoint,invariant:text,evidenceRefs:strings,verification:object({kind:action('json_fixture_shape csharp_field_signals manual_runtime'),producerFixture:text,consumerFixture:text,fields:{type:'array',minItems:1,maxItems:64,uniqueItems:true,description:'Required for static verification: 1–64 unique field names. json_fixture_shape uses JSON pointers and JSON types; csharp_field_signals only checks static declarations, not runtime. Omit fields for manual_runtime.',items:object({name:text,type:text},['name','type'])},notes:{...text,description:'Required: explicit coverage and limitations of the verification.'}},['kind','notes'])},['action','id']);
const verifier = object({action:action('add remove'),...fields('checkerId category reason'),priority:{type:'number'}},['checkerId']);
const decree = object({action:action('add update remove'),...fields('id title rationale reason trigger hostTriggerMode scope verification'),...lists('paths globs expectedBehavior violations exceptions evidenceIds'),concreteExamples:object({valid:text,invalid:text})},['id']);
const decision = object({...fields('id systemId summary rationale'),evidenceIds:strings},['summary']);
export const revisionSchema = object({...fields('regenerationPlanId author baseProposalHash summary'),baseProposalVersion:{type:'number'},dryRun:{type:'boolean'},evidenceRefs:{...strings,minItems:1},...Object.fromEntries(Object.entries({systemRefinements:system,specialistOverrides:specialist,dossierRefinements:dossier,relationRefinements:relation,skillRefinements:skill,contractRefinements:contract,boundaryContractRefinements:boundary,verifierRefinements:verifier,decreeRefinements:decree,designDecisions:decision,semanticReviews:semanticReviewSchema}).map(([k,v])=>[k,{type:'array',items:v}]))},['baseProposalHash','summary','evidenceRefs']);
export function validateSchema(value,schema,path='$',errors=[]){
 const type=Array.isArray(value)?'array':value===null?'null':typeof value;
 if(schema.type&&type!==schema.type){errors.push({path,code:'TYPE',expected:schema.type});return errors;}
 if(schema.enum&&!schema.enum.includes(value))errors.push({path,code:'ENUM',allowed:schema.enum});
 if(type==='string'&&schema.minLength&&!value.trim())errors.push({path,code:'EMPTY'});
 if(type==='number'&&!Number.isFinite(value))errors.push({path,code:'FINITE_NUMBER'});
 if(type==='array'){if(value.length<(schema.minItems??0))errors.push({path,code:'MIN_ITEMS',minimum:schema.minItems});value.forEach((v,i)=>validateSchema(v,schema.items,`${path}[${i}]`,errors));}
 if(type==='object'){for(const k of schema.required??[])if(!Object.hasOwn(value,k))errors.push({path:`${path}.${k}`,code:'REQUIRED'});for(const [k,v]of Object.entries(value)){if(!schema.properties?.[k]){if(schema.additionalProperties===false)errors.push({path:`${path}.${k}`,code:'UNKNOWN_FIELD'});}else validateSchema(v,schema.properties[k],`${path}.${k}`,errors);}}
 return errors;
}
export function assertRevisionSchema(input){const errors=validateSchema(input,revisionSchema);if(errors.length){const e=Error('Invalid foundation revision: '+errors.map(e=>`${e.path}: ${e.code}${e.allowed?' (use '+e.allowed.join('|')+')':''}`).join('; '));e.code='REVISION_SCHEMA_INVALID';e.details=errors;throw e;}}
