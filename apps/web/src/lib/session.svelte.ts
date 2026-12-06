import { observer } from './observer.svelte';
import { extensionMod, readExtension, type Extension } from '@lifesim/bundled';
import { BUNDLED_MODS, DEFAULT_MODS, MENU_ORDER, migratePictures, packToMod, providerFor, readPackBytes } from '@lifesim/bundled';
import {
  SLOTS,
  buildTree,
  checkSetting,
  leavesOf,
  dayOf,
  Game,
  loadMods,
  type Json,
  type Sample,
  type PerformResult,
  type PlayerSpec,
  type SaveFile,
  type SettingsStore,
  type SettingValue,
} from '@lifesim/engine';
import { IndexedKV, MemoryKV, newSlotId, SaveStore, TakenOverError, type SlotMeta } from './saves';
import { DesktopKV, isDesktop } from './desktop';
import { keepPicturesIn } from '@lifesim/images';
import { picturesIn, smaller } from './pictures';
import { MAX_PINS, readPins, readSeen, writePins, writeSeen } from './pins';
import { isRemote, NotPairedError, pairingCode, RemoteKV, remoteAiSettings, remotePictures, watchPairing } from './remote';

/** Served to a phone by the desktop app (T-804): saves and AI go through the PC. Read once, at start. */
const REMOTE = isRemote();
const PAIRING = REMOTE ? pairingCode() : null;
if (REMOTE) watchPairing();
/** How often an open game checks that no other device has taken it over (ms). */
const HOLDER_CHECK_MS = 4000;

/** The single save of M0, moved into a slot on first start. */
const LEGACY_SAVE_KEY = 'lifesim.save.v1';
const MODS_KEY = 'lifesim.mods.v1';
const NUMBERS_KEY = 'lifesim.numbers.v1';
function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
const SETTINGS_KEY = 'lifesim.settings.v1';
/** Imported data-only mod packs (T-801), by id, as the JSON they came in. */
const PACKS_KEY = 'lifesim.packs.v1';

const EXTENSIONS_KEY = 'lifesim.installedExtensions.v1';
function storedPacks(key = PACKS_KEY): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  return {};
}

function storedMods(): string[] {
  try {
    const raw = localStorage.getItem(MODS_KEY);
    if (raw) return JSON.parse(raw) as string[];
  } catch {
    /* fall through */
  }
  return [...DEFAULT_MODS];
}

function storedSettings(): SettingsStore {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as SettingsStore;
    }
  } catch {
    /* fall through */
  }
  return {};
}

class Session {
  /** The running game. Mutated in place by the engine; `version` tells the UI to re-read it. */
  game = $state.raw<Game | null>(null);
  version = $state(0);
  warnings = $state<string[]>([]);
  /** What loading the save updated (mod migrations). */
  notes = $state<string[]>([]);
  /** Just loaded a save: show the "Previously" card (mods fill SLOTS.previously) until the player carries on. */
  welcomeBack = $state(false);
  /** Show needs, mood and feelings as numbers too (T-1202); words only by default. */
  hidePictures = $state(readFlag('lifesim.hidePictures.v1'));
  setPicturesHidden(hidden: boolean) {
    this.hidePictures = hidden;
    try {
      localStorage.setItem('lifesim.hidePictures.v1', hidden ? '1' : '0');
    } catch {
      /* session only */
    }
  }
  showNumbers = $state(readFlag(NUMBERS_KEY));
  setShowNumbers(on: boolean) {
    this.showNumbers = on;
    try {
      localStorage.setItem(NUMBERS_KEY, on ? '1' : '0');
    } catch {
      /* private mode: just this session */
    }
  }
  /** The player's needs as the clock moves (display only, for trends; not saved). */
  needSamples: Record<string, Sample[]> = {};
  noteNeeds() {
    const g = this.game;
    if (!g) return;
    const t = g.world.time;
    for (const s of g.content.stats.all()) {
      if (s.kind !== 'need') continue;
      const list = (this.needSamples[s.id] ??= []);
      if (list.at(-1)?.t === t) continue;
      if (list.length && list.at(-1)!.t > t) list.length = 0;
      list.push({ t, v: g.stat(g.player.id, s.id) });
      while (list.length && t - list[0]!.t > 3 * 60) list.shift();
    }
  }
  /** Why the last attempt to load a save failed (shown on the title screen). */
  loadError = $state<string | null>(null);
  importingSave = $state(false);
  /** Person the action column is turned toward. */
  target = $state<string | null>(null);
  /** Mods chosen for the next new game. */
  enabled = $state<string[]>(storedMods());
  /** The player's mod settings (per browser, not per save). */
  settings = $state<SettingsStore>(storedSettings());
  /** Imported packs (raw JSON by id) and the mods made from them; a pack that no longer checks out is left out. */
  packs = $state<Record<string, unknown>>(storedPacks());
  packMods = $derived(
    Object.values(this.packs).flatMap((j) => {
      const r = packToMod(j);
      return r.ok ? [r.mod] : [];
    }),
  );
  extensions = $state<Record<string, unknown>>(storedPacks(EXTENSIONS_KEY));
  extensionMods = $derived(
    Object.values(this.extensions).flatMap((raw) => {
      try {
        return [extensionMod(readExtension(raw))];
      } catch {
        return [];
      }
    }),
  );
  allMods = $derived([...BUNDLED_MODS, ...this.packMods, ...this.extensionMods]);
  /** Why the last pack import failed, one line per problem. */
  packErrors = $state<string[]>([]);
  /** The settings the mods get: on a phone, AI requests go to the PC's relay instead of this device. */
  modSettings = $derived<SettingsStore>(
    REMOTE
      ? {
          ...this.settings,
          ai: { ...(this.settings.ai ?? {}), ...remoteAiSettings(PAIRING) },
          // Pictures are drawn by the PC's ComfyUI, through the relay (T-806).
          scenes: { ...(this.settings.scenes ?? {}), endpoint: remotePictures(PAIRING) },
          portraits: { ...(this.settings.portraits ?? {}), endpoint: remotePictures(PAIRING) },
        }
      : this.settings,
  );
  preview = $derived(loadMods(this.allMods, this.enabled, { settings: this.modSettings }));
  lastResult = $state<PerformResult | null>(null);
  /** Save slots, newest first. `ready` once the store has been read. */
  slots = $state<SlotMeta[]>([]);
  ready = $state(false);
  /** The slot the running game autosaves to. Setting it reads that save's pinned shortcuts (T-1405). */
  private slot: string | null = null;
  get slotId(): string | null {
    return this.slot;
  }
  set slotId(id: string | null) {
    this.dialogSaveFailed = false;
    this.slot = id;
    this.pins = readPins(id);
    this.seen = readSeen(id);
  }
  /** Notes on the pause screen already seen in this save (the badge counts the rest). */
  seen = $state<string[]>([]);
  seeNotes(keys: string[]) {
    if (keys.every((k) => this.seen.includes(k))) return;
    // Only what is shown now: a note that goes and comes back with the same words counts as seen.
    this.seen = [...new Set([...this.seen, ...keys])].slice(-50);
    writeSeen(this.slotId, this.seen);
  }
  /** Pinned shortcuts of this save (a UI preference, not world state). */
  pins = $state<string[]>([]);
  /** Pin or unpin; false when three are pinned already. */
  togglePin(id: string): boolean {
    if (this.pins.includes(id)) this.pins = this.pins.filter((p) => p !== id);
    else if (this.pins.length >= MAX_PINS) return false;
    else this.pins = [...this.pins, id];
    writePins(this.slotId, this.pins);
    return true;
  }
  slotName = '';
  /** Where saves live: this device's files in the desktop app, the PC's through phone access, else this browser. */
  readonly saveLocation: 'desktop' | 'remote' | 'browser' = isDesktop() ? 'desktop' : REMOTE ? 'remote' : 'browser';
  /** On a phone: whether it has a pairing code (it may still be refused if the PC made a new one). */
  readonly paired = !REMOTE || PAIRING !== null;
  private readonly kv = isDesktop()
    ? new DesktopKV()
    : REMOTE
      ? new RemoteKV(PAIRING)
      : typeof indexedDB === 'undefined'
        ? new MemoryKV()
        : new IndexedKV();
  private readonly store = new SaveStore(this.kv);
  /** Where pictures are kept: next to the saves (T-806), shared by every save of a world (T-1503). */
  private readonly pictures = picturesIn(this.kv);
  /** This device, for the "who has this life open" lock. */
  readonly device = newSlotId();
  /** Another device opened the running game's life since: this one stopped saving (T-804). */
  takenOver = $state(false);
  private unwatchAi: (() => void) | null = null;
  /** Writes run one after another, in order. */
  private writing: Promise<unknown> = Promise.resolve();

  constructor() {
    // Pictures (portraits, scenes) are kept with the saves (T-806).
    keepPicturesIn(this.pictures, smaller);
    void this.init();
    if (typeof window !== 'undefined') {
      setInterval(() => void this.checkHolder(), HOLDER_CHECK_MS);
      // A phone coming back from the pocket checks straight away.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void this.checkHolder();
      });
    }
  }

  /** Notice another device taking the running game's life over, without waiting for the next save. */
  private async checkHolder() {
    const id = this.slotId;
    if (!this.game || !id || this.takenOver) return;
    try {
      const holder = await this.store.holder(id);
      if (holder && holder !== this.device && this.slotId === id) this.takenOver = true;
    } catch {
      // Unreachable for a moment (a phone between networks): the next save or check will tell.
    }
  }

  /** Open the life again here, with whatever the other device did, and carry on from there. */
  async takeBack(): Promise<boolean> {
    const id = this.slotId;
    if (!id) return false;
    return this.open(id);
  }

  /** Do something with a place's picture (T-806): draw another, use your own... Returns a problem, or null. */
  async chooseBackdrop(place: string, by: string, item: string, file?: string): Promise<string | null> {
    if (!this.game) return null;
    const err = await this.game.chooseBackdrop(place, by, item, file);
    this.version++;
    return err;
  }

  /** Leave a life another device has taken over, without saving over it. */
  async leave() {
    observer.bind(null);
    this.game = null;
    this.slotId = null;
    this.takenOver = false;
    await this.refreshSlots();
  }

  private async init() {
    try {
      const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
      if (legacy !== null) {
        await this.store.importLegacy(legacy);
        localStorage.removeItem(LEGACY_SAVE_KEY);
      }
      await this.refreshSlots();
    } catch (err) {
      this.loadError =
        err instanceof NotPairedError || REMOTE ? (err as Error).message : `Saves are unavailable in this browser: ${(err as Error).message}`;
    }
    this.ready = true;
  }

  /** Check the AI server in the background and redraw when its status changes. */
  private watchAi(game: Game) {
    observer.bind(game);
    this.unwatchAi?.();
    // Pictures from an avatar mod (T-703) arrive in the background: look again when one does.
    const unwatchPictures = [...game.content.avatars.all(), ...game.content.backdrops.all()].flatMap((a) =>
      a.onChange ? [a.onChange(() => this.version++)] : [],
    );
    this.unwatchAi = () => unwatchPictures.forEach((off) => off());
    const p = providerFor(game.content);
    if (!p) return;
    const offStatus = p.onStatus(() => this.version++);
    this.unwatchAi = () => {
      offStatus();
      unwatchPictures.forEach((off) => off());
    };
    if (p.status.state === 'unknown') void p.health();
  }

  async refreshSlots() {
    this.slots = await this.store.list();
  }

  get available() {
    return this.allMods;
  }

  /** Import a pack file (.json, or a .zip with one in it), check it, keep it and turn it on. */
  async importPack(file: Blob): Promise<boolean> {
    this.packErrors = [];
    try {
      const json = await readPackBytes(new Uint8Array(await file.arrayBuffer()));
      const r = packToMod(json);
      if (!r.ok) {
        this.packErrors = r.errors;
        return false;
      }
      if (this.extensions[r.mod.id]) {
        this.packErrors = ['This id belongs to an installed code extension.'];
        return false;
      }
      if (BUNDLED_MODS.some((m) => m.id === r.mod.id)) {
        this.packErrors = [`id: "${r.mod.id}" is already a built-in mod`];
        return false;
      }
      this.packs = { ...this.packs, [r.mod.id]: json };
      localStorage.setItem(PACKS_KEY, JSON.stringify(this.packs));
      if (!this.enabled.includes(r.mod.id)) this.setEnabled([...this.enabled, r.mod.id]);
      return true;
    } catch (err) {
      this.packErrors = [(err as Error).message];
      return false;
    }
  }

  installExtension(d: Extension) {
    if (this.packs[d.id] || BUNDLED_MODS.some((m) => m.id === d.id)) throw Error('This id is already in use.');
    const updated = { ...this.extensions, [d.id]: readExtension(d) };
    localStorage.setItem(EXTENSIONS_KEY, JSON.stringify(updated));
    this.extensions = updated;
    if (!this.enabled.includes(d.id)) this.setEnabled([...this.enabled, d.id]);
  }
  removeExtension(id: string) {
    const { [id]: removed, ...rest } = this.extensions;
    localStorage.setItem(EXTENSIONS_KEY, JSON.stringify(rest));
    this.extensions = rest;
    this.setEnabled(this.enabled.filter((k) => k !== id));
  }
  removePack(id: string) {
    const { [id]: _gone, ...rest } = this.packs;
    this.packs = rest;
    localStorage.setItem(PACKS_KEY, JSON.stringify(this.packs));
    this.setEnabled(this.enabled.filter((m) => m !== id));
  }

  setEnabled(ids: string[]) {
    this.enabled = ids;
    localStorage.setItem(MODS_KEY, JSON.stringify(ids));
  }

  toggleMod(id: string) {
    this.setEnabled(this.enabled.includes(id) ? this.enabled.filter((m) => m !== id) : [...this.enabled, id]);
  }

  /**
   * Check and store one setting. Returns the reason when the value is rejected. A running game is reloaded
   * from its save so mods set up again with the new value.
   */
  setSetting(modId: string, id: string, value: Json): string | null {
    const def = this.allMods.find((m) => m.id === modId)?.settings?.find((d) => d.id === id);
    if (!def) return 'Unknown setting.';
    const r = checkSetting(def, value);
    if (!r.ok) return r.reason;
    this.settings = { ...this.settings, [modId]: { ...(this.settings[modId] ?? {}), [id]: r.value } };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    if (this.game) this.reload();
    return null;
  }

  resetSettings(modId: string) {
    const { [modId]: _gone, ...rest } = this.settings;
    this.settings = rest;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    if (this.game) this.reload();
  }

  /** Set the running game up again with the current settings (same slot). */
  private reload() {
    this.tryLoad(() => this.game!.save());
  }

  newGame(scenario: string, player: PlayerSpec, seed?: number, options?: Record<string, SettingValue>) {
    const { content } = loadMods(this.allMods, this.enabled, { settings: this.modSettings });
    this.game = Game.create(content, scenario, { player, seed, options });
    this.watchAi(this.game);
    void migratePictures(this.game, this.pictures);
    this.warnings = content.problems.map((p) => p.message);
    this.notes = [];
    this.welcomeBack = false;
    this.needSamples = {};
    this.target = null;
    this.slotId = newSlotId();
    this.takenOver = false;
    this.slotName = `${player.name}, ${content.scenarios.get(scenario)?.label ?? scenario}`;
    void this.save();
    this.version++;
  }

  /**
   * Do something. Actions with a model step (a conversation reply) take a moment: `game.pending` is set meanwhile
   * and the UI shows who is thinking; everything else is refused until it lands.
   */
  async perform(key: string, input?: string, invited?: boolean): Promise<PerformResult> {
    this.welcomeBack = false;
    if (this.takenOver) return { ok: false, reason: 'This life is open on another device now.', minutes: 0, events: [] };
    // A follow-up step still running (the suggestions request after a line, about a second) finishes first, so
    // the player's choice isn't refused as busy.
    for (let b = this.background; ; b = this.background) {
      await b;
      if (b === this.background) break;
    }
    return this.run(key, input, invited);
  }

  /** A follow-up step (`auto` options) running by itself, or a resolved promise. */
  private background: Promise<unknown> = Promise.resolve();

  dialogWrites = $state(0);
  dialogSaveFailed = $state(false);

  async retryDialogSave() {
    this.dialogWrites++;
    this.dialogSaveFailed = !(await this.save()) && !this.takenOver;
    this.dialogWrites--;
  }

  private async run(key: string, input?: string, invited?: boolean, autos = 0): Promise<PerformResult> {
    const g = this.game!;
    this.noteNeeds();
    const observed = observer.action(g, key, input, invited, autos > 0);
    const wasDialog = g.openPanels(SLOTS.dialog, { viewer: g.player.id }).length > 0;
    if (wasDialog) this.dialogWrites++;
    try {
      const running = g.performAsync(key, undefined, { input, invited });
      this.version++;
      const result = await running.catch((error: unknown) => {
        observed?.({ ok: false, reason: 'Action raised an exception' });
        throw error;
      });
      observed?.(result);
      if (this.game !== g) return result;
      this.noteNeeds();
      // A follow-up's result isn't what the player did: keep showing theirs.
      if (!autos) this.lastResult = result;
      if (this.target && g.world.characters[this.target]?.location !== g.player.location) this.target = null;
      const saved = this.save();
      this.version++;
      if (wasDialog && (key.startsWith('activities.') || !g.openPanels(SLOTS.dialog, { viewer: g.player.id }).length)) {
        this.dialogSaveFailed = !(await saved) && !this.takenOver;
      }
      this.followUp(autos);
      return result;
    } finally {
      if (wasDialog) this.dialogWrites--;
    }
  }

  /**
   * Start the next `auto` option (a mod's follow-up step), if one is enabled. A follow-up turns itself off once
   * done; the cap keeps a mod that forgets from looping.
   */
  private followUp(autos = 0): void {
    const g = this.game;
    if (!g || g.pending || autos >= 3) return;
    const next = g.options().find((o) => o.auto && o.enabled);
    if (next) this.background = this.run(next.key, undefined, undefined, autos + 1).catch(() => undefined);
  }

  /** Autosave the running game to its slot. Writes are queued so they land in order. */
  save(): Promise<boolean> {
    const g = this.game;
    const id = this.slotId;
    if (!g || !id) return Promise.resolve(false);
    const name = this.slotName;
    // Fold old bookkeeping events into a checkpoint now and then (a no-op most of the time).
    g.compact();
    const job = this.writing.then(async () => {
      if (this.takenOver) return false;
      try {
        await this.store.writeGame(id, g, name, this.device);
        return true;
      } catch (err) {
        if (err instanceof TakenOverError) this.takenOver = this.slotId === id;
        else this.warnings = [...this.warnings, `Couldn't save: ${(err as Error).message}`];
        return false;
      }
    });
    this.writing = job;
    return job;
  }

  hasSave(): boolean {
    return this.slots.length > 0;
  }

  load(save: SaveFile) {
    // A save brings its own mod list; load whatever of it is installed.
    const ids = save.mods.map((m) => m.id).filter((id) => this.allMods.some((b) => b.id === id));
    const installed = this.allMods.filter((mod) => {
      const pack = this.packs[mod.id] as { boards?: unknown[] } | undefined;
      if (this.extensions[mod.id]) return this.enabled.includes(mod.id);
      return !pack?.boards?.length || this.enabled.includes(mod.id);
    });
    const cosmetics = this.enabled.filter((id) => {
      const raw = this.packs[id] as Record<string, unknown> | undefined;
      return (
        raw &&
        Array.isArray(raw.chessSets) &&
        !['actions', 'people', 'items', 'places', 'ties', 'jobs', 'boards', 'scenes', 'layout', 'texts'].some((k) => k in raw)
      );
    });
    const { content } = loadMods(installed, [...new Set([...ids.filter((id) => installed.some((m) => m.id === id)), ...cosmetics])], {
      settings: this.modSettings,
    });
    const { game, warnings, migrated } = Game.load(content, save);
    this.game = game;
    this.watchAi(game);
    void migratePictures(game, this.pictures);
    this.warnings = [...content.problems.map((p) => p.message), ...warnings];
    this.notes = migrated;
    this.welcomeBack = true;
    this.needSamples = {};
    this.target = null;
    this.version++;
    // Saved while a follow-up was on its way (the suggestions after a line): ask again.
    this.followUp();
  }

  /** Load without throwing: a broken or unmigratable save shows its reason on the title screen. */
  private tryLoad(read: () => SaveFile): boolean {
    try {
      this.load(read());
      this.loadError = null;
      return true;
    } catch (err) {
      this.loadError = (err as Error).message;
      return false;
    }
  }

  /** Open a save slot; the game keeps autosaving to it. */
  async open(id: string): Promise<boolean> {
    let save: SaveFile;
    let meta: SlotMeta | undefined;
    try {
      [save, meta] = await Promise.all([this.store.read(id), this.store.meta(id)]);
    } catch (err) {
      this.loadError = (err as Error).message;
      return false;
    }
    if (!this.tryLoad(() => save)) return false;
    this.slotId = id;
    this.slotName = meta?.name ?? 'Saved game';
    this.takenOver = false;
    // This device has it now; one that had it before stops saving.
    try {
      await this.store.claim(id, this.device);
    } catch (err) {
      this.warnings = [...this.warnings, `Couldn't save: ${(err as Error).message}`];
    }
    return true;
  }

  /** The most recently saved game. */
  continue(): Promise<boolean> {
    const newest = this.slots[0];
    return newest ? this.open(newest.id) : Promise.resolve(false);
  }

  async deleteSlot(id: string) {
    writePins(id, []);
    await this.store.remove(id);
    await this.refreshSlots();
  }

  /** Keep the current moment as its own slot; the game goes on autosaving to the original one. */
  async saveCopy(): Promise<string | null> {
    if (!this.game || !this.slotId) return null;
    if (!(await this.save())) return null;
    const id = newSlotId();
    await this.store.copy(this.slotId, id, `${this.slotName} (day ${dayOf(this.game.world.time) + 1} copy)`);
    writePins(id, this.pins);
    await this.refreshSlots();
    return id;
  }

  exportSave() {
    if (!this.game) return;
    const blob = new Blob([JSON.stringify(this.game.save())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lifesim-${this.game.player.name.toLowerCase().replace(/\W+/g, '-')}-day${Math.floor(this.game.world.time / 1440) + 1}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async importSave(file: File) {
    if (this.importingSave) return;
    this.importingSave = true;
    try {
      const text = await file.text();
      if (!this.tryLoad(() => JSON.parse(text) as SaveFile)) return;
      this.slotId = newSlotId();
      this.takenOver = false;
      this.slotName = `${this.game!.player.name} (imported)`;
      if (!(await this.save())) {
        this.loadError = this.warnings.at(-1) ?? 'Could not save the imported life. Try importing the file again.';
        this.game = null;
        this.slotId = null;
        return;
      }
      await this.refreshSlots();
    } catch (error) {
      this.loadError = (error as Error).message;
    } finally {
      this.importingSave = false;
    }
  }

  async quit() {
    if (this.takenOver) return this.leave();
    if (!(await this.save())) return;
    observer.bind(null);
    this.game = null;
    this.slotId = null;
    await this.refreshSlots();
  }
}

export const session = new Session();
// For the end-to-end test and for poking at a game from the browser console.
// `tree()`: every leaf of the Act tree with the branch labels above it, so specs can walk to it (T-1404).
(globalThis as unknown as { lifesim?: unknown }).lifesim = {
  session,
  Game,
  tree: () => {
    const g = session.game;
    if (!g) return [];
    return leavesOf(buildTree(g, g.options(), MENU_ORDER)).map((f) => ({
      label: f.leaf.label,
      full: f.leaf.option.label,
      enabled: f.leaf.option.enabled,
      trail: f.trail,
    }));
  },
};
