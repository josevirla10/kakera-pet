import * as crypto from 'crypto';
import * as vscode from 'vscode';

export function buildPetWebviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri
): string {
  const nonce = crypto.randomBytes(16).toString('base64');
  const stylesUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'webview', 'styles.css')
  );
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'webview', 'main.js')
  );

  const csp = [
    `default-src 'none'`,
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Kakera Pet</title>
  <link rel="stylesheet" href="${stylesUri}" />
</head>
<body>
  <main id="app" class="app" data-state="idle" data-render="placeholder" data-shards="on">
    <div id="speech-bubble" class="speech-bubble" role="status" aria-live="polite" hidden>
      <span id="speech-text"></span>
    </div>

    <button id="pet-stage" class="pet-stage" type="button" aria-label="Kakera, haz clic para saludar">
      <div class="ambient-glow" aria-hidden="true"></div>
      <div id="character-layer" class="character-layer"></div>
      <div id="shard-layer" class="shard-layer" aria-hidden="true"></div>
      <div id="fx-layer" class="fx-layer" aria-hidden="true"></div>
      <div class="ground-shadow" aria-hidden="true"></div>
    </button>

    <footer class="hud">
      <div class="status-pill">
        <span class="status-dot" aria-hidden="true"></span>
        <span id="state-label">En espera</span>
      </div>
      <div id="verb-line" class="verb-line" aria-live="polite" hidden></div>
      <div id="meta-line" class="meta-line"></div>
    </footer>
  </main>

  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
