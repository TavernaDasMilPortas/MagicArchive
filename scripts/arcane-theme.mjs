import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ARCANE_COLOR_CUSTOMIZATIONS = Object.freeze({
  'titleBar.activeBackground': '#141622',
  'titleBar.activeForeground': '#ece2c6',
  'titleBar.inactiveBackground': '#10121b',
  'activityBar.background': '#171928',
  'activityBar.foreground': '#e6c572',
  'activityBarBadge.background': '#8c6239',
  'activityBarBadge.foreground': '#fff8e7',
  'sideBar.background': '#131521',
  'sideBar.foreground': '#ded4b8',
  'sideBar.border': '#383028',
  'statusBar.background': '#1a1d2e',
  'statusBar.foreground': '#e6c572',
  'panel.background': '#12141f',
  'panel.border': '#383028',
  'tab.activeBorderTop': '#d4af37',
  'focusBorder': '#d4af37'
});

export const ARCANE_EDITOR_FONT = "'Cascadia Code', 'JetBrains Mono', Consolas, monospace";

export const DESKTOP_APP_THEME_LIMITATION =
  'Antigravity 2.0 desktop app exposes only built-in Appearance mode and conversation width in Settings UI; custom workbench.colorCustomizations and editor.fontFamily apply to Antigravity IDE settings.json and inside the MagicArchive MCP App portal.';

/**
 * Strips // line comments, block comments and trailing commas from JSONC safely outside strings.
 */
export function parseJsoncSettings(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  if (!text.trim()) return {};
  let out = '';
  let inString = false;
  let escapeNext = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (escapeNext) {
        escapeNext = false;
      } else if (ch === '\\') {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    out += ch;
  }

  // Strip trailing commas before } or ] outside strings
  let cleaned = '';
  inString = false;
  escapeNext = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      cleaned += ch;
      if (escapeNext) escapeNext = false;
      else if (ch === '\\') escapeNext = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      cleaned += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) j++;
      if (out[j] === '}' || out[j] === ']') continue;
    }
    cleaned += ch;
  }

  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Error('INVALID_SETTINGS_JSON_OBJECT');
  }
  return parsed;
}

function writeAtomicUtf8(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(tmp, content, 'utf8');
  renameSync(tmp, filePath);
}

export function applyArcaneTheme({ settingsPath, enable = true, includeFont = true } = {}) {
  if (!settingsPath) throw Error('SETTINGS_PATH_REQUIRED');
  const fullSettings = resolve(settingsPath);
  const backupPath = `${fullSettings}.magicarchive.bak`;
  const statePath = `${fullSettings}.magicarchive-theme.json`;

  mkdirSync(dirname(fullSettings), { recursive: true });
  const existingRaw = existsSync(fullSettings) ? readFileSync(fullSettings, 'utf8') : null;
  const settings = existingRaw ? parseJsoncSettings(existingRaw) : {};

  if (!existsSync(backupPath) && existingRaw !== null) {
    writeAtomicUtf8(backupPath, existingRaw);
  }

  let priorState = null;
  if (existsSync(statePath)) {
    try {
      priorState = JSON.parse(readFileSync(statePath, 'utf8'));
    } catch {
      priorState = null;
    }
  }

  if (enable) {
    const existingColors =
      settings['workbench.colorCustomizations'] &&
      typeof settings['workbench.colorCustomizations'] === 'object' &&
      !Array.isArray(settings['workbench.colorCustomizations'])
        ? { ...settings['workbench.colorCustomizations'] }
        : {};

    // Preserve baseline values only if not already enabled by MagicArchive (idempotent)
    const previousColors =
      priorState?.state === 'arcane_palette_enabled' && priorState?.previousValues?.colorCustomizations
        ? priorState.previousValues.colorCustomizations
        : Object.fromEntries(
            Object.keys(ARCANE_COLOR_CUSTOMIZATIONS).map(key => [
              key,
              Object.hasOwn(existingColors, key)
                ? { existed: true, value: existingColors[key] }
                : { existed: false }
            ])
          );

    const hadColorObject =
      priorState?.state === 'arcane_palette_enabled' && typeof priorState?.previousValues?.hadColorObject === 'boolean'
        ? priorState.previousValues.hadColorObject
        : Object.hasOwn(settings, 'workbench.colorCustomizations');

    const previousFont =
      priorState?.state === 'arcane_palette_enabled' && priorState?.previousValues?.editorFontFamily
        ? priorState.previousValues.editorFontFamily
        : Object.hasOwn(settings, 'editor.fontFamily')
        ? { existed: true, value: settings['editor.fontFamily'] }
        : { existed: false };

    for (const [key, hex] of Object.entries(ARCANE_COLOR_CUSTOMIZATIONS)) {
      existingColors[key] = hex;
    }
    settings['workbench.colorCustomizations'] = existingColors;
    if (includeFont) {
      settings['editor.fontFamily'] = ARCANE_EDITOR_FONT;
    }

    writeAtomicUtf8(fullSettings, JSON.stringify(settings, null, 2) + '\n');
    const stateDoc = {
      schemaVersion: 2,
      state: 'arcane_palette_enabled',
      reversible: true,
      settingsPath: fullSettings,
      appliedColorKeys: Object.keys(ARCANE_COLOR_CUSTOMIZATIONS),
      appliedFont: Boolean(includeFont),
      ideSupported: true,
      desktopAppLimitation: DESKTOP_APP_THEME_LIMITATION,
      previousValues: {
        hadColorObject,
        colorCustomizations: previousColors,
        editorFontFamily: previousFont
      },
      updatedAt: new Date().toISOString()
    };
    writeAtomicUtf8(statePath, JSON.stringify(stateDoc, null, 2) + '\n');
    return {
      ok: true,
      theme: 'arcane_palette_enabled',
      reversible: true,
      settingsPath: fullSettings,
      statePath,
      appliedColorKeysCount: Object.keys(ARCANE_COLOR_CUSTOMIZATIONS).length,
      appliedFont: Boolean(includeFont),
      desktopAppLimitation: DESKTOP_APP_THEME_LIMITATION
    };
  }

  // Disable / revert ONLY MagicArchive-managed keys while keeping all other user settings intact
  if (priorState?.previousValues) {
    const colors =
      settings['workbench.colorCustomizations'] &&
      typeof settings['workbench.colorCustomizations'] === 'object' &&
      !Array.isArray(settings['workbench.colorCustomizations'])
        ? { ...settings['workbench.colorCustomizations'] }
        : {};
    for (const [key, prev] of Object.entries(priorState.previousValues.colorCustomizations ?? {})) {
      if (colors[key] !== ARCANE_COLOR_CUSTOMIZATIONS[key] && priorState.state !== 'arcane_palette_enabled') continue;
      if (prev?.existed) colors[key] = prev.value;
      else delete colors[key];
    }
    if (Object.keys(colors).length > 0 || priorState.previousValues.hadColorObject) {
      settings['workbench.colorCustomizations'] = colors;
    } else {
      delete settings['workbench.colorCustomizations'];
    }

    if (priorState.appliedFont) {
      const prevFont = priorState.previousValues.editorFontFamily;
      if (prevFont?.existed) settings['editor.fontFamily'] = prevFont.value;
      else delete settings['editor.fontFamily'];
    }
    writeAtomicUtf8(fullSettings, JSON.stringify(settings, null, 2) + '\n');
  } else if (existingRaw !== null) {
    // Strip known Arcane palette keys cleanly even without prior state file
    const colors =
      settings['workbench.colorCustomizations'] && typeof settings['workbench.colorCustomizations'] === 'object'
        ? { ...settings['workbench.colorCustomizations'] }
        : {};
    for (const key of Object.keys(ARCANE_COLOR_CUSTOMIZATIONS)) {
      if (colors[key] === ARCANE_COLOR_CUSTOMIZATIONS[key]) delete colors[key];
    }
    if (Object.keys(colors).length) settings['workbench.colorCustomizations'] = colors;
    else delete settings['workbench.colorCustomizations'];
    if (settings['editor.fontFamily'] === ARCANE_EDITOR_FONT) delete settings['editor.fontFamily'];
    writeAtomicUtf8(fullSettings, JSON.stringify(settings, null, 2) + '\n');
  }

  const nextState = {
    schemaVersion: 2,
    state: 'restored_default',
    reversible: true,
    settingsPath: fullSettings,
    ideSupported: true,
    desktopAppLimitation: DESKTOP_APP_THEME_LIMITATION,
    updatedAt: new Date().toISOString()
  };
  writeAtomicUtf8(statePath, JSON.stringify(nextState, null, 2) + '\n');
  return {
    ok: true,
    theme: 'restored_default',
    reversible: true,
    settingsPath: fullSettings,
    statePath,
    desktopAppLimitation: DESKTOP_APP_THEME_LIMITATION
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = name => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const settingsPath =
    flag('--settings') ||
    (process.env.APPDATA
      ? resolve(process.env.APPDATA, 'Antigravity', 'User', 'settings.json')
      : resolve(process.env.HOME || '.', '.config', 'Antigravity', 'User', 'settings.json'));
  const disable = args.includes('--disable');
  const includeFont = !args.includes('--no-font');
  try {
    console.log(JSON.stringify(applyArcaneTheme({ settingsPath, enable: !disable, includeFont }), null, 2));
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exit(1);
  }
}
