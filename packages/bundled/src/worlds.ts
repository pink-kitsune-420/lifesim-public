// The world picker (T-701): settings are mods tagged 'setting' (a city, a village...). Picking one turns it on and
// every other setting off; the scenarios you can start are the ones that setting registers.
import type { Content, ModDefinition, ScenarioDef } from '@lifesim/engine';

export const isSetting = (m: ModDefinition): boolean => (m.tags ?? []).includes('setting');

/** The setting mods among `mods`, in their order. */
export const settingsIn = (mods: ModDefinition[]): ModDefinition[] => mods.filter(isSetting);

/** Tags to filter settings by (everything but 'setting' itself), sorted. */
export const settingTags = (mods: ModDefinition[]): string[] =>
  [...new Set(settingsIn(mods).flatMap((m) => (m.tags ?? []).filter((t) => t !== 'setting')))].sort();

/** The enabled mod list with `settingId` on and every other setting off. Other choices are kept. */
export function modsForSetting(mods: ModDefinition[], settingId: string, enabled: string[]): string[] {
  const others = new Set(settingsIn(mods).map((m) => m.id));
  others.delete(settingId);
  return [...enabled.filter((id) => !others.has(id) && id !== settingId), settingId];
}

/** The setting that is on in `enabled` (the first, if somehow several are). */
export const activeSetting = (mods: ModDefinition[], enabled: string[]): string | undefined =>
  settingsIn(mods).find((m) => enabled.includes(m.id))?.id;

/** Scenarios the setting registers (scenarios from other mods are listed too: they're setting-free). */
export function settingScenarios(content: Content, settingId: string): ScenarioDef[] {
  const settings = new Set(content.mods.filter((m) => m.tags.includes('setting')).map((m) => m.id));
  return content.scenarios.all().filter((s) => {
    const owner = content.scenarios.ownerOf(s.id);
    return owner === settingId || !owner || !settings.has(owner);
  });
}
