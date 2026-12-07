import { openSync, closeSync, existsSync, renameSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawnSync } from 'node:child_process';

const TRANSIENT_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);

/**
 * Classifies PowerShell 5.1 stderr output so benign CLIXML/progress warnings
 * are not misreported as fatal command failures while preserving real errors (P01).
 */
export function classifyPowerShellStderr(stderrText = '') {
  const raw = String(stderrText ?? '');
  if (!raw.trim()) return { hasRealError: false, cleaned: '', warnings: [] };
  const stripped = raw
    .replace(/^#< CLIXML[\r\n]*/i, '')
    .replace(/<Objs[\s\S]*?<\/Objs>/g, match => {
      const msgs = [];
      const re = /<S S="(Error|Warning)">([\s\S]*?)<\/S>/gi;
      let m;
      while ((m = re.exec(match)) !== null) {
        msgs.push(`${m[1].toUpperCase()}: ${m[2].replace(/_x000D__x000A_/g, ' ').trim()}`);
      }
      return msgs.join('\n');
    })
    .trim();

  const lines = stripped.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const warnings = [];
  const errors = [];
  for (const line of lines) {
    if (/^(WARNING|VERBOSE|DEBUG|PROGRESS|#< CLIXML):?/i.test(line) && !/\b(ERROR|Exception|CategoryInfo|FullyQualifiedErrorId)\b/i.test(line)) {
      warnings.push(line);
    } else {
      errors.push(line);
    }
  }
  return {
    hasRealError: errors.length > 0,
    cleaned: errors.join('\n'),
    warnings
  };
}

/**
 * Identifies local Windows process holding a path/handle when observable (P09).
 */
export function detectLockingProcess(targetPath) {
  if (process.platform !== 'win32' || !targetPath) return null;
  try {
    const escaped = String(targetPath).replaceAll("'", "''");
    const cmd = `$p = '${escaped}'; Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine -like ('*' + [IO.Path]::GetFileName($p) + '*') } | Select-Object -First 3 ProcessId, Name, CreationDate | ConvertTo-Json -Compress`;
    const r = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', cmd], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true
    });
    if (r.status === 0 && r.stdout.trim()) {
      return JSON.parse(r.stdout.trim());
    }
  } catch {}
  return null;
}

/**
 * Preflights writeability / exclusivity on a target file before mutating (P08).
 */
export function preflightWritableTarget(targetPath, { probeProcess = detectLockingProcess } = {}) {
  if (!existsSync(targetPath)) {
    return { writable: true, existed: false, holder: null };
  }
  try {
    const fd = openSync(targetPath, 'r+');
    closeSync(fd);
    return { writable: true, existed: true, holder: null };
  } catch (err) {
    if (TRANSIENT_CODES.has(err?.code)) {
      return {
        writable: false,
        existed: true,
        code: err.code,
        holder: typeof probeProcess === 'function' ? probeProcess(targetPath) : null
      };
    }
    throw err;
  }
}

/**
 * Runs a bounded synchronous/async file operation with deterministic backoff only for transient
 * Windows file locks (EBUSY/EPERM/EACCES), failing immediately on structural errors (P10).
 */
export async function withBoundedFileRetry(fn, { maxRetries = 4, baseDelayMs = 40, onRetry = null } = {}) {
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (!TRANSIENT_CODES.has(err?.code) || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      if (typeof onRetry === 'function') onRetry({ attempt, code: err.code, err });
      await new Promise(r => setTimeout(r, baseDelayMs * attempt));
    }
  }
}

export async function safeReplaceFile(srcPath, destPath, opts = {}) {
  mkdirSync(dirname(destPath), { recursive: true });
  const pre = preflightWritableTarget(destPath, opts);
  if (!pre.writable) {
    const err = Error(`EBUSY_PREFLIGHT: target locked (${destPath})${pre.holder ? ' by ' + JSON.stringify(pre.holder) : ''}`);
    err.code = pre.code || 'EBUSY';
    err.holder = pre.holder;
    if (!opts.allowRetryOnLockedPreflight) throw err;
  }
  return withBoundedFileRetry(() => {
    try {
      renameSync(srcPath, destPath);
    } catch (err) {
      if (err.code === 'EXDEV') {
        copyFileSync(srcPath, destPath);
      } else {
        throw err;
      }
    }
  }, opts);
}

export async function safeWriteTextFile(destPath, content, opts = {}) {
  mkdirSync(dirname(destPath), { recursive: true });
  return withBoundedFileRetry(() => {
    writeFileSync(destPath, content, 'utf8');
  }, opts);
}
