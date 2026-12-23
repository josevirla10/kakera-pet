'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ClaudeCodeAdapter, classifyShellActivity } = require('../dist/adapters/claudeCode/adapter');
const { KAKERA_ALL_EVENTS } = require('../dist/adapters/claudeCode/hookConfig');
const { PetStateMachine, mapToolToPetState } = require('../dist/core/stateMachine');
const { loadLocale } = require('../dist/core/i18n');

test('classifyShellActivity detects git, tests, build, install, and docker safely', () => {
  assert.equal(classifyShellActivity('git commit -m "secret commit msg"'), 'git_commit');
  assert.equal(classifyShellActivity('cd my-repo && git push origin main'), 'git_push');
  assert.equal(classifyShellActivity('git pull --rebase'), 'git_pull');
  assert.equal(classifyShellActivity('git status'), 'git');
  assert.equal(classifyShellActivity('npm test'), 'test');
  assert.equal(classifyShellActivity('pytest tests/'), 'test');
  assert.equal(classifyShellActivity('npm run build'), 'build');
  assert.equal(classifyShellActivity('tsc --noEmit'), 'build');
  assert.equal(classifyShellActivity('npm install lodash'), 'install');
  assert.equal(classifyShellActivity('docker compose up -d'), 'docker');
  assert.equal(classifyShellActivity('echo hello'), undefined);
});

test('ClaudeCodeAdapter extracts only safe activityHint and never keeps command text', () => {
  const adapter = new ClaudeCodeAdapter();
  const evt = adapter.normalize({
    hook_event_name: 'PreToolUse',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'git commit -m "SUPER SECRET PASSWORD"' }
  });

  assert.equal(evt.kind, 'tool_start');
  assert.equal(evt.activityHint, 'git_commit');
  assert.equal('tool_input' in evt, false);
  assert.equal(JSON.stringify(evt).includes('SECRET'), false);
});

test('NotebookEdit maps to coding and extra hooks are registered', () => {
  assert.equal(mapToolToPetState('NotebookEdit'), 'coding');
  for (const name of ['Elicitation', 'PreCompact', 'PostCompact', 'SubagentStart', 'SubagentStop', 'TaskCompleted']) {
    assert.ok(KAKERA_ALL_EVENTS.includes(name), `Missing hook event: ${name}`);
  }
});

test('stateMachine shows localized hint phrases for git and extra events', () => {
  const es = loadLocale(process.cwd(), 'es');
  const en = loadLocale(process.cwd(), 'en');
  const adapter = new ClaudeCodeAdapter();
  let now = 10_000;
  const sm = new PetStateMachine({
    now: () => now,
    locale: es,
    scheduleTimer: () => null,
    cancelTimer: () => {}
  });

  sm.handleEvent(adapter.normalize({
    hook_event_name: 'PreToolUse',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'git status' },
    _kakera_ts: now
  }));
  assert.equal(sm.getSnapshot().state, 'terminal');
  assert.equal(sm.getSnapshot().activeHint, 'git');
  assert.ok(es.hints.git.includes(sm.getSnapshot().phrase));

  // Same state (terminal) with new git hint updates phrase immediately
  now += 100;
  sm.handleEvent(adapter.normalize({
    hook_event_name: 'PreToolUse',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'git push origin main' },
    _kakera_ts: now
  }));
  assert.equal(sm.getSnapshot().activeHint, 'git_push');
  assert.ok(es.hints.git_push.includes(sm.getSnapshot().phrase));

  // PreCompact / PostCompact / Elicitation
  sm.setLocale(en);
  now += 1000;
  sm.handleEvent(adapter.normalize({ hook_event_name: 'PreCompact', session_id: 's1', _kakera_ts: now }));
  assert.equal(sm.getSnapshot().state, 'thinking');
  assert.ok(en.hints.compact.includes(sm.getSnapshot().phrase));

  now += 1000;
  sm.handleEvent(adapter.normalize({ hook_event_name: 'PostCompact', session_id: 's1', _kakera_ts: now }));
  assert.equal(sm.getSnapshot().state, 'happy');
  assert.ok(en.hints.compact_done.includes(sm.getSnapshot().phrase));

  now += 100;
  sm.handleEvent(adapter.normalize({ hook_event_name: 'Elicitation', session_id: 's1', _kakera_ts: now }));
  assert.equal(sm.getSnapshot().state, 'needs_you');
  assert.ok(en.hints.elicitation.includes(sm.getSnapshot().phrase));
});
