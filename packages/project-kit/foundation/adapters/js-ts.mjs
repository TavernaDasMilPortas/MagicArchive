import { dirname, posix } from 'node:path';

/**
 * Structural JavaScript / TypeScript / React / Node adapter.
 * Extracts imports, exports, classes (extends/implements), functions, interfaces,
 * React components/hooks, HTTP route handlers, config dependencies, and tests.
 */

function lineNumberAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function resolveRelativeImport(fromRelPath, specifier) {
  if (!specifier || !specifier.startsWith('.')) return null;
  const baseDir = dirname(fromRelPath.replaceAll('\\', '/'));
  const joined = posix.normalize(baseDir === '.' ? specifier : `${baseDir}/${specifier}`);
  return joined;
}

export function analyzeJsTsFile(relPath, content, systemId = null) {
  const symbols = [];
  const references = [];
  const runtimeInits = [];
  const invariants = [];
  const tests = [];
  const imports = [];

  // 1. ES imports / re-exports
  for (const m of content.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
    const spec = m[1];
    const line = lineNumberAt(content, m.index);
    const resolved = resolveRelativeImport(relPath, spec);
    imports.push({ specifier: spec, resolvedPath: resolved, line });
    references.push({
      target: resolved ?? spec,
      specifier: spec,
      isRelative: Boolean(resolved),
      kind: 'static_code_dependency',
      line,
      method: 'js_ts_structural_parser'
    });
  }

  // 2. CJS require()
  for (const m of content.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1];
    const line = lineNumberAt(content, m.index);
    const resolved = resolveRelativeImport(relPath, spec);
    imports.push({ specifier: spec, resolvedPath: resolved, line });
    references.push({
      target: resolved ?? spec,
      specifier: spec,
      isRelative: Boolean(resolved),
      kind: 'static_code_dependency',
      line,
      method: 'js_ts_structural_parser'
    });
  }

  // 3. Classes
  for (const m of content.matchAll(/(?:^|\n)\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+extends\s+([A-Za-z_$][A-Za-z0-9_$.]*))?(?:\s+implements\s+([^{\n]+))?\s*\{/g)) {
    const name = m[1];
    const base = m[2]?.trim() ?? null;
    const ifaces = m[3] ? m[3].split(',').map(x => x.trim().split('<')[0]).filter(Boolean) : [];
    const line = lineNumberAt(content, m.index + (m[0].startsWith('\n') ? 1 : 0));
    symbols.push({
      name,
      qualifiedName: name,
      kind: 'class',
      path: relPath,
      systemId,
      range: { startLine: line, endLine: line },
      baseTypes: base ? [base] : [],
      interfaces: ifaces,
      serializedFields: [],
      lifecycleHooks: [],
      methods: []
    });
    if (base) {
      references.push({ target: base, kind: 'inheritance', symbolFrom: name, line, method: 'js_ts_structural_parser' });
    }
    for (const iface of ifaces) {
      references.push({ target: iface, kind: 'interface_consumption', symbolFrom: name, line, method: 'js_ts_structural_parser' });
    }
  }

  // 4. TS interfaces & types
  for (const m of content.matchAll(/(?:^|\n)\s*(?:export\s+)?(interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
    const kind = m[1];
    const name = m[2];
    const line = lineNumberAt(content, m.index + (m[0].startsWith('\n') ? 1 : 0));
    symbols.push({
      name,
      qualifiedName: name,
      kind,
      path: relPath,
      systemId,
      range: { startLine: line, endLine: line },
      baseTypes: [],
      interfaces: [],
      serializedFields: [],
      lifecycleHooks: [],
      methods: []
    });
  }

  // 5. Functions & exported React components / hooks
  for (const m of content.matchAll(/(?:^|\n)\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
    const name = m[1];
    const line = lineNumberAt(content, m.index + (m[0].startsWith('\n') ? 1 : 0));
    symbols.push({
      name,
      qualifiedName: name,
      kind: /^[A-Z]/.test(name) && relPath.endsWith('x') ? 'component' : 'function',
      path: relPath,
      systemId,
      range: { startLine: line, endLine: line },
      baseTypes: [],
      interfaces: [],
      serializedFields: [],
      lifecycleHooks: [],
      methods: []
    });
  }
  for (const m of content.matchAll(/(?:^|\n)\s*export\s+const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/g)) {
    const name = m[1];
    const line = lineNumberAt(content, m.index + (m[0].startsWith('\n') ? 1 : 0));
    symbols.push({
      name,
      qualifiedName: name,
      kind: /^[A-Z]/.test(name) ? 'component' : 'function',
      path: relPath,
      systemId,
      range: { startLine: line, endLine: line },
      baseTypes: [],
      interfaces: [],
      serializedFields: [],
      lifecycleHooks: [],
      methods: []
    });
  }

  // 6. Env/config dependencies
  for (const m of content.matchAll(/\bprocess\.env\.([A-Z0-9_]+)/g)) {
    runtimeInits.push({
      kind: 'env_config_dependency',
      key: m[1],
      line: lineNumberAt(content, m.index)
    });
  }

  // 7. Tests
  for (const m of content.matchAll(/(?:^|\n)\s*(?:test|it|describe)\s*\(\s*['"`]([^'"`]+)['"`]/g)) {
    tests.push({
      name: m[1],
      line: lineNumberAt(content, m.index + (m[0].startsWith('\n') ? 1 : 0)),
      framework: 'node-or-vitest'
    });
  }

  return {
    language: /\.tsx?$/i.test(relPath) ? 'typescript' : 'javascript',
    discoveryMethod: 'js_ts_structural_parser',
    imports,
    symbols,
    references,
    invariants,
    runtimeInits,
    tests
  };
}
