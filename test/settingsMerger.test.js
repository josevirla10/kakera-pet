'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  KAKERA_ALL_EVENTS,
  isKakeraHookHandler,
  normalizePosixPath
} = require('../dist/adapters/claudeCode/hookConfig');
const {
  hasKakeraHooks,
  installHooksToFile,
  mergeKakeraHooks,
  removeKakeraHooks,
  uninstallHooksFromFile
} = require('../dist/adapters/claudeCode/settingsMerger');
const { ClaudeCodeAdapter } = require('../dist/adapters/claudeCode/adapter');

const OPTS = {
  port: 47831,
  token: 'test-token-abcdef123456',
  bridgeScriptPath: 'C:\\Users\\Chipidev\\.kakera-pet\\kakera-session-start.js'
};

test('mergeKakeraHooks is pure, uses exec form for SessionStart and http for the rest', () => {
  const input = { model: 'sonnet', permissions: { allow: ['Read'] } };
  const snapshotBefore = JSON.stringify(input);

  const merged = mergeKakeraHooks(input, OPTS);
  assert.equal(JSON.stringify(input), snapshotBefore);
  assert.equal(merged.model, 'sonnet');
  assert.deepEqual(merged.permissions, { allow: ['Read'] });

  // SessionStart: command async en exec form con ruta POSIX
  const sessionStart = merged.hooks.SessionStart[0].hooks[0];
  assert.equal(sessionStart.type, 'command');
  assert.equal(sessionStart.command, 'node');
  assert.equal(sessionStart.async, true);
  assert.equal(sessionStart.timeout, 2);
  assert.deepEqual(sessionStart.args, [normalizePosixPath(OPTS.bridgeScriptPath)]);

  // SessionEnd: timeout 1s para respetar presupuesto de 1.5s
  const sessionEnd = merged.hooks.SessionEnd[0].hooks[0];
  assert.equal(sessionEnd.type, 'http');
  assert.equal(sessionEnd.timeout, 1);
  assert.equal(sessionEnd.onFailure, 'continue');
  assert.equal(sessionEnd.headers['X-Kakera-Token'], OPTS.token);

  assert.equal(Object.keys(merged.hooks).length, KAKERA_ALL_EVENTS.length);
});

test('isKakeraHookHandler strictly ignores user localhost hooks and unrelated commands', () => {
  assert.equal(
    isKakeraHookHandler({ type: 'http', url: 'http://127.0.0.1:9999/event' }),
    false
  );
  assert.equal(
    isKakeraHookHandler({ type: 'http', url: 'http://127.0.0.1:47831/other?client=kakera-pet' }),
    false
  );
  assert.equal(
    isKakeraHookHandler({ type: 'command', command: 'node', args: ['/tmp/my-script.js'] }),
    false
  );
  assert.equal(
    isKakeraHookHandler({ type: 'http', url: 'http://127.0.0.1:47831/event?agent=claude-code&client=kakera-pet' }),
    true
  );
  assert.equal(
    isKakeraHookHandler({ type: 'command', command: 'node', args: ['/home/u/.kakera-pet/kakera-session-start.js'] }),
    true
  );
});

test('merge and remove preserve mixed matcher groups and delete empty hooks key', () => {
  const withoutHooks = { theme: 'dark' };
  const installed = mergeKakeraHooks(withoutHooks, OPTS);
  const removed = removeKakeraHooks(installed);
  assert.equal('hooks' in removed.settings, false);
  assert.deepEqual(removed.settings, withoutHooks);

  const mixed = {
    hooks: {
      PreToolUse: [
        {
          matcher: 'Edit',
          hooks: [
            { type: 'command', command: 'echo user-hook' },
            { type: 'http', url: 'http://127.0.0.1:47831/event?agent=claude-code&client=kakera-pet' }
          ]
        }
      ]
    }
  };
  const mergedMixed = mergeKakeraHooks(mixed, { ...OPTS, port: 49000 });
  assert.equal(mergedMixed.hooks.PreToolUse[0].hooks.length, 1);
  assert.equal(mergedMixed.hooks.PreToolUse[0].hooks[0].command, 'echo user-hook');
  assert.equal(mergedMixed.hooks.PreToolUse[1].hooks[0].url, 'http://127.0.0.1:49000/event?agent=claude-code&client=kakera-pet');

  const cleaned = removeKakeraHooks(mergedMixed).settings;
  assert.equal(cleaned.hooks.PreToolUse.length, 1);
  assert.equal(cleaned.hooks.PreToolUse[0].hooks[0].command, 'echo user-hook');
  assert.equal(hasKakeraHooks(cleaned), false);
});

test('installHooksToFile and uninstallHooksFromFile handle backup, idempotency, missing, and invalid JSON', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kakera-test-'));
  try {
    // Archivo inexistente
    const newPath = path.join(tmpDir, 'nested', 'settings.json');
    const rNew = installHooksToFile(newPath, OPTS);
    assert.equal(rNew.changed, true);
    assert.equal(rNew.backupPath, null);
    assert.equal(fs.existsSync(newPath), true);

    // Reinstalación idéntica no reescribe ni duplica
    const rSame = installHooksToFile(newPath, OPTS);
    assert.equal(rSame.changed, false);

    // Archivo con configuración previa -> backup y restauración exacta
    const existingPath = path.join(tmpDir, 'existing.json');
    const original = { env: { A: '1' }, permissions: { deny: ['Bash(rm -rf *)'] } };
    fs.writeFileSync(existingPath, JSON.stringify(original, null, 2) + '\n', 'utf8');
    const rInstall = installHooksToFile(existingPath, OPTS);
    assert.equal(rInstall.changed, true);
    assert.ok(rInstall.backupPath && fs.existsSync(rInstall.backupPath));

    const rRemove = uninstallHooksFromFile(existingPath);
    assert.equal(rRemove.changed, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(existingPath, 'utf8')), original);

    // JSON inválido no se modifica
    const badPath = path.join(tmpDir, 'bad.json');
    fs.writeFileSync(badPath, '{not json', 'utf8');
    assert.throws(() => installHooksToFile(badPath, OPTS));
    assert.equal(fs.readFileSync(badPath, 'utf8'), '{not json');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ClaudeCodeAdapter strips sensitive fields and maps PermissionDenied', () => {
  const adapter = new ClaudeCodeAdapter();
  const normalized = adapter.normalize({
    hook_event_name: 'PreToolUse',
    session_id: 'abc',
    cwd: '/repo',
    tool_name: 'Edit',
    prompt: 'SECRET',
    tool_input: { file_path: '/secret.ts', content: 'TOP SECRET' },
    tool_response: 'SECRET RESULT',
    last_assistant_message: 'SECRET REPLY',
    error_details: 'SECRET ERROR'
  });

  assert.equal(normalized.kind, 'tool_start');
  assert.equal(normalized.toolName, 'Edit');
  assert.equal('prompt' in normalized, false);
  assert.equal('tool_input' in normalized, false);
  assert.equal('tool_response' in normalized, false);
  assert.equal('last_assistant_message' in normalized, false);
  assert.equal('error_details' in normalized, false);

  const denied = adapter.normalize({
    hook_event_name: 'PermissionDenied',
    session_id: 'abc',
    tool_name: 'Bash'
  });
  assert.equal(denied.kind, 'permission_denied');
});
