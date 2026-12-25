// The world picker (T-701): settings are mods tagged 'setting' (a city, a village...). Picking one turns it on and
// every other setting off; the scenarios you can start are the ones that setting registers.
import type { Content, ModDefinition, ScenarioDef } from '@lifesim/engine';

export const isSetting = (m: ModDefinition): boolean => (m.tags ?? []).includes('setting');

/** The setting mods among `mods`, in their order. */
export const settingsIn = (mods: ModDefinition[]): ModDefinition[] => mods.filter(isSetting);

/** Tags to filter settings by (what they are like, not that they are settings or came in a pack), sorted. */
export const settingTags = (mods: ModDefinition[]): string[] =>
  [...new Set(settingsIn(mods).flatMap((m) => (m.tags ?? []).filter((t) => t !== 'setting' && t !== 'pack')))].sort();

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
