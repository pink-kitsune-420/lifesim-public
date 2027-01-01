import { observer } from './observer.svelte';
import { dayOf, type Game, type SaveFile } from '@lifesim/engine';
import { MAX_PINS, readPins, readSeen, writePins, writeSeen } from './pins';
import { NotPairedError } from './remote';
import { recordWorldPosition, settlePushing } from './world/world-controller';
import { newSlotId, SaveStore, TakenOverError, type KV, type SlotMeta } from './saves';

const HOLDER_CHECK_MS = 4000;
const LEGACY_SAVE_KEY = 'lifesim.save.v1';

/** Storage lifecycle for a running session. The session restores the engine with its installed mods. */
export abstract class SessionSaves {
  abstract game: Game | null;
  abstract warnings: string[];
  abstract load(save: SaveFile): void;
  protected isSaveIsolated(): boolean {
    return false;
  }

  /** Why the last attempt to load a save failed (shown on the title screen). */
  loadError = $state<string | null>(null);
  importingSave = $state(false);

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

  /** This device, for the "who has this life open" lock. */
  readonly device = newSlotId();
  /** Another device opened the running game's life since: this one stopped saving (T-804). */
  takenOver = $state(false);

  /** Writes run one after another, in order. */
  private writing: Promise<unknown> = Promise.resolve();

  protected readonly kv: KV;
  private readonly store: SaveStore;
  dialogSaveFailed = $state(false);

  constructor(kv: KV) {
    this.kv = kv;
    this.store = new SaveStore(kv);
  }

  protected startSaves(remote: boolean) {
    void this.readSlots(remote);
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
    if (this.isSaveIsolated()) return;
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

  private async readSlots(remote: boolean) {
    try {
      const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
      if (legacy !== null) {
        await this.store.importLegacy(legacy);
        localStorage.removeItem(LEGACY_SAVE_KEY);
      }
      await this.refreshSlots();
    } catch (err) {
      this.loadError =
        err instanceof NotPairedError || remote ? (err as Error).message : `Saves are unavailable in this browser: ${(err as Error).message}`;
    }
    this.ready = true;
  }

  async refreshSlots() {
    this.slots = await this.store.list();
  }

  /** Autosave the running game to its slot. Writes are queued so they land in order. */
  save(): Promise<boolean> {
    if (this.isSaveIsolated()) return Promise.resolve(false);
    const g = this.game;
    const id = this.slotId;
    if (!g || !id) return Promise.resolve(false);
    const name = this.slotName;
    const record = observer.timing(g);
    const started = record ? performance.now() : 0;
    recordWorldPosition(g);
    // Fold old bookkeeping events into a checkpoint now and then (a no-op most of the time).
    g.compact();
    const job = this.writing.then(async () => {
      if (this.takenOver) return false;
      try {
        await this.store.writeGame(id, g, name, this.device);
        record?.('timing.autosave', started);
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

  /** Load without throwing: a broken or unmigratable save shows its reason on the title screen. */
  protected tryLoad(read: () => SaveFile): boolean {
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
    if (this.isSaveIsolated()) return null;
    if (!this.game || !this.slotId) return null;
    if (!(await this.save())) return null;
    const id = newSlotId();
    await this.store.copy(this.slotId, id, `${this.slotName} (day ${dayOf(this.game.world.time) + 1} copy)`);
    writePins(id, this.pins);
    await this.refreshSlots();
    return id;
  }

  private beforeId(): string | null {
    return this.slotId && !this.isSaveIsolated() ? `${this.slotId}-before` : null;
  }
  /** Keep how things are now, next to the life itself, in case it goes very wrong. There is only ever one of these. */
  async keepBefore(): Promise<void> {
    const id = this.beforeId();
    if (!id || !(await this.save())) return;
    await this.store.copy(this.slotId!, id, `${this.slotName} (before the fight)`);
    await this.refreshSlots();
  }
  /** Whether there is a moment before it to go back to. */
  async hasBefore(): Promise<boolean> {
    const id = this.beforeId();
    return !!id && !!(await this.store.meta(id));
  }
  /** Go on from there, as if it had not happened. */
  async goBefore(): Promise<boolean> {
    const [id, name, before] = [this.slotId, this.slotName, this.beforeId()];
    if (!id || !before) return false;
    await this.writing;
    await this.store.copy(before, id, name);
    return this.open(id);
  }

  exportSave() {
    if (!this.game) return;
    settlePushing(this.game);
    recordWorldPosition(this.game);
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
}
