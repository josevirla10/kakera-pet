import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { KAKERA_BRIDGE_FILENAME } from './adapters/claudeCode/hookConfig';
import {
  getDefaultClaudeSettingsPath,
  installHooksToFile,
  uninstallHooksFromFile
} from './adapters/claudeCode/settingsMerger';
import { createDefaultAdapterRegistry } from './adapters/registry';
import { listAvailableCharacters, loadCharacterManifest } from './core/characterLoader';
import { listAvailableLocales, loadLocale, resolveCharacterLocale } from './core/i18n';
import { PetStateMachine } from './core/stateMachine';
import { InstanceBus } from './server/instanceBus';
import { getKakeraConfigDir } from './server/runtimeInfo';
import { AnimationMode, PetViewProvider } from './webview/PetViewProvider';

interface SimulationItem extends vscode.QuickPickItem {
  action: 'event' | 'sleep' | 'tour';
  payload?: Record<string, unknown>;
}

let activeBus: InstanceBus | null = null;
let activeMachine: PetStateMachine | null = null;
let tourTimer: ReturnType<typeof setTimeout> | null = null;

function readConfig() {
  const cfg = vscode.workspace.getConfiguration('kakeraPet');
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  return {
    port: cfg.get<number>('port', 47831),
    character: cfg.get<string>('character', 'kakera'),
    language: cfg.get<string>('language', 'es'),
    showShards: cfg.get<boolean>('showShards', true),
    showSpeechBubbles: cfg.get<boolean>('showSpeechBubbles', true),
    showThinkingVerbs: cfg.get<boolean>('showThinkingVerbs', true),
    showPort: cfg.get<boolean>('showPort', false),
    animationMode: cfg.get<AnimationMode>('animationMode', 'spritesheet'),
    scale: cfg.get<number>('scale', 1),
    sleepTimeoutMinutes: cfg.get<number>('sleepTimeoutMinutes', 5),
    scopeToWorkspace: cfg.get<boolean>('scopeToWorkspace', false),
    preferredCwd: workspaceFolder
  };
}

function buildSimulationItems(cwd?: string): SimulationItem[] {
  const baseCwd = cwd ?? process.cwd();
  const simSession = 'sim-session-1';
  const make = (
    label: string,
    description: string,
    payload: Record<string, unknown>
  ): SimulationItem => ({
    label,
    description,
    action: 'event',
    payload: {
      session_id: simSession,
      cwd: baseCwd,
      ...payload
    }
  });

  return [
    {
      label: '$(play) Recorrer todos los estados (demo)',
      description: 'Muestra los 12 estados seguidos (~2.5 s cada uno)',
      action: 'tour'
    },
    make('$(hand) SessionStart', '→ greeting', { hook_event_name: 'SessionStart', source: 'startup' }),
    make('$(comment-discussion) UserPromptSubmit', '→ thinking', { hook_event_name: 'UserPromptSubmit' }),
    make('$(edit) PreToolUse: Edit', '→ coding (teclado)', { hook_event_name: 'PreToolUse', tool_name: 'Edit' }),
    make('$(new-file) PreToolUse: Write', '→ coding (teclado)', { hook_event_name: 'PreToolUse', tool_name: 'Write' }),
    make('$(notebook) PreToolUse: NotebookEdit', '→ coding (notebook)', { hook_event_name: 'PreToolUse', tool_name: 'NotebookEdit' }),
    make('$(book) PreToolUse: Read', '→ reading (página)', { hook_event_name: 'PreToolUse', tool_name: 'Read' }),
    make('$(search) PreToolUse: Grep / Glob', '→ reading (página)', { hook_event_name: 'PreToolUse', tool_name: 'Grep' }),
    make('$(terminal) PreToolUse: Bash', '→ terminal (consola)', { hook_event_name: 'PreToolUse', tool_name: 'Bash' }),
    make('$(git-branch) PreToolUse: git status', '→ terminal + ícono rama Git', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'git status' }
    }),
    make('$(git-commit) PreToolUse: git commit', '→ terminal + ícono commit', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'git commit -m "demo"' }
    }),
    make('$(repo-push) PreToolUse: git push', '→ terminal + flecha push', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'git push origin main' }
    }),
    make('$(repo-pull) PreToolUse: git pull', '→ terminal + flecha pull', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'git pull origin main' }
    }),
    make('$(beaker) PreToolUse: npm test', '→ terminal + matraz pruebas', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' }
    }),
    make('$(gear) PreToolUse: npm run build', '→ terminal + engranaje build', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm run build' }
    }),
    make('$(cloud-download) PreToolUse: npm install', '→ terminal + paquete', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm install' }
    }),
    make('$(server-environment) PreToolUse: docker compose', '→ terminal + contenedores', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'docker compose up -d' }
    }),
    make('$(terminal-powershell) PreToolUse: PowerShell', '→ terminal (consola)', { hook_event_name: 'PreToolUse', tool_name: 'PowerShell' }),
    make('$(globe) PreToolUse: WebSearch', '→ searching (lupa)', { hook_event_name: 'PreToolUse', tool_name: 'WebSearch' }),
    make('$(tools) PreToolUse: otra herramienta', '→ thinking', { hook_event_name: 'PreToolUse', tool_name: 'CustomTool' }),
    make('$(check) PostToolUse', '→ thinking', { hook_event_name: 'PostToolUse', tool_name: 'Edit' }),
    make('$(warning) PermissionRequest', '→ needs_you (! ámbar, fijo)', { hook_event_name: 'PermissionRequest', tool_name: 'Bash' }),
    make('$(question) Elicitation', '→ needs_you (MCP pide respuesta)', { hook_event_name: 'Elicitation' }),
    make('$(circle-slash) PermissionDenied', '→ resuelve needs_you a thinking', { hook_event_name: 'PermissionDenied', tool_name: 'Bash' }),
    make('$(archive) PreCompact', '→ thinking (compactando memoria)', { hook_event_name: 'PreCompact' }),
    make('$(sparkle) PostCompact', '→ happy (memoria despejada)', { hook_event_name: 'PostCompact' }),
    make('$(organization) SubagentStart', '→ thinking (refuerzo iniciado)', { hook_event_name: 'SubagentStart' }),
    make('$(check-all) SubagentStop', '→ happy (refuerzo completado)', { hook_event_name: 'SubagentStop' }),
    make('$(pass) TaskCompleted', '→ happy (tarea completada)', { hook_event_name: 'TaskCompleted' }),
    make('$(error) PostToolUseFailure', '→ error (3 s)', { hook_event_name: 'PostToolUseFailure', tool_name: 'Bash' }),
    make('$(flame) StopFailure', '→ error (3 s)', { hook_event_name: 'StopFailure', error: 'rate_limit' }),
    make('$(smiley) Stop (turno corto ≤ 20 s)', '→ happy → idle', {
      hook_event_name: 'Stop',
      _kakera_simulated_turn_ms: 8_000
    }),
    make('$(sparkle) Stop (turno largo > 20 s)', '→ celebrate → idle', {
      hook_event_name: 'Stop',
      _kakera_simulated_turn_ms: 35_000
    }),
    make('$(debug-stop) Interrupt', '→ idle', { hook_event_name: 'Interrupt', source: 'user', reason: 'stop' }),
    {
      label: '$(watch) 5 min sin actividad',
      description: '→ sleep',
      action: 'sleep'
    },
    make('$(sign-out) SessionEnd', '→ despedida + sleep', { hook_event_name: 'SessionEnd', reason: 'prompt_input_exit' })
  ];
}

function stopTour(): void {
  if (tourTimer) {
    clearTimeout(tourTimer);
    tourTimer = null;
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const cfg = readConfig();
  const adapters = createDefaultAdapterRegistry();
  const claudeAdapter = adapters.getDefault();
  const character = loadCharacterManifest(context.extensionPath, cfg.character);
  const initialLocale = resolveCharacterLocale(
    loadLocale(context.extensionPath, cfg.language),
    character.manifest.id
  );

  const stateMachine = new PetStateMachine({
    sleepTimeoutMs: cfg.sleepTimeoutMinutes * 60 * 1_000,
    scopeToWorkspace: cfg.scopeToWorkspace,
    preferredCwd: cfg.preferredCwd,
    locale: initialLocale
  });
  activeMachine = stateMachine;

  const provider = new PetViewProvider(
    context.extensionUri,
    character,
    stateMachine.getSnapshot(),
    cfg.showSpeechBubbles,
    cfg.showShards,
    cfg.showThinkingVerbs,
    cfg.showPort,
    cfg.animationMode,
    cfg.scale,
    initialLocale.thinkingVerbs,
    initialLocale.ui,
    () => {
      stateMachine.triggerClick();
    }
  );

  const bus = new InstanceBus({
    port: cfg.port,
    adapters,
    onEvent: (event) => {
      stateMachine.handleEvent(event);
    },
    onRoleChange: (role, port) => {
      provider.updateBusStatus(role, port);
    }
  });
  activeBus = bus;

  const unsubState = stateMachine.onChange((snapshot) => {
    provider.updateSnapshot(snapshot);
  });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(PetViewProvider.viewId, provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    {
      dispose: () => {
        stopTour();
        unsubState();
        stateMachine.dispose();
        void bus.dispose();
      }
    }
  );

  // Comando: Simular evento (pasa por el adaptador real de Claude Code -> máquina de estados)
  context.subscriptions.push(
    vscode.commands.registerCommand('kakeraPet.simulateEvent', async () => {
      stopTour();
      const items = buildSimulationItems(readConfig().preferredCwd);
      const selected = await vscode.window.showQuickPick(items, {
        title: 'Kakera Pet: Simular evento de Claude Code',
        placeHolder: 'Elige un evento o inicia el recorrido de los 12 estados'
      });
      if (!selected) {
        return;
      }

      if (selected.action === 'sleep') {
        stateMachine.forceSleepForSimulation();
        return;
      }

      if (selected.action === 'tour') {
        const steps: Array<() => void> = [
          () => runSimPayload({ hook_event_name: 'SessionStart', source: 'startup' }),
          () => runSimPayload({ hook_event_name: 'UserPromptSubmit' }),
          () => runSimPayload({ hook_event_name: 'PreToolUse', tool_name: 'Edit' }),
          () => runSimPayload({ hook_event_name: 'PreToolUse', tool_name: 'Read' }),
          () => runSimPayload({ hook_event_name: 'PreToolUse', tool_name: 'Bash' }),
          () => runSimPayload({ hook_event_name: 'PreToolUse', tool_name: 'WebSearch' }),
          () => runSimPayload({ hook_event_name: 'PermissionRequest', tool_name: 'Bash' }),
          () => runSimPayload({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash' }),
          () => runSimPayload({ hook_event_name: 'Stop', _kakera_simulated_turn_ms: 8_000 }),
          () => runSimPayload({ hook_event_name: 'Stop', _kakera_simulated_turn_ms: 35_000 }),
          () => runSimPayload({ hook_event_name: 'Interrupt', source: 'user', reason: 'stop' }),
          () => stateMachine.forceSleepForSimulation()
        ];

        const runStep = (idx: number) => {
          if (idx >= steps.length) {
            tourTimer = null;
            return;
          }
          steps[idx]();
          const delay = idx === 7 ? 3_200 : 2_600;
          tourTimer = setTimeout(() => runStep(idx + 1), delay);
        };
        runStep(0);
        return;
      }

      if (selected.payload) {
        const normalized = claudeAdapter.normalize(selected.payload);
        if (normalized) {
          stateMachine.handleEvent(normalized);
        }
      }
    }),
    vscode.commands.registerCommand('kakeraPet.installHooks', async () => {
      const settingsPath = getDefaultClaudeSettingsPath();
      const confirm = await vscode.window.showInformationMessage(
        `¿Instalar los hooks de Kakera Pet en "${settingsPath}"? Se hará un backup automático antes de modificarlo y se conservarán tus ajustes existentes.`,
        { modal: true },
        'Instalar'
      );
      if (confirm !== 'Instalar') {
        return;
      }

      try {
        const configDir = getKakeraConfigDir();
        fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
        const bridgeSource = path.join(context.extensionPath, 'dist', 'server', 'sessionStartBridge.js');
        const bridgeDest = path.join(configDir, KAKERA_BRIDGE_FILENAME);
        fs.copyFileSync(bridgeSource, bridgeDest);

        const result = installHooksToFile(settingsPath, {
          port: bus.getPort(),
          token: bus.getToken(),
          bridgeScriptPath: bridgeDest
        });

        const backupMsg = result.backupPath ? ` Backup: ${path.basename(result.backupPath)}.` : '';
        vscode.window.showInformationMessage(
          result.changed
            ? `Kakera Pet instaló ${result.eventsUpdated} hooks en Claude Code.${backupMsg}`
            : 'Los hooks de Kakera Pet ya estaban actualizados.'
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Kakera Pet: error al instalar hooks — ${message}`);
      }
    }),
    vscode.commands.registerCommand('kakeraPet.uninstallHooks', async () => {
      const settingsPath = getDefaultClaudeSettingsPath();
      const confirm = await vscode.window.showInformationMessage(
        `¿Quitar únicamente los hooks de Kakera Pet de "${settingsPath}"? Se hará un backup automático y se conservarán todos tus demás hooks y ajustes.`,
        { modal: true },
        'Quitar'
      );
      if (confirm !== 'Quitar') {
        return;
      }

      try {
        const result = uninstallHooksFromFile(settingsPath);
        const bridgePath = path.join(getKakeraConfigDir(), KAKERA_BRIDGE_FILENAME);
        if (fs.existsSync(bridgePath)) {
          fs.unlinkSync(bridgePath);
        }

        if (!result.changed) {
          vscode.window.showInformationMessage('No se encontraron hooks de Kakera Pet para quitar.');
          return;
        }
        const backupMsg = result.backupPath ? ` Backup: ${path.basename(result.backupPath)}.` : '';
        vscode.window.showInformationMessage(
          `Kakera Pet quitó ${result.eventsUpdated} hooks de Claude Code.${backupMsg}`
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Kakera Pet: error al quitar hooks — ${message}`);
      }
    }),
    vscode.commands.registerCommand('kakeraPet.switchCharacter', async () => {
      const available = listAvailableCharacters(context.extensionPath);
      if (available.length === 0) {
        vscode.window.showWarningMessage('No se encontraron personajes en media/characters/.');
        return;
      }
      const currentId = readConfig().character;
      const items = available.map((c) => ({
        label: c.name,
        description: c.id === currentId ? '(activo)' : c.id,
        detail: c.description,
        characterId: c.id
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: 'Kakera Pet: Cambiar personaje',
        placeHolder: 'Elige el personaje de Kakera Pet'
      });
      if (!picked) {
        return;
      }
      await vscode.workspace
        .getConfiguration('kakeraPet')
        .update('character', picked.characterId, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('kakeraPet.toggleShards', async () => {
      const current = readConfig().showShards;
      await vscode.workspace
        .getConfiguration('kakeraPet')
        .update('showShards', !current, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('kakeraPet.switchLanguage', async () => {
      const locales = listAvailableLocales(context.extensionPath);
      const currentLang = readConfig().language;
      const items = locales.map((loc) => ({
        label: loc.name,
        description: loc.code === currentLang ? `${loc.code} (activo)` : loc.code,
        code: loc.code
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: 'Kakera Pet: Cambiar idioma',
        placeHolder: 'Elige un idioma de media/locales/'
      });
      if (!picked) {
        return;
      }
      await vscode.workspace
        .getConfiguration('kakeraPet')
        .update('language', picked.code, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('kakeraPet.switchAnimationMode', async () => {
      const currentMode = readConfig().animationMode;
      const items: Array<vscode.QuickPickItem & { mode: AnimationMode }> = [
        {
          label: '$(pulse) Sprite sheets (animado)',
          description: currentMode === 'spritesheet' ? 'spritesheet (activo)' : 'spritesheet',
          detail: 'Parpadeo y movimiento por cuadros en los 9 personajes (idle, coding, greeting).',
          mode: 'spritesheet'
        },
        {
          label: '$(file-media) Estático (CSS)',
          description: currentMode === 'static' ? 'static (activo)' : 'static',
          detail: 'Una sola imagen por estado con animación CSS clásica.',
          mode: 'static'
        }
      ];
      const picked = await vscode.window.showQuickPick(items, {
        title: 'Kakera Pet: Cambiar modo de animación',
        placeHolder: 'Elige cómo animar a la mascota'
      });
      if (!picked) {
        return;
      }
      await vscode.workspace
        .getConfiguration('kakeraPet')
        .update('animationMode', picked.mode, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('kakeraPet.switchScale', async () => {
      const currentScale = readConfig().scale;
      const presets: Array<vscode.QuickPickItem & { value: number | 'custom' }> = [
        { label: '$(zoom-out) Muy pequeña', description: '60%', value: 0.6 },
        { label: '$(zoom-out) Pequeña', description: '80%', value: 0.8 },
        { label: '$(circle-filled) Normal', description: '100% (por defecto)', value: 1 },
        { label: '$(zoom-in) Grande', description: '120%', value: 1.2 },
        { label: '$(zoom-in) Muy grande', description: '140%', value: 1.4 },
        { label: '$(zoom-in) Extra grande', description: '160%', value: 1.6 },
        { label: '$(edit) Personalizado…', description: `actual: ${Math.round(currentScale * 100)}%`, value: 'custom' as const }
      ].map((item) => ({
        ...item,
        description:
          typeof item.value === 'number' && Math.abs(item.value - currentScale) < 0.01
            ? `${item.description} (activo)`
            : item.description
      }));
      const picked = await vscode.window.showQuickPick(presets, {
        title: 'Kakera Pet: Cambiar tamaño',
        placeHolder: 'Elige el tamaño del personaje (50% a 180%)'
      });
      if (!picked) {
        return;
      }
      let nextScale: number;
      if (picked.value === 'custom') {
        const raw = await vscode.window.showInputBox({
          title: 'Kakera Pet: Tamaño personalizado',
          prompt: 'Ingresa un porcentaje entre 50 y 180 (por ejemplo, 115) o un factor entre 0.5 y 1.8',
          value: String(Math.round(currentScale * 100)),
          validateInput: (val) => {
            const n = Number(val.replace('%', '').trim());
            if (!Number.isFinite(n)) {
              return 'Ingresa un número válido.';
            }
            const factor = n > 10 ? n / 100 : n;
            if (factor < 0.5 || factor > 1.8) {
              return 'El valor debe estar entre 50% y 180% (0.5 a 1.8).';
            }
            return null;
          }
        });
        if (!raw) {
          return;
        }
        const n = Number(raw.replace('%', '').trim());
        nextScale = Number((n > 10 ? n / 100 : n).toFixed(2));
      } else {
        nextScale = picked.value;
      }
      await vscode.workspace
        .getConfiguration('kakeraPet')
        .update('scale', nextScale, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('kakeraPet.resetState', () => {
      stopTour();
      stateMachine.reset();
    }),
    vscode.workspace.onDidChangeConfiguration(async (e) => {
      if (!e.affectsConfiguration('kakeraPet')) {
        return;
      }
      const next = readConfig();
      stateMachine.updateConfig({
        sleepTimeoutMs: next.sleepTimeoutMinutes * 60 * 1_000,
        scopeToWorkspace: next.scopeToWorkspace,
        preferredCwd: next.preferredCwd
      });
      provider.updateShowSpeechBubbles(next.showSpeechBubbles);
      provider.updateShowShards(next.showShards);
      provider.updateShowThinkingVerbs(next.showThinkingVerbs);
      provider.updateShowPort(next.showPort);
      provider.updateAnimationMode(next.animationMode);
      provider.updatePetScale(next.scale);
      if (e.affectsConfiguration('kakeraPet.language') || e.affectsConfiguration('kakeraPet.character')) {
        const nextChar = loadCharacterManifest(context.extensionPath, next.character);
        const nextLocale = resolveCharacterLocale(
          loadLocale(context.extensionPath, next.language),
          nextChar.manifest.id
        );
        provider.updateThinkingVerbs(nextLocale.thinkingVerbs);
        provider.updateUiStrings(nextLocale.ui);
        stateMachine.setLocale(nextLocale);
        if (e.affectsConfiguration('kakeraPet.character')) {
          provider.updateCharacter(nextChar);
        }
      }
      if (e.affectsConfiguration('kakeraPet.port')) {
        await bus.restart(next.port);
      }
    })
  );

  function runSimPayload(payload: Record<string, unknown>): void {
    const normalized = claudeAdapter.normalize({
      session_id: 'sim-tour',
      cwd: readConfig().preferredCwd ?? process.cwd(),
      ...payload
    });
    if (normalized) {
      stateMachine.handleEvent(normalized);
    }
  }

  await bus.start();
}

export async function deactivate(): Promise<void> {
  stopTour();
  if (activeMachine) {
    activeMachine.dispose();
    activeMachine = null;
  }
  if (activeBus) {
    await activeBus.dispose();
    activeBus = null;
  }
}
