// Structural criteria only. No simulated competence score or runtime certification.
const text=v=>typeof v==='string'&&v.trim().length>0;
const strings=v=>Array.isArray(v)?v.filter(text):[];
const unique=v=>new Set(strings(v).map(x=>x.trim().toLowerCase())).size;
const protectedPath=p=>{const s=String(p).replaceAll('\\','/').replace(/\/$/,'').toLowerCase();return ['.agents','.agents/plugins','.agents/plugins/magicarchive'].includes(s)||s.startsWith('.agents/plugins/magicarchive/')||s.startsWith('.agents/.magicarchive-plugin-');};
// A limited security review is never a sufficient structural approval.
 // This is a review coverage gate, not a vulnerability detector or runtime test.
export function securityBoundaryReviewFindings(proposal){
 const records=new Map((proposal.semanticReviewRecords??[]).map(r=>[r.entityId,r]));
 const out=[];
 for(const c of proposal.knowledgeModel?.boundaryContracts??proposal.proposedBoundaryContracts??[]){
  if(c.claimRole!=='security_risk')continue;
  const r=records.get('boundary:'+c.id),paths=[...new Set([c.producer?.path,c.consumer?.path].filter(text))];
  if(r?.status!=='reviewed'||!paths.length||paths.some(p=>!(/^[a-f0-9]{64}$/.test(r.evidenceHashes?.[p]??''))))out.push({entityId:c.id,entityKind:'boundary_contract',code:'V5_SECURITY_REVIEW_INCOMPLETE',blocking:true,message:'Risco de segurança exige revisão semântica sem lacuna de compreensão, com evidência atual dos dois endpoints. Runtime e aprovação humana continuam separados.'});
 }
 return out;
}
export function operationalEntityRubric(proposal){
 const findings=securityBoundaryReviewFindings(proposal),builders=(proposal.proposedSpecialists??[]).filter(s=>['builder','specialist','constructor'].includes(s.role)&&s.entityKind!=='skill_only');
 const skills=new Map((proposal.proposedSkills??[]).map(s=>[s.id,s])),systems=new Map((proposal.knowledgeModel?.systems??[]).map(s=>[s.id,s]));
 const issue=(s,code,message,blocking=true,entityKind='specialist')=>findings.push({entityId:s.id,entityKind,code,message,blocking});
 for(const s of builders){
  const paths=strings(s.paths);
  if(!paths.length)issue(s,'V5_SCOPE_REQUIRED','Defina escopo explícito do especialista, fundamentado em sistemas observados.');
  if(paths.some(protectedPath))issue(s,'V5_MANAGED_INFRASTRUCTURE_SCOPE','Infraestrutura gerenciada do MagicArchive não é responsabilidade autoral de um Artífice do projeto.');
  // Flat repositories may have root-level source files. Flag broad scope for
  // review rather than inventing subdomains or blocking all such projects.
  if(paths.some(p=>p==='.'||p==='./'))issue(s,'V5_BROAD_ROOT_SCOPE','Escopo raiz exige revisão humana e exclusões específicas; prefira arquivos/diretórios delimitados.',false);
  if(!strings(s.responsibilities).length||!strings(s.boundaries).length)issue(s,'V5_RESPONSIBILITY_BOUNDARIES','Declare responsabilidades e limites de atuação.');
  const owned=(s.systems??[]).map(id=>systems.get(id)).filter(Boolean),count=owned.reduce((n,x)=>n+(x.fileCount??0),0);
  if(count>=200)issue(s,'V5_LARGE_SPECIALIST_REVIEW','Domínio com '+count+' arquivos: justifique coesão ou refine subdomínios; quantidade isolada não determina especialização.',false);
  const sk=skills.get(s.id);
  if(!sk){issue(s,'V5_OPERATIONAL_SKILL_MISSING','Especialista proposto sem skill operacional correspondente.');continue;}
  if(!strings(sk.whenToUse).length||!strings(sk.whenNotToUse).length)issue(sk,'V5_ROUTING_CRITERIA','Skill precisa de gatilhos positivos e negativos.',true,'skill');
  const cases=(sk.concreteScenarios??[]).filter(c=>text(c.situation)&&text(c.validAction)&&text(c.invalidAction));
  if(unique(cases.map(c=>c.situation))<2)issue(sk,'V5_DISTINCT_OPERATIONAL_SCENARIOS','Apresente dois cenários distintos com situação, ação válida e ação inválida, vinculados a evidência real. Não duplique exemplos.',true,'skill');
  if(cases.length>=2&&(unique(cases.map(c=>c.validAction))<2||unique(cases.map(c=>c.invalidAction))<2))issue(sk,'V5_REPEATED_SCENARIO_ACTIONS','Ações repetidas entre cenários exigem revisão de especificidade; não confundir texto distinto com competência.',false,'skill');
  if(unique(sk.procedure)<2||!strings(sk.acceptanceCriteria).length||!strings(sk.requiredVerifications).length)issue(sk,'V5_ACTION_AND_VERIFICATION','Skill precisa de procedimento, critérios de aceite e verificações aplicáveis.',true,'skill');
 }
 const targets=new Set((proposal.semanticReviewRecords??[]).map(r=>r.entityId));
 return {profile:'v5_operational_entities_v1',builderCount:builders.length,findings,blockingCount:findings.filter(x=>x.blocking).length,warningCount:findings.filter(x=>!x.blocking).length,reviewRecords:targets.size,intellectualQuality:'requires_human_review',runtimeProof:'not_inferred',securityAssessment:'requires_semantic_review'};
}
