import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface RuntimeInfo {
  port: number;
  token: string;
  pid: number;
  updatedAt: number;
}

export function getKakeraConfigDir(): string {
  return path.join(os.homedir(), '.kakera-pet');
}

export function getRuntimeInfoPath(): string {
  return path.join(getKakeraConfigDir(), 'runtime.json');
}

export function generateAuthToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function readRuntimeInfo(): RuntimeInfo | null {
  try {
    const file = getRuntimeInfoPath();
    if (!fs.existsSync(file)) {
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<RuntimeInfo>;
    if (
      typeof parsed.port === 'number' &&
      typeof parsed.token === 'string' &&
      parsed.token.length >= 16 &&
      typeof parsed.pid === 'number'
    ) {
      return {
        port: parsed.port,
        token: parsed.token,
        pid: parsed.pid,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now()
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeRuntimeInfo(info: RuntimeInfo): void {
  const dir = getKakeraConfigDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = getRuntimeInfoPath();
  const content = JSON.stringify(info, null, 2);
  fs.writeFileSync(file, content, { encoding: 'utf8', mode: 0o600 });
}

export function getOrCreateStableToken(): string {
  const existing = readRuntimeInfo();
  if (existing?.token) {
    return existing.token;
  }
  return generateAuthToken();
}

export function clearRuntimeInfoIfOwnedBy(pid: number): void {
  try {
    const existing = readRuntimeInfo();
    if (existing && existing.pid === pid) {
      // Preservamos el token para que los hooks instalados sigan siendo válidos al reabrir VS Code.
      writeRuntimeInfo({
        port: existing.port,
        token: existing.token,
        pid: 0,
        updatedAt: Date.now()
      });
    }
  } catch {
    // Nunca fallar en cierre de extensión.
  }
}
