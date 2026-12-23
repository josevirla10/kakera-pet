import * as crypto from 'crypto';
import * as http from 'http';
import { AdapterRegistry } from '../adapters/registry';
import { NormalizedAgentEvent } from '../core/types';

const MAX_BODY_BYTES = 64 * 1024;

export type EventHandler = (event: NormalizedAgentEvent) => void;

export interface LocalServerOptions {
  port: number;
  token: string;
  adapters: AdapterRegistry;
  onEvent: EventHandler;
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Servidor HTTP estrictamente local (127.0.0.1) con validación por token.
 * Siempre responde 204 sin cuerpo en eventos válidos (consumo de tokens cero, nunca bloquea).
 */
export class LocalEventServer {
  private readonly port: number;
  private readonly token: string;
  private readonly adapters: AdapterRegistry;
  private readonly onEvent: EventHandler;
  private server: http.Server | null = null;
  private readonly sseClients = new Set<http.ServerResponse>();
  private actualPort: number;

  constructor(options: LocalServerOptions) {
    this.port = options.port;
    this.actualPort = options.port;
    this.token = options.token;
    this.adapters = options.adapters;
    this.onEvent = options.onEvent;
  }

  public getPort(): number {
    return this.actualPort;
  }

  public getToken(): string {
    return this.token;
  }

  public start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      const onError = (err: NodeJS.ErrnoException) => {
        server.removeListener('listening', onListening);
        reject(err);
      };

      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.actualPort = addr.port;
        }
        this.server = server;
        resolve();
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(this.port, '127.0.0.1');
    });
  }

  public broadcast(event: NormalizedAgentEvent): void {
    if (this.sseClients.size === 0) {
      return;
    }
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(payload);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  public async stop(): Promise<void> {
    for (const client of this.sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    this.sseClients.clear();

    if (!this.server) {
      return;
    }
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const providedToken = this.extractToken(req);
    if (!providedToken || !timingSafeTokenMatch(providedToken, this.token)) {
      res.writeHead(401);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, role: 'hub', pid: process.pid, port: this.actualPort }));
      return;
    }

    if (req.method === 'GET' && pathname === '/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(': connected\n\n');
      this.sseClients.add(res);
      req.on('close', () => {
        this.sseClients.delete(res);
      });
      return;
    }

    if (pathname === '/event' || pathname === '/events') {
      if (req.method !== 'POST') {
        res.writeHead(405);
        res.end();
        return;
      }
      const agentId = url.searchParams.get('agent') ?? 'claude-code';
      this.readJsonBody(req, res, (body) => {
        // Solo conservamos la representación normalizada y sin contenido sensible.
        const adapter = this.adapters.get(agentId) ?? this.adapters.getDefault();
        const normalized = adapter.normalize(body);
        if (normalized) {
          this.onEvent(normalized);
          this.broadcast(normalized);
        }
        // Respuesta 204 vacía: éxito equivalente a exit 0 sin stdout.
        res.writeHead(204);
        res.end();
      });
      return;
    }

    res.writeHead(404);
    res.end();
  }

  private extractToken(req: http.IncomingMessage): string | null {
    const header = req.headers['x-kakera-token'];
    if (typeof header === 'string' && header.length > 0) {
      return header;
    }
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      return auth.slice(7).trim();
    }
    return null;
  }

  private readJsonBody(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    onParsed: (body: unknown) => void
  ): void {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) {
        return;
      }
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413);
        res.end();
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) {
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw.length > 0 ? JSON.parse(raw) : null;
        onParsed(parsed);
      } catch {
        // Respondemos 204 vacío para no bloquear nunca a Claude Code por un payload inesperado.
        res.writeHead(204);
        res.end();
      }
    });

    req.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(204);
        res.end();
      }
    });
  }
}
