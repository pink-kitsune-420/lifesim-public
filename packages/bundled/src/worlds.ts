// The world picker (T-701): settings are mods tagged 'setting' (a city, a village...). Picking one turns it on and
// every other setting off; the scenarios you can start are the ones that setting registers.
import type { Content, ModDefinition, ScenarioDef } from '@lifesim/engine';

export const isSetting = (m: ModDefinition): boolean => (m.tags ?? []).includes('setting');

/** The setting mods among `mods`, in their order. */
export const settingsIn = (mods: ModDefinition[]): ModDefinition[] => mods.filter(isSetting);

/** A sort of game pack. Players choose a "game pack"; in the code it is a setting. A world is a place inside one. */
export interface WorldGenre {
  id: string;
  label: string;
  about: string;
  /** A world with one of these tags belongs here. */
  tags: readonly string[];
}
/** In the order they are looked through: a ruined modern town is a ruined one first. */
export const WORLD_GENRES: readonly WorldGenre[] = [
  { id: 'ruined', label: 'Post-apocalyptic', about: 'What is left, and who', tags: ['post-apocalyptic', 'survival'] },
  { id: 'space', label: 'Space', about: 'Ships, stations, other people’s planets', tags: ['sci-fi', 'space', 'cyberpunk'] },
  { id: 'fantasy', label: 'Medieval fantasy', about: 'Castles, villages, and a little magic', tags: ['medieval', 'fantasy'] },
  { id: 'modern', label: 'Modern living', about: 'Jobs, rent, friends and a phone', tags: ['modern'] },
];
const OTHER: WorldGenre = { id: 'other', label: 'Other game packs', about: 'Made by you, or by someone else', tags: [] };
const SHOWN = ['modern', 'fantasy', 'ruined', 'space', 'other'];

export const genreOf = (m: ModDefinition): WorldGenre => WORLD_GENRES.find((g) => g.tags.some((t) => m.tags?.includes(t))) ?? OTHER;

/** The settings among `mods` by genre. Genres without a world are left out. */
export function settingsByGenre(mods: ModDefinition[]): { genre: WorldGenre; settings: ModDefinition[] }[] {
  const all = settingsIn(mods);
  return [...WORLD_GENRES, OTHER]
    .map((genre) => ({ genre, settings: all.filter((m) => genreOf(m).id === genre.id) }))
    .filter((g) => g.settings.length)
    .sort((a, b) => SHOWN.indexOf(a.genre.id) - SHOWN.indexOf(b.genre.id));
}

/**
 * The enabled mod list with `settingId` on, and every other setting and whatever it can't be used with off. Other
 * choices are kept. `usual` are the mods that are on unless a player turns them off.
 */
export function modsForSetting(mods: ModDefinition[], settingId: string, enabled: string[], usual: readonly string[] = []): string[] {
  const clashes = (id: string | undefined) => mods.find((m) => m.id === id)?.conflicts ?? [];
  const off = new Set([...settingsIn(mods).map((m) => m.id), ...clashes(settingId)]);
  // What the last setting had no place for comes back, if it is usually on.
  const back = clashes(activeSetting(mods, enabled)).filter((id) => usual.includes(id) && !enabled.includes(id));
  return [...[...enabled, ...back].filter((id) => !off.has(id) && id !== settingId), settingId];
}

/** The setting that is on in `enabled` (the first, if somehow several are). */
export const activeSetting = (mods: ModDefinition[], enabled: string[]): string | undefined =>
  settingsIn(mods).find((m) => enabled.includes(m.id))?.id;

/** The enabled list with one world at most: the one that is active stays. */
export function oneSetting(mods: ModDefinition[], enabled: string[]): string[] {
  const active = activeSetting(mods, enabled);
  const others = new Set(settingsIn(mods).flatMap((m) => (m.id === active ? [] : [m.id])));
  return enabled.some((id) => others.has(id)) ? enabled.filter((id) => !others.has(id)) : enabled;
}

/** Scenarios the setting registers (scenarios from other mods are listed too: they're setting-free). */
export function settingScenarios(content: Content, settingId: string): ScenarioDef[] {
  const settings = new Set(content.mods.filter((m) => m.tags.includes('setting')).map((m) => m.id));
  return content.scenarios.all().filter((s) => {
    const owner = content.scenarios.ownerOf(s.id);
    return owner === settingId || !owner || !settings.has(owner);
  });
}
