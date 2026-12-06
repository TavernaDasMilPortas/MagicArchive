import {fixtureReviews,approveReviewedFixture as approveFoundationProposal} from './helpers/review-foundation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  materializeFoundation,
  startOrResumeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import {
  applyFoundationRegeneration,
  planFoundationRegeneration,
  reviseRegenerationPlan,
  reviewRegenerationLearning
} from '../packages/project-kit/foundation/regeneration.mjs';
import { readKnowledge, search, stale } from '../packages/project-kit/knowledge.mjs';
import { runChecker } from '../packages/project-kit/checkers/runner.mjs';
import { suggestCheckersWithReasons } from '../packages/project-kit/checkers/registry.mjs';
import { suggestSpecialist } from '../packages/project-kit/delegation/index.mjs';

function makeTmpDir(label) {
  return mkdtempSync(join(tmpdir(), `ma-s8-${label}-`));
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

test('S8 Generalization Matrix: 11 distinct project archetypes pass foundation, quality gates and evidence checks', () => {
  const scenarios = [
    {
      name: '1. Empty project',
      files: {},
      verify: (session, q) => {
        assert.equal(session.discovery.isEmptyProject, true);
        assert.equal(session.proposal.libraryProfile, 'compact');
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '2. Small Unity project',
      files: {
        'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
        'Assets/Scripts/Core/Boot.cs': 'using UnityEngine;\npublic class Boot : MonoBehaviour { void Awake() {} }\n',
        'Assets/Scripts/Core/Clock.cs': 'using UnityEngine;\npublic class Clock : MonoBehaviour {}\n'
      },
      verify: (session, q) => {
        assert.ok(session.discovery.stack.engines.some(e => e.name === 'unity'));
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '3. Multi-folder Unity project',
      files: {
        'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 2022.3.41f1\n',
        'Assets/Scripts/Combat/CombatLoop.cs': 'public class CombatLoop { public AudioCue cue; }\n',
        'Assets/Scripts/Combat/Weapon.cs': 'public class Weapon {}\n',
        'Assets/Scripts/Audio/AudioCue.cs': 'public class AudioCue {}\n',
        'Assets/Scripts/Audio/MusicBus.cs': 'public class MusicBus {}\n',
        'Assets/Game/Save/SaveStore.cs': 'public class SaveStore {}\n',
        'Assets/Game/Save/SaveSlot.cs': 'public class SaveSlot {}\n'
      },
      verify: (session, q) => {
        assert.ok(session.discovery.systems.length >= 3);
        assert.ok(session.proposal.architectureMap.edges.some(e => e.from === 'combat' && e.to === 'audio'));
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '4. Unity inheritance, serialized fields and runtime initialization',
      files: {
        'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
        'Assets/Scripts/Units/BaseUnit.cs': `using UnityEngine;
public class BaseUnit : MonoBehaviour {
  [SerializeField] private UnitStats[] stats;
  public UnitStats activeStats;
  void Awake() { activeStats = stats[0]; }
}`,
        'Assets/Scripts/Units/HeroUnit.cs': 'public class HeroUnit : BaseUnit {}\n',
        'Assets/Scripts/Units/UnitStats.cs': 'public class UnitStats {}\n'
      },
      verify: (session, q) => {
        const sys = session.discovery.systems.find(s => s.id === 'units');
        assert.ok(sys.invariants.some(c => c.property === 'stats' && c.kind === 'collection_non_empty' && c.bindingMode === 'inspector_required'));
        assert.ok(sys.invariants.some(c => c.property === 'activeStats' && c.bindingMode === 'runtime_initialized'));
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '5. TypeScript/React/Node application',
      files: {
        'package.json': JSON.stringify({ name: 'web-app', dependencies: { react: '^19.0.0', vite: '^6.0.0' } }),
        'src/api/client.ts': 'export async function fetchOrders() { return []; }\n',
        'src/api/types.ts': 'export interface Order { id: string; }\n',
        'src/ui/OrdersPage.tsx': "import { fetchOrders } from '../api/client';\nexport function OrdersPage() { return null; }\n",
        'src/ui/OrderCard.tsx': 'export const OrderCard = () => null;\n'
      },
      verify: (session, q) => {
        assert.ok(session.discovery.stack.frameworks.includes('react'));
        assert.ok(session.proposal.architectureMap.edges.some(e => e.from === 'ui' && e.to === 'api'));
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '6. Pre-existing agents and skills',
      files: {
        'package.json': JSON.stringify({ name: 'pre-app' }),
        '.agents/skills/legacy-helper/SKILL.md': '---\nname: legacy-helper\ndescription: Existing helper\n---\n# Legacy Helper\n',
        'src/core/Engine.ts': 'export class Engine {}\n',
        'src/core/Runner.ts': 'export class Runner {}\n'
      },
      verify: (session, q) => {
        assert.ok(session.proposal.reusedDefinitions.some(r => r.id === 'legacy-helper' && r.entityKind === 'skill_only'));
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '7. Incomplete documentation',
      files: {
        'package.json': JSON.stringify({ name: 'nodoc-app' }),
        'src/physics/Solver.ts': 'export class Solver {}\n',
        'src/physics/Collider.ts': 'export class Collider {}\n'
      },
      verify: (session, q) => {
        const dos = session.proposal.systemDossiers.find(d => d.systemId === 'physics');
        assert.ok(dos.openQuestions.length >= 1, 'Incomplete docs should produce explicit open question, never invented prose');
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '8. Ambiguous architectural relations (homonymous symbols)',
      files: {
        'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 2022.3.41f1\n',
        'Assets/Scripts/Net/MessageBus.cs': 'public class MessageBus {}\n',
        'Assets/Scripts/Local/MessageBus.cs': 'public class MessageBus {}\n',
        'Assets/Scripts/UI/Menu.cs': 'public class Menu { public MessageBus bus; }\n',
        'Assets/Scripts/UI/Hud.cs': 'public class Hud {}\n'
      },
      verify: (session, q) => {
        const unconfirmed = session.proposal.architectureMap.edges.filter(e => e.kind === 'inferred_unconfirmed');
        assert.ok(unconfirmed.length >= 2);
        assert.equal(q.deterministicValidation.passed, true);
      }
    },
    {
      name: '9. Partially indexed project (tight byte budget)',
      files: {
        'package.json': JSON.stringify({ name: 'partial-app' }),
        'src/modA/A1.ts': 'export const a1 = "' + 'x'.repeat(800) + '";\n',
        'src/modA/A2.ts': 'export const a2 = "' + 'y'.repeat(800) + '";\n',
        'src/modB/B1.ts': 'export const b1 = "' + 'z'.repeat(800) + '";\n',
        'src/modB/B2.ts': 'export const b2 = "' + 'w'.repeat(800) + '";\n'
      },
      opts: { maxTotalReadBytes: 512 },
      verify: (session, q) => {
        assert.equal(session.discovery.completeness.truncated, true);
        assert.equal(session.proposal.architectureMap.investigationState, 'partial');
        assert.ok(q.foundationSummary.gaps.length >= 1, 'Partial scan emits acceptable_gap instead of pretending completeness');
        assert.equal(q.deterministicValidation.passed, false);
        assert.ok(q.deterministicValidation.findings.some(f=>f.code==='AUTHOR_ROOT_NOT_OBSERVED'));
        assert.equal(q.foundationSummary.eligibleForApproval,false);
      }
    },
    {
      name: '10. Manual customizations preserved across re-materialization',
      files: {
        'package.json': JSON.stringify({ name: 'cust-app' }),
        'src/shop/Cart.ts': 'export class Cart {}\n',
        'src/shop/Checkout.ts': 'export class Checkout {}\n'
      },
      postAction: (db, dataDir, root) => {
        approveFoundationProposal(db, 'proj-scen');
        materializeFoundation(db, dataDir, 'proj-scen', root);
        const skillPath = join(root, '.agents/skills/artifice-shop/SKILL.md');
        writeFileSync(skillPath, readFileSync(skillPath, 'utf8') + '\n<!-- custom-shop-rule -->\n', 'utf8');
        const plan = planFoundationRegeneration(db, dataDir, 'proj-scen', root);
        assert.equal(plan.hasConflicts, true);
        const reviewed=reviewFixture(db,'proj-scen',root,plan,[]);
        const applied = applyFoundationRegeneration(db, dataDir, 'proj-scen', root, { plan:reviewed });
        assert.ok(applied.conflictsKept.includes('.agents/skills/artifice-shop/SKILL.md'));
        assert.ok(readFileSync(skillPath, 'utf8').includes('custom-shop-rule'));
      }
    },
    {
      name: '11. Regeneration from v0.7.1/v0.7.2 Foundation',
      files: {
        'package.json': JSON.stringify({ name: 'v072-app' }),
        'src/craft/Recipe.ts': 'export class Recipe {}\n',
        'src/craft/Bench.ts': 'export class Bench {}\n',
        '.agents/skills/artifice-craft/SKILL.md': '---\nname: artifice-craft\ndescription: v0.7.1\n---\n# Old\n## Gatilhos\n- (nenhum declarado)\n'
      },
      postAction: (db, dataDir, root) => {
        const plan = planFoundationRegeneration(db, dataDir, 'proj-scen', root);
        assert.ok(plan.entityPlan.some(e => e.relativePath === '.agents/skills/artifice-craft/SKILL.md' && e.action === 'conflict_customized'));
        const reviewed=reviewFixture(db,'proj-scen',root,plan);
        applyFoundationRegeneration(db, dataDir, 'proj-scen', root, { plan:reviewed, conflictResolutions:Object.fromEntries(plan.conflicts.map(c=>[c.relativePath,'upgrade'])) });
        const upgraded = readFileSync(join(root, '.agents/skills/artifice-craft/SKILL.md'), 'utf8');
        assert.match(upgraded, /generatorVersion:\s*0\.8\.0/);
      }
    }
  ];

  for (const sc of scenarios) {
    const root = makeTmpDir('sc');
    const dataDir = makeTmpDir('sc-data');
    writeFiles(root, sc.files);
    const db = openTestDb(dataDir);
    try {
      const { session } = startOrResumeFoundation(db, dataDir, 'proj-scen', root, sc.opts ?? {});
      const q = evaluateFoundationQuality(root, session);
      if (sc.verify) sc.verify(session, q);
      if (sc.postAction) sc.postAction(db, dataDir, root);
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true });
      rmSync(dataDir, { recursive: true, force: true });
    }
  }
});

test('Final Acceptance Criterion (7 points): generated specialist resolves symbols, knowledge, contracts, procedure, checks, limitations and stale docs on PlayerCore/PLayer task', async () => {
  const root = makeTmpDir('accept');
  const dataDir = makeTmpDir('accept-data');
  writeFiles(root, {
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 2022.3.41f1\n',
    'ProjectSettings/MagicArchiveRequiredReferences.json': JSON.stringify({
      rules: [{ type: 'PlayerCore', property: 'fragmentos', reason: 'Awake acessa fragmentos[0].' }]
    }),
    'Assets/Scripts/Momo/PlayerCore.cs': `using UnityEngine;
public class PlayerCore : MonoBehaviour {
  public ManaControl mana;
  public Fragmento[] fragmentos;
  public Fragmento fragmentoAtual;
  void Awake() { fragmentoAtual = fragmentos[0]; }
}`,
    'Assets/Scripts/Momo/PLayer.cs': `using UnityEngine;
public class PLayer : PlayerCore {
  void Start() { mana.Gastar(1); }
}`,
    'Assets/Scripts/Momo/Fragmento.cs': 'public class Fragmento {}\n',
    'Assets/Scripts/Controles/ManaControl.cs': 'public class ManaControl { public void Gastar(int v) {} }\n',
    'Assets/Scripts/Controles/Hitbox.cs': 'public class Hitbox {}\n'
  });

  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-accept', root);
    approveFoundationProposal(db, 'proj-accept');
    materializeFoundation(db, dataDir, 'proj-accept', root);

    // 1. Identify relevant files & symbols
    const skillText = readFileSync(join(root, '.agents/skills/artifice-momo/SKILL.md'), 'utf8');
    assert.ok(skillText.includes('PlayerCore') && skillText.includes('PLayer'));

    // 2. Consult required knowledge via MCP knowledge APIs
    const hits = search(root, 'PlayerCore fragmentos', 5);
    assert.ok(hits.some(h => h.path === 'docs/magicarchive/dossiers/momo.md'));
    const dosContent = readKnowledge(root, hits.find(h => h.path === 'docs/magicarchive/dossiers/momo.md').id, { section: 'Contratos' });
    assert.ok(dosContent.content.includes('PlayerCore.fragmentos'));

    // 3. Recognize affected dependencies & contracts
    const archMap = JSON.parse(readFileSync(join(root, 'docs/magicarchive/architecture-map.json'), 'utf8'));
    assert.ok(archMap.edges.some(e => e.from === 'momo' && e.to === 'controles'));
    const sug = suggestSpecialist({ agents: JSON.parse(readFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), 'utf8')).agents }, { paths: ['Assets/Scripts/Momo/PlayerCore.cs'], system: 'momo' });
    assert.equal(sug.recommended.id, 'artifice-momo');

    // 4. Specific actionable procedure present in skill
    assert.match(skillText, /## Procedimento acionável\n1\./);

    // 5. Select appropriate deterministic checks
    const checks = suggestCheckersWithReasons(['Assets/Scripts/Momo/PlayerCore.cs', 'ProjectSettings/MagicArchiveRequiredReferences.json'], { closing: true });
    assert.ok(checks.some(c => c.checkerId === 'unity-contract-json'));
    assert.ok(checks.some(c => c.checkerId === 'unity-duplicate-guid'));

    // 6. Execute checks & record honest limitations
    const chk = await runChecker(root, 'unity-contract-json');
    assert.equal(chk.status, 'passed');
    assert.equal(chk.coverage.isCompleteProjectValidation, false);
    assert.ok(chk.coverage.unexecutedChecks.length > 0);

    // 7. Signal documents needing update after editing PlayerCore.cs
    writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), readFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'utf8') + '\n// modified\n', 'utf8');
    const staleAfter = stale(root);
    const momoDossier = staleAfter.dossiers.find(d => d.system === 'momo');
    assert.equal(momoDossier.needsReview, true);
    assert.equal(momoDossier.stalenessKind, 'fingerprint_changed');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

const FRAGMENTOS_REPO = process.env.MAGICARCHIVE_FRAGMENTOS_REPO || '';
test('S8 Real Case Study (isolated read-only export of Fragmentos migracao-magicarchive): controlled regeneration & v0.7.2 vs v0.8.0 comparison', {
  skip: !FRAGMENTOS_REPO || !existsSync(join(FRAGMENTOS_REPO, '.git'))
}, () => {
  const root = makeTmpDir('frag-real');
  const dataDir = makeTmpDir('frag-real-data');
  const tarPath = join(dataDir, 'fragmentos.tar');
  const db = openTestDb(dataDir);
  try {
    mkdirSync(dataDir, { recursive: true });
    const arch = spawnSync('git', ['-C', FRAGMENTOS_REPO, 'archive', '--format=tar', '-o', tarPath, 'migracao-magicarchive'], { encoding: 'utf8' });
    assert.equal(arch.status, 0, arch.stderr);
    const untar = spawnSync('tar', ['-xf', tarPath, '-C', root], { encoding: 'utf8' });
    assert.equal(untar.status, 0, untar.stderr);

    // Inspect v0.7.2 published artifacts before regeneration
    const oldSkill = readFileSync(join(root, '.agents/skills/artifice-jogador-habilidades/SKILL.md'), 'utf8');
    const oldArchMap = JSON.parse(readFileSync(join(root, 'docs/magicarchive/architecture-map.json'), 'utf8'));
    assert.equal(oldArchMap.edges.length, 0, 'Confirm baseline v0.7.2 Fragmentos had 0 edges');
    assert.ok(oldSkill.includes('Contrato completo com evidências independentes.'), 'Confirm baseline v0.7.2 Fragmentos skill had generic boilerplate');

    // Run fresh v0.8.0 foundation on isolated copy (preserving gameplay scripts!)
    const playerBefore = readFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'utf8');
    const plan = planFoundationRegeneration(db, dataDir, 'proj-frag-real', root);
    const status = startOrResumeFoundation(db, dataDir, 'proj-frag-real', root);
    const newEdges = status.session.proposal.architectureMap.edges;
    assert.ok(newEdges.length > 0, `v0.8.0 must extract real edges in Fragmentos (got ${newEdges.length})`);
    assert.ok(status.session.proposal.proposedContracts.length > 0, 'v0.8.0 must extract invariant contract proposals from Fragmentos C#');

    // Controlled regeneration preserves Colmeia/existing skills & upgrades legacy foundation artifacts
    assert.ok(plan.preservedCustomEntities.length > 0 || plan.entityPlan.length > 0);
    assert.equal(readFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'utf8'), playerBefore, 'Gameplay code untouched');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

function reviewFixture(db,projectId,root,plan,paths=plan.conflicts.map(c=>c.relativePath)){const {candidate}=JSON.parse(db.prepare('SELECT body FROM foundation_regeneration_plans WHERE project_id=?').get(projectId).body);plan=reviseRegenerationPlan(db,'unused',projectId,root,{regenerationPlanId:plan.planId,baseProposalHash:plan.proposalHash,summary:'Review synthetic regeneration fixture',evidenceRefs:['fixture:synthetic'],semanticReviews:fixtureReviews(candidate.proposal)});return reviewRegenerationLearning(db,projectId,root,{planId:plan.planId,reviews:plan.conflicts.filter(c=>paths.includes(c.relativePath)&&c.baseHash!==c.nextHash).map(c=>({path:c.relativePath,baseHash:c.baseHash,nextHash:c.nextHash,disposition:'integrated',summary:'Synthetic fixture: inspected prior artifact and candidate',consulted:[{path:c.relativePath,hash:c.baseHash}]}))});}
