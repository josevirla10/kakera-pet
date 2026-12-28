<p align="center">
  <img src="media/icons/kakera-logo.png" width="144" alt="Kakera Pet Logo" />
</p>

<h1 align="center">Kakera Pet for Claude Code</h1>

> **Proyecto no oficial**: *Kakera Pet* es una extensión independiente creada por **Kakera Labs**. **No tiene afiliación, patrocinio ni respaldo de Anthropic.**

Mascota animada para la barra lateral de VS Code que reacciona en tiempo real a lo que hace **Claude Code**, con **consumo de tokens cero** y sin leer ni almacenar prompts, código ni archivos.

## Cómo funciona

```text
Claude Code ──► hooks ──► servidor HTTP local (127.0.0.1 + token) ──► máquina de estados ──► webview
```

- **Solo observa**: nunca bloquea, aprueba ni demora a Claude Code.
- **Consumo de tokens cero**: los hooks HTTP responden `204 No Content` (cuerpo vacío) y el bridge de `SessionStart` no emite nada por `stdout` ni `stderr`. No usa hooks `prompt` ni `agent`, MCP ni skills.
- **Tolerante a VS Code cerrado**: `onFailure: "continue"` en hooks `http` y `async: true` con `exit 0` en `SessionStart`.
- **Privacidad**: descarta inmediatamente `prompt`, `tool_input`, `tool_response`, `last_assistant_message` y `error_details`. Sin telemetría ni llamadas externas.
- **Multi-ventana**: la primera ventana de VS Code actúa como *hub* en `127.0.0.1` y las demás se sincronizan por SSE local.
- **Multi-agente**: la fuente de eventos está desacoplada detrás de la interfaz `AgentAdapter` (`src/adapters/`).

## Estados y fragmentos

| Evento de Claude Code | Estado | Reacción de los fragmentos |
|---|---|---|
| `SessionStart` | `greeting` | Aparecen de a uno mientras saluda |
| `UserPromptSubmit` | `thinking` | Giran sobre su cabeza buscando encajar |
| `PreToolUse: Edit, Write, NotebookEdit` | `coding` | Forman un teclado |
| `PreToolUse: Read, Grep, Glob` | `reading` | Forman una página |
| `PreToolUse: Bash, PowerShell` | `terminal` | Forman una ventanita de consola *(detecta `git`, `test`, `build`, `install`, `docker` solo en memoria sin guardar comandos)* |
| `PreToolUse: WebSearch, WebFetch` | `searching` | Forman una lupa |
| `PreToolUse: otra herramienta` | `thinking` | Giran sobre su cabeza |
| `PostToolUse` | `thinking` | Hasta el próximo evento |
| `PermissionRequest`, `Elicitation` | `needs_you` | Forman un `!` ámbar y hace señas (fijo hasta resolverse) |
| `PermissionDenied` | `thinking` / `idle` | Libera `needs_you` |
| `PreCompact`, `SubagentStart` | `thinking` | Frase contextual (compactando memoria / iniciando subagente) |
| `PostCompact`, `SubagentStop`, `TaskCompleted` | `happy` | Brillo rápido y frase contextual |
| `PostToolUseFailure`, `StopFailure` | `error` (3 s) | Se agrietan y caen |
| `Stop` (turno `≤ 20 s`) | `happy` | Brillan, luego `idle` |
| `Stop` (turno `> 20 s`) | `celebrate` | Se unen en un cristal completo y destellan, luego `idle` |
| `Interrupt` | `idle` | Vuelven a orbitar lento *(requiere Claude Code v2.1.335+)* |
| 5 min sin actividad | `sleep` | Se apagan y se apoyan a su lado |
| `SessionEnd` | `sleep` | Se despide con globo y descansa |

Prioridad: `needs_you > error > celebrate/happy > trabajo > idle`. Incluye dwell time mínimo anti-parpadeo, globos con frases en **español latino neutro** o **inglés**, opción para ocultar los cristales, reacción al hacer clic y soporte para `prefers-reduced-motion`.

## Personajes incluidos (`media/characters/`)

- **`kakera`** *(por defecto)*: asistente virtual principal de Kakera Labs (pelo oscuro con puntas azul eléctrico, ojos violeta, auriculares blancos con triángulo y buzo `</>`). Incluye **12 poses PNG transparentes únicas** (`512×512`) y fragmentos separados (`192×192`).
- **`aoi`**: Ingeniera de Sistemas (cabello plata/cian, capucha con orejas de gato, hebilla `X` cian) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos separados (`192×192`).
- **`haru`**: Artista y Creadora (cabello rosa con moños, estrellas amarillas y paleta violeta) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos separados (`192×192`).
- **`sora`**: Operadora de Proyectos (coletas naranja rojizo con moños rojos y chaqueta roja) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos separados (`192×192`).
- **`rin`**: Analista de Datos (cabello violeta/lila con moños altos y estilo lo-fi) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos violeta/lila separados (`192×192`).
- **`toto`**: Gato naranja atigrado y blanco (apoyo moral, experto en siestas y supervisor general) — **12 poses PNG felinas transparentes únicas** (`512×512`) y fragmentos ámbar separados (`192×192`).
- **`lune`**: Gata negra esponjosa (guardiana nocturna de ideas, ojos celeste plateado y dije de media luna) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos lunares separados (`192×192`).
- **`kira`**: Perrita Shiba Inu / Corgi dorada y crema (alegre, enérgica, pañuelo coral y estrella dorada) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos coral/oro separados (`192×192`).
- **`hashi`**: Perro Husky / Akita gris azulado y blanco (leal, sereno y algo dramático, pañuelo azul cobalto) — **12 poses PNG transparentes únicas** (`512×512`) y fragmentos cobalto/hielo separados (`192×192`).

Puedes agregar nuevos personajes creando una carpeta en `media/characters/<id>/` con su `manifest.json` sin tocar código.

## Idiomas (`media/locales/`)

- **`es`** *(por defecto)*: español latino neutro.
- **`en`**: inglés.

Cada uno de los 9 personajes (`kakera`, `aoi`, `haru`, `sora`, `rin`, `toto`, `lune`, `kira`, `hashi`) tiene **su propia voz, etiquetas de género y frases** dentro de `characters.<id>` en cada archivo de idioma (con fallback automático a las frases generales si falta alguna).

Para agregar un idioma nuevo sin tocar código: copia `media/locales/en.json` a `media/locales/<codigo>.json` (por ejemplo `pt.json`), traduce los textos y el comando **`Kakera Pet: Cambiar idioma`** lo detectará automáticamente.

## Comandos

Abre la paleta de comandos (`F1` o `Ctrl+Shift+P`):

- **Kakera Pet: Simular evento** — prueba cada estado o ejecuta el recorrido demo de los 12 estados.
- **Kakera Pet: Instalar hooks** — hace backup de `~/.claude/settings.json` y agrega los hooks de Kakera Pet conservando tus ajustes existentes (Windows y Linux).
- **Kakera Pet: Quitar hooks** — elimina únicamente los hooks de Kakera Pet (con backup previo) y deja intacta tu configuración.
- **Kakera Pet: Cambiar personaje** — alterna entre los personajes en `media/characters/`.
- **Kakera Pet: Mostrar/ocultar cristales** — activa o desactiva los cristales flotantes y sus formaciones.
- **Kakera Pet: Cambiar idioma** — elige entre los idiomas disponibles en `media/locales/`.
- **Kakera Pet: Cambiar modo de animación** — alterna entre **sprite sheets animados** (por defecto en los **9 personajes**: `idle` parpadeo, `coding` manos/patas alternando, `greeting` saludo) y animación **estática (CSS)**.
- **Kakera Pet: Reiniciar estado** — limpia las sesiones activas y vuelve a `idle`.

> **Nota sobre hooks**: `SessionStart` usa un hook `command` (`node` + `~/.kakera-pet/kakera-session-start.js`, `async: true`) porque Claude Code no admite `http` en `SessionStart`. El resto usa hooks `http` en `http://127.0.0.1:<puerto>/event?agent=claude-code&client=kakera-pet` con el header `X-Kakera-Token`.

## Configuración

| Setting | Default | Descripción |
|---|---|---|
| `kakeraPet.port` | `47831` | Puerto local en `127.0.0.1` |
| `kakeraPet.character` | `"kakera"` | Personaje activo (`kakera`, `aoi`, `haru`, `sora`, `rin`, `toto`, `lune`, `kira`, `hashi`) |
| `kakeraPet.language` | `"es"` | Idioma (`es`, `en` o cualquier archivo en `media/locales/`) |
| `kakeraPet.showShards` | `true` | Muestra u oculta los cristales flotantes y sus formaciones |
| `kakeraPet.showSpeechBubbles` | `true` | Muestra globos con frases cortas |
| `kakeraPet.showThinkingVerbs` | `true` | Muestra verbos rotativos originales (estilo *spinner verbs*) mientras procesa |
| `kakeraPet.animationMode` | `"spritesheet"` | `"spritesheet"` (animado por cuadros donde exista) o `"static"` (CSS clásico) |
| `kakeraPet.sleepTimeoutMinutes` | `5` | Minutos sin actividad antes de dormir |
| `kakeraPet.scopeToWorkspace` | `false` | Prioriza sesiones cuyo `cwd` coincida con la carpeta abierta |

## Instalación desde `.vsix`

```powershell
code --install-extension kakera-pet-0.6.1.vsix
```

Luego abre el ícono de cristal **Kakera Pet** en la barra lateral y ejecuta **`Kakera Pet: Instalar hooks`** desde la paleta de comandos (`F1` o `Ctrl+Shift+P`).

## Desarrollo y tests

```bash
npm install
npm run build
npm test
```

Para probar en VS Code, abre la carpeta y presiona **`F5`** (*Extension Development Host*).

Para empaquetar `.vsix` (confirmando antes el campo `publisher` en `package.json`):

```bash
npx @vscode/vsce package
```

## Licencia

MIT
