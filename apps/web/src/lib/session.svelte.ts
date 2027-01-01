import { actionView } from './shortcuts';
import { launchAnim } from './world/launch-anim.svelte';
import { perfProfiler } from './perf-profiler';
import { withNewMods } from './mod-list';
import { observer } from './observer.svelte';
import { extensionMod, readExtension, type Extension } from '@lifesim/bundled';
import { recordWorldPosition, settlePushing } from './world/world-controller';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  applyCharacterBodyHairSpec,
  applyMinigameOverride,
  activeSetting,
  applyStartingIdentityAndHealth,
  deadly,
  doomed,
  isSetting,
  migratePictures,
  modsForSetting,
  oneSetting,
  packToMod,
  providerFor,
  readPackBytes,
  settingsIn,
  type MinigameActivityOverride,
  type MinigameSpec,
} from '@lifesim/bundled';
import {
  BUILTIN_CURRENCIES,
  SLOTS,
  checkSetting,
  leavesOf,
  Game,
  Replica,
  loadMods,
  resolveCurrency,
  setActiveCurrency,
  type Content,
  type CurrencyDef,
  type DeedResult,
  type Json,
  type Sample,
  type PerformResult,
  type PlayerSpec,
  type SaveFile,
  type SettingsStore,
  type SettingValue,
  type TimedActivityHandle,
} from '@lifesim/engine';
import { IndexedKV, MemoryKV, newSlotId } from './saves';
import { SessionSaves } from './session-saves.svelte';
import { DesktopKV, isDesktop } from './desktop';
import { keepPicturesIn } from '@lifesim/images';
import { picturesIn, smaller } from './pictures';
import { isRemote, pairingCode, RemoteKV, remoteAiSettings, remotePictures, watchPairing } from './remote';
import { isMultiplayerSupportedMode, isTurnFriendlyWorldMode, ui } from './ui.svelte';
import { worldMultiplayer, type LifeNews, type WorldClockSyncEvent } from './world/multiplayer-client';
import {
  classifyTimedActionKind,
  createEphemeralGameMirror,
  defaultWorldClockConfig,
  FAST_FORWARD_RATE_MIN_PER_SEC,
  gameMinutesPerRealSecond,
  isSkippableActionKind,
  WorldClockAccumulator,
  type TimedActivityState,
  type WorldClockConfig,
} from './world/world-clock';
import {
  buildWorkLoopTasks,
  checkQueueSafetyStop,
  clearQueue,
  createTaskQueue,
  enqueueTask,
  moveTask,
  popNextTask,
  removeTask,
  type QueuedTask,
  type TaskQueueState,
} from './task-queue';

/** Served to a phone by the desktop app (T-804): saves and AI go through the PC. Read once, at start. */
const REMOTE = isRemote();
const PAIRING = REMOTE ? pairingCode() : null;
if (REMOTE) watchPairing();

const MODS_KEY = 'lifesim.mods.v1';
/** The default modules this browser has been offered, so that a new one is added only once. */
const SEEN_MODS_KEY = 'lifesim.mods.seen.v1';
const NUMBERS_KEY = 'lifesim.numbers.v1';
const DEBUG_KEY = 'lifesim.debug.v1';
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

/** The worlds that come with the game. */
const WORLDS = settingsIn(BUNDLED_MODS).map((m) => m.id);

function storedMods(): string[] {
  try {
    const raw = localStorage.getItem(MODS_KEY);
    const seen = localStorage.getItem(SEEN_MODS_KEY);
    localStorage.setItem(SEEN_MODS_KEY, JSON.stringify(DEFAULT_MODS));
    if (raw) {
      const mods = withNewMods(JSON.parse(raw) as string[], DEFAULT_MODS, seen ? (JSON.parse(seen) as string[]) : null);
      localStorage.setItem(MODS_KEY, JSON.stringify(mods));
      return mods;
    }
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

class Session extends SessionSaves {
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
  currencyOverride = $state<string>(
    (() => {
      try {
        return localStorage.getItem('lifesim.currency.v1') || 'world';
      } catch {
        return 'world';
      }
    })(),
  );
  syncCurrency() {
    const content = this.game?.content ?? this.preview.content;
    setActiveCurrency(resolveCurrency(content, this.currencyOverride));
  }
  setCurrencyOverride(id: string) {
    this.currencyOverride = id || 'world';
    try {
      localStorage.setItem('lifesim.currency.v1', this.currencyOverride);
    } catch {
      /* session only */
    }
    this.syncCurrency();
    this.version++;
  }
  availableCurrencies(): CurrencyDef[] {
    const content = this.game?.content ?? this.preview.content;
    const reg = (content.customRegistry<CurrencyDef>('currencies')?.all() ?? []) as CurrencyDef[];
    const seen = new Set(reg.map((c) => c.id));
    return [...reg, ...BUILTIN_CURRENCIES.filter((b) => !seen.has(b.id))];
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
  /** Optional automatic rewrite of typed dialogue into the player character's speaking voice before sending. */
  autoVoicePlayerLines = $state(readFlag('lifesim.autoVoicePlayerLines.v1'));
  setAutoVoicePlayerLines(on: boolean) {
    this.autoVoicePlayerLines = on;
    try {
      localStorage.setItem('lifesim.autoVoicePlayerLines.v1', on ? '1' : '0');
    } catch {
      /* session only */
    }
  }
  /** Unified activity preference: interactive short minigames (+bonus), auto-complete at skill (1.0x), or always ask. */
  activityMode = $state<'interactive' | 'auto' | 'ask'>(
    (() => {
      try {
        const v = localStorage.getItem('lifesim.activityMode.v1');
        return v === 'auto' || v === 'ask' ? v : 'interactive';
      } catch {
        return 'interactive';
      }
    })(),
  );
  setActivityMode(mode: 'interactive' | 'auto' | 'ask') {
    this.activityMode = mode;
    try {
      localStorage.setItem('lifesim.activityMode.v1', mode);
    } catch {
      /* session only */
    }
  }
  /** Per-category minigame overrides ('default' inherits global activityMode/cutscene defaults, or force 'cutscene' / 'interactive' / 'auto'). */
  minigameCategoryModes = $state<Record<string, 'default' | 'cutscene' | 'interactive' | 'auto'>>(
    (() => {
      try {
        const raw = localStorage.getItem('lifesim.minigameCats.v1');
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
            return parsed as Record<string, 'default' | 'cutscene' | 'interactive' | 'auto'>;
        }
      } catch {
        /* defaults */
      }
      return {};
    })(),
  );
  setMinigameCategoryMode(category: string, mode: 'default' | 'cutscene' | 'interactive' | 'auto') {
    this.minigameCategoryModes = { ...this.minigameCategoryModes, [category]: mode };
    try {
      localStorage.setItem('lifesim.minigameCats.v1', JSON.stringify(this.minigameCategoryModes));
    } catch {
      /* session only */
    }
  }
  resolveCategoryActivityMode(category: string): 'cutscene' | 'interactive' | 'auto' | 'ask' {
    const ov = this.minigameCategoryModes[category];
    if (ov === 'cutscene' || ov === 'interactive' || ov === 'auto') return ov;
    if (this.activityMode === 'auto') return 'auto';
    if (category === 'selfcare' || category === 'chores') return 'cutscene';
    return this.activityMode;
  }
  /** Per-activity minigame customization (Cutscene/Play/Auto mode, mechanic type, pose/scene, round count). */
  minigameActivityOverrides = $state<Record<string, MinigameActivityOverride>>(
    (() => {
      try {
        const raw = localStorage.getItem('lifesim.minigameOverrides.v1');
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, MinigameActivityOverride>;
        }
      } catch {
        /* defaults */
      }
      return {};
    })(),
  );
  setMinigameActivityOverride(specId: string, patch: MinigameActivityOverride) {
    const prev = this.minigameActivityOverrides[specId] ?? {};
    const next = { ...prev, ...patch };
    this.minigameActivityOverrides = { ...this.minigameActivityOverrides, [specId]: next };
    try {
      localStorage.setItem('lifesim.minigameOverrides.v1', JSON.stringify(this.minigameActivityOverrides));
    } catch {
      /* session only */
    }
  }
  resetMinigameActivityOverride(specId: string) {
    const { [specId]: _, ...rest } = this.minigameActivityOverrides;
    this.minigameActivityOverrides = rest;
    try {
      localStorage.setItem('lifesim.minigameOverrides.v1', JSON.stringify(this.minigameActivityOverrides));
    } catch {
      /* session only */
    }
  }
  resolveEffectiveMinigame(spec: MinigameSpec): { mode: 'cutscene' | 'interactive' | 'auto' | 'ask'; spec: MinigameSpec } {
    const ov = this.minigameActivityOverrides[spec.id];
    const mode =
      ov?.mode === 'cutscene' || ov?.mode === 'interactive' || ov?.mode === 'auto' ? ov.mode : this.resolveCategoryActivityMode(spec.category);
    return { mode, spec: applyMinigameOverride(spec, ov) };
  }
  /** Accessibility assist for minigames: relaxed timing (1.5× wider sweet spots & slower pace). */
  minigameRelaxed = $state(readFlag('lifesim.minigameRelaxed.v1'));
  setMinigameRelaxed(on: boolean) {
    this.minigameRelaxed = on;
    try {
      localStorage.setItem('lifesim.minigameRelaxed.v1', on ? '1' : '0');
    } catch {
      /* session only */
    }
  }
  /** Cozy no-fail mode: misses never break streaks or penalize rewards. */
  minigameCozy = $state(readFlag('lifesim.minigameCozy.v1'));
  setMinigameCozy(on: boolean) {
    this.minigameCozy = on;
    try {
      localStorage.setItem('lifesim.minigameCozy.v1', on ? '1' : '0');
    } catch {
      /* session only */
    }
  }
  /** Progressive disclosure mode for Health, Training & Profile dashboards ('simple' overview vs 'detailed' full clinical). */
  detailView = $state<'simple' | 'detailed'>(
    (() => {
      try {
        return localStorage.getItem('lifesim.detailView.v1') === 'detailed' ? 'detailed' : 'simple';
      } catch {
        return 'simple';
      }
    })(),
  );
  setDetailView(mode: 'simple' | 'detailed') {
    this.detailView = mode;
    try {
      localStorage.setItem('lifesim.detailView.v1', mode);
    } catch {
      /* session only */
    }
  }
  /** Single configurable Pin placement ('dock' default or 'topbar') so pinned shortcuts never duplicate across both bars. */
  pinPlacement = $state<'dock' | 'topbar'>(
    (() => {
      try {
        return localStorage.getItem('lifesim.pinPlacement.v1') === 'topbar' ? 'topbar' : 'dock';
      } catch {
        return 'dock';
      }
    })(),
  );
  setPinPlacement(place: 'dock' | 'topbar') {
    this.pinPlacement = place;
    try {
      localStorage.setItem('lifesim.pinPlacement.v1', place);
    } catch {
      /* session only */
    }
  }
  /** Global UI button & card density ('compact' default for higher info density vs 'comfortable'). */
  uiDensity = $state<'compact' | 'comfortable'>(
    (() => {
      try {
        const v = localStorage.getItem('lifesim.uiDensity.v1') === 'comfortable' ? 'comfortable' : 'compact';
        if (typeof document !== 'undefined') document.documentElement.dataset.density = v;
        return v;
      } catch {
        return 'compact';
      }
    })(),
  );
  setUiDensity(mode: 'compact' | 'comfortable') {
    this.uiDensity = mode;
    if (typeof document !== 'undefined') document.documentElement.dataset.density = mode;
    try {
      localStorage.setItem('lifesim.uiDensity.v1', mode);
    } catch {
      /* session only */
    }
  }
  /** Opt-in Debug & Cheats tools (off by default; auto-available on Sandbox saves). */
  debugMode = $state(readFlag(DEBUG_KEY));
  setDebugMode(on: boolean) {
    this.debugMode = on;
    try {
      localStorage.setItem(DEBUG_KEY, on ? '1' : '0');
    } catch {
      /* private mode: just this session */
    }
  }
  get canDebug(): boolean {
    void this.version;
    return this.debugMode || !!this.game?.player.flags.sandbox;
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
  /** Person the action column is turned toward. */
  target = $state<string | null>(null);
  /** Mods chosen for the next new game. */
  enabled = $state<string[]>(storedMods());
  /** The player's mod settings (per browser, not per save). */
  settings = $state<SettingsStore>(storedSettings());
  /** Imported packs (raw JSON by id) and the mods made from them; a pack that no longer checks out is left out. */
  // Raw: what a pack says is copied into new games, and a reactive wrapper can’t be.
  packs = $state.raw<Record<string, unknown>>(storedPacks());
  packMods = $derived(
    Object.values(this.packs).flatMap((j) => {
      const r = packToMod(j, WORLDS);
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
  /** Optional deployment-injected same-origin AI proxy defaults (<meta name="lifesim-ai-endpoint">). */
  private readonly metaAi = (() => {
    if (typeof document === 'undefined' || typeof location === 'undefined') return null;
    const rawEp = document.querySelector<HTMLMetaElement>('meta[name="lifesim-ai-endpoint"]')?.content?.trim();
    if (!rawEp) return null;
    const endpoint = rawEp.startsWith('/') ? `${location.origin}${rawEp}` : rawEp;
    const model = document.querySelector<HTMLMetaElement>('meta[name="lifesim-ai-model"]')?.content?.trim() || undefined;
    return { endpoint, ...(model ? { model } : {}) };
  })();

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
      : this.metaAi
        ? {
            ...this.settings,
            ai: {
              endpoint: this.metaAi.endpoint,
              ...(this.metaAi.model ? { model: this.metaAi.model } : {}),
              enabled: true,
              ...(this.settings.ai ?? {}),
            },
          }
        : this.settings,
  );
  preview = $derived(loadMods(this.allMods, this.enabled, { settings: this.modSettings }));
  lastResult = $state<PerformResult | null>(null);
  /** Where saves live: this device's files in the desktop app, the PC's through phone access, else this browser. */
  readonly saveLocation: 'desktop' | 'remote' | 'browser' = isDesktop() ? 'desktop' : REMOTE ? 'remote' : 'browser';
  /** On a phone: whether it has a pairing code (it may still be refused if the PC made a new one). */
  readonly paired = !REMOTE || PAIRING !== null;
  /** Where pictures are kept: next to the saves (T-806), shared by every save of a world (T-1503). */
  private readonly pictures = picturesIn(this.kv);
  private unwatchAi: (() => void) | null = null;
  /** Isolated ephemeral in-memory mirror active while connected to a Multiplayer server (never mutates SP saves). */
  multiplayerMirror = $state(false);
  clockConfig = $state<WorldClockConfig>(defaultWorldClockConfig());
  timedActivity = $state<TimedActivityState | null>(null);
  manualWarp = $state(false);
  /** Minutes a second that what we are doing now should at least go by with: it was already done by hand. */
  brisk = 0;
  taskQueue = $state<TaskQueueState>(createTaskQueue());
  readyToSkip = $state(false);
  /** The world we are in when it is run on a server: our copy of it. */
  shared = $state.raw<Replica | null>(null);
  private asked = 0;
  /** When our copy had to be fetched anew. */
  private astray: number[] = [];
  /** What we asked the server to do, and are waiting to hear about. */
  private deeds = new Map<number, (result: DeedResult) => void>();
  private spBackup: { game: Game; slotId: string | null; slotName: string } | null = null;
  private mirrorEntering = false;
  private clockAcc = new WorldClockAccumulator();
  private activeTimedHandle: TimedActivityHandle | null = null;

  protected override isSaveIsolated(): boolean {
    return this.multiplayerMirror;
  }

  constructor() {
    super(isDesktop() ? new DesktopKV() : REMOTE ? new RemoteKV(PAIRING) : typeof indexedDB === 'undefined' ? new MemoryKV() : new IndexedKV());
    // Pictures (portraits, scenes) are kept with the saves (T-806).
    keepPicturesIn(this.pictures, smaller);
    this.startSaves(REMOTE);
    // From when an imported world was only added to the city: two at once mix up what age it is.
    this.enabled = oneSetting(this.allMods, this.enabled);
    worldMultiplayer.onClock((clock) => {
      if (this.multiplayerMirror) this.syncMirrorToServerClock(clock);
    });
    worldMultiplayer.onChange(() => {
      if (worldMultiplayer.connected && !worldMultiplayer.life && !this.multiplayerMirror && !this.mirrorEntering && this.game) {
        void this.enterMultiplayerMirror(worldMultiplayer.worldTime, worldMultiplayer.weather);
      } else if (!worldMultiplayer.connected && !worldMultiplayer.connecting && this.multiplayerMirror) {
        this.exitMultiplayerMirror();
      }
      if (!worldMultiplayer.connected) this.forgetDeeds();
    });
    worldMultiplayer.onLife((news) => this.hearLife(news));
  }

  // ---- a world run on a server ----------------------------------------------------------------

  private hearLife(news: LifeNews): void {
    if (news.type === 'life_done') {
      this.deeds.get(news.n)?.(news.result);
      this.deeds.delete(news.n);
    } else if (news.type === 'life_state') this.enterShared(news.who, news.save);
    else if (this.shared) {
      this.noteNeeds();
      try {
        for (const batch of news.batches) this.shared.receive(batch);
      } catch (err) {
        console.warn('[lifesim] Fetching the world again.', err);
        // Once is bad luck. Again and again means that this version and the server's don't agree on something.
        const now = Date.now();
        this.astray = [...this.astray.filter((t) => now - t < 60_000), now];
        if (this.astray.length > 5)
          worldMultiplayer.disconnect('This page and the world keep disagreeing. Reload it, or use the same version as the host.');
        else worldMultiplayer.ask({ type: 'life_again' });
        return;
      }
      this.noteNeeds();
      this.watchShared();
    }
  }

  /** Come into the world as it is now, or start over from it when our copy can't be trusted. */
  private enterShared(who: string, save: SaveFile): void {
    const mods = worldMultiplayer.life!.mods;
    const { content } = loadMods(
      BUNDLED_MODS,
      mods.map((m) => m.id),
      { settings: this.modSettings },
    );
    const differs = mods.filter((m) => content.mods.find((o) => o.id === m.id)?.version !== m.version);
    if (differs.length) {
      worldMultiplayer.disconnect(
        `This world runs another version of LifeSim (${differs.map((m) => m.id).join(', ')}). Use the same one as its host.`,
      );
      return;
    }
    if (!this.shared) {
      this.cancelTimedActivity();
      void this.save();
      this.spBackup = this.game && { game: this.game, slotId: this.slotId, slotName: this.slotName };
    }
    const shared = new Replica(content, save, who);
    shared.onChange = (change) => worldMultiplayer.ask({ type: 'life_change', change });
    shared.onRefused = (types) => console.warn(`[lifesim] The world would not have it: ${types.join(', ')}`);
    this.multiplayerMirror = true;
    this.slotId = null;
    this.shared = shared;
    this.settleIn(shared.game, content);
    this.watchShared();
    this.followUp();
  }

  /** Show another game. */
  private settleIn(game: Game, content: Content): void {
    setActiveCurrency(resolveCurrency(content, this.currencyOverride));
    this.game = game;
    ui.offerViews(content.scenarios.get(game.world.scenario)?.views);
    this.needSamples = {};
    this.target = null;
    this.warnings = content.problems.map((p) => p.message);
    this.notes = [];
    this.welcomeBack = false;
    this.watchAi(game);
    this.version++;
  }

  /** What we are in the middle of, as the world has it. */
  private watchShared(): void {
    const g = this.shared!.game;
    const now = g.world.time;
    const a = g.player.activity;
    const kind = a && classifyTimedActionKind(a.action);
    this.timedActivity =
      a && kind && a.until > now
        ? {
            key: a.action,
            actionId: a.action,
            label: a.label,
            kind,
            totalMinutes: a.until - a.from,
            elapsedMinutes: now - a.from,
            remainingMinutes: a.until - now,
            startedAtWorldTime: a.from,
            endsAtWorldTime: a.until,
            skippable: isSkippableActionKind(kind),
          }
        : null;
    if (!this.timedActivity) this.readyToSkip = false;
    if (this.target && g.world.characters[this.target]?.location !== g.player.location) this.target = null;
    this.version++;
  }

  /** The same as `run`, where the server does it. What a model has to say to it is still thought up here. */
  private async runShared(key: string, input?: string, invited?: boolean, autos = 0): Promise<PerformResult> {
    const g = this.game!;
    const before = g.log.at(-1)?.seq ?? 0;
    const from = g.world.time;
    const thinking = g.prepare(key, undefined, { input, invited });
    this.version++;
    const prepared = await thinking;
    const n = ++this.asked;
    const { ok, reason, until } = await new Promise<DeedResult>((done) => {
      this.deeds.set(n, done);
      if (!worldMultiplayer.ask({ type: 'life_do', n, deed: { key, input, invited, prepared } })) this.forgetDeeds();
    });
    const result: PerformResult = {
      ok,
      reason,
      minutes: until ? until - from : 0,
      events: g.log.filter((e) => e.seq > before && g.mine(e)),
    };
    if (this.game !== g) return result;
    if (!autos) this.lastResult = result;
    this.version++;
    if (ok) this.followUp(autos);
    return result;
  }
  private forgetDeeds(): void {
    for (const done of this.deeds.values()) done({ ok: false, reason: 'The world is out of reach.' });
    this.deeds.clear();
  }

  isLiveClockActive(): boolean {
    return this.multiplayerMirror || !isTurnFriendlyWorldMode(ui.worldViewMode) || this.clockConfig.realTimeInText;
  }

  setClockConfig(patch: Partial<WorldClockConfig>) {
    this.clockConfig = { ...this.clockConfig, ...patch };
  }

  toggleReadyToSkip() {
    this.readyToSkip = !this.readyToSkip;
    if (this.multiplayerMirror && worldMultiplayer.connected) {
      worldMultiplayer.sendActivityState({
        state: this.timedActivity?.kind ?? (this.readyToSkip ? 'busy' : 'idle'),
        label: this.timedActivity?.label ?? '',
        endsAtWorldTime: this.timedActivity?.endsAtWorldTime ?? null,
        readyToSkip: this.readyToSkip,
      });
    }
  }

  /** Toggle smooth Warp (solo: 60 game-min/s; MP: consensus Ready to Warp). */
  toggleWarp() {
    if (this.multiplayerMirror && worldMultiplayer.connected) {
      this.toggleReadyToSkip();
      return;
    }
    this.manualWarp = !this.manualWarp;
  }

  enqueueAction(task: Omit<QueuedTask, 'id'>): boolean {
    const next = enqueueTask(this.taskQueue, task);
    if (next === this.taskQueue) return false;
    this.taskQueue = next;
    return true;
  }

  removeQueuedTask(id: string) {
    this.taskQueue = removeTask(this.taskQueue, id);
  }

  moveQueuedTask(id: string, dir: -1 | 1) {
    this.taskQueue = moveTask(this.taskQueue, id, dir);
  }

  clearTaskQueue() {
    this.taskQueue = clearQueue(this.taskQueue);
  }

  toggleQueueLoop() {
    this.taskQueue = { ...this.taskQueue, loop: !this.taskQueue.loop, pausedReason: null };
  }

  toggleQueueAutoWarp() {
    this.taskQueue = { ...this.taskQueue, autoWarp: !this.taskQueue.autoWarp };
  }

  startWorkLoop(): boolean {
    const g = this.game;
    if (!g) return false;
    const tasks = buildWorkLoopTasks(g.options(g.player.id));
    if (!tasks.length) return false;
    let q = createTaskQueue({ loop: true, autoWarp: true });
    for (const t of tasks) q = enqueueTask(q, t);
    this.taskQueue = q;
    if (!this.timedActivity) this.advanceTaskQueue();
    return true;
  }

  private advanceTaskQueue(): void {
    const g = this.game;
    if (!g || !this.taskQueue.items.length) return;
    const stopReason = checkQueueSafetyStop(g);
    if (stopReason) {
      this.taskQueue = { ...this.taskQueue, pausedReason: stopReason };
      this.manualWarp = false;
      return;
    }
    const popped = popNextTask(this.taskQueue);
    this.taskQueue = popped.state;
    if (!popped.next) return;
    if (this.taskQueue.autoWarp) this.manualWarp = true;
    void this.perform(popped.next.key, undefined, popped.next.invited);
  }

  async enterMultiplayerMirror(serverWorldTime: number, serverWeather?: string): Promise<void> {
    if (this.multiplayerMirror || this.mirrorEntering || !this.game) return;
    this.mirrorEntering = true;
    try {
      // Persist any pending Singleplayer changes to disk before entering the isolated MP mirror.
      await this.save();
      this.cancelTimedActivity();
      const spGame = this.game;
      if (!spGame) return;
      this.spBackup = { game: spGame, slotId: this.slotId, slotName: this.slotName };
      const mirror = createEphemeralGameMirror(spGame, serverWorldTime, serverWeather);
      this.multiplayerMirror = true;
      this.slotId = null;
      this.game = mirror;
      if (!isMultiplayerSupportedMode(ui.worldViewMode)) {
        ui.setWorldViewMode(ui.views.find(isMultiplayerSupportedMode) ?? '3d');
      }
      this.needSamples = {};
      this.watchAi(mirror);
      this.version++;
    } finally {
      this.mirrorEntering = false;
    }
  }

  exitMultiplayerMirror(): void {
    if (!this.multiplayerMirror) return;
    this.cancelTimedActivity();
    this.readyToSkip = false;
    this.clockAcc.reset();
    const backup = this.spBackup;
    this.spBackup = null;
    this.multiplayerMirror = false;
    this.shared = null;
    if (backup) {
      this.settleIn(backup.game, backup.game.content);
      this.slotId = backup.slotId;
      this.slotName = backup.slotName;
    } else {
      // Straight from the title screen into a shared world, and back.
      observer.bind(null);
      this.game = null;
      ui.offerViews();
    }
    this.version++;
  }

  syncMirrorToServerClock(clock: WorldClockSyncEvent): void {
    const g = this.game;
    if (!g || !this.multiplayerMirror || this.shared) return;
    const label = clock.weather.charAt(0).toUpperCase() + clock.weather.slice(1);
    const curWeather = g.world.flags.weather as { id?: string } | undefined;
    let changed = false;
    if (curWeather?.id !== clock.weather) {
      g.world.flags.weather = { id: clock.weather, label, line: `The sky outside is ${clock.weather}.` };
      changed = true;
    }
    const targetWhole = Math.max(0, Math.floor(clock.worldTime));
    const delta = targetWhole - g.world.time;
    if (delta >= 1) {
      this.advanceGameWithTimedActivity(g, delta);
      changed = true;
    }
    if (changed) this.version++;
  }

  stepWorldClock(dtSeconds: number): void {
    const g = this.game;
    if (!g || this.multiplayerMirror) return;
    if (!this.isLiveClockActive()) return;
    if (this.clockConfig.paused || this.clockConfig.rateMultiplier <= 0) return;

    const autoFastForward =
      this.manualWarp ||
      (this.taskQueue.autoWarp && !!this.timedActivity) ||
      (this.clockConfig.autoSkipWhenSleepingOrWorking && !!this.timedActivity?.skippable);
    const rateMinPerSec = autoFastForward
      ? Math.max(FAST_FORWARD_RATE_MIN_PER_SEC, gameMinutesPerRealSecond(this.clockConfig.dayLengthMinutes, this.clockConfig.rateMultiplier))
      : gameMinutesPerRealSecond(this.clockConfig.dayLengthMinutes, this.clockConfig.rateMultiplier);

    if (!this.timedActivity) this.brisk = 0;
    const whole = this.clockAcc.step(dtSeconds, Math.max(rateMinPerSec, this.brisk));
    if (whole < 1) return;
    const step = this.timedActivity ? Math.min(whole, Math.max(1, this.timedActivity.remainingMinutes)) : whole;
    this.advanceGameWithTimedActivity(g, step);
    this.version++;
  }

  private advanceGameWithTimedActivity(g: Game, minutes: number): void {
    if (minutes <= 0) return;
    const handle = this.activeTimedHandle;
    this.noteNeeds();
    if (handle) {
      const remaining = Math.max(0, handle.endsAt - g.world.time);
      const activeSlice = Math.min(minutes, remaining);
      const afterSlice = Math.max(0, minutes - activeSlice);
      if (activeSlice > 0) {
        g.advance(activeSlice, (step) => handle.tick(step));
      }
      if (g.world.time >= handle.endsAt) {
        const result = handle.finish();
        this.activeTimedHandle = null;
        this.timedActivity = null;
        this.manualWarp = false;
        this.readyToSkip = false;
        this.lastResult = result;
        if (this.multiplayerMirror && worldMultiplayer.connected) {
          worldMultiplayer.sendActivityState({ state: 'idle', readyToSkip: false });
        } else {
          void this.save();
          if (this.taskQueue.items.length > 0) {
            this.advanceTaskQueue();
          }
        }
      } else if (this.timedActivity) {
        const elapsed = Math.max(0, g.world.time - handle.startTime);
        this.timedActivity = {
          ...this.timedActivity,
          elapsedMinutes: elapsed,
          remainingMinutes: Math.max(0, handle.endsAt - g.world.time),
        };
      }
      if (afterSlice > 0) {
        g.advance(afterSlice);
      }
    } else {
      g.advance(minutes);
    }
    this.noteNeeds();
  }

  cancelTimedActivity(): void {
    if (this.shared) {
      if (this.timedActivity) worldMultiplayer.ask({ type: 'life_stop' });
      return;
    }
    const handle = this.activeTimedHandle;
    this.activeTimedHandle = null;
    this.timedActivity = null;
    this.manualWarp = false;
    this.readyToSkip = false;
    if (handle) {
      this.lastResult = handle.cancel('Cancelled');
      if (this.multiplayerMirror && worldMultiplayer.connected) {
        worldMultiplayer.sendActivityState({ state: 'idle', readyToSkip: false });
      } else {
        void this.save();
      }
      this.version++;
    }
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
    ui.offerViews();
    this.slotId = null;
    this.takenOver = false;
    await this.refreshSlots();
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

  get available() {
    return this.allMods;
  }

  /** Import a pack file (.json, or a .zip with one in it), check it, keep it and turn it on. */
  async importPack(file: Blob): Promise<boolean> {
    this.packErrors = [];
    try {
      const json = await readPackBytes(new Uint8Array(await file.arrayBuffer()));
      const r = packToMod(json, WORLDS);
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
      if (isSetting(r.mod)) this.pickSetting(r.mod.id);
      else if (!this.enabled.includes(r.mod.id)) this.setEnabled([...this.enabled, r.mod.id]);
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
    // It was the world itself: back to one that is still here.
    if (!activeSetting(this.allMods, this.enabled)) this.pickSetting(settingsIn(BUNDLED_MODS)[0]!.id);
  }

  /** Play in this world: it goes on, every other one off. */
  pickSetting(id: string) {
    this.setEnabled(modsForSetting(this.allMods, id, this.enabled, DEFAULT_MODS));
  }

  setEnabled(ids: string[]) {
    this.enabled = ids;
    localStorage.setItem(MODS_KEY, JSON.stringify(ids));
  }

  toggleMod(id: string) {
    if (!this.enabled.includes(id) && this.allMods.some((m) => m.id === id && isSetting(m))) return this.pickSetting(id);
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
    if (this.shared) {
      worldMultiplayer.ask({ type: 'life_again' });
      return;
    }
    this.tryLoad(() => this.game!.save());
  }

  newGame(scenario: string, player: PlayerSpec, seed?: number, options?: Record<string, SettingValue>) {
    const { content } = loadMods(this.allMods, this.enabled, { settings: this.modSettings });
    setActiveCurrency(resolveCurrency(content, this.currencyOverride));
    this.game = Game.create(content, scenario, { player, seed, options });
    ui.offerViews(content.scenarios.get(scenario)?.views, true);
    if (player.identityAnatomy || player.startingConditions?.length) {
      applyStartingIdentityAndHealth(this.game, this.game.player.id, player);
    }
    applyCharacterBodyHairSpec(this.game, this.game.player.id, player);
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
    // What you can do depends on where you're standing.
    if (this.game) {
      settlePushing(this.game);
      recordWorldPosition(this.game);
    }
    // A fight you may not come back from.
    if (this.game && /^combat\.(fight|attack|calm)\b/.test(key) && deadly(this.game) && !doomed(this.game, this.game.player.id))
      await this.keepBefore().catch(() => undefined);
    return this.shared ? this.runShared(key, input, invited) : this.run(key, input, invited);
  }

  /** Do something to the game: in a shared world, to our copy, which passes it on. */
  private alter(fn: (game: Game) => void): void {
    if (this.shared) this.shared.change(fn);
    else fn(this.game!);
  }

  /** Apply an immediate event-sourced mutation (e.g. Sandbox attribute/trait/state edits) and save. */
  mutate(fn: (game: Game) => void) {
    if (!this.game || this.takenOver) return;
    this.alter(fn);
    this.version++;
    void this.save();
  }

  private saveSoon: ReturnType<typeof setTimeout> | undefined;
  /** The same for things that come thick and fast, like blows in a fight: saved once they let up, and every few seconds. */
  mutateLive(fn: (game: Game) => void) {
    if (!this.game || this.takenOver) return;
    this.alter(fn);
    this.version++;
    this.saveSoon ??= setTimeout(() => {
      this.saveSoon = undefined;
      void this.save();
    }, 3000);
  }

  /** A follow-up step (`auto` options) running by itself, or a resolved promise. */
  private background: Promise<unknown> = Promise.resolve();

  dialogWrites = $state(0);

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
      // In live real-time modes (3D/2.5D/Hybrid/Multiplayer or Text + Real-Time Clock),
      // timed actions >= 5 min run continuously as ongoing actor states rather than teleporting the clock.
      if (autos === 0 && !wasDialog && this.isLiveClockActive() && !this.timedActivity) {
        const opt = g.options().find((o) => o.key === key && o.enabled);
        if (opt && opt.minutes >= 5) {
          const started = await g.beginTimedActivity(key, undefined, { input, invited });
          if ('ok' in started && started.ok && 'finish' in started) {
            const kind = classifyTimedActionKind(started.actionId);
            const skippable = isSkippableActionKind(kind);
            this.activeTimedHandle = started;
            this.timedActivity = {
              key: started.key,
              actionId: started.actionId,
              label: started.label,
              kind,
              totalMinutes: started.minutes,
              elapsedMinutes: 0,
              remainingMinutes: started.minutes,
              startedAtWorldTime: started.startTime,
              endsAtWorldTime: started.endsAt,
              skippable,
            };
            if (this.multiplayerMirror && worldMultiplayer.connected) {
              worldMultiplayer.sendActivityState({
                state: kind,
                label: started.label,
                endsAtWorldTime: started.endsAt,
                readyToSkip: skippable ? true : this.readyToSkip,
              });
            }
            this.version++;
            return { ok: true, minutes: 0, events: [] };
          }
          if (!started.ok) return started;
        }
      }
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
    if (!next) return;
    const going = this.shared ? this.runShared(next.key, undefined, undefined, autos + 1) : this.run(next.key, undefined, undefined, autos + 1);
    this.background = going.catch(() => undefined);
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
    setActiveCurrency(resolveCurrency(content, this.currencyOverride));
    const { game, warnings, migrated } = Game.load(content, save);
    this.game = game;
    ui.offerViews(content.scenarios.get(game.world.scenario)?.views);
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

  async quit() {
    if (this.multiplayerMirror) {
      worldMultiplayer.disconnect();
      this.exitMultiplayerMirror();
      return;
    }
    if (this.takenOver) return this.leave();
    this.cancelTimedActivity();
    if (!(await this.save())) return;
    observer.bind(null);
    this.game = null;
    ui.offerViews();
    this.slotId = null;
    await this.refreshSlots();
  }
}

export const session = new Session();
// For the end-to-end test and for poking at a game from the browser console.
// `tree()`: every leaf of the Act tree with the branch labels above it, so specs can walk to it (T-1404).
Object.assign(((globalThis as { lifesim?: object }).lifesim ??= {}), {
  session,
  launchAnim,
  perf: perfProfiler,
  Game,
  tree: () => {
    const g = session.game;
    if (!g) return [];
    return leavesOf(actionView(g, [], 'dock').tree).map((f) => ({
      label: f.leaf.label,
      full: f.leaf.option.label,
      enabled: f.leaf.option.enabled,
      trail: f.trail,
    }));
  },
});
