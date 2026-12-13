import { randomBytes, timingSafeEqual } from 'node:crypto';

const HEX64_RE = /^[a-f0-9]{64}$/;
const ACCOUNT_ID_RE = /^[a-zA-Z0-9._:@-]{1,64}$/;
const PROJECT_ID_RE = /^project-[a-f0-9]{16}$/;
const VALID_SURFACES = new Set(['legacy-dashboard', 'portal', 'diagnostics', 'confirm-interaction']);
const INTERACTION_ID_RE = /^int-[a-f0-9]{16}$/;

function constantTimeHexMatch(a, b) {
  if (!HEX64_RE.test(a) || !HEX64_RE.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

export function parseSessionCookie(cookieHeader) {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key !== 'ma_session') continue;
    const val = part.slice(eq + 1).trim();
    return HEX64_RE.test(val) ? val : null;
  }
  return null;
}

/**
 * In-memory broker for short-lived, single-use launch tickets and HttpOnly local sessions.
 * Never persists raw secrets to disk, URLs, logs, or chat messages.
 */
export function openLocalAuthSessions({
  now = () => Date.now(),
  ticketTtlMs = 60_000,
  sessionTtlMs = 30 * 60_000,
  maxSessionMs = 4 * 60 * 60_000,
  maxTickets = 64,
  maxSessions = 32
} = {}) {
  const tickets = new Map();
  const sessions = new Map();

  function pruneExpired() {
    const t = now();
    for (const [k, rec] of tickets.entries()) {
      if (t >= rec.expiresAt) tickets.delete(k);
    }
    for (const [k, rec] of sessions.entries()) {
      if (t >= rec.expiresAt || t >= rec.absoluteExpiresAt) sessions.delete(k);
    }
  }

  function issueLaunchTicket({
    projectId = null,
    accountId = 'local-default',
    surface = 'legacy-dashboard',
    interactionId = null
  } = {}) {
    pruneExpired();
    if (projectId !== null && !PROJECT_ID_RE.test(String(projectId))) {
      throw Error('INVALID_PROJECT_ID');
    }
    const cleanInteractionId =
      interactionId !== null && interactionId !== undefined
        ? (INTERACTION_ID_RE.test(String(interactionId)) ? String(interactionId) : (() => { throw Error('INVALID_INTERACTION_ID'); })())
        : null;
    const cleanAccount = typeof accountId === 'string' && ACCOUNT_ID_RE.test(accountId) ? accountId : 'local-default';
    const cleanSurface = VALID_SURFACES.has(surface) ? surface : 'legacy-dashboard';

    if (tickets.size >= maxTickets) {
      const oldestKey = tickets.keys().next().value;
      if (oldestKey) tickets.delete(oldestKey);
    }

    const createdAt = now();
    const ticketId = randomBytes(32).toString('hex');
    const expiresAt = createdAt + ticketTtlMs;
    tickets.set(ticketId, {
      ticketId,
      projectId: projectId ?? null,
      accountId: cleanAccount,
      surface: cleanSurface,
      interactionId: cleanInteractionId,
      createdAt,
      expiresAt
    });
    return {
      ticketId,
      expiresAt,
      projectId: projectId ?? null,
      accountId: cleanAccount,
      surface: cleanSurface,
      interactionId: cleanInteractionId
    };
  }

  function exchangeLaunchTicket(ticketId) {
    pruneExpired();
    if (typeof ticketId !== 'string' || !HEX64_RE.test(ticketId)) return null;

    let matchedKey = null;
    for (const k of tickets.keys()) {
      if (constantTimeHexMatch(k, ticketId)) {
        matchedKey = k;
        break;
      }
    }
    if (!matchedKey) return null;

    const ticket = tickets.get(matchedKey);
    // Single-use: consume immediately regardless of expiry
    tickets.delete(matchedKey);
    const t = now();
    if (!ticket || t >= ticket.expiresAt) return null;

    if (sessions.size >= maxSessions) {
      const oldestKey = sessions.keys().next().value;
      if (oldestKey) sessions.delete(oldestKey);
    }

    const sessionId = randomBytes(32).toString('hex');
    const session = {
      sessionId,
      principal: 'local_user',
      admin: true,
      accountId: ticket.accountId,
      activeProjectId: ticket.projectId,
      surface: ticket.surface,
      pendingInteractionId: ticket.interactionId ?? null,
      createdAt: t,
      lastSeenAt: t,
      expiresAt: t + sessionTtlMs,
      absoluteExpiresAt: t + maxSessionMs
    };
    sessions.set(sessionId, session);
    return { ...session };
  }

  function authenticateSession(sessionId) {
    pruneExpired();
    if (typeof sessionId !== 'string' || !HEX64_RE.test(sessionId)) return null;

    let matchedKey = null;
    for (const k of sessions.keys()) {
      if (constantTimeHexMatch(k, sessionId)) {
        matchedKey = k;
        break;
      }
    }
    if (!matchedKey) return null;

    const sess = sessions.get(matchedKey);
    const t = now();
    if (!sess || t >= sess.expiresAt || t >= sess.absoluteExpiresAt) {
      sessions.delete(matchedKey);
      return null;
    }

    sess.lastSeenAt = t;
    sess.expiresAt = Math.min(t + sessionTtlMs, sess.absoluteExpiresAt);
    return {
      admin: true,
      sessionId: sess.sessionId,
      accountId: sess.accountId,
      activeProjectId: sess.activeProjectId,
      surface: sess.surface,
      expiresAt: sess.expiresAt
    };
  }

  function selectProject(sessionId, { projectId = null, accountId = null } = {}) {
    const auth = authenticateSession(sessionId);
    if (!auth) return null;
    if (projectId !== null && !PROJECT_ID_RE.test(String(projectId))) {
      throw Error('INVALID_PROJECT_ID');
    }
    const sess = sessions.get(auth.sessionId);
    if (!sess) return null;
    sess.activeProjectId = projectId ?? null;
    if (typeof accountId === 'string' && ACCOUNT_ID_RE.test(accountId)) {
      sess.accountId = accountId;
    }
    return {
      admin: true,
      sessionId: sess.sessionId,
      accountId: sess.accountId,
      activeProjectId: sess.activeProjectId,
      surface: sess.surface,
      expiresAt: sess.expiresAt
    };
  }

  function revokeSession(sessionId) {
    if (typeof sessionId !== 'string' || !HEX64_RE.test(sessionId)) return false;
    return sessions.delete(sessionId);
  }

  function revokeAllSessions() {
    tickets.clear();
    sessions.clear();
  }

  return {
    issueLaunchTicket,
    exchangeLaunchTicket,
    authenticateSession,
    selectProject,
    revokeSession,
    revokeAllSessions
  };
}
