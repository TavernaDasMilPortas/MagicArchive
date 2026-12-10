import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatV6State,
  formatActionError,
  buildActionButtonState,
  V6_STATE_LABELS,
  V6_PROFILE_LABELS
} from '../apps/dashboard/src/v6Labels.ts';

test('M6.3 / UI01-UI14 / R-V6-10: formats V6 telemetry states & error remediations in PT-BR and prevents placebo buttons', () => {
  // 1. Key operational states have clear PT-BR translations (zero raw English internal codes leaking)
  assert.equal(formatV6State('observed_not_acceptance'), 'Observado (sem aceite final)');
  assert.equal(formatV6State('unity_editor_unavailable'), 'Editor Unity offline / CLI indisponível');
  assert.equal(formatV6State('awaiting_cooperative_handoff'), 'Aguardando handoff cooperativo no chat');
  assert.ok(Object.keys(V6_STATE_LABELS).length >= 10);
  assert.ok(V6_PROFILE_LABELS.conservador.includes('Autonomia'));

  // 2. Action Center error formatter maps error codes to actionable PT-BR remediation
  const cas = formatActionError('HTTP 409 REVISION_CONFLICT: plan changed');
  assert.equal(cas.rawCode, 'REVISION_CONFLICT');
  assert.match(cas.title, /revisão/i);
  assert.match(cas.remediation, /Atualize/i);

  const ind = formatActionError('INDEPENDENT_REVIEWER_REQUIRED');
  assert.equal(ind.rawCode, 'INDEPENDENT_REVIEWER_REQUIRED');
  assert.match(ind.remediation, /guardião independente/i);

  const antiSim = formatActionError('ANTI_SIMULATION_BLOCKED');
  assert.equal(antiSim.rawCode, 'ANTI_SIMULATION_BLOCKED');
  assert.match(antiSim.title, /simulada bloqueada/i);

  // 3. Anti-placebo button builder never enables unverified or unpermitted capabilities
  const placeboPrevented = buildActionButtonState({
    label: 'Executar Swarm no Host',
    capabilityVerified: false
  });
  assert.equal(placeboPrevented.disabled, true);
  assert.match(placeboPrevented.reasonHint, /sem botão placebo/i);

  const permRevoked = buildActionButtonState({
    label: 'Materializar Especialista',
    capabilityVerified: true,
    permissionGranted: false
  });
  assert.equal(permRevoked.disabled, true);
  assert.match(permRevoked.reasonHint, /Permissão/i);

  const ready = buildActionButtonState({
    label: 'Inspecionar estaticamente',
    capabilityVerified: true,
    permissionGranted: true
  });
  assert.equal(ready.disabled, false);
  assert.equal(ready.reasonHint, null);
});
