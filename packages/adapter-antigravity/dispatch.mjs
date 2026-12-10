import { ensureV6SchemaGroup } from '../../apps/local-service/migration-v41.mjs';
import { randomUUID } from 'node:crypto';
import { digest, fail } from '../domain/commands.mjs';
import { id } from '../domain/index.mjs';

export const DISPATCH_EXECUTION_MODES = Object.freeze([
  'native_verified',
  'mock_verified',
  'cooperative_handoff_only',
  'skill_reference_only',
  'blocked_permission',
  'blocked_incompatible_host',
  'capability_unverified'
]);

export function ensureDispatchTable(db) {
  ensureV6SchemaGroup(db, 'adapterDispatch');
}

function compareSemver(a, b) {
  const pa = String(a || '').split('.').map(n => Number.parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function makeReceiptId(prefix = 'rcpt') {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function createDispatchManager({ db, mode, hostCapabilities, mockTransport, nativeTransport, verifyNativeCompletion, now }) {
  ensureDispatchTable(db);

  function evaluateHostCompat(reqMinVersion) {
    const minV = reqMinVersion || hostCapabilities?.minHostVersion || null;
    const curV = hostCapabilities?.hostVersion || null;
    if (hostCapabilities?.compatible === false) {
      return { compatible: false, reason: 'host_declared_incompatible', hostVersion: curV, minHostVersion: minV };
    }
    if (minV && curV && compareSemver(curV, minV) < 0) {
      return { compatible: false, reason: 'incompatible_host_version', hostVersion: curV, minHostVersion: minV };
    }
    if (minV && !curV && hostCapabilities?.runtimeExecutionVerified === true) {
      return { compatible: false, reason: 'missing_host_version', hostVersion: null, minHostVersion: minV };
    }
    return { compatible: true, hostVersion: curV, minHostVersion: minV };
  }

  function persistDispatch(record) {
    db.prepare(`
      INSERT INTO adapter_dispatches(
        project_id, dispatch_id, mission_id, run_id, task_id, instance_id,
        specialist_id, target_kind, execution_mode, status, programmatic_invocation,
        prompt_digest, acceptance_receipt_json, completion_receipt_json, cancel_receipt_json,
        created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      record.projectId,
      record.dispatchId,
      record.missionId,
      record.runId,
      record.taskId,
      record.instanceId,
      record.specialistId,
      record.targetKind,
      record.executionMode,
      record.status,
      record.programmaticInvocation ? 1 : 0,
      record.promptDigest,
      JSON.stringify(record.acceptanceReceipt ?? null),
      JSON.stringify(record.completionReceipt ?? null),
      JSON.stringify(record.cancelReceipt ?? null),
      record.createdAt,
      record.updatedAt
    );
  }

  function getDispatch(projectId, dispatchId) {
    const row = db.prepare('SELECT * FROM adapter_dispatches WHERE project_id=? AND dispatch_id=?').get(
      id(projectId, 'projectId'),
      id(dispatchId, 'dispatchId')
    );
    if (!row) return null;
    return {
      projectId: row.project_id,
      dispatchId: row.dispatch_id,
      missionId: row.mission_id,
      runId: row.run_id,
      taskId: row.task_id,
      instanceId: row.instance_id,
      specialistId: row.specialist_id,
      targetKind: row.target_kind,
      executionMode: row.execution_mode,
      status: row.status,
      programmaticInvocation: Boolean(row.programmatic_invocation),
      promptDigest: row.prompt_digest,
      acceptanceReceipt: JSON.parse(row.acceptance_receipt_json || 'null'),
      completionReceipt: JSON.parse(row.completion_receipt_json || 'null'),
      cancelReceipt: JSON.parse(row.cancel_receipt_json || 'null'),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function dispatch(request = {}) {
    if (!request?.projectId || !request?.specialistId) {
      if (mode === 'deterministic_mock') {
        return mockTransport({
          type: 'dispatch',
          request,
          capabilities: { adapterMode: 'deterministic_mock', isMock: true }
        });
      }
      if (hostCapabilities?.runtimeExecutionVerified !== true) {
        return {
          accepted: false,
          dispatched: false,
          programmaticInvocation: false,
          executionMode: 'capability_unverified',
          reason: 'capability_unverified',
          receipt: {
            receiptId: makeReceiptId('rcpt'),
            provenance: 'core_adapter_not_dispatched',
            mode,
            at: now()
          }
        };
      }
    }

    const projectId = id(request.projectId, 'projectId');
    const missionId = id(request.missionId, 'missionId');
    const runId = id(request.runId, 'runId');
    const taskId = request.taskId ? id(request.taskId, 'taskId') : null;
    const instanceId = request.instanceId ? id(request.instanceId, 'instanceId') : null;
    const specialistId = id(request.specialistId || request.mageId, 'specialistId');
    const targetKind = request.targetKind || 'custom_agent';
    if (!['custom_agent', 'single_execution', 'skill_reference'].includes(targetKind)) {
      fail('INVALID_INPUT', `Unsupported targetKind: ${targetKind}`);
    }

    const dispatchId = request.dispatchId ? id(request.dispatchId, 'dispatchId') : `dsp-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const at = now();
    // Never store raw full prompts or secrets in adapter records/events (AGENTS.md).
    const promptDigest = request.promptDigest || (request.brief ? digest(String(request.brief)) : null);
    if(promptDigest!==null&&(typeof promptDigest!=='string'||! /^[a-f0-9]{64}$/.test(promptDigest)))fail('INVALID_INPUT','Exact prompt digest required');
    const requestHash=digest({projectId,missionId,runId,taskId,instanceId,specialistId,targetKind,promptDigest,projectionKind:request.projectionKind??null,permissionState:request.permissionState??null,minHostVersion:request.minHostVersion??null,allowCooperativeFallback:request.allowCooperativeFallback!==false});
    const prior=getDispatch(projectId,dispatchId);
    if(prior){
      if(prior.acceptanceReceipt?.requestHash!==requestHash)fail('REVISION_CONFLICT','Dispatch ID already binds another request or a legacy record',409);
      const uncertain=['dispatch_intent','recovery_required','cancel_intent'].includes(prior.status);
      return {dispatchId,accepted:!uncertain&&['accepted','completed','failed','awaiting_cooperative_handoff','guidance_only'].includes(prior.status),dispatched:!uncertain&&prior.programmaticInvocation,programmaticInvocation:!uncertain&&prior.programmaticInvocation,executionMode:prior.executionMode,status:uncertain?'recovery_required':prior.status,receipt:prior.acceptanceReceipt,idempotentReplay:true};
    }
    const save=record=>persistDispatch({...record,acceptanceReceipt:{...record.acceptanceReceipt,requestHash}});

    // 1. Permission gate
    if (request.permissionState === 'revoked' || request.permissionState === 'denied') {
      const reason = request.permissionState === 'revoked' ? 'permission_revoked' : 'permission_denied';
      const receipt = {
        receiptId: makeReceiptId('perm'),
        provenance: 'core_permission_gate',
        reason,
        at
      };
      save({
        projectId, dispatchId, missionId, runId, taskId, instanceId,
        specialistId, targetKind, executionMode: 'blocked_permission',
        status: 'blocked', programmaticInvocation: false, promptDigest,
        acceptanceReceipt: receipt, createdAt: at, updatedAt: at
      });
      return {
        accepted: false,
        dispatched: false,
        programmaticInvocation: false,
        dispatchId,
        executionMode: 'blocked_permission',
        status: 'blocked',
        reason,
        receipt
      };
    }

    // 2. Skill reference MUST NEVER impersonate programmatic subagent invocation
    if (targetKind === 'skill_reference' || request.projectionKind === 'skill_only') {
      const receipt = {
        receiptId: makeReceiptId('skl'),
        provenance: 'core_skill_reference_guard',
        programmaticInvocation: false,
        at
      };
      save({
        projectId, dispatchId, missionId, runId, taskId, instanceId,
        specialistId, targetKind: 'skill_reference', executionMode: 'skill_reference_only',
        status: 'guidance_only', programmaticInvocation: false, promptDigest,
        acceptanceReceipt: receipt, createdAt: at, updatedAt: at
      });
      return {
        accepted: true,
        dispatched: false,
        programmaticInvocation: false,
        dispatchId,
        executionMode: 'skill_reference_only',
        status: 'guidance_only',
        reason: 'skill_is_not_programmatic_invocation',
        handoff: {
          channel: 'skill_instruction_reference',
          specialistId,
          promptDigest
        },
        receipt
      };
    }

    // 3. Host compatibility check
    const compat = evaluateHostCompat(request.minHostVersion);
    if (!compat.compatible) {
      const receipt = {
        receiptId: makeReceiptId('compat'),
        provenance: 'core_compatibility_gate',
        ...compat,
        at
      };
      save({
        projectId, dispatchId, missionId, runId, taskId, instanceId,
        specialistId, targetKind, executionMode: 'blocked_incompatible_host',
        status: 'blocked', programmaticInvocation: false, promptDigest,
        acceptanceReceipt: receipt, createdAt: at, updatedAt: at
      });
      return {
        accepted: false,
        dispatched: false,
        programmaticInvocation: false,
        dispatchId,
        executionMode: 'blocked_incompatible_host',
        status: 'blocked',
        reason: compat.reason,
        compatibility: compat,
        receipt
      };
    }

    // 4. Native / Mock programmatic dispatch if verified & transport provided
    const isMock = mode === 'deterministic_mock';
    const verifiedNative =
      mode === 'antigravity_host' &&
      hostCapabilities?.runtimeExecutionVerified === true &&
      hostCapabilities?.programmaticDispatchSupported === true &&
      typeof nativeTransport === 'function';

    if (isMock || verifiedNative) {
      const transport = isMock ? mockTransport : nativeTransport;
      // Persist intent before an external effect; an ambiguous outcome never
      // triggers a second invocation on retry (including after a restart).
      const intendedMode=isMock?'mock_verified':'native_verified';
      const intentReceipt={receiptId:makeReceiptId('intent'),provenance:'core_dispatch_intent',requestHash,at};
      save({projectId,dispatchId,missionId,runId,taskId,instanceId,specialistId,targetKind,executionMode:intendedMode,status:'dispatch_intent',programmaticInvocation:false,promptDigest,acceptanceReceipt:intentReceipt,createdAt:at,updatedAt:at});
      function settle(status,executionMode,programmaticInvocation,receipt){
        const changed=db.prepare("UPDATE adapter_dispatches SET status=?,execution_mode=?,programmatic_invocation=?,acceptance_receipt_json=?,updated_at=? WHERE project_id=? AND dispatch_id=? AND status='dispatch_intent'").run(status,executionMode,programmaticInvocation?1:0,JSON.stringify({...receipt,requestHash}),now(),projectId,dispatchId);
        if(changed.changes!==1)fail('REVISION_CONFLICT','Dispatch intent changed before reconciliation',409);
      }
      let transportRes;
      try {
        transportRes=transport({type:'dispatch',dispatchId,projectId,missionId,runId,taskId,instanceId,specialistId,targetKind,promptDigest});
        if(!transportRes||typeof transportRes.then==='function'||typeof transportRes.accepted!=='boolean')throw Error('Missing synchronous transport response');
        if(transportRes.accepted&&!isMock&&(!transportRes.receiptId||!transportRes.externalRunRef))throw Error('Missing host receipt or run reference');
      } catch {
        const receipt={...intentReceipt,reason:'ambiguous_dispatch_effect'};
        settle('recovery_required',intendedMode,false,receipt);
        return {accepted:false,dispatched:false,programmaticInvocation:false,dispatchId,executionMode:intendedMode,status:'recovery_required',reason:receipt.reason,receipt};
      }

      if (!transportRes?.accepted) {
        const execMode = transportRes?.reason === 'permission_revoked' ? 'blocked_permission' : 'capability_unverified';
        const receipt = {
          receiptId: makeReceiptId('rej'),
          provenance: isMock ? 'deterministic_mock_transport' : 'antigravity_host_transport',
          isMock,
          reason: transportRes?.reason || 'dispatch_rejected',
          at
        };
        settle('rejected',execMode,false,receipt);
        return {
          accepted: false,
          dispatched: false,
          programmaticInvocation: false,
          dispatchId,
          executionMode: execMode,
          status: 'rejected',
          reason: receipt.reason,
          receipt
        };
      }

      const executionMode = isMock ? 'mock_verified' : 'native_verified';
      const acceptanceReceipt = {
        receiptId: transportRes.receiptId || makeReceiptId('acc'),
        provenance: isMock ? 'deterministic_mock_transport' : 'antigravity_host_transport',
        isMock,
        hostExecutionVerified: !isMock,
        externalRunRef: transportRes.externalRunRef || null,
        acceptedAt: at
      };
      settle('accepted',executionMode,true,acceptanceReceipt);
      return {
        accepted: true,
        dispatched: true,
        programmaticInvocation: true,
        dispatchId,
        executionMode,
        status: 'accepted',
        receipt: acceptanceReceipt,
        transportResult: transportRes
      };
    }

    // 5. Honest cooperative handoff fallback when host runtime execution is unverified
    if (request.allowCooperativeFallback !== false) {
      const receipt = {
        receiptId: makeReceiptId('coop'),
        provenance: 'core_cooperative_handoff',
        hostExecutionVerified: false,
        at
      };
      save({
        projectId, dispatchId, missionId, runId, taskId, instanceId,
        specialistId, targetKind, executionMode: 'cooperative_handoff_only',
        status: 'awaiting_cooperative_handoff', programmaticInvocation: false, promptDigest,
        acceptanceReceipt: receipt, createdAt: at, updatedAt: at
      });
      return {
        accepted: true,
        dispatched: false,
        programmaticInvocation: false,
        dispatchId,
        executionMode: 'cooperative_handoff_only',
        status: 'awaiting_cooperative_handoff',
        reason: 'programmatic_host_dispatch_unverified',
        handoff: {
          channel: 'cooperative_prompt_handoff',
          specialistId,
          promptDigest,
          instructions: `Handoff manual para ${specialistId} (execucao programatica no host ainda nao verificada).`
        },
        receipt
      };
    }

    const receipt = {
      receiptId: makeReceiptId('unv'),
      provenance: 'core_adapter_not_dispatched',
      mode,
      at
    };
    save({
      projectId, dispatchId, missionId, runId, taskId, instanceId,
      specialistId, targetKind, executionMode: 'capability_unverified',
      status: 'refused', programmaticInvocation: false, promptDigest,
      acceptanceReceipt: receipt, createdAt: at, updatedAt: at
    });
    return {
      accepted: false,
      dispatched: false,
      programmaticInvocation: false,
      dispatchId,
      executionMode: 'capability_unverified',
      status: 'refused',
      reason: 'capability_unverified',
      receipt
    };
  }

  function completeDispatch({ projectId, dispatchId, status = 'completed', summaryDigest = null, evidenceRefs = [], permissionState = 'granted' } = {}) {
    const current=getDispatch(projectId,dispatchId);
    if(!current)fail('NOT_FOUND','Dispatch not found',404);
    if(permissionState==='revoked'||permissionState==='denied')fail('FORBIDDEN',`Cannot complete dispatch ${dispatchId}: permission ${permissionState}`,403);
    if(!['completed','failed'].includes(status)||typeof summaryDigest!=='string'||! /^[a-f0-9]{64}$/.test(summaryDigest)||!Array.isArray(evidenceRefs)||evidenceRefs.length===0||evidenceRefs.length>100||evidenceRefs.some(x=>typeof x!=='string'||!x.trim()||x.length>512))fail('INVALID_INPUT','Bounded completion evidence and status required');
    const requestHash=digest({status,summaryDigest,evidenceRefs});
    if(current.completionReceipt?.requestHash===requestHash&&current.status===status)return {completed:status==='completed',dispatchId,executionMode:current.executionMode,status,receipt:current.completionReceipt,idempotentReplay:true};
    if(current.status!=='accepted'||!current.programmaticInvocation)fail('CONFLICT','Only an accepted programmatic dispatch can complete',409);
    const isMock=mode==='deterministic_mock'&&current.executionMode==='mock_verified';
    let hostReceipt=null;
    if(!isMock){
      if(mode!=='antigravity_host'||current.executionMode!=='native_verified'||typeof verifyNativeCompletion!=='function')fail('POLICY_DENIED','Native completion proof unavailable; declaration cannot complete dispatch',403);
      hostReceipt=verifyNativeCompletion({dispatch:current,status,summaryDigest,evidenceRefs});
      if(!hostReceipt||hostReceipt.verified!==true||hostReceipt.externalRunRef!==current.acceptanceReceipt?.externalRunRef||typeof hostReceipt.receiptId!=='string'||!hostReceipt.receiptId.trim())fail('POLICY_DENIED','Native completion receipt is unverified or mismatched',403);
    }
    const at=now(),completionReceipt={receiptId:isMock?makeReceiptId('cmp'):hostReceipt.receiptId,provenance:isMock?'deterministic_mock_transport':'verified_host_completion',hostExecutionVerified:!isMock,summaryDigest,evidenceRefs,requestHash,completedAt:at};
    const changed=db.prepare("UPDATE adapter_dispatches SET status=?,completion_receipt_json=?,updated_at=? WHERE project_id=? AND dispatch_id=? AND status='accepted'").run(status,JSON.stringify(completionReceipt),at,current.projectId,current.dispatchId);
    if(changed.changes!==1)fail('REVISION_CONFLICT','Dispatch changed before completion',409);
    return {completed:status==='completed',dispatchId,executionMode:current.executionMode,status,receipt:completionReceipt};
  }

  function cancel(target = {}) {
    const projectId = target.projectId ? id(target.projectId, 'projectId') : null;
    const dispatchId = target.dispatchId ? id(target.dispatchId, 'dispatchId') : null;
    const current = projectId && dispatchId ? getDispatch(projectId, dispatchId) : null;

    if(current&&['cancelled','cancelled_handoff'].includes(current.status))return {cancelled:true,supported:true,dispatchId,status:current.status,receipt:current.cancelReceipt,idempotentReplay:true};
    if(current&&['dispatch_intent','cancel_intent','recovery_required'].includes(current.status))return {cancelled:false,supported:false,dispatchId,status:'recovery_required',reason:'ambiguous_external_effect'};
    if(current&&current.executionMode==='cooperative_handoff_only'&&current.status==='awaiting_cooperative_handoff') {
      const at = now();
      const cancelReceipt = {
        receiptId: makeReceiptId('cnl'),
        provenance: 'core_cooperative_handoff',
        cancelledAt: at
      };
      db.prepare(`
        UPDATE adapter_dispatches
        SET status='cancelled_handoff', cancel_receipt_json=?, updated_at=?
        WHERE project_id=? AND dispatch_id=?
      `).run(JSON.stringify(cancelReceipt), at, current.projectId, current.dispatchId);
      return { cancelled: true, supported: true, dispatchId: current.dispatchId, status: 'cancelled_handoff', receipt: cancelReceipt };
    }

    const isMock = mode === 'deterministic_mock';
    const verifiedCancel =
      mode === 'antigravity_host' &&
      hostCapabilities?.runtimeExecutionVerified === true &&
      hostCapabilities?.cancelSupported === true &&
      typeof nativeTransport === 'function';

    if ((isMock || verifiedCancel)&&current?.status==='accepted'&&current.programmaticInvocation) {
      const transport = isMock ? mockTransport : nativeTransport;
      const intent=db.prepare("UPDATE adapter_dispatches SET status='cancel_intent',updated_at=? WHERE project_id=? AND dispatch_id=? AND status='accepted'").run(now(),projectId,dispatchId);
      if(intent.changes!==1)fail('REVISION_CONFLICT','Dispatch changed before cancellation',409);
      let res;
      try{res=transport({type:'cancel',target,dispatch:current});if(!res||typeof res.then==='function'||typeof res.supported!=='boolean'||(res.supported&&typeof res.cancelled!=='boolean')||(res.cancelled&&!isMock&&!res.receiptId))throw Error('Missing cancellation receipt');}
      catch{db.prepare("UPDATE adapter_dispatches SET status='recovery_required',updated_at=? WHERE project_id=? AND dispatch_id=? AND status='cancel_intent'").run(now(),projectId,dispatchId);return {cancelled:false,supported:false,status:'recovery_required',reason:'ambiguous_cancel_effect'};}
      if(!res.supported||res.cancelled!==true){
        db.prepare("UPDATE adapter_dispatches SET status='accepted',updated_at=? WHERE project_id=? AND dispatch_id=? AND status='cancel_intent'").run(now(),projectId,dispatchId);
        return {cancelled:false,supported:res.supported,status:'accepted',reason:res.reason||'host_cancel_not_confirmed'};
      }
      const at = now();
      const cancelReceipt = {
        receiptId: res.receiptId || makeReceiptId('cnl'),
        provenance: isMock ? 'deterministic_mock_transport' : 'antigravity_host_transport',
        cancelledAt: at
      };
      if (current) {
        db.prepare(`
          UPDATE adapter_dispatches
          SET status='cancelled', cancel_receipt_json=?, updated_at=?
          WHERE project_id=? AND dispatch_id=? AND status='cancel_intent'
        `).run(JSON.stringify(cancelReceipt), at, current.projectId, current.dispatchId);
      }
      return { cancelled: Boolean(res.cancelled), supported: true, dispatchId: current?.dispatchId ?? null, status: 'cancelled', receipt: cancelReceipt };
    }

    return { cancelled: false, supported: false, reason: 'host_cancel_not_verified' };
  }

  return {
    dispatch,
    completeDispatch,
    cancel,
    getDispatch
  };
}
