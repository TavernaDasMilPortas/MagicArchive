import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probeCommand, probeCapabilities, evaluateHostCompatibility } from '../packages/diagnostics/capabilities.mjs';

test('M0.5: probeCapabilities detects absent host and marks hostCompatibility=host_absent without throwing', () => {
  const runner = (cmd) => {
    if (cmd === 'agy') return { error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) };
    return { status: 0, stdout: '1.0.0\n', stderr: '' };
  };
  const report = probeCapabilities({ runner });
  assert.equal(report.executables.agy.localStatus, 'absent');
  assert.equal(report.hostCompatibility.status, 'host_absent');
  assert.equal(report.hostCompatibility.compatible, false);
  assert.equal(report.hostCompatibility.runtimeExecutionVerified, false);
});

test('M0.5: incompatible agy version (< 1.0.0) and core/companion version mismatch are explicitly flagged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m05-cap-'));
  try {
    mkdirSync(join(dir, 'plugins', 'antigravity'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'magicarchive', version: '0.9.1' }));
    writeFileSync(join(dir, 'plugins', 'antigravity', 'plugin.json'), JSON.stringify({ name: 'magicarchive', version: '0.9.0' }));

    const oldAgyRunner = (cmd, args) => {
      if (cmd === 'agy' && args[0] === '--version') return { status: 0, stdout: '0.4.2\n', stderr: '' };
      if (cmd === 'agy' && args[0] === '--help') return { status: 0, stdout: 'Usage: agy plugin mcp', stderr: '' };
      return { error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) };
    };
    const oldReport = probeCapabilities({ installRoot: dir, runner: oldAgyRunner });
    assert.equal(oldReport.hostCompatibility.status, 'incompatible_version');
    assert.equal(oldReport.hostCompatibility.compatible, false);
    assert.equal(oldReport.executables.agy.operationsStatus, 'not_tested');

    const modernAgyRunner = (cmd, args) => {
      if (cmd === 'agy' && args[0] === '--version') return { status: 0, stdout: '1.5.27\n', stderr: '' };
      if (cmd === 'agy' && args[0] === '--help') return { status: 0, stdout: 'Usage: agy plugin mcp agent models usage --agent --model --effort --mode --output-format', stderr: '' };
      return { error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) };
    };
    const mismatchReport = probeCapabilities({ installRoot: dir, runner: modernAgyRunner });
    assert.equal(mismatchReport.hostCompatibility.status, 'version_mismatch');
    assert.equal(mismatchReport.hostCompatibility.compatible, false);

    // Align companion version -> compatible_cli_help_only (still never claims runtime execution verified)
    writeFileSync(join(dir, 'plugins', 'antigravity', 'plugin.json'), JSON.stringify({ name: 'magicarchive', version: '0.9.1' }));
    const alignedReport = probeCapabilities({ installRoot: dir, runner: modernAgyRunner });
    assert.equal(alignedReport.hostCompatibility.status, 'compatible_cli_help_only');
    assert.equal(alignedReport.hostCompatibility.compatible, true);
    assert.equal(alignedReport.hostCompatibility.runtimeExecutionVerified, false);
    assert.ok(alignedReport.executables.agy.advertised.includes('agent'));
    assert.ok(alignedReport.executables.agy.advertised.includes('models'));
    assert.ok(alignedReport.executables.agy.advertised.includes('usage'));
    assert.equal(alignedReport.installation.hostDiscovery, 'not_tested');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('M0.5: evaluateHostCompatibility flags incompatible Node version', () => {
  const res = evaluateHostCompatibility({
    node: { version: '20.10.0', compatible: false },
    executables: { agy: { localStatus: 'verified', version: '1.5.27' } },
    installation: { coreVersion: '0.9.1', companionVersion: '0.9.1' }
  });
  assert.equal(res.status, 'node_incompatible');
  assert.equal(res.compatible, false);
});
