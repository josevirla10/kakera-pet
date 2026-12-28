export type PetState =
  | 'idle'
  | 'thinking'
  | 'coding'
  | 'reading'
  | 'terminal'
  | 'searching'
  | 'needs_you'
  | 'error'
  | 'happy'
  | 'celebrate'
  | 'sleep'
  | 'greeting';

export type NormalizedEventKind =
  | 'session_start'
  | 'prompt_submit'
  | 'tool_start'
  | 'tool_end'
  | 'tool_failure'
  | 'permission_request'
  | 'permission_denied'
  | 'elicitation'
  | 'pre_compact'
  | 'post_compact'
  | 'subagent_start'
  | 'subagent_stop'
  | 'task_completed'
  | 'turn_stop'
  | 'turn_error'
  | 'interrupt'
  | 'session_end';

export type ActivityHint =
  | 'git_commit'
  | 'git_push'
  | 'git_pull'
  | 'git'
  | 'test'
  | 'build'
  | 'install'
  | 'docker'
  | 'compact'
  | 'compact_done'
  | 'subagent_start'
  | 'subagent_done'
  | 'task_done'
  | 'elicitation';

/**
 * Evento agnóstico al agente. Nunca contiene prompts, código, comandos ni salidas de herramientas.
 */
export interface NormalizedAgentEvent {
  agentId: string;
  kind: NormalizedEventKind;
  sessionId: string;
  timestamp: number;
  cwd?: string;
  toolName?: string;
  activityHint?: ActivityHint;
  source?: string;
  reason?: string;
  isInterrupt?: boolean;
  /** Permite simular un turno largo en tests o desde "Simular evento". */
  simulatedTurnDurationMs?: number;
}

export interface PetSnapshot {
  state: PetState;
  label: string;
  phrase: string;
  activeSessionId: string | null;
  activeAgentId: string | null;
  activeToolName: string | null;
  activeHint: ActivityHint | null;
  sessionCount: number;
  waitingCount: number;
  timestamp: number;
  isFarewell: boolean;
  clickNonce: number;
}

export interface CharacterPoseManifest {
  image: string;
  label: string;
  animation: string;
  sheet?: string;
  frames?: number;
  fps?: number;
  playback?: 'loop' | 'blink';
}

export interface CharacterManifest {
  id: string;
  name: string;
  japaneseName?: string;
  studio?: string;
  version: string;
  description?: string;
  renderMode: 'placeholder' | 'sprites';
  placeholderVariant?: 'crystal' | 'dev' | 'aoi' | 'haru' | 'sora' | 'rin' | 'toto';
  palette: Record<string, string>;
  canvas: {
    width: number;
    height: number;
    baselineY: number;
  };
  poses: Record<PetState, CharacterPoseManifest>;
  shards: {
    default: string[];
    variants?: Partial<Record<'happy' | 'error' | 'alert', string>>;
  };
}

export const ALL_PET_STATES: readonly PetState[] = [
  'idle',
  'thinking',
  'coding',
  'reading',
  'terminal',
  'searching',
  'needs_you',
  'error',
  'happy',
  'celebrate',
  'sleep',
  'greeting'
] as const;

export const STATE_LABELS: Record<PetState, string> = {
  idle: 'En espera',
  thinking: 'Pensando',
  coding: 'Programando',
  reading: 'Leyendo',
  terminal: 'En la terminal',
  searching: 'Buscando',
  needs_you: '¡Te necesita!',
  error: 'Ups, error',
  happy: 'Contenta',
  celebrate: '¡Logrado!',
  sleep: 'Durmiendo',
  greeting: 'Saludando'
};
