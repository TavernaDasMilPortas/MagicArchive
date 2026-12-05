import { watch, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isExcludedRelPath } from '../knowledge.mjs';

const WATCH_DIRS = ['.agents', '.agent', 'docs/magicarchive', 'docs/colmeia', 'docs/gdd'];

export function createKnowledgeWatcher(root, onReconcile, opts = {}) {
  const debounceMs = opts.debounceMs ?? 120;
  const watchers = [];
  const changedPaths = new Set();
  let timer = null;
  let closed = false;

  function trigger(reason, relPath = null) {
    if (closed) return;
    if (relPath) {
      const norm = String(relPath).replaceAll('\\', '/');
      if (isExcludedRelPath(norm)) return;
      changedPaths.add(norm);
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const paths = [...changedPaths];
      changedPaths.clear();
      onReconcile({ reason, paths });
    }, debounceMs);
  }

  function attach() {
    for (const rel of WATCH_DIRS) {
      const full = join(root, rel);
      if (!existsSync(full)) continue;
      try {
        const w = watch(full, { recursive: true }, (eventType, filename) => {
          trigger(eventType === 'rename' ? 'fs-rename-or-create' : 'fs-change', filename ? join(rel, filename) : rel);
        });
        w.on('error', () => {
          trigger('watcher-overflow-reconcile', rel);
        });
        watchers.push(w);
      } catch {
        // Fallback when recursive fs.watch is unsupported (e.g. certain Linux environments)
        try {
          const w = watch(full, { recursive: false }, (eventType, filename) => {
            trigger(eventType, filename ? join(rel, filename) : rel);
          });
          w.on('error', () => trigger('watcher-overflow-reconcile', rel));
          watchers.push(w);
        } catch {
          // Watcher unavailable; caller relies on startup/on-demand reconciliation
        }
      }
    }
  }

  attach();
  // Startup reconciliation
  onReconcile({ reason: 'startup', paths: [] });

  return {
    reconcileNow(reason = 'manual') {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const paths = [...changedPaths];
      changedPaths.clear();
      return onReconcile({ reason, paths });
    },
    close() {
      closed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      for (const w of watchers) {
        try { w.close(); } catch { /* ignore */ }
      }
    }
  };
}
