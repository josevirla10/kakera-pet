import { AgentAdapter } from '../types';
import { ActivityHint, NormalizedAgentEvent, NormalizedEventKind } from '../../core/types';

const EVENT_MAP: Record<string, NormalizedEventKind> = {
  SessionStart: 'session_start',
  UserPromptSubmit: 'prompt_submit',
  PreToolUse: 'tool_start',
  PostToolUse: 'tool_end',
  PostToolUseFailure: 'tool_failure',
  PermissionRequest: 'permission_request',
  PermissionDenied: 'permission_denied',
  Elicitation: 'elicitation',
  PreCompact: 'pre_compact',
  PostCompact: 'post_compact',
  SubagentStart: 'subagent_start',
  SubagentStop: 'subagent_stop',
  TaskCompleted: 'task_completed',
  Stop: 'turn_stop',
  StopFailure: 'turn_error',
  Interrupt: 'interrupt',
  SessionEnd: 'session_end'
};

/**
 * Clasifica comandos Bash/PowerShell únicamente en memoria a una etiqueta segura.
 * Nunca conserva ni devuelve el texto del comando ni argumentos sensibles.
 */
export function classifyShellActivity(command: string): ActivityHint | undefined {
  const normalized = command.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  // Revisamos también subcomandos encadenados (ej. "cd repo && git push")
  const segments = normalized.split(/(?:&&|\|\||;|\r?\n)+/).map((s) => s.trim());

  let foundGit = false;
  for (const seg of segments) {
    if (/\bgit\s+commit\b/.test(seg)) {
      return 'git_commit';
    }
    if (/\bgit\s+push\b/.test(seg)) {
      return 'git_push';
    }
    if (/\bgit\s+(pull|fetch)\b/.test(seg)) {
      return 'git_pull';
    }
    if (/^git\b/.test(seg) || /\bgit\s+(status|diff|branch|checkout|switch|merge|rebase|stash|add|log|clone|restore|reset)\b/.test(seg)) {
      foundGit = true;
    }
    if (/\b(npm|yarn|pnpm)\s+(run\s+)?test\b/.test(seg) || /\b(pytest|vitest|jest|mocha|cargo\s+test|go\s+test|dotnet\s+test)\b/.test(seg)) {
      return 'test';
    }
    if (/\b(npm|yarn|pnpm)\s+(run\s+)?build\b/.test(seg) || /\b(tsc|vite\s+build|cargo\s+build|go\s+build|dotnet\s+build)\b/.test(seg)) {
      return 'build';
    }
    if (/\b(npm|pnpm)\s+(install|i|add)\b/.test(seg) || /\byarn\s+(install|add)\b/.test(seg) || /\b(pip|pip3)\s+install\b/.test(seg) || /\bcargo\s+add\b/.test(seg)) {
      return 'install';
    }
    if (/^(docker|docker-compose)\b/.test(seg) || /\bdocker\s+compose\b/.test(seg)) {
      return 'docker';
    }
  }

  return foundGit ? 'git' : undefined;
}

/**
 * Adaptador para eventos de hooks de Claude Code.
 * Descarta explícitamente prompts, argumentos de herramientas, respuestas y mensajes.
 */
export class ClaudeCodeAdapter implements AgentAdapter {
  public readonly id = 'claude-code';
  public readonly displayName = 'Claude Code';

  public normalize(rawPayload: unknown): NormalizedAgentEvent | null {
    if (!rawPayload || typeof rawPayload !== 'object') {
      return null;
    }

    const data = rawPayload as Record<string, unknown>;
    const rawEventName = typeof data.hook_event_name === 'string' ? data.hook_event_name : '';
    const kind = EVENT_MAP[rawEventName];
    if (!kind) {
      return null;
    }

    const sessionId =
      typeof data.session_id === 'string' && data.session_id.trim().length > 0
        ? data.session_id.trim()
        : 'default-session';

    const event: NormalizedAgentEvent = {
      agentId: this.id,
      kind,
      sessionId,
      timestamp: typeof data._kakera_ts === 'number' ? data._kakera_ts : Date.now()
    };

    if (typeof data.cwd === 'string' && data.cwd.trim().length > 0) {
      event.cwd = data.cwd;
    }
    if (typeof data.tool_name === 'string' && data.tool_name.trim().length > 0) {
      event.toolName = data.tool_name;
    }
    if (typeof data.source === 'string' && data.source.trim().length > 0) {
      event.source = data.source;
    }
    if (typeof data.reason === 'string' && data.reason.trim().length > 0) {
      event.reason = data.reason;
    }
    if (typeof data.is_interrupt === 'boolean') {
      event.isInterrupt = data.is_interrupt;
    }
    if (typeof data._kakera_simulated_turn_ms === 'number') {
      event.simulatedTurnDurationMs = data._kakera_simulated_turn_ms;
    }

    // Etiqueta segura opcional según tipo de evento o verbo de consola (sin guardar el comando).
    if (kind === 'tool_start' && (event.toolName === 'Bash' || event.toolName === 'PowerShell')) {
      const toolInput = data.tool_input;
      if (toolInput && typeof toolInput === 'object') {
        const cmd = (toolInput as Record<string, unknown>).command;
        if (typeof cmd === 'string') {
          const hint = classifyShellActivity(cmd);
          if (hint) {
            event.activityHint = hint;
          }
        }
      }
    } else if (kind === 'pre_compact') {
      event.activityHint = 'compact';
    } else if (kind === 'post_compact') {
      event.activityHint = 'compact_done';
    } else if (kind === 'subagent_start') {
      event.activityHint = 'subagent_start';
    } else if (kind === 'subagent_stop') {
      event.activityHint = 'subagent_done';
    } else if (kind === 'task_completed') {
      event.activityHint = 'task_done';
    } else if (kind === 'elicitation') {
      event.activityHint = 'elicitation';
    }

    return event;
  }
}
