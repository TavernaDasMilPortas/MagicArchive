import { spawn } from 'node:child_process';

const receipt=process.env.MA_CI_RECEIPT_PATH;
const reporters=receipt?['--test-reporter=spec','--test-reporter-destination=stdout','--test-reporter=./scripts/test-support/traceability-reporter.mjs','--test-reporter-destination='+receipt]:['--test-reporter=spec'];
const child = spawn(
  process.execPath,
  ['--test', '--test-concurrency=2', ...reporters],
  { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
);

let combined = '';
const append = chunk => {
  const txt = chunk.toString('utf8');
  combined += txt;
  if (combined.length > 512 * 1024) {
    combined = combined.slice(-512 * 1024);
  }
};

child.stdout.on('data', chunk => {
  process.stdout.write(chunk);
  append(chunk);
});
child.stderr.on('data', chunk => {
  process.stderr.write(chunk);
  append(chunk);
});

child.on('close', code => {
  if (code !== 0) {
    const lines = combined.split(/\r?\n/);
    const emitted = [];
    for (let i = 0; i < lines.length && emitted.length < 10; i++) {
      const l = lines[i];
      if (/^\s*(?:✖|not ok\b|AssertionError|Error:|TypeError:|SyntaxError:|RangeError:)/i.test(l)) {
        const snippet = lines.slice(i, i + 4).join(' | ').replace(/\r?\n/g, ' ').trim().slice(0, 400);
        if (snippet && !emitted.includes(snippet)) {
          emitted.push(snippet);
          process.stdout.write(`::error title=Test failure::${snippet}\n`);
        }
      }
    }
    if (!emitted.length) {
      const tail = lines.slice(-12).join(' | ').trim().slice(0, 400);
      process.stdout.write(`::error title=Test suite failed (exit ${code})::${tail || 'Unknown failure'}\n`);
    }
  }
  process.exit(code ?? 1);
});
