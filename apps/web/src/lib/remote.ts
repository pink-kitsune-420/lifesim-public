// Phone access (T-804): this copy of the game was served by the desktop app on the PC (the page carries a
// `lifesim-remote` mark). Saves are the PC's, read and written through it, and AI requests go through it to the
// PC's model server. Both need the pairing code from the link the desktop app shows (`#pair=<code>`), which is kept
// in this browser and taken out of the address bar.
import type { KV } from './saves';

const TOKEN_KEY = 'lifesim.pairing.v1';

/** True when this page was served by the desktop app's phone access. */
export const isRemote = (): boolean => typeof document !== 'undefined' && !!document.querySelector('meta[name="lifesim-remote"]');

/** The pairing code: from the link this page was opened with (kept from then on), or from an earlier visit. */
export function pairingCode(): string | null {
  if (typeof location === 'undefined' || typeof localStorage === 'undefined') return null;
  const m = /(?:^#|&)pair=([0-9a-f]{32})(?:&|$)/.exec(location.hash);
  if (m) {
    localStorage.setItem(TOKEN_KEY, m[1]!);
    history.replaceState(null, '', location.pathname + location.search);
  }
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * A pairing link opened in a tab that already shows the game only changes the address's `#` part, which doesn't
 * reload the page: keep the code and start again with it.
 */
export function watchPairing(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('hashchange', () => {
    if (/(?:^#|&)pair=[0-9a-f]{32}/.test(location.hash)) {
      pairingCode();
      location.reload();
    }
  });
}

export class NotPairedError extends Error {
  constructor() {
    super("This phone isn't paired with your PC yet. On the PC, open the desktop app, choose Play on your phone, and scan the code.");
    this.name = 'NotPairedError';
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** The PC's save folder, through phone access. Values travel as JSON text, as in the desktop app. */
export class RemoteKV implements KV {
  constructor(
    private readonly code: string | null,
    private readonly fetchFn: Fetch = (url, init) => fetch(url, init),
  ) {}

  private async call<T>(op: string, body: unknown): Promise<T> {
    if (!this.code) throw new NotPairedError();
    let res: Response;
    try {
      res = await this.fetchFn(`/api/kv/${op}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.code}` },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error("Can't reach your PC. Is the desktop app open, with phone access on?");
    }
    if (res.status === 401) throw new NotPairedError();
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(json.error ?? `The PC answered ${res.status}.`);
    return json as T;
  }

  async get<T>(key: string): Promise<T | undefined> {
    const { value } = await this.call<{ value: string | null }>('get', { key });
    return value === null || value === undefined ? undefined : (JSON.parse(value) as T);
  }
  async setMany(entries: [string, unknown][]): Promise<void> {
    if (entries.length) await this.call('set', { entries: entries.map(([k, v]) => [k, JSON.stringify(v)]) });
  }
  async delMany(keys: string[]): Promise<void> {
    if (keys.length) await this.call('del', { keys });
  }
  async keys(prefix: string): Promise<string[]> {
    return (await this.call<{ keys: string[] }>('keys', { prefix })).keys;
  }
}

/** On a phone, ComfyUI (pictures) is the PC's, through the relay; the pairing code is in the path (T-806). */
export function remotePictures(code: string | null): string {
  return `${location.origin}/img/${code ?? 'not-paired'}`;
}

/** The AI settings on a phone: the PC relays to its own model server (and adds its own key, if it has one). */
export function remoteAiSettings(code: string | null): { endpoint: string; apiKey: string } {
  return { endpoint: `${location.origin}/ai/v1`, apiKey: code ?? '' };
}
