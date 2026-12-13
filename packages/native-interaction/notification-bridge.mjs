const BEARER_RE = /Bearer\s+[A-Za-z0-9._-]{16,}/gi;
const HEX64_RE = /\b[a-f0-9]{64}\b/gi;

function scrubText(text, max = 300) {
  return String(text ?? '')
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(HEX64_RE, '[REDACTED_HEX]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Formats app.sendMessage payloads as strictly advisory chat notifications.
 * Never serves as authoritative authorization proof.
 */
export function formatAdvisoryMessage({ interactionId, kind, decision, summary = '' } = {}) {
  const cleanId = scrubText(interactionId, 64);
  const cleanKind = scrubText(kind, 64);
  const cleanDecision = scrubText(decision, 32);
  const cleanSummary = scrubText(summary, 200);

  const text = `[MagicArchive Advisory] Interação ${cleanId} (${cleanKind}) submetida como '${cleanDecision}'.${cleanSummary ? ` ${cleanSummary}` : ''} (Notificação auxiliar; autorização verificada no Core.)`
    .slice(0, 500);

  return {
    role: 'user',
    content: [{ type: 'text', text }],
    advisoryOnly: true,
    authoritative: false
  };
}

export function parseAdvisoryNotification(text) {
  const m = String(text ?? '').match(/^\[MagicArchive Advisory\]\s+Interação\s+([^\s]+)\s+\(([^)]+)\)\s+submetida\s+como\s+'([^']+)'/);
  if (!m) return null;
  return {
    interactionId: m[1],
    kind: m[2],
    decision: m[3],
    advisoryOnly: true,
    authoritative: false
  };
}
