import type { Life } from './life';

export interface WorldServer {
  hostSecretToken: string;
  listen(port?: number, host?: string): Promise<number>;
  close(): Promise<void>;
}
export function createWorldServer(config?: { life?: Life; [setting: string]: unknown }): WorldServer;
export function runWorldServer(config: { life?: Life; [setting: string]: unknown }): Promise<WorldServer>;
