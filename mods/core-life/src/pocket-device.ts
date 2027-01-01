// Universal, setting-free Pocket Device & Capability registry.
// Any modern, historical, fantasy, or sci-fi setting can register devices (phones, ledgers, commlinks,
// laptops) with capability tags; the Phone / Device hub adapts automatically to what the character owns.

import { money, type EquipmentDef, type Game, type Id, type ModApi, type WorldRulesDef } from '@lifesim/engine';
import { containerItemCount, homeContainerId } from './carry';
import { registerEquipment } from './index';

export type DeviceCapability = 'messages' | 'contacts' | 'journal' | 'banking' | 'markets' | 'jobs' | 'web' | 'camera' | 'remote-work' | 'cloud-sync';

export type PocketDeviceFrame = 'smartphone' | 'ledger' | 'grimoire' | 'commlink';

export interface PocketDeviceAppDef {
  id: string;
  label: string;
  icon?: string;
  summary?: string;
  /** Optional engine UI slot rendered when opening this app inside the handheld overlay. */
  slot?: string;
}

export interface PocketDeviceDef {
  id: string;
  label: string;
  /** Short pill label in the TopBar when carried (e.g. 'Phone', 'Ledger', 'Grimoire', 'Commlink'). */
  shortLabel?: string;
  /** Visual handheld frame theme used by the interactive device overlay. */
  frame?: PocketDeviceFrame;
  /** 0 = analog/ledger, 1 = budget/starter, 2 = midrange, 3 = flagship/elite */
  tier: 0 | 1 | 2 | 3;
  price: number;
  /** Shop suffix (`sold:<soldAt>`), e.g. 'gear', 'stationery', 'arcane', 'cyber-gear'. */
  soldAt: string;
  description: string;
  capabilities: DeviceCapability[];
  /** Setting/era hints used to choose the default starter device and upgrade path. */
  eras?: string[];
  /** The age it was first made in: no shop has it before. */
  from?: string;
  /** Marks this device as the default starter for its matching era. */
  defaultStarter?: boolean;
  /** Optional custom interactive apps rendered on this device's home grid. */
  customApps?: PocketDeviceAppDef[];
  resaleRatio?: number;
  weightKg?: number;
  effects?: EquipmentDef['effects'];
}

export const DEVICE_CAPABILITY_LABELS: Record<DeviceCapability, string> = {
  messages: 'Messages & Calls',
  contacts: 'Contacts',
  journal: 'Journal & Notes',
  banking: 'Mobile Banking',
  markets: 'Stock Exchange',
  jobs: 'Job Board',
  web: 'Web Browser',
  camera: 'Street Camera',
  'remote-work': 'Remote Gigs',
  'cloud-sync': 'Cloud Sync',
};

export const BUILTIN_POCKET_DEVICES: PocketDeviceDef[] = [
  {
    id: 'budget-smartphone',
    label: 'Budget Smartphone',
    shortLabel: 'Phone',
    frame: 'smartphone',
    from: 'connected',
    tier: 1,
    price: 75,
    soldAt: 'gear',
    defaultStarter: true,
    eras: ['modern', 'contemporary'],
    weightKg: 0.16,
    resaleRatio: 0.5,
    capabilities: ['messages', 'contacts', 'journal', 'banking', 'jobs', 'web'],
    description:
      'Reliable entry-level smartphone with calls, messages, notes, mobile banking, job listings, and basic web access. Too underpowered for live stock trading or pro photography.',
  },
  {
    id: 'midrange-smartphone',
    label: 'Midrange Smartphone',
    shortLabel: 'Phone',
    frame: 'smartphone',
    from: 'connected',
    tier: 2,
    price: 290,
    soldAt: 'gear',
    eras: ['modern', 'contemporary'],
    weightKg: 0.18,
    resaleRatio: 0.55,
    capabilities: ['messages', 'contacts', 'journal', 'banking', 'markets', 'jobs', 'web', 'camera'],
    description: 'Crisp OLED phone with capable dual optics. Unlocks live Stock Exchange trading on the go and mobile street photography.',
    effects: {
      unlocksTags: ['can:photograph'],
      impressionBonus: { social: 0.02 },
    },
  },
  {
    id: 'flagship-smartphone',
    label: 'Flagship Smartphone',
    shortLabel: 'Phone',
    frame: 'smartphone',
    from: 'connected',
    tier: 3,
    price: 780,
    soldAt: 'gear',
    eras: ['modern', 'contemporary'],
    weightKg: 0.2,
    resaleRatio: 0.6,
    capabilities: ['messages', 'contacts', 'journal', 'banking', 'markets', 'jobs', 'web', 'camera', 'remote-work', 'cloud-sync'],
    description:
      'Top-tier pocket workstation with pro optics and desktop mode. Unlocks mobile stock trading, street photography, and on-the-go remote freelance work.',
    effects: {
      unlocksTags: ['can:photograph', 'can:freelance'],
      skillMultipliers: { 'skill.computing': 1.1 },
      impressionBonus: { social: 0.04, interview: 0.03 },
    },
  },
  {
    id: 'pocket-diary',
    label: 'Pocket Diary',
    shortLabel: 'Diary',
    frame: 'ledger',
    tier: 0,
    price: 8,
    soldAt: 'gear',
    eras: ['modern', 'contemporary', 'historical', 'low-tech'],
    weightKg: 0.15,
    resaleRatio: 0.4,
    capabilities: ['journal'],
    description: 'Compact ruled pocket notebook and pen for keeping written daily diary entries and personal notes — no battery required.',
  },
  {
    id: 'pocket-ledger',
    label: 'Leather Pocket Ledger',
    shortLabel: 'Ledger',
    frame: 'ledger',
    tier: 0,
    price: 14,
    soldAt: 'stationery',
    defaultStarter: true,
    eras: ['historical', 'low-tech'],
    weightKg: 0.22,
    resaleRatio: 0.45,
    capabilities: ['contacts', 'journal', 'banking'],
    description: 'Stitched leather pocket notebook and brass pencil for keeping contacts, personal notes, and accounts.',
  },
  {
    id: 'travelers-grimoire',
    label: "Traveler's Grimoire",
    shortLabel: 'Grimoire',
    frame: 'grimoire',
    tier: 2,
    price: 120,
    soldAt: 'arcane',
    defaultStarter: true,
    eras: ['fantasy', 'arcane'],
    weightKg: 0.45,
    resaleRatio: 0.5,
    capabilities: ['contacts', 'journal', 'banking', 'jobs', 'web'],
    description: 'Runed pocket compendium holding contacts, chronicle pages, guild bounties, and arcane lore.',
  },
  {
    id: 'wrist-commlink',
    label: 'Holo Wrist-Commlink',
    shortLabel: 'Commlink',
    frame: 'commlink',
    tier: 3,
    price: 420,
    soldAt: 'cyber-gear',
    defaultStarter: true,
    eras: ['sci-fi', 'cyberpunk', 'futuristic'],
    weightKg: 0.12,
    resaleRatio: 0.55,
    capabilities: ['messages', 'contacts', 'journal', 'banking', 'markets', 'jobs', 'web', 'camera', 'remote-work', 'cloud-sync'],
    description: 'Personal holographic wrist-link granting full access to comms, net feeds, markets, and remote contracts.',
    effects: {
      unlocksTags: ['can:photograph', 'can:freelance'],
    },
  },
];

/** Non-phone gear that can also satisfy specific device capabilities when carried or kept at home. */
export const AUX_CAPABILITY_ITEMS: Record<string, DeviceCapability[]> = {
  laptop: ['markets', 'web', 'jobs', 'remote-work'],
};

export const pocketDevicesRegistry = (game: Game) => game.content.customRegistry<PocketDeviceDef>('pocket-devices');

export function registerPocketDevice(api: ModApi, def: PocketDeviceDef): void {
  api.registry<PocketDeviceDef>('pocket-devices').add(def);
  registerEquipment(api, {
    id: def.id,
    label: def.label,
    slot: 'device',
    price: def.price,
    soldAt: def.soldAt,
    size: 'tiny',
    weightKg: def.weightKg ?? 0.18,
    description: def.description,
    resaleRatio: def.resaleRatio ?? 0.5,
    effects: def.effects,
    tags: ['pocket-device', `device-tier:${def.tier}`, ...(def.from ? [`from:${def.from}`] : [])],
  });
}

export function registerCorePocketDevices(api: ModApi): void {
  api.defineRegistry<PocketDeviceDef>('pocket-devices');
  for (const def of BUILTIN_POCKET_DEVICES) registerPocketDevice(api, def);
}

/** Roughly when a world is set, going by what it says of itself. */
export function worldEraBucket(game: Game): 'modern' | 'low-tech' | 'sci-fi' {
  const rules = game.content.customRegistry<WorldRulesDef>('world-rules')?.all()[0];
  const scenario = game.content.scenarios.get(game.world.scenario);
  const { look } = game.look();
  const hints = [rules?.era ?? '', ...(scenario?.tags ?? []), look.frame ?? '', look.icon ?? '', look.title ?? ''].join(' ').toLowerCase();
  if (/sci-fi|scifi|cyber|futur|space|holo|comm/.test(hints)) return 'sci-fi';
  if (/histor|medieval|fantasy|victorian|regency|low-tech|satchel|ledger|parchment/.test(hints)) return 'low-tech';
  return 'modern';
}

function matchesEra(def: PocketDeviceDef, era: 'modern' | 'low-tech' | 'sci-fi'): boolean {
  if (!def.eras?.length) return true;
  if (era === 'sci-fi') return def.eras.some((e) => /sci-fi|scifi|cyber|futur/i.test(e));
  if (era === 'low-tech') return def.eras.some((e) => /histor|fantasy|low-tech|medieval/i.test(e));
  return def.eras.some((e) => /modern|contemporary/i.test(e));
}

export function defaultStarterDeviceId(game: Game): string | null {
  const reg = pocketDevicesRegistry(game);
  if (!reg) return null;
  const override = typeof game.world.flags.defaultPocketDevice === 'string' ? game.world.flags.defaultPocketDevice : '';
  if (override && reg.get(override)) return override;
  const era = worldEraBucket(game);
  const all = reg.all();
  const matching = all.filter((d) => matchesEra(d, era));
  const preferred = matching.find((d) => d.defaultStarter) ?? matching.slice().sort((a, b) => a.tier - b.tier)[0];
  if (preferred) return preferred.id;
  return all.find((d) => d.defaultStarter)?.id ?? all[0]?.id ?? null;
}

function ownsItemOrHomeStash(game: Game, who: Id, itemId: Id): boolean {
  const me = game.char(who);
  if ((me.inventory[itemId] ?? 0) > 0) return true;
  if (me.homeId && containerItemCount(game, homeContainerId(me.homeId, 'general'), itemId) > 0) return true;
  return false;
}

/**
 * Ensures the character starts with their setting's starter pocket device once per save.
 * Uses `starterDeviceGranted` flag so intentionally selling or dropping it later never re-grants it.
 */
export function ensureStarterPocketDevice(game: Game, who: Id): string | null {
  const reg = pocketDevicesRegistry(game);
  if (!reg) return null;
  const me = game.char(who);
  const existing = reg
    .all()
    .filter((d) => (me.inventory[d.id] ?? 0) > 0)
    .sort((a, b) => b.tier - a.tier)[0];
  if (existing) {
    if (!me.flags.starterDeviceGranted) game.setFlag(who, 'starterDeviceGranted', true);
    return existing.id;
  }
  if (me.flags.starterDeviceGranted) return null;
  const starterId = defaultStarterDeviceId(game);
  if (!starterId || !game.content.items.has(starterId)) return null;
  game.give(who, starterId, 1);
  game.setFlag(who, 'starterDeviceGranted', true);
  return starterId;
}

export interface PocketDeviceReport {
  activeDevice: PocketDeviceDef | null;
  ownedDevices: PocketDeviceDef[];
  auxItems: { id: string; label: string; capabilities: DeviceCapability[] }[];
  capabilities: Set<DeviceCapability>;
  recommendedUpgrade: PocketDeviceDef | null;
  starterDeviceId: string | null;
  /** True for older saves created before starter pocket devices were added. */
  legacyNeedsRestore: boolean;
  eraBucket: 'modern' | 'low-tech' | 'sci-fi';
  hasCapability(cap: DeviceCapability): boolean;
  unlockHint(cap: DeviceCapability): string;
}

export function pocketDeviceReport(game: Game, who: Id): PocketDeviceReport {
  const reg = pocketDevicesRegistry(game);
  const me = game.char(who);
  const eraBucket = worldEraBucket(game);
  const allDefs = reg?.all() ?? [];
  const ownedDevices = allDefs.filter((d) => (me.inventory[d.id] ?? 0) > 0).sort((a, b) => b.tier - a.tier || b.price - a.price);
  const activeDevice = ownedDevices[0] ?? null;

  const capabilities = new Set<DeviceCapability>();
  for (const d of ownedDevices) {
    for (const c of d.capabilities) capabilities.add(c);
  }

  const auxItems: { id: string; label: string; capabilities: DeviceCapability[] }[] = [];
  for (const [itemId, caps] of Object.entries(AUX_CAPABILITY_ITEMS)) {
    if (ownsItemOrHomeStash(game, who, itemId)) {
      const label = game.content.items.get(itemId)?.label ?? itemId;
      auxItems.push({ id: itemId, label, capabilities: caps });
      for (const c of caps) capabilities.add(c);
    }
  }

  const eraDevices = allDefs.filter((d) => matchesEra(d, eraBucket)).sort((a, b) => a.tier - b.tier || a.price - b.price);
  const currentTier = activeDevice ? activeDevice.tier : -1;
  const recommendedUpgrade = eraDevices.find((d) => d.tier > currentTier && d.capabilities.length > (activeDevice?.capabilities.length ?? 0)) ?? null;
  const starterDeviceId = defaultStarterDeviceId(game);
  const legacyNeedsRestore = activeDevice === null && !me.flags.starterDeviceGranted && starterDeviceId !== null;

  const hasCapability = (cap: DeviceCapability) => capabilities.has(cap);

  const unlockHint = (cap: DeviceCapability): string => {
    if (capabilities.has(cap)) return '';
    const providers = eraDevices.filter((d) => d.capabilities.includes(cap));
    const auxProviders = Object.entries(AUX_CAPABILITY_ITEMS)
      .filter(([, caps]) => caps.includes(cap))
      .map(([id]) => {
        const def = game.content.items.get(id);
        return def ? (def.price !== undefined ? `${def.label} (${money(def.price, { compact: true })})` : def.label) : id;
      });
    const deviceNames = providers.slice(0, 1).map((d) => `${d.label} (${money(d.price, { compact: true })})`);
    const options = [...deviceNames, ...auxProviders];
    if (!options.length) return `${DEVICE_CAPABILITY_LABELS[cap]} is not supported by your current gear in this setting.`;
    const shopLabel = eraBucket === 'sci-fi' ? 'a tech or cyber shop' : eraBucket === 'low-tech' ? 'a stationer or outfitter' : 'a gear or tech shop';
    return `Requires ${options.join(' or ')} — available at ${shopLabel}.`;
  };

  return {
    activeDevice,
    ownedDevices,
    auxItems,
    capabilities,
    recommendedUpgrade,
    starterDeviceId,
    legacyNeedsRestore,
    eraBucket,
    hasCapability,
    unlockHint,
  };
}

export function hasDeviceCapability(game: Game, who: Id, cap: DeviceCapability): boolean {
  return pocketDeviceReport(game, who).hasCapability(cap);
}
