import {digest} from '../../../packages/domain/commands.mjs';

// Guidance is a projection. All actions must still pass their original guards.
export function guideMission(desk){
 const {missionId,revision,planVersion,planHash,snapshotHash,tasks,state}=desk;
 const accepted=tasks.filter(t=>t.state==='accepted').map(t=>t.taskId);
 const ready=tasks.filter(t=>t.state==='ready').sort((a,b)=>b.criticalDepth-a.criticalDepth||b.weight-a.weight||a.taskId.localeCompare(b.taskId));
 function step(phase,instruction,tool=null,task=null,extra={}){
   return {phase,instruction,tool,taskId:task?.taskId??null,...extra};
 }
 function decision(kind,instruction,t=null,criterion=null){
   return step('decision',instruction,'request_domain_decision_intent',t,{
     humanRequired:true,operationKind:kind,targetId:missionId,targetRevision:revision,criterionId:criterion?.id??null
   });
 }
 function next(){
   if(state==='archived')return step('closed','Missão arquivada. Consulte o histórico para rever as decisões.');
   if(desk.recoveryResources.length||tasks.some(t=>t.state==='recovery_required'))
     return step('recover','Confira o resultado da última operação antes de tentar de novo. As entregas existentes foram preservadas.','resume_mission');
   if(state==='validated'&&desk.delegatedArchive)return step('archive','Arquive a missão homologada com a permissão vigente do projeto.','transition_mission',null,{targetState:'archived',expectedRevision:revision,humanRequired:false});
   if(state==='validated')return decision('expedition.archive','A missão foi homologada. Revise os aprendizados e confirme o arquivamento.');
   if(['blocked','suspended'].includes(state))return decision('expedition.resume','Confira o motivo da pausa antes de retomar a missão.');
   if(!planHash)return step('plan','Defina responsáveis, entregas e como conferir cada resultado.','revise_mission_plan');
   const invalid=tasks.filter(t=>!t.work||t.contractError);
   if(invalid.length)return step('contract','Revise os responsáveis e as pastas permitidas antes de começar.','get_catalog',invalid[0],{invalid:invalid.map(t=>t.taskId),required:['specialistId','mode','readScope','writeScope']});
   const stale=tasks.find(t=>['stale_baseline','carry_review_required','replan_required'].includes(t.state));
   if(stale)return step('replan','Compare o plano com o projeto atual e preserve as entregas ainda válidas.','resume_mission',stale);
   const blocked=tasks.find(t=>t.state==='awaiting_decision');
   if(blocked&&!ready.length&&!tasks.some(t=>['reserved','review_pending'].includes(t.state)))return step('council','Verifique se a pergunta que impede esta tarefa já recebeu resposta.','list_mission_answers',blocked);
   if(state==='planned')return step('start','Plano preparado. Inicie a missão para distribuir as tarefas.','transition_mission',null,{targetState:'executing'});
   if(desk.canValidate)return decision('expedition.validate','As entregas foram aceitas. Confira o resultado da missão para homologar.');
   const proposal=desk.proposals.find(p=>p.available&&tasks.some(t=>t.taskId===p.taskId&&t.state!=='accepted'));
   if(proposal)return step('contribution','Revise as mudanças propostas antes de aplicá-las na área isolada.','request_domain_decision_intent',null,{operationKind:'expedition.contribution',targetId:proposal.proposalId,targetRevision:proposal.revision,humanRequired:true});
   for(const t of tasks.filter(x=>x.state==='review_pending'||x.canAccept)){
     const failed=t.criteria.find(c=>c.status==='failed');
     if(failed)return step('correct','Confira o critério que falhou e corrija apenas a entrega afetada.','list_mission_results',t,{criterionId:failed.id});
     const technical=t.criteria.find(c=>c.type==='technical'&&c.status!=='passed');
     if(technical)return step('verify','Confira a entrega com o verificador previsto no plano.','check_mission_criterion',t,{criterionId:technical.id});
     const human=t.criteria.find(c=>c.type==='human'&&c.status!=='passed');
     if(human)return step('human_review','Avalie o critério e escolha se a entrega atende ao pedido.',null,t,{humanRequired:true,criterionId:human.id,choices:['expedition.human.pass','expedition.human.fail']});
     if(t.canAccept)return decision('expedition.accept','Confira as evidências e decida se aceita esta entrega.',t);
   }
   const suggested=desk.suggestedTaskIds?ready.find(t=>desk.suggestedTaskIds.includes(t.taskId)):ready[0];
   if(suggested)return step('reserve','Reserve a próxima tarefa antes de chamar o responsável.','advance_expedition',suggested,{expectedSnapshotHash:snapshotHash});
   const pending=tasks.find(t=>t.state==='reserved'&&t.latestDelegationState==='reserved'&&!t.runs.length)??tasks.find(t=>t.state==='reserved');
   if(pending){
     if(!pending.latestDelegationId)return step('recover','Confira a reserva antes de chamar o responsável.','list_delegations',pending);
     const link={delegationId:pending.latestDelegationId,required:['leaseId','fencingEpoch','expectedRevision']};
     if(pending.latestDelegationState!=='reserved'||pending.runs.length)
       return step('collect','Confira a execução já registrada antes de pedir outra entrega.','list_delegations',pending,link);
     if(pending.work.mode==='contribution')return step('contribute','Prepare as alterações para revisão na área isolada.','propose_expedition_contribution',pending,link);
     if(pending.work.mode==='direct')return step('direct','O Arquimago pode realizar esta tarefa e registrar o resultado.','record_task_result',pending,link);
     return step('handoff','Confira a reserva e a sessão antes de enviar a tarefa ao especialista.','prepare_delegation_handoff',pending,link);
   }
   const authority=tasks.find(t=>t.state==='awaiting_creator_authority'&&!t.unmetPredecessors.length);
   if(authority)return step('authority','Verifique se já existe um pedido de autorização para esta tarefa.','get_current_task_intent',authority);
   if(desk.integration&&!desk.resources.some(r=>r.resourceId===desk.integration.resourceId))
     return step('integrate','Compare as contribuições antes de autorizar a integração.','preview_expedition_integration');
   if(tasks.length===accepted.length&&state==='executing')return step('review','Todas as tarefas foram aceitas. Encaminhe a missão para revisão.','checkpoint_expedition',null,{action:'review'});
   return step('inspect','Confira os impedimentos e as dependências antes de continuar.','resume_mission');
 }
 const action=next();
 const guide={missionId,revision,planVersion:planVersion??null,planHash:planHash??null,snapshotHash:snapshotHash??null,state,action,accepted,ready:desk.suggestedTaskIds??ready.map(t=>t.taskId),
   recovery:{read:'get_expedition_desk',reuseReceipts:true,repeatEffects:false},executionAuthorized:false};
 return {...guide,digest:digest(guide)};
}
