/**
 * Generic language/document/config evidence adapter.
 * Provides baseline structural extraction for markdown docs, config manifests,
 * and non-C#/JS/TS source languages without introducing external dependencies.
 */

export function analyzeGenericDocFile(relPath, content, systems = []) {
  const lines = content.split(/\r?\n/);
  const headings = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,4})\s+(.+)$/);
    if (m) {
      headings.push({ level: m[1].length, text: m[2].trim(), line: i + 1 });
    }
  }

  const lowerContent = content.toLowerCase();
  const mentionedSystems = [];
  for (const sys of systems) {
    const name = String(sys.name ?? '').trim();
    const id = String(sys.id ?? '').trim();
    if (!name && !id) continue;
    const patterns = [id, name].filter(x => x && x.length >= 3);
    for (const pat of patterns) {
      const escaped = pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lowerContent)) {
        mentionedSystems.push(sys.id);
        break;
      }
    }
  }

  const referencedPaths = [];
  const pathMatches = content.matchAll(/(?:Assets|packages|apps|src|docs)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+/g);
  for (const m of pathMatches) {
    referencedPaths.push(m[0]);
  }

  return {
    language: 'markdown',
    discoveryMethod: 'generic_doc_parser',
    headings: headings.slice(0, 20),
    mentionedSystems: [...new Set(mentionedSystems)],
    referencedPaths: [...new Set(referencedPaths)].slice(0, 20),
    symbols: [],
    references: [],
    invariants: [],
    runtimeInits: [],
    tests: []
  };
}

export function analyzeGenericCodeFile(relPath, content, systemId = null) {
  const lines = content.split(/\r?\n/);
  const symbols = [];
  const tests = [];
  const references = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    const classMatch = line.match(/^\s*(?:export\s+|pub\s+)?(?:class|struct|interface|enum|trait)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (classMatch) {
      symbols.push({
        name: classMatch[1],
        qualifiedName: classMatch[1],
        kind: 'type',
        path: relPath,
        systemId,
        range: { startLine: lineNo, endLine: lineNo },
        baseTypes: [],
        interfaces: [],
        serializedFields: [],
        lifecycleHooks: [],
        methods: []
      });
    }
    const fnMatch = line.match(/^\s*(?:def|fn|func)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
    if (fnMatch) {
      symbols.push({
        name: fnMatch[1],
        qualifiedName: fnMatch[1],
        kind: 'function',
        path: relPath,
        systemId,
        range: { startLine: lineNo, endLine: lineNo },
        baseTypes: [],
        interfaces: [],
        serializedFields: [],
        lifecycleHooks: [],
        methods: []
      });
      if (/^test_/i.test(fnMatch[1])) {
        tests.push({ name: fnMatch[1], line: lineNo, framework: 'generic' });
      }
    }
    const importMatch = line.match(/^\s*(?:import|from|use)\s+([A-Za-z0-9_.:/]+)/);
    if (importMatch) {
      references.push({
        target: importMatch[1],
        kind: 'inferred_unconfirmed',
        line: lineNo,
        method: 'generic_heuristic'
      });
    }
  }

  return {
    language: 'generic',
    discoveryMethod: 'generic_heuristic',
    symbols,
    references,
    invariants: [],
    runtimeInits: [],
    tests
  };
}
