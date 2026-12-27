import * as vscode from 'vscode';
import { LoadedCharacter, poseFilesExist } from '../core/characterLoader';
import { LocaleUiStrings } from '../core/i18n';
import { PetSnapshot, PetState } from '../core/types';
import { BusRole } from '../server/instanceBus';
import { buildPetWebviewHtml } from './htmlBuilder';

interface ResolvedCharacterPayload {
  id: string;
  name: string;
  japaneseName?: string;
  renderMode: 'placeholder' | 'sprites';
  placeholderVariant?: 'crystal' | 'dev' | 'aoi' | 'haru' | 'sora' | 'rin' | 'toto';
  palette: Record<string, string>;
  canvas: { width: number; height: number; baselineY: number };
  poseUrls: Partial<Record<PetState, string>>;
  shardUrls: string[];
  shardVariantUrls: Partial<Record<'happy' | 'error' | 'alert', string>>;
}

export class PetViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewId = 'kakeraPet.view';

  private view: vscode.WebviewView | null = null;
  private lastSnapshot: PetSnapshot;
  private character: LoadedCharacter;
  private showSpeechBubbles: boolean;
  private showShards: boolean;
  private showThinkingVerbs: boolean;
  private thinkingVerbs: readonly string[];
  private uiStrings: LocaleUiStrings;
  private busRole: BusRole = 'stopped';
  private serverPort = 47831;
  private readonly onClick: () => void;

  constructor(
    private readonly extensionUri: vscode.Uri,
    character: LoadedCharacter,
    initialSnapshot: PetSnapshot,
    showSpeechBubbles: boolean,
    showShards: boolean,
    showThinkingVerbs: boolean,
    thinkingVerbs: readonly string[],
    uiStrings: LocaleUiStrings,
    onClick: () => void
  ) {
    this.character = character;
    this.lastSnapshot = initialSnapshot;
    this.showSpeechBubbles = showSpeechBubbles;
    this.showShards = showShards;
    this.showThinkingVerbs = showThinkingVerbs;
    this.thinkingVerbs = thinkingVerbs;
    this.uiStrings = uiStrings;
    this.onClick = onClick;
  }

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.title = this.character.manifest.name;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')]
    };

    webviewView.webview.html = buildPetWebviewHtml(webviewView.webview, this.extensionUri);

    webviewView.webview.onDidReceiveMessage((message: unknown) => {
      if (!message || typeof message !== 'object') {
        return;
      }
      const msg = message as { type?: string };
      if (msg.type === 'ready') {
        this.pushInit();
      } else if (msg.type === 'click') {
        this.onClick();
      }
    });

    webviewView.onDidDispose(() => {
      if (this.view === webviewView) {
        this.view = null;
      }
    });
  }

  public updateSnapshot(snapshot: PetSnapshot): void {
    this.lastSnapshot = snapshot;
    if (!this.view) {
      return;
    }
    void this.view.webview.postMessage({
      type: 'state',
      snapshot,
      showSpeechBubbles: this.showSpeechBubbles,
      showShards: this.showShards,
      showThinkingVerbs: this.showThinkingVerbs,
      thinkingVerbs: this.thinkingVerbs,
      uiStrings: this.uiStrings,
      busRole: this.busRole,
      serverPort: this.serverPort
    });
  }

  public updateCharacter(character: LoadedCharacter): void {
    this.character = character;
    if (this.view) {
      this.view.title = character.manifest.name;
    }
    this.pushInit();
  }

  public updateShowSpeechBubbles(enabled: boolean): void {
    this.showSpeechBubbles = enabled;
    this.updateSnapshot(this.lastSnapshot);
  }

  public updateShowShards(enabled: boolean): void {
    this.showShards = enabled;
    this.updateSnapshot(this.lastSnapshot);
  }

  public updateShowThinkingVerbs(enabled: boolean): void {
    this.showThinkingVerbs = enabled;
    this.updateSnapshot(this.lastSnapshot);
  }

  public updateThinkingVerbs(verbs: readonly string[]): void {
    this.thinkingVerbs = verbs;
    this.updateSnapshot(this.lastSnapshot);
  }

  public updateUiStrings(uiStrings: LocaleUiStrings): void {
    this.uiStrings = uiStrings;
    this.updateSnapshot(this.lastSnapshot);
  }

  public updateBusStatus(role: BusRole, port: number): void {
    this.busRole = role;
    this.serverPort = port;
    this.updateSnapshot(this.lastSnapshot);
  }

  private pushInit(): void {
    if (!this.view) {
      return;
    }
    const webview = this.view.webview;
    const useSprites = poseFilesExist(this.character);
    const charUri = vscode.Uri.file(this.character.directory);

    const poseUrls: Partial<Record<PetState, string>> = {};
    const shardUrls: string[] = [];
    const shardVariantUrls: Partial<Record<'happy' | 'error' | 'alert', string>> = {};

    if (useSprites) {
      for (const [stateKey, pose] of Object.entries(this.character.manifest.poses)) {
        poseUrls[stateKey as PetState] = webview
          .asWebviewUri(vscode.Uri.joinPath(charUri, pose.image))
          .toString();
      }
      for (const shardPath of this.character.manifest.shards.default) {
        shardUrls.push(
          webview.asWebviewUri(vscode.Uri.joinPath(charUri, shardPath)).toString()
        );
      }
      const variants = this.character.manifest.shards.variants ?? {};
      for (const [key, relPath] of Object.entries(variants)) {
        if (relPath) {
          shardVariantUrls[key as 'happy' | 'error' | 'alert'] = webview
            .asWebviewUri(vscode.Uri.joinPath(charUri, relPath))
            .toString();
        }
      }
    }

    const payload: ResolvedCharacterPayload = {
      id: this.character.manifest.id,
      name: this.character.manifest.name,
      japaneseName: this.character.manifest.japaneseName,
      renderMode: useSprites ? 'sprites' : 'placeholder',
      placeholderVariant: this.character.manifest.placeholderVariant ?? 'crystal',
      palette: this.character.manifest.palette,
      canvas: this.character.manifest.canvas,
      poseUrls,
      shardUrls,
      shardVariantUrls
    };

    void webview.postMessage({
      type: 'init',
      character: payload,
      snapshot: this.lastSnapshot,
      showSpeechBubbles: this.showSpeechBubbles,
      showShards: this.showShards,
      showThinkingVerbs: this.showThinkingVerbs,
      thinkingVerbs: this.thinkingVerbs,
      uiStrings: this.uiStrings,
      busRole: this.busRole,
      serverPort: this.serverPort
    });
  }
}
