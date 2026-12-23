# Kakera Pet — Contexto y estado actual

Última actualización: `2026-12-23 01:55` (UTC-3) · Repo privado: `https://github.com/josevirla10/kakera-pet` · Instalada: `kakeralabs.kakera-pet@0.2.4`

## Identidad y decisiones confirmadas
- **Producto**: Kakera Pet (*Kakera Pet for Claude Code*)
- **Repo / ID**: `kakera-pet` (`c:\Users\Chipidev\Projects\Kakera-pet`, aún sin `git init`)
- **Publisher (provisorio, confirmar antes de empaquetar `.vsix`)**: `kakeralabs`
- **Prefijo comandos/settings**: `kakeraPet` · Categoría paleta: `Kakera Pet`
- **Objetivo**: Extensión de VS Code que reacciona en tiempo real a **Claude Code** (no Antigravity), con arquitectura de adaptadores desacoplada (`src/adapters/`).
- **Seguridad y cero tokens**: Servidor solo en `127.0.0.1`, token en header `X-Kakera-Token` (`timingSafeEqual`), respuesta `204` vacía, `onFailure: "continue"`, nunca guarda ni envía prompts, código ni salidas.
- **Extra aprobado**: se incluyó el evento `PermissionDenied` para resolver `needs_you` en modo auto.
- **README (Fase 5)**: aclarar que es un proyecto no oficial sin afiliación con Anthropic.

## Verificación oficial de hooks de Claude Code
Fuente verificada: `https://code.claude.com/docs/en/hooks.md`
- **`SessionStart`**: **solo** admite `command` y `mcp_tool` (no `http`) → usar `type: "command"`, `async: true`, `timeout: 2`, *exec form* (`"command": "node", "args": ["<ruta>/kakera-session-start.js"]`) para compatibilidad Windows/Linux.
- **Resto** (`UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `PermissionDenied`, `Stop`, `StopFailure`, `Interrupt`, `SessionEnd`): admiten `type: "http"` con `onFailure: "continue"`, `timeout: 2` (`timeout: 1` en `SessionEnd`, presupuesto por defecto 1.5 s).
- **`Interrupt`**: requiere Claude Code `v2.1.335+`; ignora `async`, por eso `http` con timeout corto es ideal.
- **`PermissionRequest`**: no incluye `tool_use_id`; se resuelve al llegar `PostToolUse`, `PostToolUseFailure`, `PermissionDenied` o `Interrupt`.
- **Headers**: se envía `X-Kakera-Token` directo (evita requerir env vars en terminal/VS Code).

## Estado por fases
- [x] **Fase 1**: Plan, verificación de hooks, estructura y hoja de referencia de `kakera`.
- [x] **Fase 2**: Extensión compilando y funcionando en Extension Host (`F5`), servidor HTTP `127.0.0.1`, bus multi-ventana (hub + SSE follower), máquina de estados completa, frases rioplatenses, clic, `Kakera Pet: Simular evento` (incluye recorrido demo), `Kakera Pet: Cambiar personaje`, `Kakera Pet: Reiniciar estado`.
- [x] **Fase 3**: Bridge `SessionStart` (`src/server/sessionStartBridge.ts`), `hookConfig.ts`, `settingsMerger.ts` (backup + merge/unmerge idempotente en Windows/Linux), comandos `Kakera Pet: Instalar hooks` y `Kakera Pet: Quitar hooks`. Verificado contra un `settings.json` temporal (`PHASE3_VERIFY_OK`, nunca se tocó el real).
- [x] **Fase 4 (`kakera-dev` completa)**: `kakera-dev` tiene las **12/12 poses PNG únicas** + 3 fragmentos y 3 variantes (`happy`, `error`, `alert`), todos con alfa real y `green_leak=0`. *(Opcional: generar las 12 poses de `kakera` original turquesa).*
- [x] **Fase 5**: Tests unitarios (`node:test`, 25/25 OK), `README.md`, `LICENSE`, logo `media/icons/kakera-logo.png`, i18n (`es` latino neutro + `en`), toggle de cristales (`kakeraPet.showShards`), detección segura en memoria de `git`/`test`/`build`/`install`/`docker` + `NotebookEdit` + 6 hooks extra (`Elicitation`, `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `TaskCompleted`), íconos FX animados propios para todos ellos y `error`, 36 opciones en `Simular evento`, y paquete **`kakera-pet-0.2.4.vsix`** instalado en VS Code y pusheado a GitHub privado (`6893fd1`).

## Inventario de personajes (`media/characters/`)

### `kakera` (principal y por defecto, `renderMode: "sprites"` — reemplazó al diseño turquesa inicial)
- **Referencia**: `media/characters/kakera/reference-sheet.png` (boceto del usuario).
- **Paleta**: `#2A2240`, `#7F77DD`, `#B86CFF`, `#4DA3FF`, `#F5F5FF`.
- **Poses PNG listas (12/12 únicas)** (`512x512`, fondo `#00FF00` removido, `corners_alpha=[0,0,0,0]`, `green_leak=0`):
  `idle`, `thinking`, `coding`, `reading`, `terminal`, `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
- **Fragmentos PNG listos** (`192x192`, `green_leak=0`):
  `shard-large.png`, `shard-medium.png`, `shard-small.png`, `shard-happy.png`, `shard-error.png`, `shard-alert.png`.

### Nuevos personajes de Kakera Labs (hojas individuales listas en `reference-sheet.png`, `renderMode: "placeholder"` hasta reset de Nano Banana ~`04:57 -03:00`)
- **`aoi`** — Ingeniera de Sistemas (`#0F172A`, `#3B82F6`, `#06B6D4`, `#E0E7FF`, `#94A3B8`) · `media/characters/aoi/reference-sheet.png` (chroma `#00FF00`).
- **`haru`** — Artista & Creadora (`#7F77DD`, `#EC4899`, `#FBBF24`, `#FDE68A`, `#F5F3FF`) · `media/characters/haru/reference-sheet.png` (chroma `#00FF00`).
- **`sora`** — Operadora de Proyectos (`#7A0F18`, `#E53935`, `#FF8A3D`, `#FFC857`, `#1F2330`) · `media/characters/sora/reference-sheet.png` (chroma `#00FF00`). *(Nota: la ficha indica inspiración en Evangelion/Asuka y parche `02` — revisar si se publica en marketplace público).*
- **`rin`** — Analista de Datos (`#2A1D3F`, `#6A3FC9`, `#B388FF`, `#E9D8FF`, `#FFFFFF`) · `media/characters/rin/reference-sheet.png` (chroma `#00FF00`).

## Archivos clave
- `package.json` — comandos, config (`kakeraPet.character` default: `"kakera-dev"`), `main: "./dist/extension.js"`.
- `src/extension.ts` — activación, comandos, recarga de config.
- `src/core/stateMachine.ts` — prioridades, dwell time (600 ms), `error` 3 s, `Stop > 20 s` → `celebrate`, `sleep` 5 min, multi-sesión.
- `src/core/characterLoader.ts` — `loadCharacterManifest`, `poseFilesExist`, `listAvailableCharacters`.
- `src/adapters/claudeCode/adapter.ts` — normalización de payloads sin contenido sensible.
- `src/adapters/claudeCode/hookConfig.ts` — 1 `command` async (`SessionStart`) + 10 `http` (`onFailure: "continue"`, `client=kakera-pet`).
- `src/adapters/claudeCode/settingsMerger.ts` — backup con timestamp, escritura atómica, merge/unmerge idempotente y protección contra JSON inválido.
- `src/server/sessionStartBridge.ts` — bridge standalone para `SessionStart` (`exit 0`, sin stdout/stderr).
- `src/server/localServer.ts` · `instanceBus.ts` · `runtimeInfo.ts` — servidor loopback autenticado + multi-ventana SSE.
- `src/webview/PetViewProvider.ts` · `htmlBuilder.ts` — webview con CSP estricta.
- `media/webview/main.js` · `styles.css` — render de sprites/placeholders, capas de fragmentos, animaciones CSS + `prefers-reduced-motion`.
- `test/stateMachine.test.js` · `test/settingsMerger.test.js` — 17 tests unitarios con `node:test`.
- `README.md` — documentación completa (incluye aviso de proyecto no oficial sin afiliación con Anthropic).
- `tools/cutout_sprite.py` — extractor de fondo croma verde con flood-fill, despill, alineación de baseline y verificación alfa.

## Verificación realizada
- `npm test` (`tsc -p ./` + `node --test test/*.test.js`): **17/17 pasaron** (`82 ms`).
- Fix incluido en `src/core/stateMachine.ts`: `PermissionDenied` libera `needs_you` de inmediato cuando la sesión estaba esperando permiso.
- `node --check media/webview/main.js`: OK.
- Verificación en vivo en VS Code (`v0.2.0`): `kakera` renderiza sus sprites reales en la barra lateral, recibe sesiones en `:47831`, y pasó sola a `Durmiendo` (`sleep`) con `Zzz` y cristales apagados al cumplirse los 5 min sin actividad.
- Smoke test `LocalEventServer` + `ClaudeCodeAdapter` + `PetStateMachine`: `SMOKE_OK { port: 54000, events: 6 }`.
- Verificación Fase 3 contra `settings.json` temporal y `sessionStartBridge.js` (abierto y cerrado): `PHASE3_VERIFY_OK { events: 11, backupCreated: true, bridgeOpenOk: true, bridgeClosedOk: true }`.
- `poseFilesExist` para `kakera-dev`: `true`.
- Todos los PNG de `kakera-dev`: `corners_alpha=[0,0,0,0]`, `green_leak=0`.

## Próximo paso sugerido al retomar
1. Ejecutar **`Kakera Pet: Instalar hooks`** una vez (idempotente, con backup) para sumar los 6 hooks nuevos (`Elicitation`, `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `TaskCompleted`) a `~/.claude/settings.json` y probar en vivo con Claude Code.
2. Después de las **`04:57 -03:00`** (reinicio de Nano Banana), generar los sprites PNG reales (`idle` primero → 11 poses + 3 fragmentos sobre `#00FF00`) para **`aoi`**, **`haru`**, **`sora`** y **`rin`**, recortarlos con `tools/cutout_sprite.py --chroma green` y pasar sus `manifest.json` a `renderMode: "sprites"`.
3. Re-empaquetar el `.vsix`, instalar y hacer push a `origin/main` cuando cada personaje quede completo. *(Nota sobre `sora`: revisar referencia a Evangelion/Asuka y parche `02` si algún día se publica en público).*
