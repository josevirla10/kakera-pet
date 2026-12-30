<p align="center">
  <img src="media/icons/kakera-logo.png" width="144" alt="Kakera Pet Logo" />
</p>

<h1 align="center">Kakera Pet for Claude Code</h1>

<p align="center">
  <img alt="Versión" src="https://img.shields.io/badge/versión-0.8.3-7F77DD" />
  <img alt="VS Code" src="https://img.shields.io/badge/VS%20Code-%3E%3D%201.85-007ACC" />
  <img alt="Tokens" src="https://img.shields.io/badge/tokens-0-16A34A" />
  <img alt="Assets" src="https://img.shields.io/badge/sprites-189%20WebP%20sin%20pérdida-B86CFF" />
  <img alt="Licencia" src="https://img.shields.io/badge/licencia-MIT-334155" />
</p>

> **Proyecto no oficial**: *Kakera Pet* es una extensión independiente creada por **Kakera Labs**. **No tiene afiliación, patrocinio ni respaldo de Anthropic.**

Mascota animada para la barra lateral de VS Code que reacciona en tiempo real a lo que hace **Claude Code**, con **9 personajes completos en WebP sin pérdida**, personalidad propia por personaje, **consumo de tokens cero** y sin leer ni almacenar prompts, código ni archivos.

---

## Características principales

- **9 personajes completos** (5 humanas + 4 mascotas) con **12 poses** (`768×768`), **3 sprite sheets animados** (`1536×768`: parpadeo en `idle`, movimiento alternado en `coding` y saludo en `greeting`) y **6 cristales** (`192×192`, incluyendo variantes `happy`, `alert` y `error`). Total: **189 archivos WebP sin pérdida (`VP8L`)**.
- **Consumo de tokens cero**: los hooks HTTP responden `204 No Content` (cuerpo vacío) y el bridge de `SessionStart` no emite salida por `stdout` ni `stderr`. No usa hooks `prompt` ni `agent`, MCP ni skills.
- **Nitidez nativa en Chromium**: animaciones sin rotaciones ni escalados fraccionarios y sin `filter` sobre el sprite en `sleep`, para mantener trazos oscuros finos totalmente limpios en los 12 estados.
- **Tamaño ajustable en vivo**: escala proporcional de `50%` a `180%` (personaje, cristales, props y sombra juntos) desde la configuración o el comando rápido **`Cambiar tamaño`**.
- **Voz y género propios por personaje**: frases cortas en globos con personalidad independiente y **64 verbos rotativos originales** estilo *spinner verbs* en español (`es`) e inglés (`en`).
- **Idiomas y personajes extensibles**: agrega nuevos idiomas en `media/locales/` o nuevos personajes en `media/characters/` sin tocar código.
- **Multi-ventana y multi-agente**: sincronización entre ventanas de VS Code por SSE local en `127.0.0.1` y adaptador desacoplado (`src/adapters/`).

---

## Cómo funciona

```text
Claude Code ──► hooks ──► servidor HTTP local (127.0.0.1 + token) ──► máquina de estados ──► webview
```

- **Solo observa**: nunca bloquea, aprueba ni demora a Claude Code.
- **Tolerante a VS Code cerrado**: `onFailure: "continue"` en los hooks `http` y `async: true` con `exit 0` en el bridge de `SessionStart`.
- **Qué son los hooks**: avisos automáticos que dispara Claude Code cuando ocurre un evento (empieza a pensar, edita, lee, ejecuta terminal, pide permiso, termina o falla). *Kakera Pet* los usa únicamente para cambiar la pose y animación de tu mascota.

---

## Personajes incluidos (`media/characters/`)

Cada personaje incluye **12 poses WebP sin pérdida (`768×768`)**, **3 sprite sheets animados (`1536×768`)**, **6 fragmentos de cristal (`192×192`)** y paleta propia aplicada dinámicamente a los props y efectos.

### Equipo principal (chibi)

| Kakera *(por defecto)* | Aoi | Haru | Sora | Rin |
| :---: | :---: | :---: | :---: | :---: |
| <img src="media/characters/kakera/poses/idle.webp" width="120" alt="Kakera" /> | <img src="media/characters/aoi/poses/idle.webp" width="120" alt="Aoi" /> | <img src="media/characters/haru/poses/idle.webp" width="120" alt="Haru" /> | <img src="media/characters/sora/poses/idle.webp" width="120" alt="Sora" /> | <img src="media/characters/rin/poses/idle.webp" width="120" alt="Rin" /> |
| Asistente virtual principal (`kakera`) | Ingeniera de Sistemas (`aoi`) | Artista y Creadora (`haru`) | Operadora de Proyectos (`sora`) | Analista de Datos (`rin`) |
| Violeta / índigo / azul eléctrico | Plata / cian / azul oscuro | Rosa / violeta / estrella dorada | Naranja rojizo / rojo / dorado | Violeta oscuro / lila lo-fi |

### Mascotas

| Toto | Lune | Kira | Hashi |
| :---: | :---: | :---: | :---: |
| <img src="media/characters/toto/poses/idle.webp" width="120" alt="Toto" /> | <img src="media/characters/lune/poses/idle.webp" width="120" alt="Lune" /> | <img src="media/characters/kira/poses/idle.webp" width="120" alt="Kira" /> | <img src="media/characters/hashi/poses/idle.webp" width="120" alt="Hashi" /> |
| Gato naranja y blanco (`toto`) | Gata negra esponjosa (`lune`) | Perrita Shiba / Corgi (`kira`) | Perro Husky / Akita (`hashi`) |
| Supervisor general — ámbar / crema | Guardiana nocturna — celeste plateado / índigo | Alegre y enérgica — coral / dorado | Leal y dramático — azul cobalto / hielo |

> **Agregar un personaje nuevo**: crea `media/characters/<id>/manifest.json` junto con sus carpetas `poses/`, `sheets/` y `shards/`, y el comando **`Kakera Pet: Cambiar personaje`** lo detectará automáticamente.

---

## Estados, eventos y efectos

| Evento de Claude Code | Estado | Reacción de los fragmentos y props |
|---|---|---|
| `SessionStart` | `greeting` | Aparecen de a uno mientras saluda *(sprite sheet animado)* |
| `UserPromptSubmit` | `thinking` | Giran sobre su cabeza buscando encajar + verbo rotativo |
| `PreToolUse: Edit, Write, NotebookEdit` | `coding` | Forman un teclado *(sprite sheet animado)* |
| `PreToolUse: Read, Grep, Glob` | `reading` | Forman una página |
| `PreToolUse: Bash, PowerShell` | `terminal` | Consola o ícono contextual (`git`, `commit`, `push`, `pull`, `test`, `build`, `install`, `docker`) detectado solo en memoria sin guardar el comando |
| `PreToolUse: WebSearch, WebFetch` | `searching` | Forman una lupa *(posicionada al frente en Toto)* |
| `PreToolUse: otra herramienta` | `thinking` | Giran sobre su cabeza |
| `PostToolUse` | `thinking` | Permanece pensando hasta el siguiente evento |
| `PermissionRequest` | `needs_you` | `!` ámbar fijo hasta que respondas |
| `Elicitation` | `needs_you` | `?` ámbar fijo (MCP solicita entrada) |
| `PermissionDenied` | `thinking` / `idle` | Libera el estado `needs_you` |
| `PreCompact`, `SubagentStart` | `thinking` | Frase e ícono contextual (compactando memoria / subagente activo) |
| `PostCompact`, `SubagentStop`, `TaskCompleted` | `happy` | Brillo rápido con ícono de confirmación |
| `PostToolUseFailure`, `StopFailure` | `error` (3 s) | Los cristales se agrietan y caen + marca `×` |
| `Stop` (turno `≤ 20 s`) | `happy` | Los cristales brillan y luego vuelve a `idle` |
| `Stop` (turno `> 20 s`) | `celebrate` | Se unen en un cristal completo del color del personaje, luego `idle` |
| `Interrupt` | `idle` | Vuelven a orbitar lento *(requiere Claude Code `v2.1.335+`)* |
| 5 min sin actividad *(configurable)* | `sleep` | Cristales apoyados y atenuados + `zZz` |
| `SessionEnd` | `sleep` | Se despide con globo y descansa |

**Prioridad de estados**: `needs_you > error > celebrate/happy > trabajo > idle`.  
Incluye *dwell time* mínimo anti-parpadeo, reacción animada al hacer clic y soporte para `prefers-reduced-motion`.

---

## Instalación y primer uso

### 1. Instalar desde `.vsix`

Descarga `kakera-pet-0.8.3.vsix` desde [Releases](https://github.com/josevirla10/kakera-pet/releases/latest) y ejecútalo en tu terminal:

```powershell
code --install-extension kakera-pet-0.8.3.vsix
```

### 2. Activar los hooks de Claude Code

1. Abre el ícono de cristal **Kakera Pet** en la barra lateral de VS Code.
2. Presiona `F1` (o `Ctrl+Shift+P`) y ejecuta **`Kakera Pet: Instalar hooks`**.
   - Se crea un **backup automático** de `~/.claude/settings.json` antes de modificarlo.
   - Tus otros ajustes y hooks quedan intactos.
3. Si actualizaste desde una versión anterior, vuelve a correr **`Kakera Pet: Instalar hooks`** una vez para registrar también los eventos más recientes (`Elicitation`, `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `TaskCompleted`).

> **Consejo**: si quieres seguir viendo a la mascota al cambiar de ícono en la barra lateral, arrastra el panel **Kakera Pet** al **panel inferior** o a la **barra lateral secundaria** (`Secondary Side Bar`).

---

## Comandos

Disponibles desde la paleta de comandos (`F1` o `Ctrl+Shift+P`):

| Comando | Descripción |
|---|---|
| **Kakera Pet: Simular evento** | Prueba cualquier evento (incluidos `git`, `test`, `build`, `docker`, `compact`, `subagents`, etc.) o inicia el recorrido demo de los 12 estados |
| **Kakera Pet: Instalar hooks** | Crea backup de `~/.claude/settings.json` y agrega únicamente los hooks de Kakera Pet (Windows y Linux) |
| **Kakera Pet: Quitar hooks** | Elimina únicamente los hooks de Kakera Pet (con backup previo) |
| **Kakera Pet: Cambiar personaje** | Alterna entre los 9 personajes de `media/characters/` |
| **Kakera Pet: Mostrar/ocultar cristales** | Activa o desactiva los cristales flotantes y props |
| **Kakera Pet: Cambiar idioma** | Elige entre los idiomas disponibles en `media/locales/` |
| **Kakera Pet: Cambiar modo de animación** | Alterna entre **sprite sheets animados** (`spritesheet`) y animación **estática** (`static`) |
| **Kakera Pet: Cambiar tamaño** | Presets rápidos (`60%` a `160%`) o valor personalizado (`50%` a `180%`) |
| **Kakera Pet: Reiniciar estado** | Limpia las sesiones activas y vuelve a `idle` |

---

## Configuración

| Setting | Por defecto | Descripción |
|---|---|---|
| `kakeraPet.port` | `47831` | Puerto local en `127.0.0.1` (`1024`–`65535`) |
| `kakeraPet.character` | `"kakera"` | ID del personaje activo (`kakera`, `aoi`, `haru`, `sora`, `rin`, `toto`, `lune`, `kira`, `hashi`) |
| `kakeraPet.language` | `"es"` | Idioma (`es`, `en` o cualquier archivo en `media/locales/`) |
| `kakeraPet.showShards` | `true` | Muestra u oculta los cristales flotantes y sus formaciones |
| `kakeraPet.showSpeechBubbles` | `true` | Muestra globos con frases cortas |
| `kakeraPet.showThinkingVerbs` | `true` | Muestra verbos rotativos originales (64 por idioma) mientras procesa |
| `kakeraPet.showPort` | `false` | Muestra el puerto local (`:47831`) en la barra inferior; oculto por defecto (ideal para streams) |
| `kakeraPet.animationMode` | `"spritesheet"` | `"spritesheet"` (animado por cuadros) o `"static"` (imagen única por estado) |
| `kakeraPet.scale` | `1` | Factor de tamaño del personaje (`0.5` a `1.8`), limitado al espacio del panel para no recortar la interfaz |
| `kakeraPet.sleepTimeoutMinutes` | `5` | Minutos sin actividad antes de pasar a `sleep` (`1`–`60`) |
| `kakeraPet.scopeToWorkspace` | `false` | Prioriza sesiones cuyo `cwd` coincida con la carpeta abierta en esta ventana |

---

## Idiomas y personalidades (`media/locales/`)

- **`es`** *(por defecto)*: español latino neutro.
- **`en`**: inglés.

Cada archivo incluye **64 verbos rotativos originales** (`thinkingVerbs`) y la sección `characters.<id>` con frases y etiquetas de género adaptadas a cada uno de los 9 personajes (con *fallback* automático a las frases generales).

Para agregar un idioma nuevo sin tocar código:
1. Copia `media/locales/en.json` a `media/locales/<codigo>.json` (por ejemplo, `pt.json`).
2. Traduce los textos.
3. Ejecuta **`Kakera Pet: Cambiar idioma`** — aparecerá automáticamente.

---

## Privacidad y seguridad

- **Solo loopback local**: el servidor HTTP escucha exclusivamente en `127.0.0.1` y valida cada petición con un token secreto mediante comparación en tiempo constante (`timingSafeEqual`). Límite de cuerpo: `64 KB`.
- **Cero almacenamiento sensible**: descarta inmediatamente `prompt`, `tool_input`, `tool_response`, `last_assistant_message` y `error_details`. Los hints de terminal (`git`, `test`, `build`, `install`, `docker`) se calculan en memoria y jamás se guardan ni se muestran.
- **Sin llamadas externas ni telemetría**: la extensión funciona 100% offline.
- **Webview endurecido**: CSP estricta (`default-src 'none'`, script con `nonce`), sin `innerHTML`, `outerHTML`, `eval` ni `document.write`.
- **Configuración segura de hooks**: `SessionStart` usa un hook `command` (`node` + `~/.kakera-pet/kakera-session-start.js`, `async: true`) porque Claude Code no admite `http` en `SessionStart`. El resto usa `http://127.0.0.1:<puerto>/event?agent=claude-code&client=kakera-pet` con el header `X-Kakera-Token`.

---

## Estructura del proyecto

```text
src/
  adapters/         Adaptadores desacoplados (Claude Code + registro multi-agente)
  core/             Cargador de personajes, i18n, máquina de estados y tipos
  server/           Servidor HTTP local, SSE multi-ventana y bridge SessionStart
  webview/          WebviewViewProvider y generador HTML con CSP estricta
  extension.ts      Activación, comandos y configuración de VS Code
media/
  characters/       9 personajes × (12 poses + 3 sheets + 6 shards WebP + manifest.json)
  locales/          es.json y en.json (extensible sin tocar código)
  icons/            Logo y SVG de la barra de actividades
  webview/          main.js y styles.css
test/               26 pruebas automatizadas (node:test)
tools/              Scripts de generación y recorte de sprites (no se empaquetan)
```

---

## Desarrollo, pruebas y empaquetado

```bash
npm install
npm run build
npm test
```

- Para depurar en VS Code: abre el proyecto y presiona **`F5`** (*Extension Development Host*).
- Para generar el paquete `.vsix`:

```bash
npx @vscode/vsce package --no-dependencies -o kakera-pet-0.8.3.vsix
```

- `.env.local`, `raw_sprites/`, `__pycache__/`, `*.vsix` y las fichas `reference-sheet.png` están excluidos del paquete (y los archivos sensibles/locales también de Git).

---

## Licencia

[MIT](LICENSE) — © Kakera Labs
