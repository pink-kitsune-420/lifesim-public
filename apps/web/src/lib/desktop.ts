// The desktop app (apps/desktop, Tauri): saves go to files on disk through the app's own commands instead of
// IndexedDB. Same KV interface as the browser, so SaveStore doesn't know the difference.
import { invoke } from '@tauri-apps/api/core';
import type { KV } from './saves';

/** True inside the desktop app's window. */
export const isDesktop = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

/** Values cross to the app as JSON text; it writes one file per key. */
export class DesktopKV implements KV {
  constructor(private readonly call: Invoke = invoke) {}

  async get<T>(key: string): Promise<T | undefined> {
    const raw = await this.call<string | null>('kv_get', { key });
    return raw === null || raw === undefined ? undefined : (JSON.parse(raw) as T);
  }
  async setMany(entries: [string, unknown][]): Promise<void> {
    if (entries.length) await this.call('kv_set_many', { entries: entries.map(([k, v]) => [k, JSON.stringify(v)]) });
  }
  async delMany(keys: string[]): Promise<void> {
    if (keys.length) await this.call('kv_del_many', { keys });
  }
  keys(prefix: string): Promise<string[]> {
    return this.call<string[]>('kv_keys', { prefix });
  }
  /** Where the saves are, to show the player. */
  dir(): Promise<string> {
    return this.call<string>('saves_dir');
  }
}

// ---- phone access (T-804) ----

export interface PhoneLink {
  /** "Tailscale", "Wi-Fi" or "Ethernet". */
  label: string;
  /** The game's address on that network, with the pairing code. */
  url: string;
}
export interface PhoneInfo {
  port: number;
  links: PhoneLink[];
}

/** The desktop app's phone access: serve this game, the saves and an AI relay to phones (remote.rs). */
export const phoneAccess = {
  /** Turn it on (or restart it), relaying AI requests to the model server and pictures to the ComfyUI this game uses. */
  start: (aiEndpoint: string, aiKey: string, imgEndpoint = '') => invoke<PhoneInfo>('phone_start', { aiEndpoint, aiKey, imgEndpoint }),
  stop: () => invoke<void>('phone_stop'),
  status: () => invoke<PhoneInfo | null>('phone_status'),
  /** A new pairing code; phones paired before have to scan again. */
  forget: () => invoke<PhoneInfo | null>('phone_forget'),
};
