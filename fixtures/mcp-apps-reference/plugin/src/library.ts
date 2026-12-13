import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface CatalogItem {
  id: string;
  title: string;
  summary: string;
  details: string;
}

interface LibrarySettings {
  logLevel: string;
  maxConcurrentWorkers: number;
  enableVisualNotifications: boolean;
  notes: string;
}

interface LibraryState {
  settings: LibrarySettings;
  savedAt: string | null;
  catalog: {
    magos: CatalogItem[];
    skills: CatalogItem[];
    conhecimentos: CatalogItem[];
  };
}

type Category = 'magos' | 'skills' | 'conhecimentos' | 'configuracoes';

const app = new App({ name: 'Biblioteca Arcana (PoC)', version: '1.0.0' }, {});

let state: LibraryState | null = null;
let activeCategory: Category = 'magos';
let selectedItemId: string | null = null;
let searchQuery = '';

const navButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cat]'));
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const listPane = document.getElementById('list-pane') as HTMLElement;
const detailPane = document.getElementById('detail-pane') as HTMLElement;
const settingsPane = document.getElementById('settings-pane') as HTMLElement;
const contentSplit = document.getElementById('content-split') as HTMLElement;
const metaEl = document.getElementById('meta') as HTMLElement;

const logLevelEl = document.getElementById('set-log-level') as HTMLSelectElement;
const workersEl = document.getElementById('set-workers') as HTMLInputElement;
const notifEl = document.getElementById('set-notif') as HTMLInputElement;
const notesEl = document.getElementById('set-notes') as HTMLInputElement;
const saveBtn = document.getElementById('save-settings-btn') as HTMLButtonElement;
const saveStatusEl = document.getElementById('save-status') as HTMLElement;

function render() {
  for (const btn of navButtons) {
    btn.classList.toggle('active', btn.dataset.cat === activeCategory);
  }

  if (activeCategory === 'configuracoes') {
    contentSplit.style.display = 'none';
    settingsPane.style.display = 'flex';
    if (state?.settings) {
      logLevelEl.value = state.settings.logLevel || 'info';
      workersEl.value = String(state.settings.maxConcurrentWorkers ?? 2);
      notifEl.checked = Boolean(state.settings.enableVisualNotifications);
      notesEl.value = state.settings.notes || '';
    }
    return;
  }

  contentSplit.style.display = 'grid';
  settingsPane.style.display = 'none';

  const items = state?.catalog?.[activeCategory] ?? [];
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          it.summary.toLowerCase().includes(q) ||
          it.details.toLowerCase().includes(q)
      )
    : items;

  listPane.innerHTML = '';
  if (filtered.length === 0) {
    listPane.innerHTML = '<div class="empty">Nenhum item encontrado.</div>';
    detailPane.innerHTML = '<div class="empty">Selecione um item para ver os detalhes.</div>';
    return;
  }

  if (!filtered.some((it) => it.id === selectedItemId)) {
    selectedItemId = filtered[0].id;
  }

  for (const it of filtered) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'list-item' + (it.id === selectedItemId ? ' selected' : '');
    el.innerHTML = `<div class="item-title">${it.title}</div><div class="item-summary">${it.summary}</div>`;
    el.addEventListener('click', () => {
      selectedItemId = it.id;
      render();
    });
    listPane.appendChild(el);
  }

  const current = filtered.find((it) => it.id === selectedItemId) || filtered[0];
  detailPane.innerHTML = `
    <h2>${current.title}</h2>
    <p class="detail-summary">${current.summary}</p>
    <div class="detail-body">${current.details}</div>
  `;
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activeCategory = btn.dataset.cat as Category;
    selectedItemId = null;
    render();
  });
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  render();
});

saveBtn.addEventListener('click', async () => {
  saveBtn.disabled = true;
  saveStatusEl.textContent = 'Salvando configurações no servidor MCP...';
  const hostCapabilities = app.getHostCapabilities() ?? {};
  const ctx = app.getHostContext() ?? {};
  try {
    const res = await app.callServerTool({
      name: 'library_save_settings',
      arguments: {
        settings: {
          logLevel: logLevelEl.value,
          maxConcurrentWorkers: Number(workersEl.value) || 2,
          enableVisualNotifications: notifEl.checked,
          notes: notesEl.value.trim(),
        },
        hostCapabilities,
        hostContext: {
          theme: ctx.theme,
          platform: ctx.platform,
          displayMode: ctx.displayMode,
          locale: ctx.locale,
          timeZone: ctx.timeZone,
        },
      },
    });
    const sc = (res as { structuredContent?: { ok?: boolean; savedAt?: string; settings?: LibrarySettings } })
      ?.structuredContent;
    if (sc?.settings && state) {
      state.settings = sc.settings;
      state.savedAt = sc.savedAt ?? null;
    }
    saveStatusEl.textContent = `Configurações salvas no servidor MCP em ${sc?.savedAt ? new Date(sc.savedAt).toLocaleTimeString('pt-BR') : 'agora'}.`;
  } catch (err) {
    saveStatusEl.textContent = `Erro ao salvar: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    saveBtn.disabled = false;
  }
});

app.ontoolresult = (result) => {
  const sc = (result as { structuredContent?: LibraryState })?.structuredContent;
  if (sc && sc.catalog) {
    state = sc;
    render();
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function boot() {
  await app.connect();
  const ctx = app.getHostContext();
  const caps = app.getHostCapabilities();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const capNames = caps ? Object.keys(caps).filter((k) => Boolean((caps as Record<string, unknown>)[k])) : [];
  metaEl.textContent = `Superfície: global | Tema: ${ctx?.theme ?? '—'} | Capacidades: ${capNames.join(', ') || 'nenhuma'}`;

  // Garante carregamento mesmo se ontoolresult não tiver chegado ainda
  if (!state) {
    try {
      const res = await app.callServerTool({
        name: 'library_get_data',
        arguments: {
          hostCapabilities: caps ?? {},
          hostContext: {
            theme: ctx?.theme,
            platform: ctx?.platform,
            displayMode: ctx?.displayMode,
            locale: ctx?.locale,
            timeZone: ctx?.timeZone,
          },
        },
      });
      const sc = (res as { structuredContent?: LibraryState })?.structuredContent;
      if (sc && sc.catalog) {
        state = sc;
        render();
      }
    } catch {
      // ignore
    }
  }
}

void boot();
