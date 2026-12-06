import {approveReviewedFixture as approveFoundationProposal} from './helpers/review-foundation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  materializeFoundation,
  startOrResumeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';
import { runChecker } from '../packages/project-kit/checkers/runner.mjs';
import { loadAndNormalizeContracts } from '../packages/project-kit/checkers/contract-schema.mjs';

function makeTmpDir(label) {
  return mkdtempSync(join(tmpdir(), `ma-s0-${label}-`));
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

test('S0 Regression: Fragmentos-like Unity scripts without namespaces produce rich SKILL.md, typed graph edges, prioritized samples and normalized rules[] contracts', async () => {
  const root = makeTmpDir('frag-s0');
  const dataDir = makeTmpDir('frag-s0-data');

  writeFiles(root, {
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 2022.3.41f1\n',
    'ProjectSettings/MagicArchiveRequiredReferences.json': JSON.stringify({
      rules: [
        { type: 'PlayerCore', property: 'fragmentos', reason: 'Awake acessa fragmentos[0].' },
        { type: 'Hitbox', property: 'owner', reason: 'Atacar acessa owner.transform.' }
      ]
    }),
    'Assets/Scripts/Momo/Andar.cs': 'using UnityEngine;\npublic class Andar : MonoBehaviour { public void Deslocar() {} }\n',
    'Assets/Scripts/Momo/Fragmento.cs': 'using UnityEngine;\npublic class Fragmento : MonoBehaviour { public void IniciarFragmento() {} }\n',
    'Assets/Scripts/Momo/PlayerCore.cs': `using UnityEngine;
public class PlayerCore : MonoBehaviour {
  public ManaControl mana;
  public GerenciarVida vida;
  public Fragmento[] fragmentos;
  public Fragmento fragmentoAtual;
  void Awake() {
    fragmentoAtual = fragmentos[0];
  }
}`,
    'Assets/Scripts/Momo/PLayer.cs': `using UnityEngine;
public class PLayer : PlayerCore {
  [SerializeField] Andar andar;
  void Start() {
    vida.vidaAtual = 10;
    andar.Deslocar();
  }
}`,
    'Assets/Scripts/Controles/ManaControl.cs': 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { public int manaAtual; }\n',
    'Assets/Scripts/Controles/GerenciarVida.cs': 'using UnityEngine;\npublic class GerenciarVida : MonoBehaviour { public int vidaAtual; }\n',
    'Assets/Scripts/Controles/Hitbox.cs': `using UnityEngine;
public class Hitbox : MonoBehaviour {
  public GameObject owner;
  void Atacar() { var p = owner.transform.position; }
}`
  });

  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-s0', root);

    // 1. Architecture map edges MUST NOT be empty even without C# namespaces or `using`
    const edges = session.proposal.architectureMap.edges;
    assert.ok(edges.length > 0, 'Must resolve symbol-based cross-system dependencies without namespaces');
    assert.ok(
      edges.some(e => e.from === 'momo' && e.to === 'controles' && e.confidence === 'observed_structural'),
      'PlayerCore -> ManaControl/GerenciarVida must create observed_structural edge momo -> controles'
    );

    // 2. Prioritized sampleFiles must include PlayerCore.cs and PLayer.cs (not purely alphabetical Andar/Fragmento)
    const momoSys = session.discovery.systems.find(s => s.id === 'momo');
    assert.ok(momoSys.sampleFiles.includes('Assets/Scripts/Momo/PlayerCore.cs'));
    assert.ok(momoSys.sampleFiles.includes('Assets/Scripts/Momo/PLayer.cs'));

    // 3. Invariants differentiate fragmentos[0] (inspector_required collection) vs fragmentoAtual (runtime_initialized)
    const fragInv = momoSys.invariants.find(c => c.component === 'PlayerCore' && c.property === 'fragmentos');
    assert.ok(fragInv);
    assert.equal(fragInv.kind, 'collection_non_empty');
    assert.equal(fragInv.bindingMode, 'inspector_required');
    const atualInv = momoSys.invariants.find(c => c.component === 'PlayerCore' && c.property === 'fragmentoAtual');
    assert.ok(atualInv);
    assert.equal(atualInv.bindingMode, 'runtime_initialized');

    // 4. Materialize and verify SKILL.md retains full contract & zero boilerplate
    approveFoundationProposal(db, 'proj-s0');
    materializeFoundation(db, dataDir, 'proj-s0', root);

    const skillPath = join(root, '.agents/skills/artifice-momo/SKILL.md');
    assert.equal(existsSync(skillPath), true);
    const skillText = readFileSync(skillPath, 'utf8');
    assert.match(skillText, /## Quando utilizar/);
    assert.match(skillText, /## Quando não utilizar/);
    assert.match(skillText, /## Pré-condições/);
    assert.match(skillText, /## Procedimento acionável/);
    assert.match(skillText, /## Situações concretas/);
    assert.match(skillText, /## Contratos que devem ser preservados/);
    assert.match(skillText, /## Verificações necessárias/);
    assert.match(skillText, /## Limitações e condições de escalonamento/);
    assert.equal(skillText.includes('Contrato completo com evidências independentes.'), false);
    assert.equal(skillText.includes('Referência ausente ou alteração fora do escopo.'), false);
    assert.ok(skillText.includes('PlayerCore.fragmentos'), 'Skill must preserve discovered contracts');

    // 5. Dossier includes rich architectural sections without duplicating whole skill
    const dossierText = readFileSync(join(root, 'docs/magicarchive/dossiers/momo.md'), 'utf8');
    assert.match(dossierText, /## Responsabilidades/);
    assert.match(dossierText, /## Símbolos Principais/);
    assert.match(dossierText, /## Fluxos e Ciclo de Vida/);
    assert.match(dossierText, /## Contratos e Invariantes Observáveis/);
    assert.match(dossierText, /PLayer.*: PlayerCore/);

    // 6. Legacy rules[] contract file normalizes and runs static C# inheritance check cleanly
    const loaded = loadAndNormalizeContracts(root);
    assert.equal(loaded.normalized.contracts[0].invariants[0].kind, 'collection_non_empty');
    const chk = await runChecker(root, 'unity-contract-json');
    assert.equal(chk.status, 'passed');
    assert.ok(chk.coverage.evaluatedComponents.includes('PLayer'), 'Derived PLayer : PlayerCore must be evaluated via IsAssignableFrom semantics');
    assert.equal(chk.coverage.isCompleteProjectValidation, false);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
