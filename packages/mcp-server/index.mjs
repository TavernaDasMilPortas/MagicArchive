import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { defs } from './definitions.mjs';
import { createCoreToolCaller } from './core-client.mjs';
import { formatMcpErrorText } from './schema-validator.mjs';

const rootPkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const config = JSON.parse(readFileSync(process.env.MAGICARCHIVE_CONFIG, 'utf8'));
const catalog = JSON.parse(readFileSync(new URL('../project-kit/catalog.json', import.meta.url), 'utf8'));
const caller = createCoreToolCaller(config, { configPath: process.env.MAGICARCHIVE_CONFIG, rootPkg });

const send = x => process.stdout.write(JSON.stringify(x) + '\n');

async function dispatch(m) {
  if (m.id === undefined) return;
  let result;
  try {
    switch (m.method) {
      case 'initialize':
        result = {
          protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'].includes(m.params?.protocolVersion) ? m.params.protocolVersion : '2025-06-18',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'magicarchive', version: rootPkg.version },
          instructions: 'MagicArchive workspace MCP. Use get_catalog and compact get_foundation_status first (<=32 KiB); paginate sections with get_foundation_section and enqueue heavy operations with queue_foundation_job. Approval/materialization require the local user. Native discovery is not implied by a local probe.'
        };
        break;
      case 'ping':
        result = {};
        break;
      case 'tools/list':
        caller.assertDiagnosticLifetime();
        result = {
          tools: Object.entries(defs)
            .filter(([name]) => !caller.diagnosticOnly() || caller.diagnosticNames.has(name))
            .map(([name, [inputSchema, description]]) => ({ name, inputSchema, description }))
        };
        break;
      case 'tools/call':
        try {
          const res = await caller.call(m.params.name, m.params.arguments ?? {});
          result = { content: [{ type: 'text', text: JSON.stringify(res) }] };
        } catch (e) {
          result = { isError: true, content: [{ type: 'text', text: formatMcpErrorText(e, m.params?.name) }] };
        }
        break;
      case 'resources/list':
        caller.assertDiagnosticLifetime();
        result = {
          resources: [
            { uri: 'magicarchive://catalog', name: 'Catalog', mimeType: 'application/json' },
            { uri: 'magicarchive://ui/compact', name: 'MagicArchive Compact UI Status & Fallback', mimeType: 'application/json' }
          ]
        };
        break;
      case 'resources/read':
        caller.assertDiagnosticLifetime();
        if (m.params.uri === 'magicarchive://catalog') {
          result = { contents: [{ uri: m.params.uri, mimeType: 'application/json', text: JSON.stringify(catalog) }] };
        } else if (m.params.uri === 'magicarchive://ui/compact') {
          result = {
            contents: [{
              uri: m.params.uri,
              mimeType: 'application/json',
              text: JSON.stringify({
                ...(caller.diagnosticOnly() ? {} : { dashboardUrl: caller.base }),
                mcpAppSupported: 'unverified_fallback_browser_required',
                fallbackInstructions: 'Open the local MagicArchive browser URL for interactive Inbox, Academy and Replay views; use list_answers + acknowledge_answer at checkpoints.'
              })
            }]
          };
        } else {
          throw Error('Unknown resource');
        }
        break;
      default:
        return send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
    }
    send({ jsonrpc: '2.0', id: m.id, result });
  } catch (e) {
    send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: e.message } });
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    continue;
  }
  try {
    await dispatch(parsed);
  } catch (err) {
    if (parsed?.id !== undefined) {
      send({ jsonrpc: '2.0', id: parsed.id, error: { code: -32603, message: err?.message ?? 'Internal error' } });
    }
  }
}
