import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  BuildHookConfigOptions,
  ClaudeHookGroup,
  ClaudeSettings,
  buildKakeraHooksMap,
  isKakeraHookHandler
} from './hookConfig';

export interface MergeFileResult {
  settingsPath: string;
  backupPath: string | null;
  changed: boolean;
  eventsUpdated: number;
}

export function getDefaultClaudeSettingsPath(): string {
  return path.join(os.homedir(), '.claude', 'settings.json');
}

function cloneSettings(settings: ClaudeSettings): ClaudeSettings {
  return JSON.parse(JSON.stringify(settings)) as ClaudeSettings;
}

function stripKakeraFromGroups(groups: unknown): ClaudeHookGroup[] {
  if (!Array.isArray(groups)) {
    return [];
  }
  const next: ClaudeHookGroup[] = [];
  for (const rawGroup of groups) {
    if (!rawGroup || typeof rawGroup !== 'object') {
      continue;
    }
    const group = rawGroup as ClaudeHookGroup;
    if (!Array.isArray(group.hooks)) {
      next.push(group);
      continue;
    }
    const remainingHandlers = group.hooks.filter((h) => !isKakeraHookHandler(h));
    if (remainingHandlers.length > 0) {
      next.push({
        ...group,
        hooks: remainingHandlers
      });
    }
  }
  return next;
}

/**
 * Elimina únicamente los hooks de Kakera Pet preservando el resto de la configuración.
 * Función pura (no muta el objeto recibido).
 */
export function removeKakeraHooks(settings: ClaudeSettings): {
  settings: ClaudeSettings;
  removedCount: number;
} {
  const result = cloneSettings(settings);
  if (!result.hooks || typeof result.hooks !== 'object' || Array.isArray(result.hooks)) {
    return { settings: result, removedCount: 0 };
  }

  let removedCount = 0;
  const nextHooks: Record<string, ClaudeHookGroup[]> = {};

  for (const [eventName, rawGroups] of Object.entries(result.hooks)) {
    if (!Array.isArray(rawGroups)) {
      nextHooks[eventName] = rawGroups;
      continue;
    }
    const beforeCount = rawGroups.reduce(
      (sum, g) => sum + (Array.isArray(g?.hooks) ? g.hooks.length : 0),
      0
    );
    const cleaned = stripKakeraFromGroups(rawGroups);
    const afterCount = cleaned.reduce(
      (sum, g) => sum + (Array.isArray(g?.hooks) ? g.hooks.length : 0),
      0
    );
    removedCount += Math.max(0, beforeCount - afterCount);
    if (cleaned.length > 0) {
      nextHooks[eventName] = cleaned;
    }
  }

  if (Object.keys(nextHooks).length > 0) {
    result.hooks = nextHooks;
  } else {
    delete result.hooks;
  }

  return { settings: result, removedCount };
}

/**
 * Inserta/actualiza de forma idempotente los hooks de Kakera Pet sin perder ningún
 * hook ni ajuste existente del usuario. Función pura (no muta el objeto recibido).
 */
export function mergeKakeraHooks(
  settings: ClaudeSettings,
  options: BuildHookConfigOptions
): ClaudeSettings {
  const { settings: cleaned } = removeKakeraHooks(settings);
  const kakeraMap = buildKakeraHooksMap(options);
  const nextHooks: Record<string, ClaudeHookGroup[]> = cleaned.hooks ? { ...cleaned.hooks } : {};

  for (const [eventName, kakeraGroup] of Object.entries(kakeraMap)) {
    const existing = Array.isArray(nextHooks[eventName]) ? nextHooks[eventName] : [];
    nextHooks[eventName] = [...existing, kakeraGroup];
  }

  return {
    ...cleaned,
    hooks: nextHooks
  };
}

export function hasKakeraHooks(settings: ClaudeSettings): boolean {
  if (!settings.hooks || typeof settings.hooks !== 'object') {
    return false;
  }
  for (const rawGroups of Object.values(settings.hooks)) {
    if (!Array.isArray(rawGroups)) {
      continue;
    }
    for (const group of rawGroups) {
      if (Array.isArray(group?.hooks) && group.hooks.some((h) => isKakeraHookHandler(h))) {
        return true;
      }
    }
  }
  return false;
}

function readSettingsFile(settingsPath: string): { exists: boolean; settings: ClaudeSettings; raw: string } {
  if (!fs.existsSync(settingsPath)) {
    return { exists: false, settings: {}, raw: '' };
  }
  const raw = fs.readFileSync(settingsPath, 'utf8');
  if (raw.trim().length === 0) {
    return { exists: true, settings: {}, raw };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `No se pudo leer "${settingsPath}" como JSON válido (${message}). No se modificó ningún archivo.`
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(
      `El archivo "${settingsPath}" no contiene un objeto JSON en la raíz. No se modificó ningún archivo.`
    );
  }
  return { exists: true, settings: parsed as ClaudeSettings, raw };
}

export function backupSettingsFile(settingsPath: string, timestamp = Date.now()): string | null {
  if (!fs.existsSync(settingsPath)) {
    return null;
  }
  const stamp = new Date(timestamp).toISOString().replace(/[:.]/g, '-');
  let backupPath = `${settingsPath}.kakera-backup-${stamp}.json`;
  let suffix = 1;
  while (fs.existsSync(backupPath)) {
    backupPath = `${settingsPath}.kakera-backup-${stamp}-${suffix}.json`;
    suffix += 1;
  }
  fs.copyFileSync(settingsPath, backupPath);
  return backupPath;
}

function writeJsonAtomic(filePath: string, data: ClaudeSettings): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.kakera-tmp-${process.pid}-${Date.now()}`;
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  fs.writeFileSync(tempPath, serialized, 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function installHooksToFile(
  settingsPath: string,
  options: BuildHookConfigOptions
): MergeFileResult {
  const { exists, settings, raw } = readSettingsFile(settingsPath);
  const merged = mergeKakeraHooks(settings, options);
  const nextRaw = `${JSON.stringify(merged, null, 2)}\n`;
  const changed = !exists || raw !== nextRaw;

  let backupPath: string | null = null;
  if (changed) {
    backupPath = exists ? backupSettingsFile(settingsPath) : null;
    writeJsonAtomic(settingsPath, merged);
  }

  return {
    settingsPath,
    backupPath,
    changed,
    eventsUpdated: Object.keys(buildKakeraHooksMap(options)).length
  };
}

export function uninstallHooksFromFile(settingsPath: string): MergeFileResult {
  const { exists, settings } = readSettingsFile(settingsPath);
  if (!exists) {
    return {
      settingsPath,
      backupPath: null,
      changed: false,
      eventsUpdated: 0
    };
  }

  const { settings: cleaned, removedCount } = removeKakeraHooks(settings);
  if (removedCount === 0) {
    return {
      settingsPath,
      backupPath: null,
      changed: false,
      eventsUpdated: 0
    };
  }

  const backupPath = backupSettingsFile(settingsPath);
  writeJsonAtomic(settingsPath, cleaned);

  return {
    settingsPath,
    backupPath,
    changed: true,
    eventsUpdated: removedCount
  };
}
