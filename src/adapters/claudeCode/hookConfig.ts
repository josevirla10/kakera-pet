export interface ClaudeCommandHookHandler {
  type: 'command';
  command: string;
  args: string[];
  async?: boolean;
  timeout?: number;
}

export interface ClaudeHttpHookHandler {
  type: 'http';
  url: string;
  headers?: Record<string, string>;
  timeout?: number;
  onFailure?: 'continue' | 'block';
}

export type ClaudeHookHandler =
  | ClaudeCommandHookHandler
  | ClaudeHttpHookHandler
  | Record<string, unknown>;

export interface ClaudeHookGroup {
  matcher?: string;
  hooks: ClaudeHookHandler[];
}

export interface ClaudeSettings {
  hooks?: Record<string, ClaudeHookGroup[]>;
  [key: string]: unknown;
}

export const KAKERA_CLIENT_QUERY = 'client=kakera-pet';
export const KAKERA_BRIDGE_FILENAME = 'kakera-session-start.js';
export const KAKERA_TOKEN_HEADER = 'X-Kakera-Token';

/**
 * Eventos de Claude Code que admiten `type: "http"` según la documentación oficial.
 * `SessionStart` se configura aparte como `command` async en exec form.
 */
export const KAKERA_HTTP_EVENTS: ReadonlyArray<{ event: string; timeout: number }> = [
  { event: 'UserPromptSubmit', timeout: 2 },
  { event: 'PreToolUse', timeout: 2 },
  { event: 'PostToolUse', timeout: 2 },
  { event: 'PostToolUseFailure', timeout: 2 },
  { event: 'PermissionRequest', timeout: 2 },
  { event: 'PermissionDenied', timeout: 2 },
  { event: 'Elicitation', timeout: 2 },
  { event: 'PreCompact', timeout: 2 },
  { event: 'PostCompact', timeout: 2 },
  { event: 'SubagentStart', timeout: 2 },
  { event: 'SubagentStop', timeout: 2 },
  { event: 'TaskCompleted', timeout: 2 },
  { event: 'Stop', timeout: 2 },
  { event: 'StopFailure', timeout: 2 },
  { event: 'Interrupt', timeout: 2 },
  // SessionEnd tiene un presupuesto por defecto de 1.5 s
  { event: 'SessionEnd', timeout: 1 }
];

export const KAKERA_ALL_EVENTS: readonly string[] = [
  'SessionStart',
  ...KAKERA_HTTP_EVENTS.map((e) => e.event)
];

export interface BuildHookConfigOptions {
  port: number;
  token: string;
  bridgeScriptPath: string;
}

export function buildKakeraEventUrl(port: number): string {
  return `http://127.0.0.1:${port}/event?agent=claude-code&${KAKERA_CLIENT_QUERY}`;
}

export function normalizePosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

export function buildKakeraHooksMap(
  options: BuildHookConfigOptions
): Record<string, ClaudeHookGroup> {
  const url = buildKakeraEventUrl(options.port);
  const normalizedBridge = normalizePosixPath(options.bridgeScriptPath);
  const map: Record<string, ClaudeHookGroup> = {
    SessionStart: {
      hooks: [
        {
          type: 'command',
          command: 'node',
          args: [normalizedBridge],
          async: true,
          timeout: 2
        }
      ]
    }
  };

  for (const { event, timeout } of KAKERA_HTTP_EVENTS) {
    map[event] = {
      hooks: [
        {
          type: 'http',
          url,
          headers: {
            [KAKERA_TOKEN_HEADER]: options.token
          },
          timeout,
          onFailure: 'continue'
        }
      ]
    };
  }

  return map;
}

/**
 * Identifica estrictamente un handler creado por Kakera Pet para no tocar jamás
 * otros hooks del usuario (incluso si apuntan a otro servicio en localhost).
 */
export function isKakeraHookHandler(handler: unknown): boolean {
  if (!handler || typeof handler !== 'object') {
    return false;
  }
  const h = handler as Record<string, unknown>;

  if (h.type === 'http' && typeof h.url === 'string') {
    try {
      const parsed = new URL(h.url);
      return (
        parsed.hostname === '127.0.0.1' &&
        parsed.pathname === '/event' &&
        parsed.searchParams.get('client') === 'kakera-pet'
      );
    } catch {
      return false;
    }
  }

  if (h.type === 'command') {
    if (Array.isArray(h.args)) {
      return h.args.some(
        (arg) => typeof arg === 'string' && arg.replace(/\\/g, '/').endsWith(`/${KAKERA_BRIDGE_FILENAME}`)
          || arg === KAKERA_BRIDGE_FILENAME
      );
    }
    if (typeof h.command === 'string') {
      return h.command.includes(KAKERA_BRIDGE_FILENAME);
    }
  }

  return false;
}
