/**
 * Deterministic recursive JSON Schema validator for MagicArchive MCP contracts.
 * Produces structured, actionable validation errors identifying the exact failing
 * field path, expected contract, and recovery guidance without inspecting source code.
 */

export class McpValidationError extends Error {
  constructor({ code = 'INVALID_INPUT', tool = null, field = '$', expected = null, message, hint = null, example = null }) {
    const parts = [`${code}: ${message}`];
    if (tool) parts.push(`tool=${tool}`);
    if (field && field !== '$') parts.push(`field=${field}`);
    if (expected) parts.push(`expected=${expected}`);
    if (hint) parts.push(`hint=${hint}`);
    super(parts.join(' | '));
    this.name = 'McpValidationError';
    this.code = code;
    this.tool = tool;
    this.field = field;
    this.expected = expected;
    this.hint = hint;
    this.example = example;
    this.details = { code, tool, field, expected, message, hint, ...(example !== null && example !== undefined ? { example } : {}) };
  }
}

function matchesType(value, type) {
  switch (type) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return typeof value === 'number' && Number.isSafeInteger(value);
    case 'boolean': return typeof value === 'boolean';
    case 'array': return Array.isArray(value);
    case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'null': return value === null;
    default: return true;
  }
}

function describeType(schema) {
  if (!schema || typeof schema !== 'object') return 'valid value';
  if (Array.isArray(schema.enum)) return `enum(${schema.enum.map(v => JSON.stringify(v)).join(' | ')})`;
  if (Object.hasOwn(schema, 'const')) return `const(${JSON.stringify(schema.const)})`;
  if (Array.isArray(schema.type)) return schema.type.join(' | ');
  if (Array.isArray(schema.oneOf)) return schema.oneOf.map(describeType).join(' OR ');
  if (Array.isArray(schema.anyOf)) return schema.anyOf.map(describeType).join(' OR ');
  if (schema.type === 'array' && schema.items) return `array<${describeType(schema.items)}>`;
  if (schema.type === 'object' && schema.properties) {
    const req = Array.isArray(schema.required) && schema.required.length ? ` (required: ${schema.required.join(', ')})` : '';
    return `object{${Object.keys(schema.properties).join(', ')}}${req}`;
  }
  return schema.type ?? 'valid value';
}

function defaultHint(schema, field) {
  if (schema?.description) return schema.description;
  if (Array.isArray(schema?.enum)) return `Use one of: ${schema.enum.join(', ')} for "${field}".`;
  if (schema?.type === 'object' && schema.properties) {
    return `Provide an object with allowed keys [${Object.keys(schema.properties).join(', ')}]${schema.required?.length ? ` and required keys [${schema.required.join(', ')}]` : ''}.`;
  }
  return `Check the schema for "${field}" in tools/list.`;
}

function validateNode(value, schema, path, tool, issues) {
  if (!schema || typeof schema !== 'object') return;

  if (schema.not && typeof schema.not === 'object') {
    const notIssues = [];
    validateNode(value, schema.not, path, tool, notIssues);
    if (notIssues.length === 0) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: describeType(schema),
        message: `Value at "${path}" includes mutually exclusive fields forbidden by this variant`,
        hint: defaultHint(schema, path)
      });
    }
  }

  if (Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
    const variants = schema.oneOf ?? schema.anyOf;
    const branchIssues = [];
    let matchCount = 0;
    for (const variant of variants) {
      const sub = [];
      validateNode(value, variant, path, tool, sub);
      if (sub.length === 0) matchCount++;
      else branchIssues.push(sub[0]);
    }
    if (matchCount === 0) {
      const hintParts = branchIssues.slice(0, 3).map(b => `${b.field}: ${b.message}`);
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: describeType(schema),
        message: `Value at "${path}" does not match any allowed schema variant (${hintParts.join('; ')})`,
        hint: defaultHint(schema, path)
      });
      return;
    }
    if (schema.oneOf && matchCount > 1) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: describeType(schema),
        message: `Value at "${path}" matched multiple exclusive oneOf variants`,
        hint: defaultHint(schema, path)
      });
    }
    if (!schema.type && !schema.properties && !schema.items) return;
  }

  if (schema.type !== undefined) {
    const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowedTypes.some(t => matchesType(value, t))) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: describeType(schema),
        message: `Invalid type at "${path}": expected ${allowedTypes.join(' | ')}, got ${Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value}`,
        hint: defaultHint(schema, path)
      });
      return;
    }
  }

  if (Object.hasOwn(schema, 'const') && value !== schema.const) {
    issues.push({
      code: 'INVALID_INPUT',
      tool,
      field: path,
      expected: JSON.stringify(schema.const),
      message: `Invalid constant at "${path}": expected ${JSON.stringify(schema.const)}`,
      hint: defaultHint(schema, path)
    });
    return;
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    issues.push({
      code: 'INVALID_INPUT',
      tool,
      field: path,
      expected: describeType(schema),
      message: `Invalid enum value at "${path}": ${JSON.stringify(value)} is not in [${schema.enum.join(', ')}]`,
      hint: `Choose one of [${schema.enum.join(', ')}] for "${path}".`
    });
    return;
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: `string(minLength=${schema.minLength})`,
        message: `String at "${path}" is too short (minLength ${schema.minLength})`,
        hint: defaultHint(schema, path)
      });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: `string(maxLength=${schema.maxLength})`,
        message: `String at "${path}" exceeds maxLength ${schema.maxLength}`,
        hint: defaultHint(schema, path)
      });
    }
    if (schema.pattern !== undefined) {
      const re = new RegExp(schema.pattern);
      if (!re.test(value)) {
        issues.push({
          code: 'INVALID_INPUT',
          tool,
          field: path,
          expected: `string matching /${schema.pattern}/`,
          message: `String at "${path}" does not match pattern /${schema.pattern}/`,
          hint: defaultHint(schema, path)
        });
      }
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: `>= ${schema.minimum}`,
        message: `Number at "${path}" (${value}) must be >= ${schema.minimum}`,
        hint: defaultHint(schema, path)
      });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: `<= ${schema.maximum}`,
        message: `Number at "${path}" (${value}) must be <= ${schema.maximum}`,
        hint: defaultHint(schema, path)
      });
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: `array(minItems=${schema.minItems})`,
        message: `Array at "${path}" requires at least ${schema.minItems} item(s), got ${value.length}`,
        hint: defaultHint(schema, path)
      });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      issues.push({
        code: 'INVALID_INPUT',
        tool,
        field: path,
        expected: `array(maxItems=${schema.maxItems})`,
        message: `Array at "${path}" allows at most ${schema.maxItems} item(s), got ${value.length}`,
        hint: defaultHint(schema, path)
      });
    }
    if (schema.uniqueItems) {
      const seen = new Set();
      for (const item of value) {
        const key = typeof item === 'object' ? JSON.stringify(item) : String(item);
        if (seen.has(key)) {
          issues.push({
            code: 'INVALID_INPUT',
            tool,
            field: path,
            expected: 'array with unique items',
            message: `Array at "${path}" contains duplicate item ${key}`,
            hint: `Ensure every item in "${path}" is unique.`
          });
          break;
        }
        seen.add(key);
      }
    }
    if (schema.items) {
      for (let i = 0; i < value.length; i++) {
        validateNode(value[i], schema.items, `${path}[${i}]`, tool, issues);
      }
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties ?? {};
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const k of required) {
      if (value[k] === undefined) {
        const fieldPath = path === '$' ? k : `${path}.${k}`;
        issues.push({
          code: 'INVALID_INPUT',
          tool,
          field: fieldPath,
          expected: describeType(props[k]),
          message: `Missing ${fieldPath}`,
          hint: defaultHint(props[k], fieldPath)
        });
      }
    }
    for (const k of Object.keys(value)) {
      if (value[k] === undefined) continue;
      const fieldPath = path === '$' ? k : `${path}.${k}`;
      if (props && Object.hasOwn(props, k)) {
        validateNode(value[k], props[k], fieldPath, tool, issues);
      } else if (schema.additionalProperties === false) {
        issues.push({
          code: 'INVALID_INPUT',
          tool,
          field: fieldPath,
          expected: `allowed keys: [${Object.keys(props).join(', ')}]`,
          message: `Unknown parameter ${fieldPath}`,
          hint: `Remove "${fieldPath}". Allowed properties: ${Object.keys(props).join(', ') || '(none)'}.`
        });
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validateNode(value[k], schema.additionalProperties, fieldPath, tool, issues);
      }
    }
  }
}

export function validateToolInput(toolName, schema, args) {
  const value = args === undefined ? {} : args;
  const issues = [];
  validateNode(value, schema, '$', toolName, issues);
  if (issues.length > 0) {
    const first = issues[0];
    throw new McpValidationError({
      ...first,
      example: schema?.examples?.[0] ?? null
    });
  }
  return value;
}

export function formatMcpErrorText(err, toolName = null) {
  if (err instanceof McpValidationError) {
    return err.message;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (err && typeof err === 'object' && (err.code || err.field || err.hint || err.details)) {
    const details = {
      code: err.code ?? 'TOOL_ERROR',
      tool: err.tool ?? toolName ?? undefined,
      field: err.field ?? err.details?.field ?? undefined,
      expected: err.expected ?? err.details?.expected ?? undefined,
      hint: err.hint ?? err.details?.hint ?? undefined
    };
    const meta = Object.entries(details)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' | ');
    return meta && !msg.includes('hint=') ? `${msg} | ${meta}` : msg;
  }
  return msg;
}
