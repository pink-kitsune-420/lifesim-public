// Persistent local OC Passport Library (stored in browser localStorage under 'lifesim.passports.v1').
// Zero network calls, zero external dependencies, graceful fallback when storage is unavailable.
import { exportCharacterCard, parseCharacterCard, type CharacterCard } from '@lifesim/engine';

export const PASSPORT_STORAGE_KEY = 'lifesim.passports.v1';
const MAX_PASSPORTS = 48;
const MAX_PORTRAIT_CHARS = 180_000;

export interface SavedPassportEntry {
  id: string;
  savedAt: number;
  card: CharacterCard;
}

function safeId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `oc-${slug || 'traveler'}-${Date.now().toString(36)}`;
}

function readStorage(): SavedPassportEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PASSPORT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: SavedPassportEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
      const savedAt = typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) ? obj.savedAt : Date.now();
      const res = parseCharacterCard(obj.card);
      if (id && res.ok) out.push({ id, savedAt, card: res.card });
      if (out.length >= MAX_PASSPORTS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function writeStorage(list: SavedPassportEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PASSPORT_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_PASSPORTS)));
  } catch {
    // Ignore quota or privacy-mode storage errors cleanly.
  }
}

let listState = $state<SavedPassportEntry[]>(readStorage());

export const passports = {
  get entries(): readonly SavedPassportEntry[] {
    return listState;
  },

  reload(): void {
    listState = readStorage();
  },

  save(card: CharacterCard, existingId?: string): { entry: SavedPassportEntry; note?: string } {
    const checked = exportCharacterCard(card.player, { setting: card.setting, scenario: card.scenario });
    let note: string | undefined;
    if (checked.player.portrait && checked.player.portrait.length > MAX_PORTRAIT_CHARS) {
      delete checked.player.portrait;
      note = 'Saved to OC Library (large portrait omitted to fit browser storage; use Download JSON to keep it).';
    }
    const id = existingId && listState.some((e) => e.id === existingId) ? existingId : safeId(checked.player.name);
    const entry: SavedPassportEntry = { id, savedAt: Date.now(), card: checked };
    const rest = listState.filter((e) => e.id !== id);
    listState = [entry, ...rest].slice(0, MAX_PASSPORTS);
    writeStorage(listState);
    return { entry, ...(note ? { note } : {}) };
  },

  remove(id: string): void {
    listState = listState.filter((e) => e.id !== id);
    writeStorage(listState);
  },

  importJson(text: string): { ok: true; entry: SavedPassportEntry; note?: string } | { ok: false; error: string } {
    try {
      const parsed = parseCharacterCard(JSON.parse(text));
      if (!parsed.ok) return { ok: false, error: parsed.errors.join(' ') };
      const saved = this.save(parsed.card);
      return { ok: true, entry: saved.entry, ...(saved.note ? { note: saved.note } : {}) };
    } catch {
      return { ok: false, error: 'Could not read that JSON passport file.' };
    }
  },

  exportJson(id: string): string | null {
    const found = listState.find((e) => e.id === id);
    return found ? JSON.stringify(found.card, null, 2) : null;
  },
};
