import { AgentAdapter } from '../types';
import { NormalizedAgentEvent, NormalizedEventKind } from '../../core/types';

const EVENT_MAP: Record<string, NormalizedEventKind> = {
  SessionStart: 'session_start',
  UserPromptSubmit: 'prompt_submit',
  PreToolUse: 'tool_start',
  PostToolUse: 'tool_end',
  PostToolUseFailure: 'tool_failure',
  PermissionRequest: 'permission_request',
  PermissionDenied: 'permission_denied',
  Stop: 'turn_stop',
  StopFailure: 'turn_error',
  Interrupt: 'interrupt',
  SessionEnd: 'session_end'
};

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

    return event;
  }
}
