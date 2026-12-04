import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { openMetrics } from '../packages/project-kit/metrics/index.mjs';
import { openDelegations } from '../packages/project-kit/delegation/index.mjs';
import { searchIncidents } from '../packages/project-kit/knowledge.mjs';

const args = process.argv.slice(2);
const idx = args.indexOf('--project');
const projectId = idx >= 0 ? args[idx + 1] : null;
const data = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive');

if (!projectId) {
  console.error('Usage: node scripts/benchmark-report.mjs --project <projectId>');
  process.exit(1);
}

const confPath = join(data, 'projects', projectId + '.json');
const conf = existsSync(confPath) ? JSON.parse(readFileSync(confPath, 'utf8')) : null;
const store = openStore(join(data, 'events.sqlite'));
const metrics = openMetrics(store.db);
const delegations = openDelegations(store.db);

try {
  const events = [];
  let cursor = 0;
  for (;;) {
    const batch = store.list(projectId, cursor, 1000);
    if (!batch.length) break;
    events.push(...batch);
    cursor = batch.at(-1).cursor;
  }
  const incidents = conf ? searchIncidents(conf.root, '').items : [];
  const report = metrics.computeMetrics(projectId, {
    events,
    delegations: delegations.listDelegations(projectId),
    incidents,
    optIn: true
  });
  console.log(JSON.stringify({
    environment: {
      platform: process.platform,
      node: process.versions.node,
      projectRegistered: !!conf
    },
    metrics: report,
    limitations: [
      'Sample reflects local recorded runs only; no causal claim across external environments.',
      'Token counts remain unavailable unless supplied by host.'
    ]
  }, null, 2));
} finally {
  store.close();
}
