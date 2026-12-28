# Kakera Pet — Contexto y estado actual

Última actualización: `2026-12-28 02:32` (UTC-3) · Repo privado: `https://github.com/josevirla10/kakera-pet` · Instalada: `kakeralabs.kakera-pet@0.7.0`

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
- [x] **Fase 5**: Tests unitarios (`node:test`, 26/26 OK), `README.md`, `LICENSE`, logo `media/icons/kakera-logo.png`, i18n (`es` latino neutro + `en`) **con personalidad, etiquetas de género, verbos rotativos originales (64 ES + 64 EN estilo spinner verbs) y frases propias para los 9 personajes** (`"Contento"` para Toto y Hashi; `"Contenta"` para las demás), color dinámico de cristal `celebrate` y props FX desde la paleta de cada personaje, lupa de Toto reposicionada al frente, toggle de cristales (`kakeraPet.showShards`) y de verbos (`kakeraPet.showThinkingVerbs`), título dinámico del panel (`webviewView.title`), detección segura en memoria de `git`/`test`/`build`/`install`/`docker` + `NotebookEdit` + 6 hooks extra, íconos FX animados para todos, 36 opciones en `Simular evento`, **9/9 personajes completos con sprites reales (`108/108` poses + `54/54` cristales)**, y paquete **`kakera-pet-0.4.0.vsix`** instalado en VS Code y pusheado a GitHub privado.

## Inventario de personajes (`media/characters/`)

### `kakera` (principal y por defecto, `renderMode: "sprites"` — reemplazó al diseño turquesa inicial)
- **Referencia**: `media/characters/kakera/reference-sheet.png` (boceto del usuario).
- **Paleta**: `#2A2240`, `#7F77DD`, `#B86CFF`, `#4DA3FF`, `#F5F5FF`.
- **Poses PNG listas (12/12 únicas)** (`512x512`, fondo `#00FF00` removido, `corners_alpha=[0,0,0,0]`, `green_leak=0`):
  `idle`, `thinking`, `coding`, `reading`, `terminal`, `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
- **Fragmentos PNG listos** (`192x192`, `green_leak=0`):
  `shard-large.png`, `shard-medium.png`, `shard-small.png`, `shard-happy.png`, `shard-error.png`, `shard-alert.png`.

### Nuevos personajes de Kakera Labs (chroma `#00FF00` · cuota Nano Banana reinicia aprox. `2026-12-29 18:14 -03:00` — tope semanal `121h 19m`)
- **`aoi`** — Ingeniera de Sistemas (`#0F172A`, `#3B82F6`, `#06B6D4`, `#E0E7FF`, `#94A3B8`) — **COMPLETA (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)**: `idle`, `thinking`, `coding`, `reading`, `terminal`, `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
  - **Fragmentos listos (6/6, `green_leak=0`)**: `shard-large`, `shard-medium`, `shard-small`, `shard-happy`, `shard-alert`, `shard-error`.
  - **Base cruda**: `C:\Users\Chipidev\.gemini\antigravity\brain\e2aed3e7-5da5-4b4b-ae8b-5b02906fe59e\aoi_idle_1798072461873.jpg`.
- **`haru`** — Artista & Creadora (`#7F77DD`, `#EC4899`, `#FBBF24`, `#FDE68A`, `#F5F3FF`) — **COMPLETA (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)**: `idle`, `thinking`, `coding`, `reading`, `terminal`, `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
  - **Fragmentos listos (6/6, `green_leak=0`)**: `shard-large`, `shard-medium`, `shard-small`, `shard-happy`, `shard-alert`, `shard-error`.
  - **Base cruda**: `C:\Users\Chipidev\.gemini\antigravity\brain\e2aed3e7-5da5-4b4b-ae8b-5b02906fe59e\haru_idle_v2_1798072516530.jpg`.
- **`sora`** — Operadora de Proyectos (`#7A0F18`, `#E53935`, `#FF8A3D`, `#FFC857`, `#1F2330`) — **COMPLETA (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)**: `idle`, `thinking`, `coding`, `reading`, `terminal`, `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
  - **Fragmentos listos (6/6, `green_leak=0`)**: `shard-large`, `shard-medium`, `shard-small`, `shard-happy`, `shard-alert`, `shard-error`.
  - **9/9 personajes en `768×768` WebP sin pérdida (`108` poses + `27` sprite sheets `1536×768` con `f2` nativos `9:16` y nitidez igualada)**: `idle.webp` (parpadeo natural bloqueado a ojos), `coding.webp` (manos/patas alternando), `greeting.webp` (saludo), activos **por defecto** con `kakeraPet.animationMode = "spritesheet"`. Render unificado vía `.sprite-sheet` en `main.js`.
- **`rin`** — Analista de Datos (`#2A1D3F`, `#6A3FC9`, `#B388FF`, `#E9D8FF`, `#FFFFFF`) — **COMPLETA (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)**: `idle`, `thinking`, `coding`, `reading`, `terminal`, `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
  - **Fragmentos listos (6/6, `green_leak=0`)**: `shard-large`, `shard-medium`, `shard-small`, `shard-happy`, `shard-alert`, `shard-error`.
  - **Base cruda**: `C:\Users\Chipidev\.gemini\antigravity\brain\e2aed3e7-5da5-4b4b-ae8b-5b02906fe59e\rin_idle_sprite_1798072466503.jpg`.
- **`toto`** — Gato naranja atigrado y blanco, apoyo moral y supervisor general (`#D6843A`, `#F7E9DC`, `#D4A14E`, `#E6A19B`, `#5B3A2E`) — **COMPLETO (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)**: `idle` (sin mate), `thinking`, `coding`, `reading`, `terminal` (gorrita azul con logo Kakera Labs), `searching`, `needs_you`, `error`, `happy`, `celebrate`, `sleep`, `greeting`.
  - **Fragmentos listos (6/6, `green_leak=0`)**: `shard-large`, `shard-medium`, `shard-small`, `shard-happy`, `shard-alert`, `shard-error`.
  - **Género masculino en `es.json`**: `characters.toto.labels.happy = "Contento"`.
- **`lune`** — Gata negra esponjosa, guardiana nocturna (`#1E1E2B`, `#3F4766`, `#9BD8FF`, `#FDE68A`, `#F3A6C8`) — **COMPLETA (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)** + **6/6 cristales lunares**.
  - **Género femenino en `es.json`**: `characters.lune.labels.happy = "Contenta"`.
- **`kira`** — Perrita Shiba Inu / Corgi dorada y crema (`#E09A48`, `#FFF4E4`, `#F26A63`, `#FFD166`, `#5A3A28`) — **COMPLETA (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)** + **6/6 cristales coral/oro**.
  - **Género femenino en `es.json`**: `characters.kira.labels.happy = "Contenta"`.
- **`hashi`** — Perro Husky / Akita gris azulado y blanco (`#364156`, `#5B6F8A`, `#F5F7FA`, `#6EC6FF`, `#3B62C4`) — **COMPLETO (`renderMode: "sprites"`)**
  - **Poses PNG listas (12/12, `corners_alpha=[0,0,0,0]`, `green_leak=0`)** + **6/6 cristales cobalto/hielo**.
  - **Género masculino en `es.json`**: `characters.hashi.labels.happy = "Contento"`.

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
- `npm test` (`tsc -p ./` + `node --test test/*.test.js`): **26/26 pasaron** (`94 ms`).
- Fix incluido en `src/core/stateMachine.ts`: `PermissionDenied` libera `needs_you` de inmediato cuando la sesión estaba esperando permiso.
- `node --check media/webview/main.js`: OK.
- Verificación en vivo en VS Code (`v0.2.0`): `kakera` renderiza sus sprites reales en la barra lateral, recibe sesiones en `:47831`, y pasó sola a `Durmiendo` (`sleep`) con `Zzz` y cristales apagados al cumplirse los 5 min sin actividad.
- Smoke test `LocalEventServer` + `ClaudeCodeAdapter` + `PetStateMachine`: `SMOKE_OK { port: 54000, events: 6 }`.
- Verificación Fase 3 contra `settings.json` temporal y `sessionStartBridge.js` (abierto y cerrado): `PHASE3_VERIFY_OK { events: 11, backupCreated: true, bridgeOpenOk: true, bridgeClosedOk: true }`.
- `poseFilesExist` para `kakera-dev`: `true`.
- Todos los PNG de `kakera-dev`: `corners_alpha=[0,0,0,0]`, `green_leak=0`.

## Próximo paso sugerido al retomar
1. Ejecutar **`Kakera Pet: Instalar hooks`** una vez (idempotente, con backup) para sumar los 6 hooks nuevos (`Elicitation`, `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `TaskCompleted`) a `~/.claude/settings.json` y probar en vivo con Claude Code.
2. **Arte 100% completo (`9/9` personajes = `108/108` poses + `54/54` cristales).** Recordar borrar `.env.local` cuando ya no se necesite `tools/generate_abacus.py`.
3. `raw_sprites/`, `.env`, `.env.*` y `__pycache__/` están ignorados en `.gitignore` y `.vscodeignore`.
