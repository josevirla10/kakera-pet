import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';

/**
 * Bridge standalone mínimo para el hook `SessionStart` de Claude Code.
 * Según la doc oficial, `SessionStart` solo admite `command` y `mcp_tool` (no `http`).
 * Reglas estrictas:
 * - Nunca escribe en stdout ni stderr (consumo de tokens cero).
 * - Siempre termina con exit code 0 (nunca bloquea ni demora a Claude Code).
 * - Solo reenvía metadatos seguros (nunca prompts, código ni salidas).
 */
function readRuntimeConfig(): { port: number; token: string } | null {
  try {
    const runtimePath = path.join(os.homedir(), '.kakera-pet', 'runtime.json');
    if (!fs.existsSync(runtimePath)) {
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(runtimePath, 'utf8')) as {
      port?: unknown;
      token?: unknown;
    };
    if (typeof parsed.port === 'number' && typeof parsed.token === 'string' && parsed.token.length >= 16) {
      return { port: parsed.port, token: parsed.token };
    }
    return null;
  } catch {
    return null;
  }
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const maxBytes = 64 * 1024;
    let done = false;

    const finish = () => {
      if (done) {
        return;
      }
      done = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    };

    const timer = setTimeout(finish, 400);

    process.stdin.on('data', (chunk: Buffer) => {
      if (total < maxBytes) {
        const remaining = maxBytes - total;
        chunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
        total += chunk.length;
      }
    });
    process.stdin.on('end', () => {
      clearTimeout(timer);
      finish();
    });
    process.stdin.on('error', () => {
      clearTimeout(timer);
      finish();
    });
    process.stdin.resume();
  });
}

function postSafePayload(port: number, token: string, body: string): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: '/event?agent=claude-code&client=kakera-pet',
        method: 'POST',
        timeout: 900,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'X-Kakera-Token': token
        }
      },
      (res) => {
        res.resume();
        res.on('end', done);
        res.on('error', done);
      }
    );

    req.on('timeout', () => {
      req.destroy();
      done();
    });
    req.on('error', done);
    req.write(body);
    req.end();
  });
}

async function main(): Promise<void> {
  try {
    const runtime = readRuntimeConfig();
    if (!runtime) {
      return;
    }

    const raw = await readStdin();
    const parsed = (raw.trim().length > 0 ? JSON.parse(raw) : {}) as Record<string, unknown>;

    // Solo conservamos campos seguros de sesión (sin contenido sensible).
    const safePayload: Record<string, unknown> = {
      hook_event_name:
        typeof parsed.hook_event_name === 'string' ? parsed.hook_event_name : 'SessionStart',
      session_id:
        typeof parsed.session_id === 'string' && parsed.session_id.trim().length > 0
          ? parsed.session_id.trim()
          : 'default-session'
    };
    if (typeof parsed.cwd === 'string') {
      safePayload.cwd = parsed.cwd;
    }
    if (typeof parsed.source === 'string') {
      safePayload.source = parsed.source;
    }

    await postSafePayload(runtime.port, runtime.token, JSON.stringify(safePayload));
  } catch {
    // Nunca fallar ni emitir salida.
  }
}

void main().finally(() => {
  process.exit(0);
});
