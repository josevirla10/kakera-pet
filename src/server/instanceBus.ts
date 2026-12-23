import * as http from 'http';
import { AdapterRegistry } from '../adapters/registry';
import { NormalizedAgentEvent } from '../core/types';
import { LocalEventServer } from './localServer';
import {
  clearRuntimeInfoIfOwnedBy,
  getOrCreateStableToken,
  readRuntimeInfo,
  writeRuntimeInfo
} from './runtimeInfo';

export type BusRole = 'hub' | 'follower' | 'stopped';

export interface InstanceBusOptions {
  port: number;
  adapters: AdapterRegistry;
  onEvent: (event: NormalizedAgentEvent) => void;
  onRoleChange?: (role: BusRole, port: number) => void;
}

/**
 * Coordina múltiples ventanas de VS Code sobre un único puerto en 127.0.0.1:
 * - La primera ventana levanta el servidor HTTP (hub).
 * - Las ventanas adicionales se conectan por SSE (follower) para reflejar eventos.
 * - Si el hub se cierra, las seguidoras intentan tomar el puesto automáticamente.
 */
export class InstanceBus {
  private port: number;
  private readonly adapters: AdapterRegistry;
  private readonly onEvent: (event: NormalizedAgentEvent) => void;
  private readonly onRoleChange?: (role: BusRole, port: number) => void;

  private role: BusRole = 'stopped';
  private server: LocalEventServer | null = null;
  private followerReq: http.ClientRequest | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private token: string;

  constructor(options: InstanceBusOptions) {
    this.port = options.port;
    this.adapters = options.adapters;
    this.onEvent = options.onEvent;
    this.onRoleChange = options.onRoleChange;
    this.token = getOrCreateStableToken();
  }

  public getRole(): BusRole {
    return this.role;
  }

  public getPort(): number {
    return this.port;
  }

  public getToken(): string {
    return this.token;
  }

  public async start(): Promise<void> {
    this.disposed = false;
    await this.tryStartAsHubOrFollow();
  }

  public async restart(newPort: number): Promise<void> {
    await this.stopInternal();
    this.port = newPort;
    if (!this.disposed) {
      await this.tryStartAsHubOrFollow();
    }
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    await this.stopInternal();
    this.setRole('stopped');
  }

  private async stopInternal(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.followerReq) {
      this.followerReq.destroy();
      this.followerReq = null;
    }
    if (this.server) {
      await this.server.stop();
      this.server = null;
      clearRuntimeInfoIfOwnedBy(process.pid);
    }
  }

  private setRole(role: BusRole): void {
    this.role = role;
    this.onRoleChange?.(role, this.port);
  }

  private async tryStartAsHubOrFollow(): Promise<void> {
    if (this.disposed) {
      return;
    }

    const server = new LocalEventServer({
      port: this.port,
      token: this.token,
      adapters: this.adapters,
      onEvent: this.onEvent
    });

    try {
      await server.start();
      this.server = server;
      this.port = server.getPort();
      writeRuntimeInfo({
        port: this.port,
        token: this.token,
        pid: process.pid,
        updatedAt: Date.now()
      });
      this.setRole('hub');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EADDRINUSE') {
        this.connectAsFollower();
      } else {
        this.scheduleRetry(3_000);
      }
    }
  }

  private connectAsFollower(): void {
    if (this.disposed) {
      return;
    }

    const runtime = readRuntimeInfo();
    const targetToken = runtime?.token ?? this.token;
    this.token = targetToken;

    const req = http.request(
      {
        host: '127.0.0.1',
        port: this.port,
        path: '/stream',
        method: 'GET',
        headers: {
          'X-Kakera-Token': targetToken,
          Accept: 'text/event-stream'
        }
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          this.scheduleRetry(2_000);
          return;
        }
        this.setRole('follower');
        let buffer = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          buffer += chunk;
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            const line = part
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) {
              continue;
            }
            try {
              const evt = JSON.parse(line.slice(6)) as NormalizedAgentEvent;
              if (evt && typeof evt.kind === 'string' && typeof evt.sessionId === 'string') {
                this.onEvent(evt);
              }
            } catch {
              // ignore malformed chunk
            }
          }
        });
        res.on('end', () => {
          this.followerReq = null;
          this.scheduleRetry(1_000);
        });
      }
    );

    req.on('error', () => {
      this.followerReq = null;
      this.scheduleRetry(1_500);
    });

    this.followerReq = req;
    req.end();
  }

  private scheduleRetry(delayMs: number): void {
    if (this.disposed || this.reconnectTimer) {
      return;
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.tryStartAsHubOrFollow();
    }, delayMs);
  }
}
