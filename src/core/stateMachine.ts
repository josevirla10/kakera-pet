import { LocalePack, getDefaultLocalePack } from './i18n';
import { pickPhrase } from './phrases';
import { ActivityHint, NormalizedAgentEvent, PetSnapshot, PetState } from './types';

export interface StateMachineOptions {
  minDwellMs?: number;
  errorDurationMs?: number;
  happyDurationMs?: number;
  celebrateDurationMs?: number;
  greetingDurationMs?: number;
  celebrateThresholdMs?: number;
  sleepTimeoutMs?: number;
  now?: () => number;
  scheduleTimer?: (fn: () => void, delayMs: number) => unknown;
  cancelTimer?: (handle: unknown) => void;
  scopeToWorkspace?: boolean;
  preferredCwd?: string;
  locale?: LocalePack;
}

interface SessionRecord {
  sessionId: string;
  agentId: string;
  cwd?: string;
  state: PetState;
  lastToolName: string | null;
  activeHint: ActivityHint | null;
  turnStartedAt: number | null;
  inTurn: boolean;
  waitingPermission: boolean;
  lastActivityAt: number;
  ended: boolean;
  isFarewell: boolean;
  expiresAt: number | null;
  nextStateAfterExpiry: PetState;
}

interface PendingDisplayState {
  state: PetState;
  sessionId: string | null;
  isFarewell: boolean;
  reasonPhrase?: string;
}

const DEFAULT_MIN_DWELL_MS = 600;
const DEFAULT_ERROR_DURATION_MS = 3_000;
const DEFAULT_HAPPY_DURATION_MS = 2_500;
const DEFAULT_CELEBRATE_DURATION_MS = 3_500;
const DEFAULT_GREETING_DURATION_MS = 2_500;
const DEFAULT_CELEBRATE_THRESHOLD_MS = 20_000;
const DEFAULT_SLEEP_TIMEOUT_MS = 5 * 60 * 1_000;
const ENDED_SESSION_RETENTION_MS = 60 * 60 * 1_000;

function getStatePriority(state: PetState): number {
  switch (state) {
    case 'needs_you':
      return 50;
    case 'error':
      return 40;
    case 'celebrate':
    case 'happy':
      return 30;
    case 'coding':
    case 'reading':
    case 'terminal':
    case 'searching':
    case 'thinking':
      return 20;
    case 'greeting':
      return 15;
    case 'idle':
      return 10;
    case 'sleep':
      return 0;
  }
}

export function mapToolToPetState(toolName?: string): PetState {
  switch (toolName) {
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return 'coding';
    case 'Read':
    case 'Grep':
    case 'Glob':
      return 'reading';
    case 'Bash':
    case 'PowerShell':
      return 'terminal';
    case 'WebSearch':
    case 'WebFetch':
      return 'searching';
    default:
      return 'thinking';
  }
}

function normalizePathForCompare(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export class PetStateMachine {
  private readonly minDwellMs: number;
  private readonly errorDurationMs: number;
  private readonly happyDurationMs: number;
  private readonly celebrateDurationMs: number;
  private readonly greetingDurationMs: number;
  private readonly celebrateThresholdMs: number;
  private sleepTimeoutMs: number;
  private readonly now: () => number;
  private readonly scheduleTimerFn: (fn: () => void, delayMs: number) => unknown;
  private readonly cancelTimerFn: (handle: unknown) => void;
  private scopeToWorkspace: boolean;
  private preferredCwd?: string;
  private locale: LocalePack;

  private readonly sessions = new Map<string, SessionRecord>();
  private readonly listeners = new Set<(snapshot: PetSnapshot) => void>();

  private displayState: PetState = 'idle';
  private displaySessionId: string | null = null;
  private displayPhrase: string;
  private displayIsFarewell = false;
  private lastTransitionAt = 0;
  private lastGlobalActivityAt = 0;
  private clickNonce = 0;
  private pendingDisplay: PendingDisplayState | null = null;
  private timerHandle: unknown = null;

  constructor(options: StateMachineOptions = {}) {
    this.minDwellMs = options.minDwellMs ?? DEFAULT_MIN_DWELL_MS;
    this.errorDurationMs = options.errorDurationMs ?? DEFAULT_ERROR_DURATION_MS;
    this.happyDurationMs = options.happyDurationMs ?? DEFAULT_HAPPY_DURATION_MS;
    this.celebrateDurationMs = options.celebrateDurationMs ?? DEFAULT_CELEBRATE_DURATION_MS;
    this.greetingDurationMs = options.greetingDurationMs ?? DEFAULT_GREETING_DURATION_MS;
    this.celebrateThresholdMs = options.celebrateThresholdMs ?? DEFAULT_CELEBRATE_THRESHOLD_MS;
    this.sleepTimeoutMs = options.sleepTimeoutMs ?? DEFAULT_SLEEP_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
    this.scheduleTimerFn = options.scheduleTimer ?? ((fn, delay) => setTimeout(fn, delay));
    this.cancelTimerFn = options.cancelTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.scopeToWorkspace = options.scopeToWorkspace ?? false;
    this.preferredCwd = options.preferredCwd;
    this.locale = options.locale ?? getDefaultLocalePack();
    this.displayPhrase = pickPhrase(this.locale.phrases.idle, 0);
    this.lastGlobalActivityAt = this.now();
    this.lastTransitionAt = this.lastGlobalActivityAt - this.minDwellMs;
    this.rescheduleNextTimer();
  }

  public setLocale(locale: LocalePack): void {
    this.locale = locale;
    this.displayPhrase = this.displayIsFarewell
      ? pickPhrase(this.locale.farewell)
      : pickPhrase(this.locale.phrases[this.displayState]);
    this.emit();
  }

  public onChange(listener: (snapshot: PetSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public updateConfig(config: {
    sleepTimeoutMs?: number;
    scopeToWorkspace?: boolean;
    preferredCwd?: string;
  }): void {
    if (typeof config.sleepTimeoutMs === 'number' && config.sleepTimeoutMs > 0) {
      this.sleepTimeoutMs = config.sleepTimeoutMs;
    }
    if (typeof config.scopeToWorkspace === 'boolean') {
      this.scopeToWorkspace = config.scopeToWorkspace;
    }
    if (config.preferredCwd !== undefined) {
      this.preferredCwd = config.preferredCwd;
    }
    this.evaluateAndApply(this.now(), false);
    this.rescheduleNextTimer();
  }

  public getSnapshot(): PetSnapshot {
    const activeSessions = Array.from(this.sessions.values()).filter((s) => !s.ended);
    const waitingCount = activeSessions.filter((s) => s.waitingPermission).length;
    const selected = this.displaySessionId ? this.sessions.get(this.displaySessionId) : undefined;

    return {
      state: this.displayState,
      label: this.locale.labels[this.displayState],
      phrase: this.displayPhrase,
      activeSessionId: this.displaySessionId,
      activeAgentId: selected?.agentId ?? null,
      activeToolName: selected?.lastToolName ?? null,
      activeHint: selected?.activeHint ?? null,
      sessionCount: activeSessions.length,
      waitingCount,
      timestamp: this.now(),
      isFarewell: this.displayIsFarewell,
      clickNonce: this.clickNonce
    };
  }

  public handleEvent(event: NormalizedAgentEvent): void {
    const ts = event.timestamp || this.now();
    this.lastGlobalActivityAt = ts;

    // Primero limpiamos expiraciones vencidas hasta este instante
    this.expireDueSessions(ts);

    const session = this.getOrCreateSession(event);
    session.lastActivityAt = ts;
    session.agentId = event.agentId;
    if (event.cwd) {
      session.cwd = event.cwd;
    }

    let immediate = false;
    let customPhrase: string | undefined;

    switch (event.kind) {
      case 'session_start': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = false;
        session.inTurn = false;
        session.turnStartedAt = null;
        session.lastToolName = null;
        session.activeHint = null;
        session.state = 'greeting';
        session.expiresAt = ts + this.greetingDurationMs;
        session.nextStateAfterExpiry = 'idle';
        break;
      }
      case 'prompt_submit': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = false;
        session.inTurn = true;
        session.turnStartedAt = ts;
        session.lastToolName = null;
        session.activeHint = null;
        session.state = 'thinking';
        session.expiresAt = null;
        break;
      }
      case 'tool_start': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = false;
        session.inTurn = true;
        if (session.turnStartedAt === null) {
          session.turnStartedAt = ts;
        }
        session.lastToolName = event.toolName ?? null;
        session.activeHint = event.activityHint ?? null;
        session.state = mapToolToPetState(event.toolName);
        session.expiresAt = null;
        if (session.activeHint) {
          const hintPhrases = this.locale.hints[session.activeHint];
          if (hintPhrases && hintPhrases.length > 0) {
            customPhrase = pickPhrase(hintPhrases);
          }
        }
        break;
      }
      case 'tool_end': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = false;
        session.lastToolName = event.toolName ?? session.lastToolName;
        session.activeHint = null;
        session.state = session.inTurn ? 'thinking' : 'idle';
        session.expiresAt = null;
        break;
      }
      case 'permission_request': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = true;
        session.lastToolName = event.toolName ?? session.lastToolName;
        session.activeHint = null;
        session.state = 'needs_you';
        session.expiresAt = null;
        immediate = true;
        break;
      }
      case 'elicitation': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = true;
        session.activeHint = 'elicitation';
        session.state = 'needs_you';
        session.expiresAt = null;
        customPhrase = pickPhrase(this.locale.hints.elicitation ?? this.locale.phrases.needs_you);
        immediate = true;
        break;
      }
      case 'pre_compact': {
        session.ended = false;
        session.isFarewell = false;
        session.activeHint = 'compact';
        session.state = 'thinking';
        session.expiresAt = null;
        customPhrase = pickPhrase(this.locale.hints.compact ?? this.locale.phrases.thinking);
        break;
      }
      case 'post_compact': {
        session.ended = false;
        session.isFarewell = false;
        session.activeHint = 'compact_done';
        session.state = 'happy';
        session.expiresAt = ts + this.happyDurationMs;
        session.nextStateAfterExpiry = session.inTurn ? 'thinking' : 'idle';
        customPhrase = pickPhrase(this.locale.hints.compact_done ?? this.locale.phrases.happy);
        break;
      }
      case 'subagent_start': {
        session.ended = false;
        session.isFarewell = false;
        session.activeHint = 'subagent_start';
        session.state = 'thinking';
        session.expiresAt = null;
        customPhrase = pickPhrase(this.locale.hints.subagent_start ?? this.locale.phrases.thinking);
        break;
      }
      case 'subagent_stop': {
        session.ended = false;
        session.isFarewell = false;
        session.activeHint = 'subagent_done';
        session.state = 'happy';
        session.expiresAt = ts + 1_800;
        session.nextStateAfterExpiry = session.inTurn ? 'thinking' : 'idle';
        customPhrase = pickPhrase(this.locale.hints.subagent_done ?? this.locale.phrases.happy);
        break;
      }
      case 'task_completed': {
        session.ended = false;
        session.isFarewell = false;
        session.activeHint = 'task_done';
        session.state = 'happy';
        session.expiresAt = ts + 1_800;
        session.nextStateAfterExpiry = session.inTurn ? 'thinking' : 'idle';
        customPhrase = pickPhrase(this.locale.hints.task_done ?? this.locale.phrases.happy);
        break;
      }
      case 'permission_denied': {
        const wasWaiting = session.waitingPermission;
        session.waitingPermission = false;
        session.activeHint = null;
        session.state = session.inTurn ? 'thinking' : 'idle';
        session.expiresAt = null;
        if (wasWaiting) {
          immediate = true;
        }
        break;
      }
      case 'tool_failure': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = false;
        session.lastToolName = event.toolName ?? session.lastToolName;
        session.activeHint = null;
        session.state = 'error';
        session.expiresAt = ts + this.errorDurationMs;
        session.nextStateAfterExpiry = session.inTurn ? 'thinking' : 'idle';
        immediate = true;
        break;
      }
      case 'turn_error': {
        session.ended = false;
        session.isFarewell = false;
        session.waitingPermission = false;
        session.inTurn = false;
        session.turnStartedAt = null;
        session.lastToolName = null;
        session.activeHint = null;
        session.state = 'error';
        session.expiresAt = ts + this.errorDurationMs;
        session.nextStateAfterExpiry = 'idle';
        immediate = true;
        break;
      }
      case 'turn_stop': {
        const turnDuration =
          typeof event.simulatedTurnDurationMs === 'number'
            ? event.simulatedTurnDurationMs
            : session.turnStartedAt !== null
              ? ts - session.turnStartedAt
              : 0;
        session.waitingPermission = false;
        session.inTurn = false;
        session.turnStartedAt = null;
        session.lastToolName = null;
        session.activeHint = null;
        session.isFarewell = false;

        if (turnDuration > this.celebrateThresholdMs) {
          session.state = 'celebrate';
          session.expiresAt = ts + this.celebrateDurationMs;
        } else {
          session.state = 'happy';
          session.expiresAt = ts + this.happyDurationMs;
        }
        session.nextStateAfterExpiry = 'idle';
        break;
      }
      case 'interrupt': {
        session.waitingPermission = false;
        session.inTurn = false;
        session.turnStartedAt = null;
        session.lastToolName = null;
        session.activeHint = null;
        session.isFarewell = false;
        session.state = 'idle';
        session.expiresAt = null;
        immediate = true;
        break;
      }
      case 'session_end': {
        session.waitingPermission = false;
        session.inTurn = false;
        session.turnStartedAt = null;
        session.lastToolName = null;
        session.activeHint = null;
        session.ended = true;
        session.isFarewell = true;
        session.state = 'sleep';
        session.expiresAt = null;
        customPhrase = pickPhrase(this.locale.farewell);
        immediate = true;
        break;
      }
    }

    this.pruneEndedSessions(ts);
    this.evaluateAndApply(ts, immediate, customPhrase);
    this.rescheduleNextTimer();
  }

  public triggerClick(): void {
    this.clickNonce += 1;
    // No pisamos la prioridad ni las alertas críticas; solo actualizamos el globo si no es needs_you/error
    if (this.displayState !== 'needs_you' && this.displayState !== 'error') {
      this.displayPhrase = pickPhrase(this.locale.click);
      if (this.displayState === 'sleep') {
        const ts = this.now();
        this.lastGlobalActivityAt = ts;
        this.displayState = 'idle';
        this.displayIsFarewell = false;
        this.lastTransitionAt = ts;
        this.rescheduleNextTimer();
      }
    }
    this.emit();
  }

  public forceSleepForSimulation(): void {
    const ts = this.now();
    this.lastGlobalActivityAt = ts - this.sleepTimeoutMs - 1;
    for (const s of this.sessions.values()) {
      if (!s.ended && !s.waitingPermission) {
        s.inTurn = false;
        s.state = 'idle';
        s.expiresAt = null;
      }
    }
    this.tick(ts);
  }

  public reset(): void {
    const ts = this.now();
    this.sessions.clear();
    this.pendingDisplay = null;
    this.lastGlobalActivityAt = ts;
    this.lastTransitionAt = ts - this.minDwellMs;
    this.displayState = 'idle';
    this.displaySessionId = null;
    this.displayIsFarewell = false;
    this.displayPhrase = pickPhrase(this.locale.phrases.idle);
    this.rescheduleNextTimer();
    this.emit();
  }

  /**
   * Evalúa vencimientos (error 3 s, celebrate/happy, greeting, dwell time mínimo, sleep 5 min).
   * Expuesto para tests deterministas.
   */
  public tick(nowTs?: number): void {
    const ts = nowTs ?? this.now();
    this.expireDueSessions(ts);
    this.pruneEndedSessions(ts);

    if (this.pendingDisplay && ts - this.lastTransitionAt >= this.minDwellMs) {
      const pending = this.pendingDisplay;
      this.pendingDisplay = null;
      this.applyDisplay(pending.state, pending.sessionId, ts, pending.isFarewell, pending.reasonPhrase);
    } else {
      this.evaluateAndApply(ts, false);
    }

    this.rescheduleNextTimer();
  }

  public dispose(): void {
    if (this.timerHandle !== null) {
      this.cancelTimerFn(this.timerHandle);
      this.timerHandle = null;
    }
    this.listeners.clear();
  }

  private getOrCreateSession(event: NormalizedAgentEvent): SessionRecord {
    const existing = this.sessions.get(event.sessionId);
    if (existing) {
      return existing;
    }
    const created: SessionRecord = {
      sessionId: event.sessionId,
      agentId: event.agentId,
      cwd: event.cwd,
      state: 'idle',
      lastToolName: null,
      activeHint: null,
      turnStartedAt: null,
      inTurn: false,
      waitingPermission: false,
      lastActivityAt: event.timestamp,
      ended: false,
      isFarewell: false,
      expiresAt: null,
      nextStateAfterExpiry: 'idle'
    };
    this.sessions.set(event.sessionId, created);
    return created;
  }

  private expireDueSessions(ts: number): void {
    for (const session of this.sessions.values()) {
      if (session.expiresAt !== null && ts >= session.expiresAt) {
        session.state = session.nextStateAfterExpiry;
        session.expiresAt = null;
        if (session.state === 'idle') {
          session.lastToolName = null;
          session.activeHint = null;
        }
      }
    }
  }

  private pruneEndedSessions(ts: number): void {
    for (const [id, session] of this.sessions.entries()) {
      if (session.ended && ts - session.lastActivityAt > ENDED_SESSION_RETENTION_MS) {
        this.sessions.delete(id);
      }
    }
  }

  private pickTargetSession(ts: number): {
    state: PetState;
    sessionId: string | null;
    isFarewell: boolean;
  } {
    const allSessions = Array.from(this.sessions.values());
    const active = allSessions.filter((s) => !s.ended);

    const matchesWorkspace = (s: SessionRecord): boolean => {
      if (!this.preferredCwd || !s.cwd) {
        return false;
      }
      const normPref = normalizePathForCompare(this.preferredCwd);
      const normCwd = normalizePathForCompare(s.cwd);
      return normCwd === normPref || normCwd.startsWith(normPref + '/');
    };

    const scoped = this.scopeToWorkspace ? active.filter(matchesWorkspace) : active;
    const pool = scoped.length > 0 ? scoped : this.scopeToWorkspace ? [] : active;

    if (pool.length === 0) {
      const mostRecentEnded = allSessions
        .filter((s) => s.ended && s.isFarewell)
        .sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0];
      if (mostRecentEnded && ts - mostRecentEnded.lastActivityAt < 10_000) {
        return { state: 'sleep', sessionId: mostRecentEnded.sessionId, isFarewell: true };
      }
      const shouldSleep = ts - this.lastGlobalActivityAt >= this.sleepTimeoutMs;
      return { state: shouldSleep ? 'sleep' : 'idle', sessionId: null, isFarewell: false };
    }

    pool.sort((a, b) => {
      if (this.preferredCwd) {
        const aMatch = matchesWorkspace(a) ? 1 : 0;
        const bMatch = matchesWorkspace(b) ? 1 : 0;
        if (aMatch !== bMatch) {
          return bMatch - aMatch;
        }
      }
      const prioDiff = getStatePriority(b.state) - getStatePriority(a.state);
      if (prioDiff !== 0) {
        return prioDiff;
      }
      return b.lastActivityAt - a.lastActivityAt;
    });

    const winner = pool[0];
    if (
      winner.state === 'idle' &&
      ts - this.lastGlobalActivityAt >= this.sleepTimeoutMs
    ) {
      return { state: 'sleep', sessionId: winner.sessionId, isFarewell: false };
    }

    return { state: winner.state, sessionId: winner.sessionId, isFarewell: false };
  }

  private evaluateAndApply(ts: number, forceImmediate: boolean, customPhrase?: string): void {
    const target = this.pickTargetSession(ts);

    const changed =
      target.state !== this.displayState ||
      target.sessionId !== this.displaySessionId ||
      target.isFarewell !== this.displayIsFarewell;

    if (!changed) {
      this.pendingDisplay = null;
      if (customPhrase) {
        this.displayPhrase = customPhrase;
        this.emit();
      }
      return;
    }

    const currentPriority = getStatePriority(this.displayState);
    const targetPriority = getStatePriority(target.state);
    const elapsed = ts - this.lastTransitionAt;

    // Prioridad estrictamente mayor, forceImmediate (interrupt/session_end/error/needs_you) o ya pasó dwell mínimo
    if (forceImmediate || targetPriority > currentPriority || elapsed >= this.minDwellMs) {
      this.pendingDisplay = null;
      this.applyDisplay(target.state, target.sessionId, ts, target.isFarewell, customPhrase);
    } else {
      this.pendingDisplay = {
        state: target.state,
        sessionId: target.sessionId,
        isFarewell: target.isFarewell,
        reasonPhrase: customPhrase
      };
    }
  }

  private applyDisplay(
    state: PetState,
    sessionId: string | null,
    ts: number,
    isFarewell: boolean,
    customPhrase?: string
  ): void {
    this.displayState = state;
    this.displaySessionId = sessionId;
    this.displayIsFarewell = isFarewell;
    this.lastTransitionAt = ts;
    this.displayPhrase = customPhrase ?? pickPhrase(this.locale.phrases[state]);
    this.emit();
  }

  private rescheduleNextTimer(): void {
    if (this.timerHandle !== null) {
      this.cancelTimerFn(this.timerHandle);
      this.timerHandle = null;
    }

    const ts = this.now();
    let nextDelay: number | null = null;

    const consider = (targetTs: number) => {
      const delay = Math.max(10, targetTs - ts);
      if (nextDelay === null || delay < nextDelay) {
        nextDelay = delay;
      }
    };

    if (this.pendingDisplay) {
      consider(this.lastTransitionAt + this.minDwellMs);
    }

    for (const session of this.sessions.values()) {
      if (session.expiresAt !== null) {
        consider(session.expiresAt);
      }
    }

    if (this.displayState === 'idle') {
      consider(this.lastGlobalActivityAt + this.sleepTimeoutMs);
    }

    if (nextDelay !== null) {
      this.timerHandle = this.scheduleTimerFn(() => {
        this.timerHandle = null;
        this.tick();
      }, nextDelay);
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
