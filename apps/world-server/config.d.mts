/** What a world server is told when it starts (see DEFAULT_WORLD_CONFIG). */
export interface WorldConfig {
  [setting: string]: unknown;
  worldName: string;
  port: number;
  bindMode: string;
  savePath: string;
  world: string;
}
export function loadWorldConfig(argv?: string[], env?: Record<string, string | undefined>): WorldConfig;
