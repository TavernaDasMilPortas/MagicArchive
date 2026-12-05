import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore } from '../apps/local-service/store.mjs';
import {
  getFoundationStatus,
  startOrResumeFoundation,
  approveFoundationProposal,
  materializeFoundation,
  confirmFoundationActivation
} from '../packages/project-kit/foundation/ritual.mjs';
import { evaluateReconnaissance } from '../packages/project-kit/foundation/reconnaissance.mjs';

function computeProjectId(projectRoot) {
  const abs = resolve(projectRoot).toLowerCase();
  return 'project-' + createHash('sha256').update(abs).digest('hex').slice(0, 16);
}

export function getBootstrapPromptText(projectRoot) {
  return `Execute o Ritual de Fundação da Biblioteca (workflow / skill magicarchive-bootstrap) no projeto "${resolve(projectRoot)}" consultando discover_project, propose_foundation e get_architecture_map no MCP MagicArchive, sem alterar código de gameplay.`;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const cmd = args[0] ?? 'status';
  const getArg = k => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const projectRoot = resolve(getArg('--project-root') ?? process.cwd());
  const dataDir = getArg('--data') ?? process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive');
  mkdirSync(dataDir, { recursive: true });
  const projectId = getArg('--project-id') ?? computeProjectId(projectRoot);

  if (cmd === 'prompt') {
    console.log(getBootstrapPromptText(projectRoot));
  } else {
    const store = openStore(join(dataDir, 'events.sqlite'));
    try {
      if (cmd === 'discover' || cmd === 'propose' || cmd === 'start') {
        const res = startOrResumeFoundation(store.db, dataDir, projectId, projectRoot, { forceRediscover: args.includes('--force') });
        console.log(JSON.stringify({ projectId, ...res, bootstrapPrompt: getBootstrapPromptText(projectRoot) }, null, 2));
      } else if (cmd === 'approve') {
        const session = approveFoundationProposal(store.db, projectId, { actor: 'local-user' });
        console.log(JSON.stringify({ projectId, stage: session.stage, approval: session.approval }, null, 2));
      } else if (cmd === 'materialize') {
        const session = materializeFoundation(store.db, dataDir, projectId, projectRoot);
        console.log(JSON.stringify({ projectId, stage: session.stage, materialization: session.materialization }, null, 2));
      } else if (cmd === 'activate') {
        const confirmed = (getArg('--confirmed') ?? '').split(',').map(x => x.trim()).filter(Boolean);
        const session = confirmFoundationActivation(store.db, projectId, { confirmedHostIds: confirmed });
        console.log(JSON.stringify({ projectId, stage: session.stage, activation: session.activation }, null, 2));
      } else if (cmd === 'reconnaissance') {
        const st = getFoundationStatus(store.db, projectId);
        const rec = evaluateReconnaissance(projectRoot, st.session);
        console.log(JSON.stringify({ projectId, ...rec }, null, 2));
      } else {
        const st = getFoundationStatus(store.db, projectId);
        console.log(JSON.stringify({ ...st, bootstrapPrompt: getBootstrapPromptText(projectRoot) }, null, 2));
      }
    } finally {
      store.close();
    }
  }
}
