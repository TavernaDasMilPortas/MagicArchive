import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { analyzeCSharpUnityFile } from '../foundation/adapters/csharp-unity.mjs';
import { safe } from '../knowledge.mjs';

export const CONTRACT_CANDIDATE_PATHS = [
  'ProjectSettings/MagicArchiveRequiredReferences.json',
  'ProjectSettings/ColmeiaRequiredReferences.json'
];

export const VALID_INVARIANT_KINDS = new Set([
  'required_reference',
  'collection_non_empty',
  'required_elements',
  'valid_value',
  'conditional_requirement'
]);

export const VALID_BINDING_MODES = new Set([
  'inspector_required',
  'runtime_initialized',
  'optional'
]);

export function resolveContractFilePath(root) {
  for (const rel of CONTRACT_CANDIDATE_PATHS) {
    if (existsSync(join(root, rel))) return rel;
  }
  return null;
}

function inferInvariantKindFromRule(rule) {
  if (rule.kind && VALID_INVARIANT_KINDS.has(rule.kind)) return rule.kind;
  const reason = String(rule.reason ?? '');
  if (/\[\s*\d+\s*\]|cole[çc][ãa]o|n[ãa]o vazia|elementos?/i.test(reason)) {
    return 'collection_non_empty';
  }
  return 'required_reference';
}

export function normalizeContractDocument(doc, sourcePath = 'ProjectSettings/MagicArchiveRequiredReferences.json') {
  const contracts = [];
  const rules = Array.isArray(doc?.rules) ? doc.rules : [];
  const rawContracts = Array.isArray(doc?.contracts) ? doc.contracts : [];

  for (const [idx, r] of rules.entries()) {
    if (!r || typeof r !== 'object') continue;
    const kind = inferInvariantKindFromRule(r);
    const bindingMode = VALID_BINDING_MODES.has(r.bindingMode) ? r.bindingMode : 'inspector_required';
    const minLength = Number.isInteger(r.minLength)
      ? r.minLength
      : kind === 'collection_non_empty' || kind === 'required_elements'
      ? 1
      : null;

    contracts.push({
      id: r.id ?? `rule-${idx}-${r.type ?? 'unknown'}-${r.property ?? 'prop'}`,
      originFormat: 'legacy_rules',
      sourcePath,
      component: r.type,
      assetPath: r.assetPath ?? null,
      guid: r.guid ?? null,
      scene: r.scene ?? null,
      severity: r.severity ?? 'error',
      requiredProperties: bindingMode === 'inspector_required' && r.property ? [r.property] : [],
      optionalProperties: bindingMode === 'optional' && r.property ? [r.property] : [],
      runtimeProperties: bindingMode === 'runtime_initialized' && r.property ? [r.property] : [],
      invariants: [
        {
          kind,
          property: r.property,
          bindingMode,
          minLength,
          allowNullElements: r.allowNullElements === true ? true : false,
          allowedValues: Array.isArray(r.allowedValues) ? r.allowedValues : null,
          minValue: r.minValue ?? null,
          maxValue: r.maxValue ?? null,
          whenProperty: r.whenProperty ?? null,
          whenEquals: r.whenEquals ?? null,
          reason: r.reason ?? ''
        }
      ]
    });
  }

  for (const [idx, c] of rawContracts.entries()) {
    if (!c || typeof c !== 'object') continue;
    const runtimeSet = new Set(Array.isArray(c.runtimeProperties) ? c.runtimeProperties : []);
    const optionalSet = new Set(Array.isArray(c.optionalProperties) ? c.optionalProperties : []);
    const invariants = Array.isArray(c.invariants)
      ? c.invariants.map(inv => ({
          kind: VALID_INVARIANT_KINDS.has(inv.kind) ? inv.kind : 'required_reference',
          property: inv.property,
          bindingMode: VALID_BINDING_MODES.has(inv.bindingMode)
            ? inv.bindingMode
            : runtimeSet.has(inv.property)
            ? 'runtime_initialized'
            : optionalSet.has(inv.property)
            ? 'optional'
            : 'inspector_required',
          minLength: inv.minLength ?? null,
          allowNullElements: inv.allowNullElements === true,
          allowedValues: Array.isArray(inv.allowedValues) ? inv.allowedValues : null,
          minValue: inv.minValue ?? null,
          maxValue: inv.maxValue ?? null,
          whenProperty: inv.whenProperty ?? null,
          whenEquals: inv.whenEquals ?? null,
          reason: inv.reason ?? ''
        }))
      : (Array.isArray(c.requiredProperties) ? c.requiredProperties : []).map(prop => ({
          kind: 'required_reference',
          property: prop,
          bindingMode: runtimeSet.has(prop)
            ? 'runtime_initialized'
            : optionalSet.has(prop)
            ? 'optional'
            : 'inspector_required',
          minLength: null,
          allowNullElements: false,
          allowedValues: null,
          minValue: null,
          maxValue: null,
          whenProperty: null,
          whenEquals: null,
          reason: c.reason ?? ''
        }));

    contracts.push({
      id: c.id ?? `contract-${idx}-${c.component ?? 'unknown'}`,
      originFormat: doc?.schemaVersion >= 2 ? 'canonical_v2' : 'legacy_contracts_v1',
      sourcePath,
      component: c.component,
      assetPath: c.assetPath ?? null,
      guid: c.guid ?? null,
      scene: c.scene ?? null,
      severity: c.severity ?? 'error',
      requiredProperties: Array.isArray(c.requiredProperties) ? c.requiredProperties : [],
      optionalProperties: [...optionalSet],
      runtimeProperties: [...runtimeSet],
      invariants
    });
  }

  return {
    schemaVersion: 2,
    sourcePath,
    legacyVersion: doc?.version ?? doc?.schemaVersion ?? 1,
    contracts
  };
}

export function validateContractDocument(obj, rel) {
  const findings = [];
  if (!obj || typeof obj !== 'object') {
    findings.push({
      code: 'CONTRACT_INVALID',
      severity: 'error',
      path: rel,
      expected: 'JSON object',
      observed: typeof obj,
      suggestion: 'Provide contract object'
    });
    return findings;
  }

  if (Array.isArray(obj.contracts)) {
    for (const [idx, c] of obj.contracts.entries()) {
      const hasInvariant = Array.isArray(c?.invariants) && c.invariants.length > 0;
      const hasTarget = Boolean(c?.assetPath || c?.guid || c?.scene || hasInvariant);
      if (!c || typeof c !== 'object' || !c.component || !hasTarget) {
        findings.push({
          code: 'CONTRACT_ENTRY_INCOMPLETE',
          severity: 'error',
          path: rel,
          location: `contracts[${idx}]`,
          expected: 'component and target (assetPath/guid/scene or invariants)',
          observed: JSON.stringify(c),
          suggestion: 'Specify component and asset target or invariants'
        });
        continue;
      }
      if (Array.isArray(c.invariants)) {
        for (const [invIdx, inv] of c.invariants.entries()) {
          if (!inv || !inv.property || (inv.kind && !VALID_INVARIANT_KINDS.has(inv.kind))) {
            findings.push({
              code: 'CONTRACT_INVARIANT_INVALID',
              severity: 'error',
              path: rel,
              location: `contracts[${idx}].invariants[${invIdx}]`,
              expected: `property and valid kind (${[...VALID_INVARIANT_KINDS].join(', ')})`,
              observed: JSON.stringify(inv),
              suggestion: 'Fix invariant kind or property'
            });
          }
          if (inv?.bindingMode && !VALID_BINDING_MODES.has(inv.bindingMode)) {
            findings.push({
              code: 'CONTRACT_BINDING_MODE_INVALID',
              severity: 'error',
              path: rel,
              location: `contracts[${idx}].invariants[${invIdx}]`,
              expected: [...VALID_BINDING_MODES].join(', '),
              observed: String(inv.bindingMode),
              suggestion: 'Use inspector_required, runtime_initialized or optional'
            });
          }
        }
      }
    }
  }

  if (Array.isArray(obj.rules)) {
    for (const [idx, r] of obj.rules.entries()) {
      if (!r || typeof r !== 'object' || !r.type || !r.property || !r.reason) {
        findings.push({
          code: 'CONTRACT_ENTRY_INCOMPLETE',
          severity: 'error',
          path: rel,
          location: `rules[${idx}]`,
          expected: 'type, property and reason',
          observed: JSON.stringify(r),
          suggestion: 'Specify type, property and reason for each reference rule'
        });
      }
    }
  }

  if (!Array.isArray(obj.contracts) && !Array.isArray(obj.rules)) {
    findings.push({
      code: 'CONTRACT_INVALID',
      severity: 'error',
      path: rel,
      expected: 'contracts or rules array',
      observed: Object.keys(obj).join(', ') || 'empty object',
      suggestion: `Define contracts[] or rules[] in ${rel}`
    });
  }

  return findings;
}

export function loadAndNormalizeContracts(root) {
  const rel = resolveContractFilePath(root);
  if (!rel) return { exists: false, rel: null, normalized: null, validationFindings: [] };
  const raw = JSON.parse(readFileSync(safe(root, rel), 'utf8'));
  const validationFindings = validateContractDocument(raw, rel);
  const normalized = normalizeContractDocument(raw, rel);
  return { exists: true, rel, raw, normalized, validationFindings };
}

function walkCSharpAndPrefabs(root, deadline) {
  const assets = join(root, 'Assets');
  if (!existsSync(assets)) return { csFiles: [], prefabFiles: [], sceneFiles: [], ignoredFiles: [] };
  const csFiles = [];
  const prefabFiles = [];
  const sceneFiles = [];
  const ignoredFiles = [];
  const stack = [assets];
  while (stack.length) {
    if (deadline && Date.now() > deadline) break;
    const dir = stack.pop();
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isSymbolicLink()) {
        ignoredFiles.push(relative(root, join(dir, d.name)).split(sep).join('/'));
        continue;
      }
      const full = join(dir, d.name);
      if (d.isDirectory()) {
        if (['Library', 'Temp', '.git', 'node_modules'].includes(d.name)) continue;
        stack.push(full);
      } else if (d.isFile()) {
        const rel = relative(root, full).split(sep).join('/');
        if (d.name.endsWith('.cs') && statSync(full).size < 512_000) csFiles.push(rel);
        else if (d.name.endsWith('.prefab')) prefabFiles.push(rel);
        else if (d.name.endsWith('.unity')) sceneFiles.push(rel);
      }
    }
  }
  return { csFiles: csFiles.sort(), prefabFiles: prefabFiles.sort(), sceneFiles: sceneFiles.sort(), ignoredFiles };
}

/**
 * Static C# contract analysis: resolves base/derived inheritance, namespace qualification,
 * homonymous class ambiguity, and runtime initialization contradictions without Unity Editor.
 */
export function evaluateStaticCSharpContractSignals(root, normalizedDoc, deadline = null) {
  const { csFiles, prefabFiles, sceneFiles, ignoredFiles } = walkCSharpAndPrefabs(root, deadline);
  const parsedTypes = [];
  const runtimeInitSet = new Set();

  for (const rel of csFiles) {
    const content = readFileSync(join(root, rel), 'utf8');
    const analysis = analyzeCSharpUnityFile(rel, content);
    for (const sym of analysis.symbols ?? []) {
      parsedTypes.push(sym);
    }
    for (const ri of analysis.runtimeInits ?? []) {
      if (ri.kind === 'field_runtime_assignment') {
        const ownerSym = (analysis.symbols ?? [])[0];
        if (ownerSym) {
          runtimeInitSet.add(`${ownerSym.name}.${ri.field}`);
          runtimeInitSet.add(`${ownerSym.qualifiedName}.${ri.field}`);
        }
      }
    }
  }

  // Build inheritance map: typeName -> Set(baseTypeNames)
  const byQualified = new Map();
  const bySimple = new Map();
  for (const t of parsedTypes) {
    byQualified.set(t.qualifiedName, t);
    if (!bySimple.has(t.name)) bySimple.set(t.name, []);
    bySimple.get(t.name).push(t);
  }

  const isAssignableTo = (candidateSym, targetComponentName) => {
    const queue = [candidateSym];
    const visited = new Set();
    while (queue.length) {
      const cur = queue.shift();
      if (!cur || visited.has(cur.qualifiedName)) continue;
      visited.add(cur.qualifiedName);
      if (cur.qualifiedName === targetComponentName || cur.name === targetComponentName) return true;
      for (const base of [...(cur.baseTypes ?? []), ...(cur.interfaces ?? [])]) {
        const nextSym = byQualified.get(base) ?? (bySimple.get(base) ?? [])[0] ?? null;
        if (nextSym) queue.push(nextSym);
        else if (base === targetComponentName) return true;
      }
    }
    return false;
  };

  const findings = [];
  const evaluatedComponents = new Set();
  const evaluatedProperties = new Set();
  const appliedContracts = [];

  for (const c of normalizedDoc?.contracts ?? []) {
    appliedContracts.push(c.id);
    const compName = c.component;
    if (!compName) continue;

    // Resolve component type (supports Namespace.Type, homonymous ambiguity, and derived classes)
    let matchedBaseTypes = [];
    if (compName.includes('.')) {
      const exact = byQualified.get(compName);
      if (exact) matchedBaseTypes = [exact];
    } else {
      matchedBaseTypes = bySimple.get(compName) ?? [];
    }

    if (matchedBaseTypes.length > 1) {
      findings.push({
        code: 'AMBIGUOUS_COMPONENT_TYPE',
        severity: 'error',
        path: normalizedDoc.sourcePath,
        location: c.id,
        expected: `Namespace-qualified component name instead of ambiguous "${compName}"`,
        observed: `Found ${matchedBaseTypes.length} types: ${matchedBaseTypes.map(t => `${t.qualifiedName} (${t.path})`).join(', ')}`,
        suggestion: `Qualify component with namespace (e.g. ${matchedBaseTypes[0].qualifiedName})`
      });
      continue;
    }

    if (matchedBaseTypes.length === 1) {
      const baseSym = matchedBaseTypes[0];
      const assignableTypes = parsedTypes.filter(t => isAssignableTo(t, baseSym.qualifiedName) || isAssignableTo(t, baseSym.name));
      for (const at of assignableTypes) evaluatedComponents.add(at.qualifiedName);

      for (const inv of c.invariants ?? []) {
        evaluatedProperties.add(`${compName}.${inv.property}`);
        const propExistsOnHierarchy = assignableTypes.some(t =>
          (t.serializedFields ?? []).some(f => f.name === inv.property)
        );
        if (csFiles.length > 0 && !propExistsOnHierarchy && inv.bindingMode !== 'runtime_initialized') {
          findings.push({
            code: 'CONTRACT_PROPERTY_NOT_SERIALIZED_OR_MISSING',
            severity: 'warning',
            path: baseSym.path,
            location: `${compName}.${inv.property}`,
            expected: `Serialized field "${inv.property}" on ${compName} or derived class`,
            observed: 'Field not found among serialized fields in C# hierarchy',
            suggestion: 'Verify field name, [SerializeField] attribute, or mark as runtime_initialized'
          });
        }
        if (
          inv.bindingMode === 'inspector_required' &&
          (runtimeInitSet.has(`${baseSym.name}.${inv.property}`) || runtimeInitSet.has(`${baseSym.qualifiedName}.${inv.property}`))
        ) {
          findings.push({
            code: 'RUNTIME_INITIALIZED_FIELD_MARKED_REQUIRED',
            severity: 'warning',
            path: baseSym.path,
            location: `${compName}.${inv.property}`,
            expected: 'bindingMode: runtime_initialized for field assigned in Awake/Start',
            observed: 'Marked as inspector_required despite runtime assignment in C#',
            suggestion: 'Mark field in runtimeProperties or bindingMode="runtime_initialized"'
          });
        }
      }
    }
  }

  return {
    findings,
    coverage: {
      analysisMode: 'static_csharp_and_schema',
      examinedAssets: csFiles,
      examinedPrefabs: [],
      openScenesExamined: [],
      closedScenesExamined: [],
      discoveredPrefabsCount: prefabFiles.length,
      discoveredScenesCount: sceneFiles.length,
      evaluatedComponents: [...evaluatedComponents],
      evaluatedProperties: [...evaluatedProperties],
      appliedContracts,
      ignoredFiles,
      unexecutedChecks: [
        'Unity Editor SerializedObject prefab/scene inspection (requires authorized Unity batchmode or open Editor)',
        'C# compilation, EditMode tests, PlayMode tests and playtest'
      ],
      isCompleteProjectValidation: false
    }
  };
}
