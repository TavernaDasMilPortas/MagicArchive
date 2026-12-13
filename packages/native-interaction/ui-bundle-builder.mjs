import { fail } from '../domain/commands.mjs';

export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
export const DEFAULT_MAX_BUNDLE_BYTES = Math.floor(9.5 * 1024 * 1024);

const EXTERNAL_SCRIPT_RE = /<script\b[^>]*\bsrc\s*=/i;
const EXTERNAL_STYLESHEET_RE = /<link\b[^>]*\brel\s*=\s*["']?stylesheet/i;
const STRICT_CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;" />`;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Validates that an HTML string complies with Antigravity MCP Apps strict CSP and size limits.
 */
export function validateMcpAppBundle(html, { maxBytes = DEFAULT_MAX_BUNDLE_BYTES } = {}) {
  if (typeof html !== 'string' || !html.trim()) {
    fail('INVALID_BUNDLE', 'MCP App HTML bundle must be a non-empty string');
  }
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > maxBytes) {
    fail('BUNDLE_TOO_LARGE', `MCP App HTML bundle exceeds limit (${bytes} > ${maxBytes} bytes)`);
  }
  if (EXTERNAL_SCRIPT_RE.test(html)) {
    fail('CSP_VIOLATION', 'External <script src> tags are forbidden under strict MCP App CSP');
  }
  if (EXTERNAL_STYLESHEET_RE.test(html)) {
    fail('CSP_VIOLATION', 'External <link rel="stylesheet"> tags are forbidden under strict MCP App CSP');
  }
  if (!/default-src\s+'none'/i.test(html)) {
    fail('CSP_VIOLATION', "MCP App bundle must declare strict CSP with default-src 'none'");
  }
  return { valid: true, bytes, mimeType: MCP_APP_MIME_TYPE };
}

/**
 * Builds a single-file HTML bundle compatible with strict CSP and text/html;profile=mcp-app.
 */
export function buildSingleFileHtml({
  title,
  css = '',
  bodyHtml = '',
  scriptCode = '',
  lang = 'pt-BR',
  maxBytes = DEFAULT_MAX_BUNDLE_BYTES
} = {}) {
  const safeCss = String(css).replace(/<\/style/gi, '<\\/style');
  const safeJs = String(scriptCode).replace(/<\/script/gi, '<\\/script');
  const html = [
    '<!DOCTYPE html>',
    `<html lang="${escapeHtml(lang)}">`,
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `  ${STRICT_CSP_META}`,
    `  <title>${escapeHtml(title || 'MagicArchive')}</title>`,
    `  <style>${safeCss}</style>`,
    '</head>',
    '<body>',
    bodyHtml,
    `  <script>${safeJs}</script>`,
    '</body>',
    '</html>'
  ].join('\n');

  validateMcpAppBundle(html, { maxBytes });
  return { html, bytes: Buffer.byteLength(html, 'utf8'), mimeType: MCP_APP_MIME_TYPE };
}

/**
 * Bundles a TypeScript/ESM client script into a single-file IIFE string via esbuild.
 */
export async function bundleClientScript({ entryPoint, esbuildModule = null } = {}) {
  if (!entryPoint) fail('INVALID_INPUT', 'entryPoint is required');
  const esbuild = esbuildModule ?? (await import('esbuild')).default;
  const result = await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
    minify: true,
    write: false
  });
  return result.outputFiles[0].text;
}
