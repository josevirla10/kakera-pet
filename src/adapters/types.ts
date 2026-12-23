import { NormalizedAgentEvent } from '../core/types';

/**
 * Interfaz común para adaptar eventos de cualquier agente (Claude Code u otros futuros)
 * al modelo normalizado de Kakera Pet.
 */
export interface AgentAdapter {
  readonly id: string;
  readonly displayName: string;
  normalize(rawPayload: unknown): NormalizedAgentEvent | null;
}
