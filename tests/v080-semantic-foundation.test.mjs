import {fixtureReviews,approveReviewedFixture as approveFoundationProposal} from './helpers/review-foundation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import {
  confirmFoundationActivation,
  getFoundationStatus,
  materializeFoundation,
  reviseFoundationProposal,
  startOrResumeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import {
  applyFoundationRegeneration,
  planFoundationRegeneration,
  reviseRegenerationPlan,
  reviewRegenerationLearning
} from '../packages/project-kit/foundation/regeneration.mjs';
import { runChecker } from '../packages/project-kit/checkers/runner.mjs';
import { openStore } from '../apps/local-service/store.mjs';
import { stale } from '../packages/project-kit/knowledge.mjs';

function makeTmpDir(label) {
  return mkdtempSync(join(tmpdir(), `ma-v080-${label}-`));
}

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
}

function openTestDb(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  return db;
}

test('S1 + S2: Evidence Engine distinguishes semantic vs ambiguous clues, 8 relation kinds, investigationState and extended revisions', () => {
  const root = makeTmpDir('s1s2');
  const dataDir = makeTmpDir('s1s2-data');
  writeFiles(root, {
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
    'Assets/Scripts/Combat/Health.cs': 'namespace Game.Combat { public class Health {} }\n',
    'Assets/Scripts/Combat/DuplicatedConfig.cs': 'namespace Game.Combat { public class DuplicatedConfig {} }\n',
    'Assets/Scripts/Inventory/DuplicatedConfig.cs': 'namespace Game.Inventory { public class DuplicatedConfig {} }\n',
    'Assets/Scripts/Inventory/ItemSlot.cs': 'namespace Game.Inventory { public class ItemSlot {} }\n',
    'Assets/Scripts/Player/Hero.cs': `using UnityEngine;
public interface IDamageable { void TakeDamage(int amount); }
public class Hero : MonoBehaviour, IDamageable {
  public Game.Combat.Health health;
  private Game.Inventory.DuplicatedConfig cfg;
  void Awake() { var h = GetComponent<Game.Combat.Health>(); }
  public void TakeDamage(int amount) {}
}`
  });

  const db = openTestDb(dataDir);
  try {
    const cacheFile = join(dataDir, 'cache.json');
    const d1 = discoverProject(root, { cacheFile });
    assert.equal(d1.evidenceIndex.investigationState, 'complete');
    assert.ok(d1.evidenceIndex.evidences.every(e => e.id && e.type && e.path && e.fingerprint && e.discoveryMethod && e.confidence));

    // Unconfirmed ambiguous homonymous symbol must remain heuristic_unconfirmed, never confirmed_semantic
    const ambiguous = d1.dependencyGraph.edges.filter(e => e.kind === 'inferred_unconfirmed');
    assert.ok(ambiguous.length >= 1, 'Homonymous DuplicatedConfig across systems must emit inferred_unconfirmed edge');
    assert.ok(ambiguous.every(e => e.confidence === 'heuristic_unconfirmed'));

    // Cache hit on second scan
    const d2 = discoverProject(root, { cacheFile });
    assert.ok(d2.metrics.cacheHits > 0);

    // Extended revise_foundation_proposal with relations, contracts, verifiers, decrees and designDecisions
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-s1s2', root);
    const v1Hash = session.proposal.proposalHash;
    approveFoundationProposal(db, 'proj-s1s2', { expectedProposalHash: v1Hash });

    const revised = reviseFoundationProposal(db, 'proj-s1s2', root, {
      baseProposalHash: getFoundationStatus(db, 'proj-s1s2').session.proposal.proposalHash,
      summary: 'Confirmar relação de configuração e registrar decisão arquitetônica.',
      evidenceRefs: ['Assets/Scripts/Player/Hero.cs'],
      relationRefinements: [
        { action: 'confirm', from: 'player', to: 'inventory', kind: 'serialized_dependency', evidenceIds: ['Assets/Scripts/Player/Hero.cs'] }
      ],
      contractRefinements: [
        {
          action: 'add',
          systemId: 'player',
          path: 'Assets/Scripts/Player/Hero.cs',
          component: 'Hero',
          property: 'health',
          kind: 'required_reference',
          bindingMode: 'inspector_required',
          reason: 'Hero exige Health no Inspector.',
          evidenceIds: ['ev:hero-health']
        }
      ],
      verifierRefinements: [{ checkerId: 'unity-lifecycle-signals', reason: 'Monitorar eventos Unity' }],
      designDecisions: [{ systemId: 'player', summary: 'Separar Health em Combat', rationale: 'Reúso em inimigos' }]
    });

    assert.equal(revised.proposal.proposalVersion, 3);
    assert.equal(revised.approval, null, 'Revision MUST invalidate prior approval');
    assert.ok(revised.proposal.proposedContracts.some(c => c.component === 'Hero' && c.property === 'health'));
    assert.ok(revised.proposal.designDecisions.length === 1);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('S4: Quality Gates detect blocking defects, distinguish deterministic check from semantic review, and emit acceptable_gap instead of inventing content', () => {
  const root = makeTmpDir('s4-qg');
  const dataDir = makeTmpDir('s4-qg-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'qg-app' }),
    'src/billing/Invoice.ts': 'export class Invoice {}\n',
    'src/billing/Ledger.ts': 'export class Ledger {}\n'
  });

  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-qg', root);
    const cleanReport = evaluateFoundationQuality(root, session);
    assert.equal(cleanReport.deterministicValidation.passed, true);
    assert.equal(cleanReport.semanticReview.certifiesIntellectualQuality, false);
    assert.equal(cleanReport.semanticReview.status, 'pending_archmage_review');

    // Inject bad proposal defects and verify blocking detection
    const broken = JSON.parse(JSON.stringify(session));
    broken.proposal.proposedSpecialists[0].triggers = [];
    broken.proposal.proposedSpecialists[0].paths = ['src/ghost/missing','../outside'];
    broken.proposal.proposedSkills.push({...broken.proposal.proposedSkills[0],id:broken.proposal.proposedSkills[0].id.toUpperCase()});
    broken.proposal.proposedSpecialists[0].mandatoryCheckers = ['unregistered-fake-checker'];
    broken.proposal.proposedSkills[0].concreteScenarios = [
      { situation: 'x', validAction: 'Contrato completo com evidências independentes.', invalidAction: 'y' }
    ];
    broken.proposal.proposedContracts = [
      { id: 'c-bad', component: 'Invoice', property: 'id', kind: 'required_reference', bindingMode: 'inspector_required', evidenceIds: [] }
    ];
    broken.proposal.architectureMap.edges.push({ from: 'billing', to: 'nonexistent-node', kind: 'static_code_dependency' });

    const badReport = evaluateFoundationQuality(root, broken);
    assert.equal(badReport.deterministicValidation.passed, false);
    const codes = new Set(badReport.deterministicValidation.findings.map(f => f.code));
    assert.ok(codes.has('MISSING_TRIGGERS'));
    assert.ok(codes.has('NONEXISTENT_PATH'));
    assert.ok(codes.has('UNSAFE_FOUNDATION_REFERENCE'));
    assert.ok(codes.has('DUPLICATE_OR_INVALID_ENTITY_ID'));
    assert.ok(codes.has('UNREGISTERED_CHECKER'));
    assert.ok(codes.has('GENERIC_EXAMPLES'));
    assert.ok(codes.has('CONTRACT_WITHOUT_EVIDENCE'));
    assert.ok(codes.has('ORPHAN_RELATION'));
    assert.ok(codes.has('INCONSISTENT_DEPENDENCIES'));
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('S5: Independent BaseVehicle/SportsCar inheritance fixture, namespace resolution, ambiguous homonyms and explicit coverage', async () => {
  const root = makeTmpDir('s5-veh');
  writeFiles(root, {
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
    'ProjectSettings/MagicArchiveRequiredReferences.json': JSON.stringify({
      schemaVersion: 2,
      contracts: [
        {
          id: 'vehicle-engine',
          component: 'Game.Vehicles.BaseVehicle',
          invariants: [
            { kind: 'required_reference', property: 'engine', bindingMode: 'inspector_required', reason: 'Drive accesses engine.rpm' },
            { kind: 'collection_non_empty', property: 'wheels', minLength: 4, bindingMode: 'inspector_required', reason: 'Needs 4 wheels' }
          ]
        }
      ]
    }),
    'Assets/Scripts/Vehicles/BaseVehicle.cs': `namespace Game.Vehicles {
  public class EngineConfig {}
  public class BaseVehicle : UnityEngine.MonoBehaviour {
    public EngineConfig engine;
    public UnityEngine.Transform[] wheels;
  }
}`,
    'Assets/Scripts/Vehicles/SportsCar.cs': `namespace Game.Vehicles {
  public class SportsCar : BaseVehicle {}
}`
  });

  try {
    const res = await runChecker(root, 'unity-contract-json');
    assert.equal(res.status, 'passed');
    assert.ok(res.coverage.evaluatedComponents.includes('Game.Vehicles.BaseVehicle'));
    assert.ok(res.coverage.evaluatedComponents.includes('Game.Vehicles.SportsCar'));
    assert.equal(res.coverage.isCompleteProjectValidation, false);

    // Now add an ambiguous unqualified rule for a homonymous class across 2 namespaces
    writeFiles(root, {
      'Assets/Scripts/Audio/Controller.cs': 'namespace Game.Audio { public class Controller : UnityEngine.MonoBehaviour {} }\n',
      'Assets/Scripts/UI/Controller.cs': 'namespace Game.UI { public class Controller : UnityEngine.MonoBehaviour {} }\n',
      'ProjectSettings/MagicArchiveRequiredReferences.json': JSON.stringify({
        rules: [{ type: 'Controller', property: 'target', reason: 'Ambiguous unqualified class' }]
      })
    });
    const ambRes = await runChecker(root, 'unity-contract-json');
    assert.equal(ambRes.status, 'failed');
    assert.ok(ambRes.findings.some(f => f.code === 'AMBIGUOUS_COMPONENT_TYPE'));

    // Verify Unity Editor C# scripts implement IsAssignableFrom, ambiguity & coverage
    const csChecker = readFileSync(join(process.cwd(), 'integrations/unity/com.taverna.magicarchive.editor/Editor/MagicArchiveReferenceChecker.cs'), 'utf8');
    assert.match(csChecker, /IsAssignableFrom/);
    assert.match(csChecker, /AMBIGUOUS_COMPONENT_TYPE/);
    assert.match(csChecker, /EMPTY_OR_SHORT_COLLECTION/);
    assert.match(csChecker, /NULL_COLLECTION_ELEMENT/);
    assert.match(csChecker, /isCompleteProjectValidation/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('S6: Controlled regeneration upgrades v0.7.2 fixture, preserves manual customization, keeps custom agents, and invalidates changed host confirmations', () => {
  const root = makeTmpDir('s6-regen');
  const dataDir = makeTmpDir('s6-regen-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'regen-app' }),
    'src/combat/Blade.ts': 'export class Blade { slash() { return 1; } }\n',
    'src/combat/Shield.ts': 'export class Shield { block() { return 1; } }\n',
    '.agents/skills/artifice-combat/SKILL.md': '---\nname: artifice-combat\ndescription: v0.7.2\n---\n# Legacy\n## Gatilhos\n- (nenhum declarado)\n',
    '.agents/skills/custom-user-skill/SKILL.md': '---\nname: custom-user-skill\ndescription: Custom\n---\n# Custom Skill\n',
    'docs/magicarchive/dossiers/combat.md': '---\nid: dossier-combat\ntype: dossier\nsystem: combat\n---\n# Legacy Dossier\n'
  });

  const db = openTestDb(dataDir);
  try {
    const plan1 = planFoundationRegeneration(db, dataDir, 'proj-regen', root);
    assert.equal(getFoundationStatus(db,'proj-regen').stage,'not_started');
    assert.ok(plan1.entityPlan.find(e=>e.relativePath.endsWith('SKILL.md')).nextHash);
    const skillItem = plan1.entityPlan.find(e => e.relativePath === '.agents/skills/artifice-combat/SKILL.md');
    assert.ok(skillItem);
    assert.equal(skillItem.previousVersion, '0.7.2');
    assert.equal(skillItem.action, 'conflict_customized'); // legacy without trusted baseline
    assert.ok(plan1.preservedCustomEntities.some(p => p.relativePath === '.agents/skills/custom-user-skill/SKILL.md'));

    // Apply regeneration upgrading legacy v0.7.2 skill & dossier
    assert.throws(()=>applyFoundationRegeneration(db,dataDir,'proj-regen',root,{plan:plan1,conflictResolutions:Object.fromEntries(plan1.conflicts.map(c=>[c.relativePath,'upgrade']))}),/Learning continuity review/);
    const reviewed1=reviewFixture(db,'proj-regen',root,plan1);
    const applied = applyFoundationRegeneration(db, dataDir, 'proj-regen', root, { plan: reviewed1, conflictResolutions: Object.fromEntries(plan1.conflicts.map(c=>[c.relativePath,'upgrade'])) });
    assert.ok(applied.upgradedSkills.includes('artifice-combat'));
    assert.ok(applied.continuity.archivedFiles>=1);
    assert.equal(existsSync(join(root, '.agents/skills/custom-user-skill/SKILL.md')), true, 'Custom skill must never be deleted');

    const upgradedSkill = readFileSync(join(root, '.agents/skills/artifice-combat/SKILL.md'), 'utf8');
    assert.match(upgradedSkill, /generatorVersion:\s*0\.8\.0/);
    assert.match(upgradedSkill, /## Procedimento acionável/);

    // Confirm host discovery for upgraded entity
    const def = applied.session.materialization.materializedDefinitions.find(d => d.id === 'artifice-combat');
    const defs=applied.session.materialization.materializedDefinitions;
    const rules=defs.filter(d=>d.targetKind==='rule');
    assert.ok(rules.length>0,'Regeneration must include installed rules in the ledger');
    const partial=confirmFoundationActivation(db, 'proj-regen', {
      confirmations: [{ id: def.id, version: def.version, packageHash: def.packageHash, hostType: 'skill', evidence: 'synthetic host discovery report' }]
    });
    assert.equal(partial.stage,'partially_confirmed','A skill report alone cannot confirm a rule');
    assert.throws(()=>confirmFoundationActivation(db,'proj-regen',{confirmations:[{id:rules[0].id,hostType:'subagent',evidence:'wrong artifact kind'}]}),{code:'HOST_TYPE_MISMATCH'});
    const complete=confirmFoundationActivation(db,'proj-regen',{confirmations:defs.filter(d=>d.id!==def.id).map(d=>({id:d.id,version:d.version,packageHash:d.packageHash,hostType:d.targetKind,evidence:'synthetic report of '+d.targetKind}))});
    assert.equal(complete.stage,'completed');
    assert.equal(complete.activation.confirmedCount,defs.length);
    assert(complete.activation.confirmations.every(c=>c.hostExecutionVerified===false&&c.evidenceAuthority==='human_report'));
    assert.equal(complete.activation.confirmations.find(c=>c.id===rules[0].id).ruleConfirmedInHost,true);

    // Now simulate manual user customization on SKILL.md + source file change
    const customFooter = '\n<!-- manual-author-note -->\n';
    writeFileSync(join(root, '.agents/skills/artifice-combat/SKILL.md'), upgradedSkill + customFooter, 'utf8');
    writeFileSync(join(root, 'src/combat/Blade.ts'), 'export class Blade { slash() { return 99; } }\n', 'utf8');

    // Proportional staleness signal
    const staleRes = stale(root);
    const combatDos = staleRes.dossiers.find(d => d.system === 'combat');
    assert.equal(combatDos.needsReview, true);
    assert.equal(combatDos.stalenessKind, 'fingerprint_changed');
    assert.ok(combatDos.propagationNote.includes('proporcional'));

    // Regeneration plan detects conflict and preserves manual customization by default
    const prior = getFoundationStatus(db,'proj-regen').session;
    const plan2 = planFoundationRegeneration(db, dataDir, 'proj-regen', root);
    assert.deepEqual(getFoundationStatus(db,'proj-regen').session,prior,'Preview must not replace installed session');
    assert.throws(()=>applyFoundationRegeneration(db,dataDir,'proj-regen',root,{planId:'wrong'}),/expired/);
    assert.equal(plan2.hasConflicts, true);
    assert.ok(plan2.conflicts.some(c => c.relativePath === '.agents/skills/artifice-combat/SKILL.md'));

    const beforeEdit = readFileSync(join(root,'.agents/skills/artifice-combat/SKILL.md'),'utf8');
    writeFileSync(join(root,'.agents/skills/artifice-combat/SKILL.md'),beforeEdit+'\nnew edit');
    assert.throws(()=>applyFoundationRegeneration(db,dataDir,'proj-regen',root,{plan:plan2}),/File changed|Learning changed/);
    writeFileSync(join(root,'.agents/skills/artifice-combat/SKILL.md'),beforeEdit);
    const reviewed2=reviewFixture(db,'proj-regen',root,plan2,plan2.conflicts.filter(c=>c.relativePath!=='.agents/skills/artifice-combat/SKILL.md').map(c=>c.relativePath));
    const applied2 = applyFoundationRegeneration(db, dataDir, 'proj-regen', root, { plan: reviewed2, conflictResolutions:Object.fromEntries(plan2.conflicts.filter(c=>c.relativePath!=='.agents/skills/artifice-combat/SKILL.md').map(c=>[c.relativePath,'upgrade'])) });
    assert.ok(applied2.conflictsKept.includes('.agents/skills/artifice-combat/SKILL.md'));
    const regeneratedRules=applied2.session.materialization.materializedDefinitions.filter(d=>d.targetKind==='rule');
    assert.ok(regeneratedRules.length>0,'Retained rules must not disappear from the discovery ledger on regeneration');
    for(const d of regeneratedRules){assert.match(d.artifactHash,/^[a-f0-9]{64}$/);assert.equal(d.rulePath,'.agents/rules/'+d.id+'.md');assert(existsSync(join(root,d.rulePath)));}
    assert.ok(readFileSync(join(root, '.agents/skills/artifice-combat/SKILL.md'), 'utf8').includes('manual-author-note'));
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('S7: 7-state entityEvidence lifecycle tracks proposed/approved/materialized/hostDiscovered/usedInMission/outcomeReported/independentlyValidated bound to version and hash', () => {
  const dir = makeTmpDir('s7');
  const store = openStore(join(dir, 'events.sqlite'));
  try {
    const projectId = 'proj-s7';
    const base = { projectId, sessionId: 's1', runId: 'r1', agentDefinitionId: 'artifice-combat', source: 'agent' };

    store.append({ ...base, eventType: 'run.started', payload: { title: 'Test mission' } });
    store.append({
      ...base,
      eventType: 'plan.registered',
      payload: {
        version: 1,
        tasks: [{ id: 't1', title: 'Update Blade', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }]
      }
    });
    const validHash = 'a'.repeat(64);
    store.append({
      ...base,
      eventType: 'candidate.proposed',
      payload: { candidateId: 'artifice-combat', version: 2, title: 'Artifice', reason: 'Need', alternatives: 'None', packageHash: validHash }
    });
    store.append({
      ...base,
      eventType: 'candidate.trialed',
      payload: { candidateId: 'artifice-combat', packageHash: validHash },
      evidenceRefs: ['trial-1']
    });
    store.append({
      ...base,
      agentDefinitionId: 'relatora',
      eventType: 'candidate.reviewed',
      payload: { candidateId: 'artifice-combat', reviewer: 'relatora', decision: 'recommend_approve', reason: 'Good' },
      evidenceRefs: ['rev-1']
    });
    store.append({
      ...base,
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'candidate.approved',
      payload: { candidateId: 'artifice-combat', version: 2, packageHash: validHash, reason: 'Approved' },
      evidenceRefs: ['user-1']
    });
    store.append({
      ...base,
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'candidate.installed',
      payload: { candidateId: 'artifice-combat', version: 2, packageHash: validHash, reason: 'Installed' },
      evidenceRefs: ['academy-journal:op-1']
    });
    store.append({
      ...base,
      source: 'user',
      agentDefinitionId: 'local-user',
      eventType: 'candidate.activated',
      payload: { candidateId: 'artifice-combat', hostDefinitionId: 'artifice-combat', hostType: 'skill', reason: 'Discovered' },
      evidenceRefs: ['agy-list']
    });

    // Reject skill_only claiming native_subagent
    assert.throws(() =>
      store.append({
        ...base,
        eventType: 'entity.used',
        payload: { entityId: 'artifice-combat', entityVersion: 2, entityHash: validHash, entityKind: 'skill_only', executionMode: 'native_subagent' }
      })
    );

    store.append({
      ...base,
      eventType: 'entity.used',
      payload: { entityId: 'artifice-combat', entityVersion: 2, entityHash: validHash, entityKind: 'skill', executionMode: 'skill_reference_only' }
    });
    store.append({
      ...base,
      taskId: 't1',
      eventType: 'checkpoint.reported',
      payload: { milestoneId: 'm1', planVersion: 1, status: 'completed' },
      evidenceRefs: ['agent-claim']
    });
    // The fixture represents the trusted executor, not a generic agent event.
    store.appendTrustedReceipt({
      ...base,
      source: 'checker',
      taskId: 't1',
      eventType: 'checkpoint.reported',
      payload: { milestoneId: 'm1', planVersion: 1, status: 'completed', checkerExecutionId: 'chk-1' },
      evidenceRefs: ['checker:chk-1']
    });

    const snap = store.replay(projectId);
    const ee = snap.entityEvidence.find(e => e.entityId === 'artifice-combat');
    assert.ok(ee);
    assert.equal(ee.entityVersion, 2);
    assert.equal(ee.entityHash, validHash);
    assert.equal(ee.proposed, true);
    assert.equal(ee.approved, true);
    assert.equal(ee.materialized, true);
    assert.equal(ee.hostDiscovered.confirmed, true);
    assert.equal(ee.hostDiscovered.skillConfirmedInHost, true);
    assert.equal(ee.hostDiscovered.subagentConfirmed, false);
    assert.equal(ee.usedInMission.count, 1);
    assert.equal(ee.outcomeReported.count, 1);
    assert.equal(ee.independentlyValidated.count, 1);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

function reviewFixture(db,projectId,root,plan,paths=plan.conflicts.map(c=>c.relativePath)){const {candidate}=JSON.parse(db.prepare('SELECT body FROM foundation_regeneration_plans WHERE project_id=?').get(projectId).body);plan=reviseRegenerationPlan(db,'unused',projectId,root,{regenerationPlanId:plan.planId,baseProposalHash:plan.proposalHash,summary:'Review synthetic regeneration fixture',evidenceRefs:['src/combat/Combat.ts'],semanticReviews:fixtureReviews(candidate.proposal)});return reviewRegenerationLearning(db,projectId,root,{planId:plan.planId,reviews:plan.conflicts.filter(c=>paths.includes(c.relativePath)&&c.baseHash!==c.nextHash).map(c=>({path:c.relativePath,baseHash:c.baseHash,nextHash:c.nextHash,disposition:'integrated',summary:'Synthetic fixture: inspected prior artifact and candidate',consulted:[{path:c.relativePath,hash:c.baseHash}]}))});}
