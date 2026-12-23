'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PetStateMachine, mapToolToPetState } = require('../dist/core/stateMachine');

function createHarness(options = {}) {
  let nowMs = 1_000_000;
  const timers = [];
  const snapshots = [];

  const sm = new PetStateMachine({
    minDwellMs: 600,
    errorDurationMs: 3_000,
    happyDurationMs: 2_500,
    celebrateDurationMs: 3_500,
    greetingDurationMs: 2_500,
    celebrateThresholdMs: 20_000,
    sleepTimeoutMs: 5 * 60 * 1_000,
    now: () => nowMs,
    scheduleTimer: (fn, delay) => {
      const handle = { fn, runAt: nowMs + delay, cancelled: false };
      timers.push(handle);
      return handle;
    },
    cancelTimer: (handle) => {
      if (handle) {
        handle.cancelled = true;
      }
    },
    ...options
  });

  sm.onChange((snap) => snapshots.push(snap));

  const advance = (ms) => {
    nowMs += ms;
    sm.tick(nowMs);
  };

  const send = (kind, extra = {}) => {
    sm.handleEvent({
      agentId: 'claude-code',
      kind,
      sessionId: extra.sessionId ?? 's1',
      timestamp: nowMs,
      ...extra
    });
  };

  return {
    sm,
    snapshots,
    advance,
    send,
    getNow: () => nowMs,
    state: () => sm.getSnapshot().state
  };
}

test('mapToolToPetState maps every documented tool group', () => {
  assert.equal(mapToolToPetState('Edit'), 'coding');
  assert.equal(mapToolToPetState('Write'), 'coding');
  assert.equal(mapToolToPetState('Read'), 'reading');
  assert.equal(mapToolToPetState('Grep'), 'reading');
  assert.equal(mapToolToPetState('Glob'), 'reading');
  assert.equal(mapToolToPetState('Bash'), 'terminal');
  assert.equal(mapToolToPetState('PowerShell'), 'terminal');
  assert.equal(mapToolToPetState('WebSearch'), 'searching');
  assert.equal(mapToolToPetState('WebFetch'), 'searching');
  assert.equal(mapToolToPetState('CustomUnknownTool'), 'thinking');
  assert.equal(mapToolToPetState(undefined), 'thinking');
});

test('SessionStart greets and returns to idle after greeting duration', () => {
  const h = createHarness();
  h.send('session_start');
  assert.equal(h.state(), 'greeting');
  h.advance(2_499);
  assert.equal(h.state(), 'greeting');
  h.advance(1);
  assert.equal(h.state(), 'idle');
});

test('Stop produces happy on short turn (<=20s) and celebrate on long turn (>20s)', () => {
  const h = createHarness();
  h.send('prompt_submit');
  assert.equal(h.state(), 'thinking');

  h.advance(20_000);
  h.send('turn_stop');
  assert.equal(h.state(), 'happy');
  h.advance(2_500);
  assert.equal(h.state(), 'idle');

  h.send('prompt_submit');
  h.advance(20_001);
  h.send('turn_stop');
  assert.equal(h.state(), 'celebrate');
  h.advance(3_500);
  assert.equal(h.state(), 'idle');
});

test('PostToolUseFailure shows error for 3s then returns to thinking mid-turn', () => {
  const h = createHarness();
  h.send('prompt_submit');
  h.advance(1_000);
  h.send('tool_start', { toolName: 'Bash' });
  assert.equal(h.state(), 'terminal');

  h.send('tool_failure', { toolName: 'Bash' });
  assert.equal(h.state(), 'error');
  h.advance(2_999);
  assert.equal(h.state(), 'error');
  h.advance(1);
  assert.equal(h.state(), 'thinking');
});

test('StopFailure shows error for 3s then returns to idle', () => {
  const h = createHarness();
  h.send('prompt_submit');
  h.send('turn_error');
  assert.equal(h.state(), 'error');
  h.advance(3_000);
  assert.equal(h.state(), 'idle');
});

test('minimum dwell time prevents rapid flicker between same-priority tools', () => {
  const h = createHarness();
  h.send('tool_start', { toolName: 'Edit' });
  assert.equal(h.state(), 'coding');

  // Llega otro tool dentro de los 600 ms -> no cambia de golpe
  h.advance(200);
  h.send('tool_start', { toolName: 'Read' });
  assert.equal(h.state(), 'coding');

  // Al cumplirse 600 ms desde la última transición se aplica el último pendiente
  h.advance(200);
  h.send('tool_start', { toolName: 'Bash' });
  assert.equal(h.state(), 'coding');

  h.advance(200);
  assert.equal(h.state(), 'terminal');
});

test('priority order: needs_you > error > celebrate/happy > work > idle', () => {
  const h = createHarness();
  h.send('tool_start', { toolName: 'Edit' });
  assert.equal(h.state(), 'coding');

  // Higher priority preempts immediately even inside dwell time
  h.advance(100);
  h.send('permission_request', { toolName: 'Bash' });
  assert.equal(h.state(), 'needs_you');

  // Error from another session cannot override needs_you
  h.send('tool_failure', { sessionId: 's2', toolName: 'Bash' });
  assert.equal(h.state(), 'needs_you');

  // PermissionDenied resolves needs_you and now s2's error is visible
  h.send('permission_denied', { sessionId: 's1', toolName: 'Bash' });
  assert.equal(h.state(), 'error');
});

test('Interrupt resets immediately to idle and clears waiting permission', () => {
  const h = createHarness();
  h.send('permission_request', { toolName: 'Bash' });
  assert.equal(h.state(), 'needs_you');

  h.send('interrupt');
  assert.equal(h.state(), 'idle');
  assert.equal(h.sm.getSnapshot().waitingCount, 0);
});

test('5 minutes of inactivity transitions to sleep unless waiting permission', () => {
  const h = createHarness();
  h.advance(5 * 60 * 1_000 - 1);
  assert.equal(h.state(), 'idle');
  h.advance(1);
  assert.equal(h.state(), 'sleep');

  // Click wakes from sleep
  h.sm.triggerClick();
  assert.equal(h.state(), 'idle');

  // needs_you stays awake even after 10 minutes
  h.send('permission_request', { toolName: 'Bash' });
  h.advance(10 * 60 * 1_000);
  assert.equal(h.state(), 'needs_you');
});

test('SessionEnd says farewell and enters sleep', () => {
  const h = createHarness();
  h.send('session_start');
  h.send('session_end');
  const snap = h.sm.getSnapshot();
  assert.equal(snap.state, 'sleep');
  assert.equal(snap.isFarewell, true);
  assert.equal(snap.sessionCount, 0);
});

test('workspace scoping normalizes Windows and POSIX paths', () => {
  const h = createHarness({
    scopeToWorkspace: true,
    preferredCwd: 'C:\\Users\\Dev\\MyRepo'
  });

  h.send('tool_start', { sessionId: 'other', cwd: '/tmp/unrelated', toolName: 'Edit' });
  assert.equal(h.state(), 'idle');

  h.send('tool_start', { sessionId: 'mine', cwd: 'c:/users/dev/myrepo/src', toolName: 'Read' });
  assert.equal(h.state(), 'reading');
});

test('click increments nonce without clobbering needs_you or error', () => {
  const h = createHarness();
  h.send('permission_request', { toolName: 'Bash' });
  const before = h.sm.getSnapshot();
  h.sm.triggerClick();
  const after = h.sm.getSnapshot();
  assert.equal(after.state, 'needs_you');
  assert.equal(after.phrase, before.phrase);
  assert.equal(after.clickNonce, before.clickNonce + 1);
});
