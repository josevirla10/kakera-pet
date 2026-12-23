import { AgentAdapter } from './types';
import { ClaudeCodeAdapter } from './claudeCode/adapter';

export class AdapterRegistry {
  private readonly adapters = new Map<string, AgentAdapter>();

  public register(adapter: AgentAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  public get(id: string): AgentAdapter | undefined {
    return this.adapters.get(id);
  }

  public getDefault(): AgentAdapter {
    const claude = this.adapters.get('claude-code');
    if (claude) {
      return claude;
    }
    const first = this.adapters.values().next().value;
    if (!first) {
      throw new Error('No hay adaptadores registrados.');
    }
    return first;
  }

  public list(): AgentAdapter[] {
    return Array.from(this.adapters.values());
  }
}

export function createDefaultAdapterRegistry(): AdapterRegistry {
  const registry = new AdapterRegistry();
  registry.register(new ClaudeCodeAdapter());
  return registry;
}
