import * as fs from 'fs';
import * as path from 'path';
import { ActivityHint, PetState, STATE_LABELS } from './types';
import { CLICK_PHRASES, FAREWELL_PHRASES, STATE_PHRASES } from './phrases';

export interface LocaleUiStrings {
  stageAriaLabel: string;
  sessionSingular: string;
  sessionPlural: string;
  synced: string;
  placeholder: string;
}

export interface CharacterLocaleOverrides {
  labels?: Partial<Record<PetState, string>>;
  phrases?: Partial<Record<PetState, readonly string[]>>;
  hints?: Partial<Record<ActivityHint, readonly string[]>>;
  farewell?: readonly string[];
  click?: readonly string[];
  thinkingVerbs?: readonly string[];
}

export interface LocalePack {
  code: string;
  name: string;
  labels: Record<PetState, string>;
  phrases: Record<PetState, readonly string[]>;
  hints: Partial<Record<ActivityHint, readonly string[]>>;
  farewell: readonly string[];
  click: readonly string[];
  thinkingVerbs: readonly string[];
  ui: LocaleUiStrings;
  characters?: Record<string, CharacterLocaleOverrides>;
}

const FALLBACK_HINTS: Partial<Record<ActivityHint, readonly string[]>> = {
  git_commit: ['¡Guardando cambios en Git!'],
  git_push: ['¡Subiendo cambios al repositorio!'],
  git_pull: ['Actualizando desde el remoto...'],
  git: ['Trabajando con Git.'],
  test: ['Corriendo pruebas...'],
  build: ['Compilando el proyecto...'],
  install: ['Instalando dependencias...'],
  docker: ['Gestionando contenedores...'],
  compact: ['Compactando la memoria...'],
  compact_done: ['¡Memoria despejada!'],
  subagent_start: ['¡Llamando un refuerzo!'],
  subagent_done: ['¡Refuerzo completado!'],
  task_done: ['¡Tarea completada!'],
  elicitation: ['Una herramienta necesita tu respuesta.']
};

const FALLBACK_THINKING_VERBS: readonly string[] = [
  'Ordenando piezas...',
  'Conectando neuronas...',
  'Negociando con el compilador...',
  'Desenredando cables...',
  'Alineando píxeles invisibles...'
];

const FALLBACK_UI: LocaleUiStrings = {
  stageAriaLabel: 'Kakera, haz clic para saludar',
  sessionSingular: '1 sesión',
  sessionPlural: '{count} sesiones',
  synced: 'sincronizada',
  placeholder: 'placeholder'
};

export function getDefaultLocalePack(): LocalePack {
  return {
    code: 'es',
    name: 'Español (Latino neutro)',
    labels: { ...STATE_LABELS },
    phrases: { ...STATE_PHRASES },
    hints: { ...FALLBACK_HINTS },
    farewell: [...FAREWELL_PHRASES],
    click: [...CLICK_PHRASES],
    thinkingVerbs: [...FALLBACK_THINKING_VERBS],
    ui: { ...FALLBACK_UI }
  };
}

function normalizeLocalePack(raw: Partial<LocalePack>, fallbackCode: string): LocalePack {
  const base = getDefaultLocalePack();
  return {
    code: typeof raw.code === 'string' && raw.code.trim().length > 0 ? raw.code.trim() : fallbackCode,
    name: typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : fallbackCode,
    labels: { ...base.labels, ...(raw.labels ?? {}) },
    phrases: { ...base.phrases, ...(raw.phrases ?? {}) },
    hints: { ...base.hints, ...(raw.hints ?? {}) },
    farewell: Array.isArray(raw.farewell) && raw.farewell.length > 0 ? raw.farewell : base.farewell,
    click: Array.isArray(raw.click) && raw.click.length > 0 ? raw.click : base.click,
    thinkingVerbs:
      Array.isArray(raw.thinkingVerbs) && raw.thinkingVerbs.length > 0
        ? raw.thinkingVerbs
        : base.thinkingVerbs,
    ui: { ...base.ui, ...(raw.ui ?? {}) },
    characters: raw.characters && typeof raw.characters === 'object' ? raw.characters : {}
  };
}

/**
 * Aplica la voz/personalidad del personaje activo sobre el paquete de idioma,
 * manteniendo el fallback general para cualquier estado no personalizado.
 */
export function resolveCharacterLocale(pack: LocalePack, characterId: string): LocalePack {
  const safeId = characterId.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
  const overrides = pack.characters?.[safeId];
  if (!overrides) {
    return pack;
  }
  return {
    ...pack,
    labels: { ...pack.labels, ...(overrides.labels ?? {}) },
    phrases: { ...pack.phrases, ...(overrides.phrases ?? {}) },
    hints: { ...pack.hints, ...(overrides.hints ?? {}) },
    farewell: Array.isArray(overrides.farewell) && overrides.farewell.length > 0 ? overrides.farewell : pack.farewell,
    click: Array.isArray(overrides.click) && overrides.click.length > 0 ? overrides.click : pack.click,
    thinkingVerbs:
      Array.isArray(overrides.thinkingVerbs) && overrides.thinkingVerbs.length > 0
        ? [...pack.thinkingVerbs, ...overrides.thinkingVerbs]
        : pack.thinkingVerbs
  };
}

/**
 * Carga un paquete de idioma desde `media/locales/<code >.json`.
 * Agregar un idioma nuevo solo requiere añadir un archivo JSON allí.
 */
export function loadLocale(extensionPath: string, languageCode: string): LocalePack {
  const safeCode = languageCode.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'es';
  const candidates = [safeCode, 'es', 'en'];

  for (const code of candidates) {
    const filePath = path.join(extensionPath, 'media', 'locales', `${code}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<LocalePack>;
        return normalizeLocalePack(raw, code);
      } catch {
        // continuar con el siguiente fallback
      }
    }
  }

  return getDefaultLocalePack();
}

export function listAvailableLocales(extensionPath: string): Array<{ code: string; name: string }> {
  const localesDir = path.join(extensionPath, 'media', 'locales');
  if (!fs.existsSync(localesDir)) {
    return [{ code: 'es', name: 'Español (Latino neutro)' }];
  }

  const result: Array<{ code: string; name: string }> = [];
  for (const entry of fs.readdirSync(localesDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) {
      continue;
    }
    const code = entry.name.slice(0, -5);
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, entry.name), 'utf8')) as Partial<LocalePack>;
      result.push({
        code: typeof parsed.code === 'string' && parsed.code.trim().length > 0 ? parsed.code.trim() : code,
        name: typeof parsed.name === 'string' && parsed.name.trim().length > 0 ? parsed.name.trim() : code
      });
    } catch {
      // ignorar archivos JSON inválidos
    }
  }

  return result.sort((a, b) => a.code.localeCompare(b.code));
}
