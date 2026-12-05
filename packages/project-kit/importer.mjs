import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { safe } from './knowledge.mjs';
import { id, hash } from '../domain/index.mjs';

const generic = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));
const families = {
  rainha: 'Arquimago',
  mestra: 'Conselho',
  construtora: 'Artífice',
  relatora: 'Arauto',
  escriva: 'Escrivã',
  guardiao: 'Guardião',
  combatente: 'Guardião'
};
const genericRoles = {
  rainha: 'coordinator',
  mestra: 'discipline',
  construtora: 'builder',
  relatora: 'reporter',
  guardiao: 'checker',
  combatente: 'checker'
};

function defaultTitle(a) {
  if (a.title) return a.title;
  if (a.id === 'abelha-rainha') return 'Arquimago';
  if (a.id === 'abelha-relatora') return 'Arauto';
  if (a.id === 'escriva-cronista') return 'Cronista';
  if (a.id === 'escriva-cartografa') return 'Cartógrafa';
  return (families[a.family] ?? a.family ?? 'Mago') + ' · ' + a.id.replace(/^[^-]+-/, '').replaceAll('-', ' ');
}

function normalizeEntry(raw, { origin, scope, roleFallback }) {
  const entryId = id(raw.id);
  const role = raw.role ?? genericRoles[raw.family] ?? roleFallback ?? 'specialist';
  const aliases = Array.isArray(raw.aliases) ? raw.aliases.map(x => id(x, 'alias')) : [];
  if (entryId === 'abelha-rainha' && !aliases.includes('guild.archmage')) aliases.push('guild.archmage');
  if (entryId === 'abelha-relatora' && !aliases.includes('guild.herald')) aliases.push('guild.herald');
  if (entryId === 'escriva-cronista' && !aliases.includes('guild.chronicler')) aliases.push('guild.chronicler');
  if (entryId === 'escriva-cartografa' && !aliases.includes('guild.cartographer')) aliases.push('guild.cartographer');

  const normalized = {
    id: entryId,
    family: String(raw.family ?? role),
    role,
    title: defaultTitle(raw),
    scope: raw.scope ?? scope,
    origin,
    version: raw.version ?? 1,
    description: String(raw.description ?? ''),
    competencies: Array.isArray(raw.competencies) ? raw.competencies.map(String) : [],
    triggers: Array.isArray(raw.triggers) ? raw.triggers.map(String) : [],
    exclusions: Array.isArray(raw.exclusions) ? raw.exclusions.map(String) : [],
    expectedPermissions: Array.isArray(raw.expectedPermissions) ? raw.expectedPermissions.map(String) : ['read-only'],
    paths: Array.isArray(raw.paths) ? raw.paths.map(String) : [],
    dependencies: Array.isArray(raw.dependencies) ? raw.dependencies.map(String) : [],
    tests: Array.isArray(raw.tests) ? raw.tests.map(String) : [],
    owner: String(raw.owner ?? (scope === 'project' ? 'project' : 'magicarchive-core')),
    state: String(raw.state ?? raw.status ?? 'active'),
    aliases,
    dossier: raw.dossier,
    reviewed_commit: raw.reviewed_commit
  };
  return {
    ...normalized,
    hash: raw.hash ?? hash(JSON.stringify(normalized)).slice(0, 16)
  };
}

export function loadCatalog(root) {
  const colmeiaPath = 'docs/colmeia/catalogo.json';
  const foundationPath = 'docs/magicarchive/guild-catalog.json';
  const path = root && existsSync(join(root, colmeiaPath))
    ? colmeiaPath
    : foundationPath;
  const generalNormalized = generic.map(a =>
    normalizeEntry(a, { origin: 'packages/project-kit/catalog.json', scope: 'general', roleFallback: a.role })
  );

  if (!root || !existsSync(join(root, path))) {
    return {
      origin: 'general',
      version: 1,
      agents: generalNormalized,
      spells: [],
      dossiers: [],
      warnings: [],
      conflicts: []
    };
  }

  const doc = JSON.parse(readFileSync(safe(root, path), 'utf8'));
  if (!Array.isArray(doc.agents)) throw new Error('Invalid imported catalog');

  const seen = new Set();
  const coveredRoles = new Set();
  const coveredAliases = new Set();
  const warnings = [];
  const conflicts = [];

  const agents = doc.agents.map(a => {
    const entry = normalizeEntry(a, { origin: path, scope: 'project', roleFallback: 'specialist' });
    if (seen.has(entry.id)) throw new Error('Duplicate imported agent ID');
    seen.add(entry.id);
    if (genericRoles[entry.family]) coveredRoles.add(genericRoles[entry.family]);
    if (entry.id === 'escriva-cronista') coveredRoles.add('walkthrough');
    if (entry.id === 'escriva-cartografa') coveredRoles.add('gdd');
    for (const al of entry.aliases) {
      if (coveredAliases.has(al)) {
        conflicts.push({ type: 'alias_collision', alias: al, agentId: entry.id, message: `Duplicate alias ${al} on ${entry.id}` });
      }
      coveredAliases.add(al);
    }
    return entry;
  });

  const spells = (doc.combatentes ?? []).map(x => {
    const sid = id(typeof x === 'string' ? x : x.id);
    return {
      id: sid,
      title: typeof x === 'string' ? x : (x.title ?? sid),
      type: 'spell',
      scope: 'project',
      origin: path,
      version: 1,
      hash: hash(sid).slice(0, 16)
    };
  });
  if (spells.length) coveredRoles.add('checker');

  const dossiers = agents
    .filter(a => a.dossier)
    .map(a => ({ id: a.id, path: a.dossier, paths: a.paths ?? [], reviewedCommit: a.reviewed_commit }));

  for (const d of dossiers) {
    try {
      safe(root, d.path);
    } catch {
      warnings.push('Missing dossier ' + d.path);
    }
  }

  const fallbackGenerals = [];
  for (const g of generalNormalized) {
    const overriddenByAlias = coveredAliases.has(g.id);
    const overriddenByRole = coveredRoles.has(g.role);
    if (seen.has(g.id) || overriddenByAlias) {
      if (overriddenByAlias && g.id !== 'guild.archmage') {
        conflicts.push({ type: 'precedence_override', generalId: g.id, resolution: 'project_precedence' });
      }
      continue;
    }
    if (overriddenByRole) continue;
    fallbackGenerals.push(g);
  }

  return {
    origin: path,
    version: doc.version ?? 1,
    agents: [...agents, ...fallbackGenerals],
    spells,
    dossiers,
    warnings,
    conflicts
  };
}
