import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../apps/local-service/store.mjs';
import {
  applyIncrementalEvolution, previewIncrementalEvolution, rollbackIncrementalEvolution,
  proposeIncrementalEvolution,
  validateEntityCompositionQuality
} from '../packages/project-kit/foundation/incremental-evolution.mjs';

test('M1.2: rejects generic catch-all roots, separates authored vs third-party paths, and disambiguates homonyms', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m12-comp-'));
  const data = join(dir, 'data');
  const root = join(dir, 'unity-proj');
  mkdirSync(data, { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive', 'dossiers'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Combat', 'Inventory'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'UI', 'Inventory', 'Runtime'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'UI', 'Inventory', 'Editor'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'UI', 'Inventory', 'Plugins', 'VendorGrid'), { recursive: true });

  writeFileSync(join(root, 'docs', 'magicarchive', 'dossiers', 'inventory.md'), '# Combat Inventory\n');
  writeFileSync(join(root, 'Assets', 'Combat', 'Inventory', 'Bag.cs'), 'public class Bag {}\n');
  writeFileSync(join(root, 'Assets', 'UI', 'Inventory', 'Runtime', 'InventoryView.cs'), 'public class InventoryView {}\n');
  writeFileSync(join(root, 'Assets', 'UI', 'Inventory', 'Runtime', 'UI.Inventory.Runtime.asmdef'), '{"name":"UI.Inventory.Runtime"}');
  writeFileSync(join(root, 'Assets', 'UI', 'Inventory', 'Editor', 'InventoryWindow.cs'), 'public class InventoryWindow {}\n');
  writeFileSync(join(root, 'Assets', 'UI', 'Inventory', 'Editor', 'UI.Inventory.Editor.asmdef'), '{"name":"UI.Inventory.Editor","references":["UI.Inventory.Runtime"]}');
  writeFileSync(join(root, 'Assets', 'UI', 'Inventory', 'Plugins', 'VendorGrid', 'ThirdParty.cs'), 'public class ThirdParty {}\n');

  const untouchedSkill = '# Combat Inventory\nPreserved user notes.\n';
  mkdirSync(join(root, '.agents', 'skills', 'artifice-inventory'), { recursive: true });
  writeFileSync(join(root, '.agents', 'skills', 'artifice-inventory', 'SKILL.md'), untouchedSkill);
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
    version: 1,
    agents: [{
      id: 'artifice-inventory',
      title: 'Combat Inventory',
      role: 'builder',
      paths: ['Assets/Combat/Inventory'],
      dossier: 'docs/magicarchive/dossiers/inventory.md',
      lifecycleState: 'active'
    }]
  }));

  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m12unity000001';
  try {
    // 1. Generic root "Assets" or "." rejected
    assert.throws(
      () => proposeIncrementalEvolution(store.db, pid, root, { targetPaths: ['Assets'] }),
      err => err.code === 'INVALID_INPUT'
    );
    assert.throws(
      () => proposeIncrementalEvolution(store.db, pid, root, { targetPaths: ['.'] }),
      err => err.code === 'INVALID_INPUT'
    );

    // 2. Homonym Assets/UI/Inventory disambiguates to artifice-ui-inventory without colliding with artifice-inventory
    //    and excludes Plugins/VendorGrid from authored files & ownershipScope.include
    const prop = proposeIncrementalEvolution(store.db, pid, root, {
      targetPaths: ['Assets/UI/Inventory'],
      reason: 'New UI Inventory subsystem with Runtime+Editor split'
    });
    assert.equal(prop.recommendedStrategy, 'create_dedicated_specialist');
    const ded = prop.alternatives.find(a => a.strategy === 'create_dedicated_specialist');
    assert.equal(ded.proposedSpecialistId, 'artifice-ui-inventory');
    assert.equal(ded.dossierPath, 'docs/magicarchive/dossiers/ui-inventory.md');
    assert.equal(prop.investigation.authoredFilesCount, 4);
    assert.equal(prop.investigation.thirdPartyFilesCount, 1);
    assert.ok(ded.ownershipScope.exclude.some(p => p.includes('Plugins')));
    assert.equal(prop.investigation.qualityGate.passed, true);

    // 3. Apply preserves unaffected artifice-inventory SKILL.md and creates ui-inventory dossier
    applyIncrementalEvolution(store.db, data, pid, root, {
      evolutionId: prop.evolutionId,
      expectedHash: prop.proposalHash,
      selectedStrategy: 'create_dedicated_specialist',
      actor: 'local-user'
    });
    assert.equal(readFileSync(join(root, '.agents', 'skills', 'artifice-inventory', 'SKILL.md'), 'utf8'), untouchedSkill);
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'dossiers', 'ui-inventory.md')), true);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('M1.2: heals missing dossier reference on expand and supports JS/TS and generic projects', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m12-js-'));
  const data = join(dir, 'data');
  const root = join(dir, 'js-proj');
  mkdirSync(data, { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
  mkdirSync(join(root, 'packages', 'billing'), { recursive: true });
  writeFileSync(join(root, 'packages', 'billing', 'invoice.ts'), 'export const sum = (a: number, b: number) => a + b;\n');
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
    version: 1,
    agents: [{
      id: 'artifice-payments',
      title: 'Payments',
      role: 'builder',
      paths: ['packages/payments'],
      dossier: 'docs/magicarchive/dossiers/payments.md', // intentionally missing on disk!
      lifecycleState: 'active'
    }]
  }));

  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m12js000000002';
  try {
    const prop = proposeIncrementalEvolution(store.db, pid, root, {
      targetPaths: ['packages/billing'],
      reason: 'Small billing helper linked to payments'
    });
    assert.equal(prop.recommendedStrategy, 'expand_existing_specialist');
    applyIncrementalEvolution(store.db, data, pid, root, {
      evolutionId: prop.evolutionId,
      expectedHash: prop.proposalHash,
      selectedStrategy: 'expand_existing_specialist',
      actor: 'local-user'
    });
    // Missing dossier stub created rather than leaving broken reference
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'dossiers', 'payments.md')), true);

    // Quality gate catches empty dossier and missing sections
    const badGate = validateEntityCompositionQuality({
      targetPaths: ['Assets'],
      authoredFiles: [],
      thirdPartyFiles: [],
      specialistMarkdown: '# Incomplete',
      dossierMarkdown: '',
      dossierPath: ''
    });
    assert.equal(badGate.passed, false);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('N5.8: stale evidence rejects before writing and rollback preserves unrelated bytes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-n58-')),root=join(dir,'project'),data=join(dir,'data');
 mkdirSync(join(root,'src','billing'),{recursive:true});mkdirSync(join(root,'docs','magicarchive'),{recursive:true});mkdirSync(data,{recursive:true});
 const source=join(root,'src','billing','invoice.ts'),catalog=join(root,'docs','magicarchive','guild-catalog.json');
 writeFileSync(source,'export const invoice = 1;\n');const before='{"schemaVersion":1,"agents":[]}';writeFileSync(catalog,before);
 const store=openStore(join(data,'events.sqlite')),pid='project-n58-rollback';
 try{
  const p=proposeIncrementalEvolution(store.db,pid,root,{targetPaths:['src/billing'],reason:'Bound source'});const opts={evolutionId:p.evolutionId,expectedHash:p.proposalHash,actor:'local-user'};
  const preview=previewIncrementalEvolution(store.db,pid,root,opts);
  writeFileSync(source,'export const invoice = 2;\n');assert.throws(()=>applyIncrementalEvolution(store.db,data,pid,root,{...opts,expectedPreviewHash:preview.previewHash}),{code:'REVISION_CONFLICT'});assert.equal(readFileSync(catalog,'utf8'),before);
  writeFileSync(source,'export const invoice = 1;\n');const applied=applyIncrementalEvolution(store.db,data,pid,root,{...opts,expectedPreviewHash:preview.previewHash});
  assert.equal(applied.state,'applied');assert.equal(applied.baselineFoundationPreserved,true);
  const appliedCatalog=readFileSync(catalog,'utf8');writeFileSync(catalog,appliedCatalog+' ');
  assert.throws(()=>rollbackIncrementalEvolution(store.db,pid,root,{evolutionId:p.evolutionId,expectedHash:applied.proposalHash,reason:'Undo',actor:'local-user'}),{code:'ROLLBACK_CONFLICT'});
  assert.equal(readFileSync(catalog,'utf8'),appliedCatalog+' ');writeFileSync(catalog,appliedCatalog);
  const rolled=rollbackIncrementalEvolution(store.db,pid,root,{evolutionId:p.evolutionId,expectedHash:applied.proposalHash,reason:'Undo',actor:'local-user'});
  assert.equal(rolled.state,'rolled_back');assert.equal(readFileSync(catalog,'utf8'),before);assert.equal(readFileSync(source,'utf8'),'export const invoice = 1;\n');
 }finally{store.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50});}
});
