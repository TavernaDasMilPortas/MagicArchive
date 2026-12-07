/**
 * Structural C# / Unity evidence adapter.
 * Parses namespaces, classes/interfaces/structs, inheritance, Unity lifecycle hooks,
 * serialized fields, runtime initializations, observable null/index invariants,
 * cross-type references (even without namespaces or `using`), and NUnit/UnityTest markers.
 */

const BUILTIN_CS_TYPES = new Set([
  'void', 'bool', 'byte', 'sbyte', 'char', 'decimal', 'double', 'float', 'int', 'uint',
  'long', 'ulong', 'short', 'ushort', 'object', 'string', 'var', 'dynamic',
  'MonoBehaviour', 'ScriptableObject', 'Object', 'GameObject', 'Transform', 'RectTransform',
  'Component', 'Behaviour', 'Rigidbody', 'Rigidbody2D', 'Collider', 'Collider2D',
  'BoxCollider', 'BoxCollider2D', 'CircleCollider2D', 'CapsuleCollider2D', 'SpriteRenderer',
  'Renderer', 'MeshRenderer', 'Animator', 'Animation', 'AudioSource', 'AudioClip',
  'Camera', 'Light', 'Canvas', 'Image', 'Text', 'Button', 'TMP_Text', 'TextMeshProUGUI',
  'Vector2', 'Vector3', 'Vector4', 'Quaternion', 'Color', 'Color32', 'Rect', 'Bounds',
  'Ray', 'RaycastHit', 'RaycastHit2D', 'LayerMask', 'AnimationCurve', 'Gradient',
  'Coroutine', 'IEnumerator', 'WaitForSeconds', 'List', 'Dictionary', 'HashSet', 'Queue',
  'Stack', 'Action', 'Func', 'UnityEvent', 'Input', 'Time', 'Mathf', 'Debug', 'Physics',
  'Physics2D', 'Gizmos', 'SceneManager', 'Application', 'Random', 'NavMeshAgent', 'NavMeshSurface'
]);

const UNITY_LIFECYCLE_METHODS = new Set([
  'Awake', 'Start', 'OnEnable', 'OnDisable', 'OnDestroy',
  'Update', 'FixedUpdate', 'LateUpdate',
  'OnTriggerEnter', 'OnTriggerExit', 'OnTriggerEnter2D', 'OnTriggerExit2D',
  'OnCollisionEnter', 'OnCollisionExit', 'OnCollisionEnter2D', 'OnCollisionExit2D',
  'OnDrawGizmos', 'OnDrawGizmosSelected', 'OnValidate', 'Reset'
]);

function stripCommentsPreserveLines(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let inString = false;
  let stringChar = '';
  let inVerbatim = false;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (!inString) {
      if (ch === '/' && next === '/') {
        while (i < n && source[i] !== '\n') {
          out += ' ';
          i++;
        }
        continue;
      }
      if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
          out += source[i] === '\n' ? '\n' : ' ';
          i++;
        }
        if (i < n) {
          out += '  ';
          i += 2;
        }
        continue;
      }
      if (ch === '@' && next === '"') {
        inString = true;
        inVerbatim = true;
        stringChar = '"';
        out += '@"';
        i += 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inString = true;
        inVerbatim = false;
        stringChar = ch;
        out += ch;
        i++;
        continue;
      }
      out += ch;
      i++;
    } else {
      if (inVerbatim) {
        if (ch === '"' && next === '"') {
          out += '  ';
          i += 2;
          continue;
        }
        if (ch === '"') {
          inString = false;
          inVerbatim = false;
          out += '"';
          i++;
          continue;
        }
        out += ch === '\n' ? '\n' : ' ';
        i++;
      } else {
        if (ch === '\\') {
          out += '  ';
          i += 2;
          continue;
        }
        if (ch === stringChar) {
          inString = false;
          out += ch;
          i++;
          continue;
        }
        out += ch === '\n' ? '\n' : ' ';
        i++;
      }
    }
  }
  return out;
}

function lineNumberAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function findMatchingBrace(text, openBraceIdx) {
  let depth = 0;
  for (let i = openBraceIdx; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length - 1;
}

function extractBaseTypeName(rawType) {
  if (!rawType) return null;
  let cleaned = String(rawType).trim().replace(/\?$/, '');
  const listMatch = cleaned.match(/^(?:List|IList|IReadOnlyList|IEnumerable|HashSet)<([^>]+)>$/);
  if (listMatch) cleaned = listMatch[1].trim();
  cleaned = cleaned.replace(/\[\]$/, '').trim();
  const shortName = cleaned.split('.').pop()?.trim() ?? cleaned;
  return shortName;
}

function isCollectionType(rawType) {
  return /\[\]$/.test(rawType) || /^(?:List|IList|IReadOnlyList|Collection)<[^>]+>$/.test(rawType);
}

function isSimplePrimitive(typeName) {
  return ['bool', 'byte', 'sbyte', 'char', 'decimal', 'double', 'float', 'int', 'uint', 'long', 'ulong', 'short', 'ushort', 'string'].includes(typeName);
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function analyzeTypeBody(typeMeta, bodyText, bodyStartLine, relPath) {
  const lines = bodyText.split(/\r?\n/);
  const serializedFields = [];
  const allFields = [];
  const methods = [];
  const lifecycleHooks = [];
  const tests = [];
  const references = [];
  const runtimeInits = [];
  const invariants = [];

  // 1. Parse fields and method headers via line scan inside the type body (brace depth 1 relative to type)
  let depth = 0;
  let pendingAttrs = [];
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineNo = bodyStartLine + i;
    const trimmed = rawLine.trim();

    if (depth === 0) {
      if (trimmed.startsWith('[')) {
        pendingAttrs.push(trimmed);
      }

      // Event declaration: public event Action<int> OnHit;
      const eventMatch = trimmed.match(
        /^(?:\[[^\]]+\]\s*)*(?:(public|private|protected|internal)\s+)?(?:(static|virtual|override|abstract|new)\s+)*event\s+([A-Za-z_][A-Za-z0-9_.<>\[\]\s,]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:=[^;]*)?;$/
      );
      if (eventMatch) {
        const eventType = eventMatch[3].replace(/\s+/g, '');
        const eventName = eventMatch[4];
        allFields.push({
          name: eventName,
          type: eventType,
          baseType: extractBaseTypeName(eventType),
          visibility: eventMatch[1] ?? 'private',
          isSerialized: false,
          hasSerializeField: false,
          hasFormerlySerializedAs: false,
          isCollection: false,
          isPrimitive: false,
          isEventOrDelegate: true,
          line: lineNo
        });
        pendingAttrs = [];
      } else {
      // Field declaration (exclude methods/properties/events)
      const fieldMatch = trimmed.match(
        /^(?:\[[^\]]+\]\s*)*(?:(public|private|protected|internal)\s+)?(?:(static|readonly|const|new)\s+)*([A-Za-z_][A-Za-z0-9_.<>\[\]\s,]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:=[^;]*)?;$/
      );
      if (fieldMatch && !trimmed.includes('(') && !trimmed.startsWith('using ') && !trimmed.startsWith('return ')) {
        const vis = fieldMatch[1] ?? 'private';
        const modifiers = fieldMatch[2] ?? '';
        const fieldType = fieldMatch[3].replace(/\s+/g, '');
        const fieldName = fieldMatch[4];
        const attrJoined = pendingAttrs.join(' ');
        const hasSerializeField = /\[[^\]]*\bSerializeField\b/.test(attrJoined) || /\[[^\]]*\bSerializeField\b/.test(trimmed);
        const hasNonSerialized = /\[[^\]]*\bNonSerialized\b/.test(attrJoined);
        const hasFormerly = attrJoined.match(/FormerlySerializedAs\s*\(\s*([^)]+)\s*\)/)?.[1] ?? null;
        const isStaticOrConst = /\b(static|const|readonly)\b/.test(modifiers);
        const isSerialized = !isStaticOrConst && !hasNonSerialized && (hasSerializeField || vis === 'public');
        const baseType = extractBaseTypeName(fieldType);
        const isColl = isCollectionType(fieldType);
        const isDelegateType = /^(?:Action|Func|EventHandler|UnityEvent)(?:<.*>)?$|Handler$|Delegate$/.test(baseType ?? '');

        const fieldRec = {
          name: fieldName,
          type: fieldType,
          baseType,
          visibility: vis,
          isSerialized,
          hasSerializeField,
          hasFormerlySerializedAs: Boolean(hasFormerly),
          isCollection: isColl,
          isPrimitive: isSimplePrimitive(baseType),
          isEventOrDelegate: isDelegateType,
          line: lineNo
        };
        allFields.push(fieldRec);
        if (isSerialized) serializedFields.push(fieldRec);

        if (baseType && !BUILTIN_CS_TYPES.has(baseType)) {
          references.push({
            target: baseType,
            qualifiedTarget: fieldType.includes('.') ? fieldType.replace(/<.*>/, '') : null,
            kind: isSerialized ? 'serialized_dependency' : 'composition',
            symbolFrom: typeMeta.qualifiedName,
            field: fieldName,
            line: lineNo,
            method: 'csharp_structural_parser'
          });
        }
        pendingAttrs = [];
      } else if (!trimmed.startsWith('[') && trimmed.length > 0) {
        // Check method declaration
        const methodMatch = trimmed.match(
          /^(?:\[[^\]]+\]\s*)*(?:(public|private|protected|internal)\s+)?(?:(static|virtual|override|abstract|async|new)\s+)*([A-Za-z_][A-Za-z0-9_.<>\[\]\s,]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/
        );
        if (methodMatch && !['if', 'for', 'foreach', 'while', 'switch', 'catch', 'using', 'lock'].includes(methodMatch[4])) {
          const methodName = methodMatch[4];
          const paramsRaw = methodMatch[5].trim();
          const attrJoined = pendingAttrs.join(' ');
          const isTest = /\b(Test|UnityTest|TestCase)\b/.test(attrJoined) || /\b(Test|UnityTest)\b/.test(trimmed);
          const isLifecycle = UNITY_LIFECYCLE_METHODS.has(methodName);

          // Find full method body range in bodyText
          const lineOffset = lines.slice(0, i).join('\n').length + (i > 0 ? 1 : 0);
          const braceIdx = bodyText.indexOf('{', lineOffset);
          const semiIdx = bodyText.indexOf(';', lineOffset);
          let methodBody = '';
          let endLine = lineNo;
          if (braceIdx >= 0 && (semiIdx < 0 || braceIdx < semiIdx)) {
            const closeIdx = findMatchingBrace(bodyText, braceIdx);
            methodBody = bodyText.slice(braceIdx + 1, closeIdx);
            endLine = bodyStartLine + lineNumberAt(bodyText, closeIdx) - 1;
          }

          const methodRec = {
            name: methodName,
            visibility: methodMatch[1] ?? 'private',
            returnType: methodMatch[3].replace(/\s+/g, ''),
            isLifecycle,
            isTest,
            startLine: lineNo,
            endLine,
            body: methodBody
          };
          methods.push(methodRec);
          if (isLifecycle) lifecycleHooks.push(methodName);
          if (isTest) tests.push({ name: `${typeMeta.name}.${methodName}`, line: lineNo, framework: 'unity-test-framework' });

          // Parameter type references
          if (paramsRaw) {
            for (const p of paramsRaw.split(',')) {
              const pType = p.trim().split(/\s+/)[0];
              const baseP = extractBaseTypeName(pType);
              if (baseP && !BUILTIN_CS_TYPES.has(baseP) && baseP !== typeMeta.name) {
                references.push({
                  target: baseP,
                  kind: 'static_code_dependency',
                  symbolFrom: `${typeMeta.qualifiedName}.${methodName}`,
                  line: lineNo,
                  method: 'csharp_structural_parser'
                });
              }
            }
          }
          pendingAttrs = [];
        } else if (!trimmed.startsWith('[')) {
          pendingAttrs = [];
        }
      }
      }
    }

    for (const ch of rawLine) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
  }

  // 2. Analyze method bodies for runtime initializations, Unity component lookups, and field invariants
  const runtimeInitFields = new Set();
  for (const m of methods) {
    if (!m.body) continue;
    const isInitMethod = ['Awake', 'Start', 'OnEnable'].includes(m.name);

    // Unity component runtime lookups: GetComponent<T>(), AddComponent<T>(), FindObjectOfType<T>()
    for (const lookup of m.body.matchAll(/\b(GetComponent|GetComponentInChildren|GetComponentInParent|TryGetComponent|AddComponent|FindObjectOfType|FindFirstObjectByType|FindAnyObjectByType)\s*<\s*([A-Za-z_][A-Za-z0-9_.]*)\s*>/g)) {
      const targetType = extractBaseTypeName(lookup[2]);
      if (targetType && !BUILTIN_CS_TYPES.has(targetType)) {
        references.push({
          target: targetType,
          kind: 'runtime_integration',
          symbolFrom: `${typeMeta.qualifiedName}.${m.name}`,
          line: m.startLine + lineNumberAt(m.body, lookup.index) - 1,
          method: 'csharp_structural_parser'
        });
      }
    }

    // Event subscriptions: ONLY declared events/delegates or UnityEvent.AddListener; NEVER arithmetic +=
    const eventFieldNames = new Set(allFields.filter(f => f.isEventOrDelegate).map(f => f.name));
    const primitiveFieldNames = new Set(allFields.filter(f => f.isPrimitive).map(f => f.name));
    for (const sub of m.body.matchAll(/\b([A-Za-z_][A-Za-z0-9_.]*)\s*\+=\s*([^;]+);/g)) {
      const targetExpr = sub[1].trim();
      const targetLeaf = targetExpr.split('.').pop();
      const rhs = sub[2].trim();
      if (primitiveFieldNames.has(targetLeaf)) continue;
      const rhsLooksNumeric = /^[-+\d.(]|Time\.deltaTime|\bMathf\.|\*\s|\s\/\s/.test(rhs);
      if (rhsLooksNumeric) continue;
      const rhsLooksDelegate = /^(?:[A-Za-z_][A-Za-z0-9_.]*|\([^)]*\)\s*=>|[A-Za-z_]\w*\s*=>|delegate\b|new\s+(?:Action|EventHandler))/.test(rhs);
      const targetLooksEvent = eventFieldNames.has(targetLeaf) || (targetExpr.includes('.') && /^(?:On[A-Z]|.*[Ee]vent$|.*Changed$)/.test(targetLeaf));
      if (!targetLooksEvent || !rhsLooksDelegate) continue;
      const unsubRe = new RegExp(`\\b${escapeRegExp(targetExpr)}\\s*-=\\s*`);
      runtimeInits.push({
        kind: 'event_subscription',
        eventName: targetExpr,
        handler: rhs.slice(0, 80),
        method: m.name,
        hasMatchingUnsubscribe: unsubRe.test(m.body),
        line: m.startLine + lineNumberAt(m.body, sub.index) - 1
      });
    }
    for (const uev of m.body.matchAll(/\b([A-Za-z_][A-Za-z0-9_.]*)\s*(?:\?\.)?\s*AddListener\s*\(\s*([^)]+)\s*\)/g)) {
      const targetExpr = uev[1].trim();
      const handler = uev[2].trim();
      const removeRe = new RegExp(`\\b${escapeRegExp(targetExpr)}\\s*(?:\\?\\.)?\\s*RemoveListener\\s*\\(`);
      runtimeInits.push({
        kind: 'event_subscription',
        eventName: targetExpr,
        handler: handler.slice(0, 80),
        method: m.name,
        hasMatchingUnsubscribe: removeRe.test(m.body),
        line: m.startLine + lineNumberAt(m.body, uev.index) - 1
      });
    }

    // Runtime field assignments inside Awake/Start/OnEnable
    for (const field of allFields) {
      const fName = escapeRegExp(field.name);
      const assignRe = new RegExp(`\\b(?:this\\.)?${fName}\\s*=\\s*([^;]+);`, 'g');
      for (const am of m.body.matchAll(assignRe)) {
        if (isInitMethod) {
          runtimeInitFields.add(field.name);
          runtimeInits.push({
            kind: 'field_runtime_assignment',
            field: field.name,
            method: m.name,
            expression: am[1].trim().slice(0, 100),
            line: m.startLine + lineNumberAt(m.body, am.index) - 1
          });
        }
      }
    }
  }

  // 3. Inspect invariants on serialized/public fields across lifecycle & action methods
  for (const field of serializedFields) {
    if (field.isPrimitive) continue;
    const fName = escapeRegExp(field.name);

    if (field.isCollection) {
      // Check if an initialization or lifecycle method indexes field[0] or field[idx] without guard
      for (const m of methods) {
        if (!m.body) continue;
        const idxRe = new RegExp(`\\b(?:this\\.)?${fName}\\s*\\[\\s*(\\d+)\\s*\\]`);
        const match = m.body.match(idxRe);
        if (match) {
          const idx = Number(match[1]);
          const hasLengthGuard = new RegExp(`\\b${fName}\\s*(?:!=\\s*null|\\.Length\\s*>|\\.Count\\s*>)`).test(m.body);
          if (!hasLengthGuard) {
            invariants.push({
              kind: 'collection_non_empty',
              alsoChecksNullElements: true,
              minLength: idx + 1,
              component: typeMeta.name,
              qualifiedComponent: typeMeta.qualifiedName,
              property: field.name,
              bindingMode: runtimeInitFields.has(field.name) ? 'runtime_initialized' : 'inspector_required',
              method: m.name,
              line: m.startLine + lineNumberAt(m.body, match.index) - 1,
              reason: `${typeMeta.name}.${m.name}() acessa ${field.name}[${idx}] sem guarda de tamanho.`
            });
          }
        }
      }
      continue;
    }

    // Non-collection object reference field
    if (runtimeInitFields.has(field.name)) {
      invariants.push({
        kind: 'runtime_initialized_reference',
        component: typeMeta.name,
        qualifiedComponent: typeMeta.qualifiedName,
        property: field.name,
        bindingMode: 'runtime_initialized',
        reason: `${typeMeta.name}.${field.name} é inicializado em runtime; não marcar como obrigatório no Inspector.`
      });
      continue;
    }

    // Check unconditional dereference field.Member inside methods
    const derefRe = new RegExp(`\\b(?:this\\.)?${fName}\\s*\\.\\s*([A-Za-z_][A-Za-z0-9_]*)`);
    const nullGuardRe = new RegExp(`(?:\\b${fName}\\s*(?:!=|==)\\s*null|\\b${fName}\\s*\\?\\.)`);
    for (const m of methods) {
      if (!m.body) continue;
      const dMatch = m.body.match(derefRe);
      if (!dMatch) continue;
      const guarded = nullGuardRe.test(m.body);
      invariants.push({
        kind: guarded ? 'optional_reference' : 'required_reference',
        component: typeMeta.name,
        qualifiedComponent: typeMeta.qualifiedName,
        property: field.name,
        accessedMember: dMatch[1],
        bindingMode: guarded ? 'optional' : 'inspector_required',
        method: m.name,
        line: m.startLine + lineNumberAt(m.body, dMatch.index) - 1,
        reason: guarded
          ? `${typeMeta.name}.${m.name}() verifica ${field.name} antes de acessar ${dMatch[1]}.`
          : `${typeMeta.name}.${m.name}() acessa ${field.name}.${dMatch[1]} sem verificação de nulo.`
      });
      break;
    }
  }

  return {
    serializedFields,
    allFields,
    methods: methods.map(({ body: _b, ...rest }) => rest),
    lifecycleHooks: [...new Set(lifecycleHooks)],
    tests,
    references,
    runtimeInits,
    invariants
  };
}

export function analyzeCSharpUnityFile(relPath, rawContent, systemId = null) {
  const cleaned = stripCommentsPreserveLines(rawContent);
  const isEditorConditional = /#\s*if\s+UNITY_EDITOR\b/.test(rawContent) || /(?:^|\/)Editor(?:\/|$)/i.test(relPath);
  const usings = [];
  for (const m of cleaned.matchAll(/^\s*using\s+([A-Za-z0-9_.]+)\s*;/gm)) {
    usings.push(m[1]);
  }
  const hasUnityEditorUsing = usings.includes('UnityEditor');
  const scopeKind = (isEditorConditional || hasUnityEditorUsing) ? 'editor_tooling' : 'runtime';

  const namespaces = [];
  for (const m of cleaned.matchAll(/^\s*namespace\s+([A-Za-z0-9_.]+)\s*(?:\{|;)/gm)) {
    namespaces.push(m[1]);
  }
  const primaryNs = namespaces[0] ?? null;

  const symbols = [];
  const allReferences = [];
  const allInvariants = [];
  const allRuntimeInits = [];
  const allTests = [];

  const typeRe = /(?:^|[\n{};])\s*(?:\[[^\]]+\]\s*)*(?:(?:public|private|protected|internal|abstract|sealed|static|partial)\s+)*(class|struct|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)(?:<[^>]+>)?(?:\s*:\s*([^{\n]+))?\s*\{/g;
  for (const m of cleaned.matchAll(typeRe)) {
    const kind = m[1];
    const name = m[2];
    const inheritanceRaw = m[3]?.trim() ?? '';
    const openBraceIdx = cleaned.indexOf('{', m.index + m[0].length - 1);
    if (openBraceIdx < 0) continue;
    const closeBraceIdx = findMatchingBrace(cleaned, openBraceIdx);
    const startLine = lineNumberAt(cleaned, m.index + (/^[\n{};]/.test(m[0]) ? 1 : 0));
    const endLine = lineNumberAt(cleaned, closeBraceIdx);
    const qualifiedName = primaryNs ? `${primaryNs}.${name}` : name;

    const rawBases = inheritanceRaw
      ? inheritanceRaw.split(',').map(x => extractBaseTypeName(x.trim())).filter(Boolean)
      : [];
    const baseTypes = rawBases.filter(b => !/^I[A-Z]/.test(b));
    const interfaces = rawBases.filter(b => /^I[A-Z]/.test(b));

    for (const b of baseTypes) {
      if (!BUILTIN_CS_TYPES.has(b)) {
        allReferences.push({
          target: b,
          kind: 'inheritance',
          symbolFrom: qualifiedName,
          line: startLine,
          method: 'csharp_structural_parser'
        });
      }
    }
    for (const iface of interfaces) {
      if (!BUILTIN_CS_TYPES.has(iface)) {
        allReferences.push({
          target: iface,
          kind: 'interface_consumption',
          symbolFrom: qualifiedName,
          line: startLine,
          method: 'csharp_structural_parser'
        });
      }
    }

    const typeMeta = {
      name,
      qualifiedName,
      namespace: primaryNs,
      kind,
      path: relPath,
      systemId,
      range: { startLine, endLine },
      baseTypes,
      interfaces
    };

    if (kind === 'class' || kind === 'struct') {
      const bodyStartLine = lineNumberAt(cleaned, openBraceIdx + 1);
      const bodyText = cleaned.slice(openBraceIdx + 1, closeBraceIdx);
      const analysis = analyzeTypeBody(typeMeta, bodyText, bodyStartLine, relPath);
      symbols.push({
        ...typeMeta,
        serializedFields: analysis.serializedFields,
        declaredFields:analysis.allFields,
        lifecycleHooks: analysis.lifecycleHooks,
        methods: analysis.methods
      });
      allReferences.push(...analysis.references);
      allInvariants.push(...analysis.invariants);
      allRuntimeInits.push(...analysis.runtimeInits);
      allTests.push(...analysis.tests);
    } else {
      symbols.push({
        ...typeMeta,
        serializedFields: [],
        lifecycleHooks: [],
        methods: []
      });
    }
  }

  return {
    language: 'csharp',
    discoveryMethod: 'csharp_structural_parser',
    scopeKind,
    isEditorOnly: scopeKind === 'editor_tooling',
    usings,
    namespaces,
    symbols,
    references: allReferences,
    invariants: allInvariants,
    runtimeInits: allRuntimeInits,
    tests: allTests
  };
}
