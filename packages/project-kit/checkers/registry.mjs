export const CHECKER_DEFINITIONS = [
  {checkerId:'boundary-contract-static',version:1,description:'Checks declared cross-system JSON fixture shapes and C# field signals; no runtime proof.',category:'boundary',applicability:['docs/magicarchive/boundary-contracts.json'],inputSchema:{type:'object',properties:{}},allowedRoots:['docs/magicarchive'],runner:'node:boundary-contract-static',timeoutMs:15000,sideEffects:'read-only',requiredCapabilities:['node'],outputSchema:'magicarchive.checker.result.v1'},
  {
    checkerId: 'knowledge-integrity',
    version: 1,
    description: 'Validates JSON syntax, catalog dossier paths, decree consistency and internal references.',
    category: 'knowledge',
    applicability: ['.agents/', 'docs/colmeia/', 'docs/magicarchive/', 'docs/gdd/'],
    inputSchema: { type: 'object', properties: { scope: { type: 'array', items: { type: 'string' } } } },
    allowedRoots: ['.agents', '.agent', 'docs'],
    runner: 'node:knowledge-integrity',
    timeoutMs: 10000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node'],
    outputSchema: 'magicarchive.checker.result.v1'
  },
  {
    checkerId: 'unity-duplicate-guid',
    version: 1,
    description: 'Checks Assets/*.meta for duplicate GUIDs and malformed meta files without flagging Unity built-in GUIDs.',
    category: 'assets',
    applicability: ['Assets/'],
    inputSchema: { type: 'object', properties: { scope: { type: 'array', items: { type: 'string' } } } },
    allowedRoots: ['Assets'],
    runner: 'node:unity-duplicate-guid',
    timeoutMs: 15000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node'],
    outputSchema: 'magicarchive.checker.result.v1'
  },
  {
    checkerId: 'unity-contract-json',
    version: 1,
    description: 'Validates ProjectSettings/MagicArchiveRequiredReferences.json (or legacy ColmeiaRequiredReferences.json) contract schema.',
    category: 'references',
    applicability: ['ProjectSettings/', 'Assets/'],
    inputSchema: { type: 'object', properties: {} },
    allowedRoots: ['ProjectSettings'],
    runner: 'node:unity-contract-json',
    timeoutMs: 5000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node'],
    outputSchema: 'magicarchive.checker.result.v1'
  },
  {
    checkerId: 'unity-asmdef-dependencies',
    version: 1,
    description: 'Checks .asmdef files for cyclic or missing local assembly references.',
    category: 'dependencies',
    applicability: ['Assets/'],
    inputSchema: { type: 'object', properties: { scope: { type: 'array', items: { type: 'string' } } } },
    allowedRoots: ['Assets'],
    runner: 'node:unity-asmdef-dependencies',
    timeoutMs: 10000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node'],
    outputSchema: 'magicarchive.checker.result.v1'
  },
  {
    checkerId: 'unity-serialization-signals',
    version: 1,
    description: 'Advisory static signals for C# [SerializeField] changes lacking FormerlySerializedAs.',
    category: 'serialization',
    applicability: ['.cs'],
    inputSchema: { type: 'object', properties: { scope: { type: 'array', items: { type: 'string' } } } },
    allowedRoots: ['Assets'],
    runner: 'node:unity-serialization-signals',
    timeoutMs: 10000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node', 'git'],
    outputSchema: 'magicarchive.checker.result.v1'
  },
  {
    checkerId: 'unity-lifecycle-signals',
    version: 1,
    description: 'Advisory static signals for C# event subscriptions without matching unsubscribe.',
    category: 'lifecycle',
    applicability: ['.cs'],
    inputSchema: { type: 'object', properties: { scope: { type: 'array', items: { type: 'string' } } } },
    allowedRoots: ['Assets'],
    runner: 'node:unity-lifecycle-signals',
    timeoutMs: 10000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node'],
    outputSchema: 'magicarchive.checker.result.v1'
  },
  {
    checkerId: 'regression-incidents',
    version: 1,
    description: 'Verifies closed or fix-verified incidents carry linked test and evidence references.',
    category: 'regression',
    applicability: ['docs/magicarchive/incidents/'],
    inputSchema: { type: 'object', properties: {} },
    allowedRoots: ['docs/magicarchive/incidents'],
    runner: 'node:regression-incidents',
    timeoutMs: 5000,
    sideEffects: 'read-only',
    requiredCapabilities: ['node'],
    outputSchema: 'magicarchive.checker.result.v1'
  }
];

export const CANONICAL_CHECKER_ALIASES = {
  knowledge: 'knowledge-integrity',
  'knowledge-check': 'knowledge-integrity',
  'duplicate-guid': 'unity-duplicate-guid',
  guid: 'unity-duplicate-guid',
  asmdef: 'unity-asmdef-dependencies',
  serialization: 'unity-serialization-signals',
  lifecycle: 'unity-lifecycle-signals',
  'required-references': 'unity-contract-json',
  'boundary-static': 'boundary-contract-static',
  incidents: 'regression-incidents',
  regression: 'regression-incidents'
};

export function resolveCanonicalCheckerId(checkerId) {
  if (typeof checkerId !== 'string') return checkerId;
  const trimmed = checkerId.trim();
  return CANONICAL_CHECKER_ALIASES[trimmed] ?? trimmed;
}

export function registerChecker(def) {
  if (!def?.checkerId || !def?.runner) throw new Error('Invalid checker definition');
  const idx = CHECKER_DEFINITIONS.findIndex(c => c.checkerId === def.checkerId);
  if (idx >= 0) CHECKER_DEFINITIONS[idx] = def;
  else CHECKER_DEFINITIONS.push(def);
}

export function listCheckers() {
  return CHECKER_DEFINITIONS.map(c => ({ ...c }));
}

export function getChecker(checkerId) {
  const canonicalId = resolveCanonicalCheckerId(checkerId);
  const def = CHECKER_DEFINITIONS.find(c => c.checkerId === canonicalId);
  if (!def) throw new Error('Unknown checker: ' + checkerId);
  return def;
}

export function suggestCheckersWithReasons(paths = [], opts = {}) {
  const cleanPaths = (Array.isArray(paths) ? paths : []).filter(p => typeof p === 'string');
  const out = [{ checkerId: 'knowledge-integrity', category: 'knowledge', priority: 1, reason: 'Baseline integrity check' }];

  if (cleanPaths.some(p => p.startsWith('Assets/') || p.startsWith('ProjectSettings/')) || opts.closing) {
    out.push(
      { checkerId: 'unity-duplicate-guid', category: 'assets', priority: 2, reason: 'Assets or ProjectSettings affected' },
      { checkerId: 'unity-contract-json', category: 'references', priority: 2, reason: 'Reference contract applicability' },
      { checkerId: 'unity-asmdef-dependencies', category: 'dependencies', priority: 2, reason: 'Assembly definitions in Assets/' }
    );
  }
  if (cleanPaths.some(p => p.endsWith('.cs'))) {
    out.push(
      { checkerId: 'unity-serialization-signals', category: 'serialization', priority: 3, reason: 'C# scripts modified' },
      { checkerId: 'unity-lifecycle-signals', category: 'lifecycle', priority: 3, reason: 'C# event lifecycle check' }
    );
  }
  if(cleanPaths.some(p=>p==='docs/magicarchive/boundary-contracts.json'))out.push({checkerId:'boundary-contract-static',category:'boundary',priority:2,reason:'Explicit cross-system contract document affected'});
  if (opts.closing || opts.risk === 'high' || cleanPaths.some(p => p.includes('incident'))) {
    out.push({ checkerId: 'regression-incidents', category: 'regression', priority: 2, reason: 'High-risk or mission closing review' });
  }
  return out;
}
