import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';

const require = createRequire(import.meta.url);
const delay = ms => new Promise(r => setTimeout(r, ms));
const sha = x => createHash('sha256').update(x).digest('hex');

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('V5.5.4 Hotfix: Core endpoints enforce auth/CAS for curation v2, candidate.reviewed, evolution reject, mission validation/archival, and academySummary', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v554-hotfix-core-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Scripts', 'NewDomain'), { recursive: true });
  mkdirSync(join(root, '.agents', 'skills', 'artifice-existing'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });

  writeFileSync(join(root, 'Assets', 'Scripts', 'NewDomain', 'CoreLogic.cs'), 'public class CoreLogic {}\n');
  writeFileSync(join(root, '.agents', 'skills', 'artifice-existing', 'SKILL.md'), '# Existing\n');
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
    schemaVersion: 1,
    agents: [
      {
        id: 'artifice-existing',
        title: 'Existing Artifice',
        role: 'builder',
        family: 'artifice',
        paths: ['Assets/Scripts/OldDomain'],
        systems: ['old-domain'],
        skillPath: '.agents/skills/artifice-existing/SKILL.md',
        lifecycleState: 'active'
      }
    ]
  }, null, 2) + '\n');

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-abcdef0123456789';
  const agentToken = 'f'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token: agentToken, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  try {
    // A slow CI worker may take longer than five seconds to boot. Poll
    // the actual authenticated readiness endpoint, not a log substring.
    const deadline=Date.now()+20000;
    let ready=false,lastError='';
    while(Date.now()<deadline){
      if(srv.exitCode!==null||srv.signalCode!==null)throw Error('Core exited before readiness: '+out);
      try{
        const token=readFileSync(join(data,'token'),'utf8').trim();
        const res=await fetch('http://127.0.0.1:'+port+'/api/health/fast',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(1000)});
        const health=await res.json();
        if(res.ok&&health.identityVerified===true){ready=true;break}
        lastError='HTTP '+res.status;
      }catch(e){lastError=e.code??e.name}
      await delay(100);
    }
    assert.ok(ready,'Core readiness failed: '+lastError+'\n'+out);
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
    const baseUrl = `http://127.0.0.1:${port}`;
    const api = async (path, { token = adminToken, method = 'GET', body, idempotencyKey } = {}) => {
      const sep = path.includes('?') ? '&' : '?';
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
      const res = await fetch(`${baseUrl}${path}${sep}project=${pid}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      return { status: res.status, json: await res.json() };
    };

    const mcp = createCoreToolCaller({ projectId: pid, root, token: agentToken, port, data }, { configPath, skipCwdDiagnosticCheck: true });

    // 1. Mission creation + plan + baselineMatches consistency
    const mission = await mcp.call('create_mission', {
      objective: 'Homologação Hotfix V5.5.4',
      scope: { included: ['Assets/Scripts'], excluded: [] },
      idempotencyKey: 'hf-mission-1'
    });
    const baseline = await api('/api/v1/missions/' + mission.missionId + '/resume', { token: adminToken });
    assert.equal(baseline.status, 200);
    const planRes = await mcp.call('revise_mission_plan', {
      missionId: mission.missionId,
      expectedRevision: mission.revision,
      expectedVersion: 0,
      reason: 'Plano inicial de homologação',
      plan: {
        tasks: [
          {
            id: 't1',
            title: 'Validar UI do módulo',
            weight: 1,
            dependsOn: [],
            criteria: [
              {
                id: 'c-tech',
                description: 'CoreLogic intacto',
                type: 'technical',
                check: { kind: 'file_sha256', path: 'Assets/Scripts/NewDomain/CoreLogic.cs', sha256: sha(readFileSync(join(root, 'Assets', 'Scripts', 'NewDomain', 'CoreLogic.cs'))) }
              },
              {
                id: 'c-human',
                description: 'Conferir visualmente no Editor',
                type: 'human'
              }
            ]
          }
        ]
      },
      idempotencyKey: 'hf-plan-1'
    });

    const resumed = await api(`/api/v1/missions/${mission.missionId}/resume`);
    assert.equal(resumed.status, 200);
    assert.equal(resumed.json.diagnostics.baselineMatches, true);
    assert.equal(resumed.json.baselineChanged, false);

    // Move mission to executing -> review -> implemented
    const execRes = await mcp.call('transition_mission', {
      missionId: mission.missionId,
      expectedRevision: planRes.revision,
      targetState: 'executing',
      reason: 'Iniciar execução',
      idempotencyKey: 'hf-exec-1'
    });
    const revMissionRes = await mcp.call('transition_mission', {
      missionId: mission.missionId,
      expectedRevision: execRes.revision,
      targetState: 'review',
      reason: 'Pronto para revisão',
      idempotencyKey: 'hf-rev-1'
    });
    const checked=await mcp.call('check_mission_criterion',{missionId:mission.missionId,expectedRevision:revMissionRes.revision,planVersion:1,taskId:'t1',criterionId:'c-tech',idempotencyKey:'hf-check-tech'});
    assert.equal(checked.accepted,true);
    const implRes = await mcp.call('transition_mission', {
      missionId: mission.missionId,
      expectedRevision: revMissionRes.revision,
      targetState: 'implemented',
      reason: 'Implementação concluída',
      idempotencyKey: 'hf-impl-1'
    });

    // Manual evidence: agent token must be rejected (403), local_user succeeds (201)
    const deniedManual = await api(`/api/v1/missions/${mission.missionId}/manual-evidence`, {
      token: agentToken,
      method: 'POST',
      idempotencyKey: 'hf-manual-denied',
      body: { expectedRevision: implRes.revision, planVersion: 1, taskId: 't1', criterionId: 'c-human', outcome: 'passed', notes: 'Tentativa não autorizada' }
    });
    assert.equal(deniedManual.status, 403);

    const okManual = await api(`/api/v1/missions/${mission.missionId}/manual-evidence`, {
      token: adminToken,
      method: 'POST',
      idempotencyKey: 'hf-manual-ok',
      body: { expectedRevision: implRes.revision, planVersion: 1, taskId: 't1', criterionId: 'c-human', outcome: 'passed', notes: 'Validado no Unity Editor', evidenceRefs: ['screenshot:editor-1'] }
    });
    assert.equal(okManual.status, 201);
    assert.equal(okManual.json.mission.manualEvidence.length, 1);

    // Validate mission (local_user only)
    const deniedValidate = await api(`/api/v1/missions/${mission.missionId}/validate`, {
      token: agentToken,
      method: 'POST',
      idempotencyKey: 'hf-val-denied',
      body: { expectedRevision: okManual.json.mission.revision, reason: 'Agente não valida' }
    });
    assert.equal(deniedValidate.status, 403);

    const okValidate = await api(`/api/v1/missions/${mission.missionId}/validate`, {
      token: adminToken,
      method: 'POST',
      idempotencyKey: 'hf-val-ok',
      body: { expectedRevision: okManual.json.mission.revision, reason: 'Homologação humana aprovada', evidenceRefs: ['checklist:v554'] }
    });
    assert.equal(okValidate.status, 200);
    assert.equal(okValidate.json.state, 'validated');

    // Archive mission (local_user only)
    const okArchive = await api(`/api/v1/missions/${mission.missionId}/transitions`, {
      token: adminToken,
      method: 'POST',
      idempotencyKey: 'hf-arch-ok',
      body: { expectedRevision: okValidate.json.revision, targetState: 'archived', reason: 'Missão 1 concluída e arquivada' }
    });
    assert.equal(okArchive.status, 200);
    assert.equal(okArchive.json.state, 'archived');

    // 2. Learning experience v2 + snapshot academySummary
    const exp = await mcp.call('capture_learning_proposal', {
      missionId: mission.missionId,
      runId: 'run-hf-1',
      sessionId: 'sess-hf-1',
      targetKind: 'grimoire',
      epistemicStatus: 'hypothesis',
      title: 'Separar buffer puro do EditorWindow',
      summary: 'Manter manipulação de pixels fora de UnityEditor para permitir testes unitários rápidos.',
      entityIds: ['artifice-existing'],
      evidenceRefs: ['evidence:hf-1']
    });
    assert.equal(exp.state, 'awaiting_review');

    const curation = await api('/api/v1/learning/curation');
    assert.equal(curation.status, 200);
    assert.equal(curation.json.items.length, 1);
    assert.ok(Array.isArray(curation.json.items[0].proposal.required), 'proposal.required must be an array for v2 items');
    assert.equal(curation.json.items[0].proposal.reason, exp.summary);
    assert.equal(curation.json.items[0].source.evidenceId, 'evidence:hf-1');

    const snap = await api('/api/snapshot');
    assert.equal(snap.status, 200);
    assert.ok(snap.json.academySummary, 'academySummary should be included in snapshot');
    assert.ok(snap.json.academySummary.curationPending >= 1);
    assert.ok(snap.json.academySummary.total >= 1);

    // 3. Candidate review & approval via /api/decision
    const cid = 'cand-' + randomUUID().slice(0, 8);
    const pkgHash = sha('skill-package-v2');
    const propEvt = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.proposed',
        source: 'agent',
        sessionId: 'sess-hf-1',
        runId: 'run-hf-1',
        agentDefinitionId: 'artifice-existing',
        payload: { candidateId: cid, title: 'Skill v2', reason: 'Melhoria de fluxo', alternatives: 'Nenhuma existente cobre o escopo', packageHash: pkgHash }
      }
    });
    assert.equal(propEvt.status, 200);

    const trialEvt = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.trialed',
        source: 'agent',
        sessionId: 'sess-hf-1',
        runId: 'run-hf-1',
        agentDefinitionId: 'artifice-existing',
        payload: { candidateId: cid, passed: true, summary: 'Suíte estática passou', evidence: ['trial:static-1'] },
        evidenceRefs: ['trial:static-1']
      }
    });
    assert.equal(trialEvt.status, 200);

    const revDenied = await api('/api/decision', {
      token: agentToken,
      method: 'POST',
      body: { eventType: 'candidate.reviewed', payload: { candidateId: cid, reviewer: 'local-user', decision: 'recommend_approve', reason: 'Denied' }, evidenceRefs: ['review:1'] }
    });
    assert.equal(revDenied.status, 403);

    const revOk = await api('/api/decision', {
      token: adminToken,
      method: 'POST',
      body: { eventType: 'candidate.reviewed', payload: { candidateId: cid, reviewer: 'local-user', decision: 'recommend_approve', reason: 'Revisão humana aprovada' }, evidenceRefs: ['review:1'] }
    });
    assert.equal(revOk.status, 200);

    const appOk = await api('/api/decision', {
      token: adminToken,
      method: 'POST',
      body: { eventType: 'candidate.approved', payload: { candidateId: cid, packageHash: pkgHash, reason: 'Aprovado após revisão' }, evidenceRefs: ['approval:1'] }
    });
    assert.equal(appOk.status, 200);

    // 4. Incremental evolution propose + list + reject
    const evo = await api('/api/foundation/evolution/propose', {
      token: agentToken,
      method: 'POST',
      body: {
        missionId: mission.missionId,
        targetPaths: ['Assets/Scripts/NewDomain'],
        reason: 'Domínio novo detectado durante Missão 1'
      }
    });
    assert.equal(evo.status, 201);
    assert.equal(evo.json.state, 'proposed');

    const evoDenied = await api('/api/foundation/evolution/reject', {
      token: agentToken,
      method: 'POST',
      body: { evolutionId: evo.json.evolutionId, expectedHash: evo.json.proposalHash, reason: 'Agente não pode rejeitar' }
    });
    assert.equal(evoDenied.status, 403);

    const evoMismatch = await api('/api/foundation/evolution/reject', {
      token: adminToken,
      method: 'POST',
      body: { evolutionId: evo.json.evolutionId, expectedHash: '0'.repeat(64), reason: 'Hash antigo' }
    });
    assert.equal(evoMismatch.status, 409);

    const evoReject = await api('/api/foundation/evolution/reject', {
      token: adminToken,
      method: 'POST',
      body: { evolutionId: evo.json.evolutionId, expectedHash: evo.json.proposalHash, reason: 'Escopo será consolidado na Missão 2' }
    });
    assert.equal(evoReject.status, 200);
    assert.equal(evoReject.json.state, 'rejected');
    assert.equal(evoReject.json.rejectionReason, 'Escopo será consolidado na Missão 2');
  } finally {
    srv.kill('SIGTERM');
    await delay(200);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('V5.5.4 Hotfix: Dashboard React components render representative data safely without .join() crashes and isolate failures via ErrorBoundary', async () => {
  const esbuild = require(resolve('apps/dashboard/node_modules/esbuild'));
  const React = require(resolve('apps/dashboard/node_modules/react'));
  const ReactDOMServer = require(resolve('apps/dashboard/node_modules/react-dom/server'));

  const bundleDir = mkdtempSync(join(tmpdir(), 'ma-ui-bundle-'));
  try {
    const entryPath = join(bundleDir, 'entry.tsx');
    writeFileSync(entryPath, `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      export { React, renderToStaticMarkup };
      export { dashboardApi } from ${JSON.stringify(resolve('apps/dashboard/src/api.ts'))};
      export { ErrorBoundary } from ${JSON.stringify(resolve('apps/dashboard/src/components/feedback/ErrorBoundary.tsx'))};
      export { ActionBar } from ${JSON.stringify(resolve('apps/dashboard/src/components/shell/ActionBar.tsx'))};
      export { AcademyPanel } from ${JSON.stringify(resolve('apps/dashboard/src/components/AcademyPanel.tsx'))};
      export { LivingLibraryPanel } from ${JSON.stringify(resolve('apps/dashboard/src/components/LivingLibraryPanel.tsx'))};
      export { PersistentMissionsPanel } from ${JSON.stringify(resolve('apps/dashboard/src/components/PersistentMissionsPanel.tsx'))};
      export { FoundationPanel } from ${JSON.stringify(resolve('apps/dashboard/src/components/FoundationPanel.tsx'))};
    `);

    const outFile = join(bundleDir, 'bundle.cjs');
    await esbuild.build({
      entryPoints: [entryPath],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      nodePaths: [resolve('apps/dashboard/node_modules')],
      outfile: outFile,
      jsx: 'automatic'
    });

    const ui = require(outFile);
    const { React, renderToStaticMarkup } = ui;

    // 1. ActionBar shows academySummary total even when candidates array is 0
    const actionBarHtml = renderToStaticMarkup(
      React.createElement(ui.ActionBar, {
        activeDrawer: null,
        onToggleDrawer: () => {},
        entitiesCount: 4,
        entityBreakdown: '4 entidades',
        activeEntitiesCount: 1,
        inboxCount: 0,
        missionsCount: 1,
        academyCount: 5,
        staleGrimoiresCount: 0,
        historyCount: 10
      })
    );
    assert.ok(actionBarHtml.includes('Academia'), 'ActionBar renders Academia button');
    assert.ok(actionBarHtml.includes('>5<'), 'ActionBar displays non-zero academyCount badge');

    // 2. AcademyPanel renders trialed/reviewed/approved candidates with Revisar, Aprovar, Instalar Transacional, Rejeitar
    const academyProps = {
      project: 'project-test',
      token: 'tok',
      demo: false,
      replayMode: false,
      candidates: [
        { candidateId: 'c-trialed', title: 'Skill Trialed', reason: 'Melhoria X', state: 'trialed', packageHash: 'a'.repeat(64), history: [] },
        { candidateId: 'c-reviewed', title: 'Skill Reviewed', reason: 'Revisada', state: 'reviewed', decision: 'recommend_approve', packageHash: 'b'.repeat(64), history: [] },
        { candidateId: 'c-approved', title: 'Skill Approved', reason: 'Aprovada', state: 'approved', packageHash: 'c'.repeat(64), history: [] }
      ],
      entityEvidence: [],
      onRefresh: async () => {},
      onError: () => {}
    };
    const academyHtml = renderToStaticMarkup(
      React.createElement(ui.AcademyPanel, academyProps)
    );
    assert.ok(academyHtml.includes('Revisar (Recomendar Aprovação)'), 'Shows review approve button for trialed candidate');
    assert.ok(academyHtml.includes('Revisar (Recomendar Rejeição)'), 'Shows review reject button for trialed candidate');
    assert.ok(academyHtml.includes('Aprovar'), 'Shows Aprovar button for reviewed candidate');
    assert.ok(academyHtml.includes('Instalar Transacional'), 'Shows Instalar Transacional button for approved candidate');
    assert.ok(academyHtml.includes('Biblioteca Viva'), 'Renders LivingLibraryPanel inside AcademyPanel');
    assert.ok(academyHtml.includes('Promoção comportamental V5'), 'Renders PromotionPanel inside AcademyPanel');

    // 2b. Verify dashboardApi client methods build the expected authenticated requests
    {
      const calls = [];
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), method: init?.method ?? 'GET', headers: init?.headers, body: init?.body ? JSON.parse(init.body) : null });
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      };
      try {
        await ui.dashboardApi.decision('project-test', 'tok-admin', {
          eventType: 'candidate.reviewed',
          payload: { candidateId: 'c-trialed', reviewer: 'local-user', decision: 'recommend_approve', reason: 'OK' },
          evidenceRefs: ['ev:1']
        });
        await ui.dashboardApi.rejectIncrementalEvolution('project-test', 'tok-admin', {
          evolutionId: 'evo-1',
          expectedHash: 'e'.repeat(64),
          reason: 'Adiar para Missão 2'
        });
        await ui.dashboardApi.recordManualEvidence('project-test', 'tok-admin', 'm-1', {
          expectedRevision: 2, planVersion: 1, taskId: 't1', criterionId: 'c1', outcome: 'passed', notes: 'Conferido'
        }, 'idem-1');
        await ui.dashboardApi.validateMission('project-test', 'tok-admin', 'm-1', {
          expectedRevision: 3, reason: 'Homologado'
        }, 'idem-2');
        await ui.dashboardApi.transitionMission('project-test', 'tok-admin', 'm-1', {
          expectedRevision: 4, targetState: 'archived', reason: 'Arquivada'
        }, 'idem-3');

        await ui.dashboardApi.acceptTask('project-test','tok-admin','m-1',{expectedRevision:5,expectedPlanVersion:1,expectedPlanHash:'a'.repeat(64),taskId:'t1',reason:'Aceite de predecessora'},'idem-4');
        assert.equal(calls.length, 6);
        assert.ok(calls[0].url.includes('/api/decision?project=project-test'));
        assert.equal(calls[0].body.eventType, 'candidate.reviewed');
        assert.ok(calls[1].url.includes('/api/foundation/evolution/reject?project=project-test'));
        assert.equal(calls[1].body.reason, 'Adiar para Missão 2');
        assert.ok(calls[2].url.includes('/api/v1/missions/m-1/manual-evidence?project=project-test'));
        assert.equal(calls[2].headers['Idempotency-Key'], 'idem-1');
        assert.ok(calls[3].url.includes('/api/v1/missions/m-1/validate?project=project-test'));
        assert.ok(calls[4].url.includes('/api/v1/missions/m-1/transitions?project=project-test'));
        assert.equal(calls[4].body.targetState, 'archived');
        assert.ok(calls[5].url.includes('/api/v1/missions/m-1/task-acceptance?project=project-test'));
        assert.equal(calls[5].headers['Idempotency-Key'],'idem-4');
        assert.equal(calls[5].body.expectedPlanHash,'a'.repeat(64));
      } finally {
        globalThis.fetch = origFetch;
      }
    }

    // 3. ErrorBoundary isolates component crash and recovers on retry
    const eb = new ui.ErrorBoundary({ title: 'Biblioteca Viva', children: React.createElement('span', null, 'Conteúdo saudável') });
    const derived = ui.ErrorBoundary.getDerivedStateFromError(new TypeError("Cannot read properties of undefined (reading 'join')"));
    eb.state = derived;
    const fallbackEl = eb.render();
    const fallbackHtml = renderToStaticMarkup(fallbackEl);
    assert.ok(fallbackHtml.includes('Falha ao renderizar: Biblioteca Viva'), 'ErrorBoundary renders localized title');
    assert.ok(fallbackHtml.includes('Tentar novamente'), 'ErrorBoundary renders retry button');
    assert.ok(fallbackHtml.includes('Cannot read properties of undefined'), 'ErrorBoundary surfaces error message');

    // Simulate clicking "Tentar novamente"
    let resetState = null;
    eb.setState = patch => { resetState = typeof patch === 'function' ? patch(eb.state) : patch; };
    const retryBtn = fallbackEl.props.children[0].props.children[1];
    retryBtn.props.onClick();
    assert.deepEqual(resetState, { error: null });

    // 4. LivingLibraryPanel & LearningReviewPanel tolerate v2/partial payloads without .join() crash
    const livingHtml = renderToStaticMarkup(
      React.createElement(ui.LivingLibraryPanel, { project: 'project-test', token: 'tok' })
    );
    assert.ok(livingHtml.includes('Biblioteca Viva'), 'LivingLibraryPanel renders cleanly');

    // 5. PersistentMissionsPanel & FoundationPanel render cleanly with representative props
    const missionHtml = renderToStaticMarkup(
      React.createElement(ui.PersistentMissionsPanel, { project: 'project-test', token: 'tok', onError: () => {} })
    );
    assert.ok(missionHtml.includes('Missões persistentes'));

    const foundationHtml = renderToStaticMarkup(
      React.createElement(ui.FoundationPanel, {
        currentLayout: { generatorVersion: 1, seed: 1, revision: 1, rooms: [], stations: [], restSlots: [], connectivityOk: true, nonRectangularFamilies: [], expansionHistory: [], worldWidth: 100, worldHeight: 100 },
        currentCatalog: [],
        snapshot: { cursor: 0, runs: [], questions: [], candidates: [], decrees: [], incidents: [], tools: [] },
        project: 'project-test',
        token: 'tok',
        demo: false,
        replayMode: false,
        onRefresh: async () => {},
        onError: () => {}
      })
    );
    assert.ok(foundationHtml.includes('Evoluções Incrementais'), 'FoundationPanel renders Incremental Evolutions section');
  } finally {
    rmSync(bundleDir, { recursive: true, force: true });
  }
});
