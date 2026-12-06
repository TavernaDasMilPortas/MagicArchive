import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalog } from '../packages/project-kit/importer.mjs';
import { renderTemplate } from '../packages/project-kit/academy/templates.mjs';
import { prepareCandidate, getCandidateDiff, installCandidate, rollbackCandidate, findSimilarSpecialists } from '../packages/project-kit/academy/staging.mjs';
import { openStore } from '../apps/local-service/store.mjs';

test('catalog normalization preserves Fragmentos IDs, precedence and conflicts', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-cat-'));
  try {
    mkdirSync(join(root, 'docs/colmeia'), { recursive: true });
    writeFileSync(join(root, 'docs/colmeia/catalogo.json'), JSON.stringify({
      version: 2,
      agents: [
        { id: 'abelha-rainha', family: 'rainha', paths: ['Assets/Core'] },
        { id: 'mestra-arquitetura', family: 'mestra', aliases: ['guild.council'], competencies: ['architecture'] },
        { id: 'construtora-inventario', family: 'construtora', competencies: ['inventory', 'items'], paths: ['Assets/Scripts/Inventory'] }
      ],
      combatentes: ['guardiao-referencias']
    }));
    const cat = loadCatalog(root);
    assert(cat.agents.some(a => a.id === 'abelha-rainha' && a.scope === 'project'));
    assert(!cat.agents.some(a => a.id === 'guild.archmage'), 'Must not duplicate coordinator');
    assert(!cat.agents.some(a => a.id === 'guild.council'), 'Project alias overrides general');
    assert(cat.conflicts.some(c => c.type === 'precedence_override' && c.generalId === 'guild.council'));
    const inv = cat.agents.find(a => a.id === 'construtora-inventario');
    assert(inv.hash && inv.version === 1 && inv.competencies.includes('inventory'));

    // Similar specialist suggestion without auto-merge
    const similar = findSimilarSpecialists(cat, {
      role: 'builder',
      title: 'Inventory Builder 2',
      competencies: ['inventory'],
      paths: ['Assets/Scripts/Inventory']
    });
    assert(similar.some(s => s.id === 'construtora-inventario'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('academy staging, hash-bound approval, conflict detection, transactional install and rollback', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-acad-'));
  const dataDir = join(dir, 'data');
  const root = join(dir, 'workspace');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(root, { recursive: true });
  const store = openStore(join(dataDir, 'events.sqlite'));

  try {
    // Unrelated file in workspace must never be touched
    const unrelated = join(root, 'Assets', 'Player.cs');
    mkdirSync(join(root, 'Assets'), { recursive: true });
    writeFileSync(unrelated, 'public class Player {}');

    const projectId = 'project-1234567890abcdef';
    const spec = {
      candidateId: 'guardiao-inventario',
      role: 'checker',
      targetKind: 'skill',
      title: 'Guardião de Inventário',
      description: 'Verifica contratos e GUIDs do inventário.',
      competencies: ['inventory', 'references'],
      paths: ['Assets/Scripts/Inventory'],
      acceptance: ['Fixture boa e ruim passam']
    };

    const { manifest, diff } = prepareCandidate(dataDir, projectId, root, spec, []);
    assert.equal(manifest.version, 1);
    assert.equal(diff[0].action, 'create');
    assert(manifest.packageHash.length === 64);

    // Lifecycle check: self-approval forbidden, hash mismatch rejected
    const base = { projectId, sessionId: 's1', runId: 'r1', agentDefinitionId: 'mago-proponente', source: 'agent' };
    store.append({ ...base, eventType: 'run.started', payload: { title: 'Academy test' } });
    store.append({
      ...base,
      eventType: 'candidate.proposed',
      payload: {
        candidateId: 'guardiao-inventario',
        title: spec.title,
        reason: 'Erro recorrente de referência',
        alternatives: 'Reutilizar guardiao-referencias avaliado; escopo específico necessário',
        packageHash: manifest.packageHash
      }
    });
    store.append({
      ...base,
      eventType: 'candidate.trialed',
      payload: { candidateId: 'guardiao-inventario', packageHash: manifest.packageHash },
      evidenceRefs: ['trial-fixture-1']
    });

    // Self-review denied
    assert.throws(() => store.append({
      ...base,
      eventType: 'candidate.reviewed',
      payload: { candidateId: 'guardiao-inventario', reviewer: 'mago-proponente', reason: 'ok', decision: 'recommend_approve' },
      evidenceRefs: ['review-1']
    }));

    // Independent review
    store.append({
      ...base,
      agentDefinitionId: 'relatora-qa',
      eventType: 'candidate.reviewed',
      payload: { candidateId: 'guardiao-inventario', reviewer: 'relatora-qa', reason: 'Escopo validado', decision: 'recommend_approve' },
      evidenceRefs: ['review-1']
    });

    // Self-approval by agent denied
    assert.throws(() => store.append({
      ...base,
      eventType: 'candidate.approved',
      payload: { candidateId: 'guardiao-inventario', reason: 'auto', packageHash: manifest.packageHash },
      evidenceRefs: ['self']
    }));

    // User approval with wrong hash denied
    assert.throws(() => store.append({
      ...base,
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'candidate.approved',
      payload: { candidateId: 'guardiao-inventario', reason: 'ok', packageHash: '0'.repeat(64) },
      evidenceRefs: ['user-ok']
    }));

    // User approval with exact packageHash succeeds
    store.append({
      ...base,
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'candidate.approved',
      payload: { candidateId: 'guardiao-inventario', reason: 'Aprovado v1', packageHash: manifest.packageHash },
      evidenceRefs: ['user-approval-1']
    });

    // Concurrent staging update changes hash -> installing with stale approved hash must fail
    const v2 = prepareCandidate(dataDir, projectId, root, { ...spec, description: 'Modificado após aprovação' }, []);
    assert.notEqual(v2.manifest.packageHash, manifest.packageHash);
    assert.throws(() => installCandidate(dataDir, projectId, root, 'guardiao-inventario', {
      version: 2,
      expectedHash: manifest.packageHash
    }), /hash mismatch/i);

    // Installing approved v1 succeeds
    const op = installCandidate(dataDir, projectId, root, 'guardiao-inventario', {
      version: 1,
      expectedHash: manifest.packageHash
    });
    const targetSkill = join(root, '.agents/skills/guardiao-inventario/SKILL.md');
    assert(existsSync(targetSkill));
    assert.equal(readFileSync(unrelated, 'utf8'), 'public class Player {}');

    // Candidate activation requires explicit hostDefinitionId (no assumed discovery)
    assert.throws(() => store.append({
      ...base,
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'candidate.activated',
      payload: { candidateId: 'guardiao-inventario', reason: 'active' },
      evidenceRefs: ['host-check']
    }));

    // Rollback removes installed files cleanly and preserves unrelated files
    const rb = rollbackCandidate(dataDir, projectId, root, op.operationId, { reason: 'Teste de reversão' });
    assert.equal(rb.type, 'rollback');
    assert(!existsSync(targetSkill));
    assert.equal(readFileSync(unrelated, 'utf8'), 'public class Player {}');

    // Inspect diff preview on v2
    const preview = getCandidateDiff(dataDir, projectId, root, 'guardiao-inventario', 2);
    assert.equal(preview.integrityOk, true);
    assert.equal(preview.diff[0].action, 'create');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('template rejects unsafe paths and supports all roles', () => {
  assert.throws(() => renderTemplate({ id: 'bad', role: 'checker', paths: ['../outside'] }), /Unsafe relative path/);
  for (const role of ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree']) {
    const out = renderTemplate({ id: 'tpl-' + role, role, title: 'Test ' + role });
    assert(out.files.length >= 1);
  }
});

test('E05: similarly prefixed paths do not count as overlapping specialist scope',()=>{
 const catalog=[{id:'audio',role:'builder',title:'Audio',paths:['Assets/Audio']}];
 const matches=findSimilarSpecialists(catalog,{role:'builder',title:'FX',paths:['Assets/AudioFX']});
 assert.equal(matches.length,0);
 assert.equal(findSimilarSpecialists(catalog,{role:'builder',title:'FX',paths:['Assets/Audio/FX']})[0].id,'audio');
});
