import { Game, loadMods, type SettingsStore } from '@lifesim/engine';
import type { ImageCache } from '@lifesim/images';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';

// A world with the picture mods on (T-1501...T-1506).
const PICTURES = ['scenes', 'portraits'];
export function artWorld(setting: 'city' | 'town', seed = 1, settings?: SettingsStore) {
  const ids = setting === 'city' ? [...DEFAULT_MODS, ...PICTURES] : modsForSetting(BUNDLED_MODS, 'town', [...DEFAULT_MODS, ...PICTURES]);
  const content = loadMods(BUNDLED_MODS, ids, settings ? { settings } : undefined).content;
  return Game.create(content, setting === 'city' ? 'city.new-in-town' : 'town.cottage', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
}

export function memoryCache(): ImageCache & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k),
    put: async (k, v) => void data.set(k, v),
    del: async (ks) => ks.forEach((k) => data.delete(k)),
    keys: async (p) => [...data.keys()].filter((k) => k.startsWith(p)),
  };
}
export const SERVER = {
  scenes: { checkpoint: 'fake-xl.safetensors' },
  portraits: { checkpoint: 'fake-xl.safetensors' },
};
