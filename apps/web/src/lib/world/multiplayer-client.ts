import { isAdultHooksAllowed } from '@lifesim/bundled';
import { ADULT_AGE, type Batch, type Change, type Deed, type DeedResult, type PlayerSpec, type SaveFile } from '@lifesim/engine';
import type { WorldLocomotion, WorldPosture } from './world-controller';

/** A world whose life is run on the server, for everyone in it. */
export interface HostedLife {
  id: string;
  setting: string;
  scenario: string;
  label: string;
  mods: { id: string; version: string }[];
  /** How many people have a life there. */
  players: number;
}
/** What the server tells of the life lived there. */
export type LifeNews =
  | { type: 'life_state'; who: string; save: SaveFile; token?: string }
  | { type: 'life_batch'; batches: Batch[] }
  | { type: 'life_done'; n: number; result: DeedResult };
/** What a player asks of it. */
export type LifeWish =
  | { type: 'life_begin'; player: PlayerSpec }
  | { type: 'life_do'; n: number; deed: Deed }
  | { type: 'life_change'; change: Change }
  | { type: 'life_stop' }
  | { type: 'life_again' };

/** The secret this browser is known by in a hosted world. */
const lifeKey = (id: string) => `lifesim.life.${id}`;
export function hasLifeIn(id: string): boolean {
  return !!localStorage.getItem(lifeKey(id));
}

/** The world this page was served by, if it was (see `lifesim-world` in the world server). */
export function hostedHere(): { name: string; url: string } | null {
  const name = document.querySelector<HTMLMetaElement>('meta[name="lifesim-world"]')?.content;
  return name ? { name, url: location.origin } : null;
}

export interface WorldInfoManifest {
  life?: HostedLife;
  protocolVersion: number;
  worldName: string;
  editionPolicy: 'base-only' | 'adult-opt-in-clothed-fallback';
  adultEnabled: boolean;
  requiresInviteCode: boolean;
  maxPlayers: number;
  playerCount: number;
  aiCompanionCount: number;
  enabledRooms: string[];
  enabledMinigames: string[];
  serverNotice: string;
  ageGate: number;
  hostTrustWarning: string;
  worldTime?: number;
  worldDay?: number;
  worldMinutes?: number;
  dayLengthMinutes?: number;
  skipVotePolicy?: 'all' | 'majority';
  afkTimeoutSec?: number;
}

export interface WorldSkipPeerStatus {
  id: string;
  name: string;
  state: 'idle' | 'sleeping' | 'auto-working' | 'busy';
  label: string;
  readyToSkip: boolean;
  afk: boolean;
  endsAtWorldTime: number | null;
}

export interface WorldSkipStatus {
  activeCount: number;
  skippableCount: number;
  required: number;
  earliestEnd: number | null;
  peers: WorldSkipPeerStatus[];
}

export interface WorldClockSyncEvent {
  worldTime: number;
  worldDay: number;
  worldMinutes: number;
  weekday: number;
  weather: string;
  paused: boolean;
  rateMultiplier: number;
  dayLengthMinutes: number;
  skipVotePolicy: 'all' | 'majority';
  fastForwardActive: boolean;
  skipStatus: WorldSkipStatus;
}

export interface PortableCharacterCard {
  name: string;
  pronouns: 'she' | 'he' | 'they';
  wearMode: 'clothed' | 'basewear' | 'uncensored';
  skin?: string;
  hair?: string;
  hairStyle?: string;
  topStyle?: string;
  bottomStyle?: string;
  top?: string;
  bottom?: string;
}

export interface SharedPlace {
  x: number;
  z: number;
  yaw: number;
}
/** Compact sanitized vehicle appearance synced across multiplayer peers. */
export interface SharedRideLook {
  kind?: string;
  body?: string;
  paint?: string;
  wear?: 0 | 1 | 2;
  mods?: string[];
  scale?: number;
}
export interface SharedHeldItem {
  id: string;
  label: string;
  twoHanded: boolean;
  kind?: string;
  color?: string;
}
export interface SyncedRoomArrange {
  roomId: string;
  place: string;
  room: string;
  kind: 'home.arrange' | 'home.nudge';
  rev: number;
  layout?: { w: number; d: number; pieces: { key: string; of: string; x: number; z: number; w: number; d: number; h: number; turn: number }[] };
  nudge?: { key: string; x: number; z: number; turn?: number };
}
export interface SyncedLooseThing {
  roomId: string;
  id: string;
  action: 'settle' | 'throw' | 'pickup' | 'break';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  outdoors?: boolean;
  label?: string;
  kind?: string;
}
export interface RemotePeerState {
  id: string;
  /** Who they are in the life lived on the server. */
  who?: string;
  name: string;
  pronouns: string;
  isHost: boolean;
  adultOptIn: boolean;
  card: PortableCharacterCard;
  roomId: string;
  x: number;
  z: number;
  yawRad: number;
  posture: WorldPosture;
  /** Metres above the ground. */
  up?: number;
  /** Physical standing height in millimetres when different from standard 1700 mm. */
  heightMm?: number;
  /** True while stooping through a tight doorway. */
  duck?: boolean;
  locomotion: WorldLocomotion;
  /** What they are busy with, if anything. */
  motion?: string;
  /** Compact summary of an item held in the peer's hands. */
  held?: SharedHeldItem;
  /** What they ride, and where it is. */
  ride?: SharedPlace & { mode: string; /** In the air: how high. */ y?: number; look?: SharedRideLook };
  /** Where on a deck they are: whose, by peer id, or '' for their own. */
  aboard?: SharedPlace & { of: string };
  /** What they have sent out and steer from where they stand. */
  drone?: SharedPlace & { kind: string; y: number; loaded: boolean };
  wearMode: string;
  clothedOverride: boolean;
  hidden: boolean;
  muted: boolean;
  blocked: boolean;
}

interface PlaceSent {
  xMm: number;
  zMm: number;
  yawMrad: number;
}
interface RidingSent {
  ride?: (PlaceSent & { mode: string; yMm?: number | null; look?: SharedRideLook }) | null;
  aboard?: (PlaceSent & { of: string }) | null;
  drone?: (PlaceSent & { kind: string; yMm: number; loaded?: boolean }) | null;
}
const placeIn = (p: PlaceSent): SharedPlace => ({ x: p.xMm / 1000, z: p.zMm / 1000, yaw: p.yawMrad / 1000 });
const ridingIn = ({ ride, aboard, drone }: RidingSent): Pick<RemotePeerState, 'ride' | 'aboard' | 'drone'> => ({
  drone: drone ? { kind: drone.kind, ...placeIn(drone), y: drone.yMm / 1000, loaded: !!drone.loaded } : undefined,
  ride: ride
    ? {
        mode: ride.mode,
        ...placeIn(ride),
        ...(typeof ride.yMm === 'number' ? { y: ride.yMm / 1000 } : {}),
        ...(ride.look ? { look: ride.look } : {}),
      }
    : undefined,
  aboard: aboard ? { of: aboard.of, ...placeIn(aboard) } : undefined,
});

export interface WorldChatMessage {
  fromId: string;
  fromName: string;
  roomId: string;
  scope: 'room' | 'world';
  text: string;
  at: number;
}

export interface ConsentPromptRequest {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  category: 'social' | 'intimate';
  actionLabel: string;
}

export interface SyncedTableState {
  id: string;
  kind: 'chess' | 'checkers' | 'poker';
  hostId: string;
  seats: string[];
  revision: number;
  state: unknown;
}

export interface HostCompanionSnapshot {
  id: string;
  name: string;
  pronouns: string;
  roomId: string;
  x: number;
  z: number;
  yawRad: number;
  posture: WorldPosture;
}

export interface SyncedScreenState {
  roomId: string;
  screenId: string;
  sourceKind: 'channel' | 'reel' | 'video' | 'local';
  mediaId: string;
  title: string;
  url: string;
  reel?: unknown;
  playing: boolean;
  positionSec: number;
  updatedAtMs: number;
  adultOnly: boolean;
  updatedBy: string;
  adultFiltered?: boolean;
}

export interface ServerMediaItem {
  id: string;
  title: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  adultOnly: boolean;
  url: string;
}

export interface ConnectWorldOptions {
  serverUrl: string;
  inviteCode?: string;
  confirmedAdult18: boolean;
  confirmedHostTrust: boolean;
  card: PortableCharacterCard;
  hostToken?: string;
  claimHost?: boolean;
  /** The life hosted there, if there is one (`WorldInfoManifest.life`). */
  life?: HostedLife;
}

export function normalizeServerHttpUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://127.0.0.1:4182';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^wss?:\/\//i.test(trimmed)) return trimmed.replace(/^ws/i, 'http');
  return `http://${trimmed}`;
}

export function toWebSocketUrl(httpUrl: string): string {
  return normalizeServerHttpUrl(httpUrl).replace(/^http/i, 'ws') + '/ws';
}

export async function fetchWorldInfo(serverUrl: string): Promise<WorldInfoManifest> {
  const base = normalizeServerHttpUrl(serverUrl);
  const res = await fetch(`${base}/api/world/info`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
  return (await res.json()) as WorldInfoManifest;
}

export class WorldMultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private clockListeners = new Set<(clock: WorldClockSyncEvent) => void>();
  private lifeListeners = new Set<(news: LifeNews) => void>();
  private lastTransformMs = 0;
  /** Tries left to get back into a hosted life after the connection dropped. */
  private triesLeft = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;

  connected = false;
  connecting = false;
  selfId: string | null = null;
  isHost = false;
  worldName = '';
  clothedFallbackActive = true;
  adultOptIn = false;
  /** The life being lived on this server. */
  life: HostedLife | null = null;
  /** They have no life there yet: it is theirs to begin. */
  lifeNeeded = false;
  /** The connection dropped and is being tried again. */
  reconnecting = false;
  errorMessage: string | null = null;
  worldTime = 9 * 60;
  worldDay = 1;
  worldMinutes = 9 * 60;
  weekday = 0;
  weather = 'clear';
  paused = false;
  rateMultiplier = 1;
  dayLengthMinutes = 120;
  skipVotePolicy: 'all' | 'majority' = 'all';
  fastForwardActive = false;
  skipStatus: WorldSkipStatus = { activeCount: 0, skippableCount: 0, required: 0, earliestEnd: null, peers: [] };
  peers = new Map<string, RemotePeerState>();
  companions: HostCompanionSnapshot[] = [];
  chat: WorldChatMessage[] = [];
  tables = new Map<string, SyncedTableState>();
  roomArrangements = new Map<string, SyncedRoomArrange>();
  roomThings = new Map<string, Map<string, SyncedLooseThing>>();
  roomScreens = new Map<string, SyncedScreenState>();
  private serverHttpBase = '';
  pendingPrompt: ConsentPromptRequest | null = null;
  lastConsentNotice: string | null = null;
  roomDirectory: Record<string, { id: string; name: string; posture: string }[]> = {};

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onClock(fn: (clock: WorldClockSyncEvent) => void): () => void {
    this.clockListeners.add(fn);
    return () => this.clockListeners.delete(fn);
  }

  onLife(fn: (news: LifeNews) => void): () => void {
    this.lifeListeners.add(fn);
    return () => this.lifeListeners.delete(fn);
  }

  /** The character someone connected is played as, where they have one. */
  personOf(peerId: string): string {
    return this.peers.get(peerId)?.who ?? peerId;
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private notifyClock(): void {
    const ev: WorldClockSyncEvent = {
      worldTime: this.worldTime,
      worldDay: this.worldDay,
      worldMinutes: this.worldMinutes,
      weekday: this.weekday,
      weather: this.weather,
      paused: this.paused,
      rateMultiplier: this.rateMultiplier,
      dayLengthMinutes: this.dayLengthMinutes,
      skipVotePolicy: this.skipVotePolicy,
      fastForwardActive: this.fastForwardActive,
      skipStatus: this.skipStatus,
    };
    for (const fn of this.clockListeners) fn(ev);
  }

  private applyClockFields(msg: Record<string, unknown>): boolean {
    let changed = false;
    if (typeof msg.worldTime === 'number' && Number.isFinite(msg.worldTime)) {
      this.worldTime = msg.worldTime;
      changed = true;
    }
    if (typeof msg.worldDay === 'number') this.worldDay = msg.worldDay;
    if (typeof msg.worldMinutes === 'number') this.worldMinutes = msg.worldMinutes;
    if (typeof msg.weekday === 'number') this.weekday = msg.weekday;
    if (typeof msg.weather === 'string') {
      this.weather = msg.weather;
      changed = true;
    }
    if (typeof msg.paused === 'boolean') this.paused = msg.paused;
    if (typeof msg.rateMultiplier === 'number') this.rateMultiplier = msg.rateMultiplier;
    if (typeof msg.dayLengthMinutes === 'number') this.dayLengthMinutes = msg.dayLengthMinutes;
    if (msg.skipVotePolicy === 'all' || msg.skipVotePolicy === 'majority') this.skipVotePolicy = msg.skipVotePolicy;
    if (typeof msg.fastForwardActive === 'boolean') this.fastForwardActive = msg.fastForwardActive;
    if (msg.skipStatus && typeof msg.skipStatus === 'object') {
      this.skipStatus = msg.skipStatus as WorldSkipStatus;
    }
    return changed;
  }

  connect(opts: ConnectWorldOptions): void {
    if (!opts.confirmedAdult18 || !opts.confirmedHostTrust) {
      throw new Error('Explicit 18+ confirmation and Host-Trust warning acknowledgement are required before connecting.');
    }
    this.disconnect();
    this.open(opts);
  }

  private open(opts: ConnectWorldOptions): void {
    this.connecting = true;
    this.errorMessage = null;
    // Never silently bypass local 18+ opt-in gates: Base-only or 18+-off clients enforce clothed fallback.
    this.adultOptIn = isAdultHooksAllowed(ADULT_AGE);
    this.clothedFallbackActive = !this.adultOptIn;
    this.notify();

    this.serverHttpBase = normalizeServerHttpUrl(opts.serverUrl);
    const ws = new WebSocket(toWebSocketUrl(opts.serverUrl));
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      ws.send(
        JSON.stringify({
          type: 'hello',
          confirmedAdult18: true,
          confirmedHostTrust: true,
          inviteCode: opts.inviteCode ?? '',
          adultOptIn: this.adultOptIn,
          hostToken: opts.hostToken,
          claimHost: opts.claimHost,
          ...(opts.life ? { lifeToken: localStorage.getItem(lifeKey(opts.life.id)) ?? undefined } : {}),
          card: {
            ...opts.card,
            wearMode: this.adultOptIn ? opts.card.wearMode : 'clothed',
          },
        }),
      );
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data));
        this.handleMessage(msg);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.addEventListener('close', (ev) => {
      if (this.ws !== ws) return;
      this.connected = false;
      this.connecting = false;
      // A dropped line is no reason to leave a life: try to get back in for a while.
      if (this.life && !this.errorMessage && ev.code < 4000 && this.triesLeft > 0) {
        this.triesLeft--;
        this.ws = null;
        this.connecting = this.reconnecting = true;
        this.retry = setTimeout(() => this.open(opts), 1500);
        this.notify();
        return;
      }
      if (ev.code === 4001) this.errorMessage = 'Invalid invite code.';
      else if (ev.code === 4003) this.errorMessage = '18+ and Host-Trust confirmation required.';
      else if (ev.code === 4008) this.errorMessage = ev.reason || 'Disconnected by host moderation.';
      else if (ev.code === 4009) this.errorMessage = 'World server is full.';
      else if (this.reconnecting) this.errorMessage = 'The connection to the world was lost.';
      this.reconnecting = false;
      this.ws = null;
      this.notify();
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws || this.reconnecting) return;
      this.errorMessage = 'Unable to connect to world server.';
      this.connecting = false;
      this.notify();
    });
  }

  private resolveWearMode(serverWear: string, clothedOverride: boolean): string {
    if (this.clothedFallbackActive || clothedOverride) return 'clothed';
    return serverWear || 'clothed';
  }

  private upsertPeer(raw: {
    id: string;
    who?: string;
    name: string;
    pronouns: string;
    isHost: boolean;
    adultOptIn: boolean;
    card: PortableCharacterCard;
    transform: {
      roomId: string;
      xMm: number;
      zMm: number;
      upMm?: number;
      heightMm?: number;
      duck?: boolean;
      yawMrad: number;
      posture: WorldPosture;
      locomotion: WorldLocomotion;
      wearMode: string;
      motion?: string;
      held?: SharedHeldItem | null;
    } & RidingSent;
  }): void {
    const existing = this.peers.get(raw.id);
    const clothedOverride = existing?.clothedOverride ?? false;
    this.peers.set(raw.id, {
      id: raw.id,
      who: raw.who,
      name: raw.name,
      pronouns: raw.pronouns,
      isHost: raw.isHost,
      adultOptIn: raw.adultOptIn,
      card: raw.card,
      roomId: raw.transform.roomId,
      x: raw.transform.xMm / 1000,
      z: raw.transform.zMm / 1000,
      up: (raw.transform.upMm ?? 0) / 1000,
      ...(typeof raw.transform.heightMm === 'number' ? { heightMm: raw.transform.heightMm } : {}),
      ...(raw.transform.duck ? { duck: true } : {}),
      yawRad: raw.transform.yawMrad / 1000,
      posture: raw.transform.posture,
      locomotion: raw.transform.locomotion,
      motion: raw.transform.motion || undefined,
      ...(raw.transform.held ? { held: raw.transform.held } : {}),
      ...ridingIn(raw.transform),
      wearMode: this.resolveWearMode(raw.transform.wearMode, clothedOverride),
      clothedOverride,
      hidden: existing?.hidden ?? false,
      muted: existing?.muted ?? false,
      blocked: existing?.blocked ?? false,
    });
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = msg.type;
    if (type === 'error') {
      this.errorMessage = String(msg.message || 'Server error');
    } else if (type === 'welcome') {
      this.connected = true;
      this.connecting = false;
      this.selfId = String(msg.selfId || '');
      this.reconnecting = false;
      this.triesLeft = 20;
      this.life = (msg.life as HostedLife | undefined) ?? null;
      this.lifeNeeded = false;
      this.isHost = msg.isHost === true;
      this.worldName = String(msg.worldName || '');
      if (!msg.adultEnabled) this.clothedFallbackActive = true;
      this.applyClockFields(msg);
      this.peers.clear();
      if (Array.isArray(msg.peers)) {
        for (const p of msg.peers) this.upsertPeer(p as Parameters<WorldMultiplayerClient['upsertPeer']>[0]);
      }
      this.tables.clear();
      if (Array.isArray(msg.tables)) {
        for (const t of msg.tables as SyncedTableState[]) this.tables.set(t.id, t);
      }
      this.notifyClock();
    } else if (type === 'life_needed') {
      this.lifeNeeded = true;
    } else if (type === 'life_refused') {
      this.errorMessage = String(msg.message || 'That did not work.');
    } else if (type === 'life_state' || type === 'life_batch' || type === 'life_done') {
      const news = msg as unknown as LifeNews;
      if (news.type === 'life_state') {
        this.lifeNeeded = false;
        this.errorMessage = null;
        if (news.token && this.life) localStorage.setItem(lifeKey(this.life.id), news.token);
      }
      for (const fn of this.lifeListeners) fn(news);
      // The world itself tells everyone who listens to it.
      if (news.type !== 'life_state') return;
    } else if (type === 'peer_who') {
      const peer = this.peers.get(String(msg.peerId || ''));
      if (peer) {
        peer.who = String(msg.who);
        peer.name = String(msg.name || peer.name);
      }
    } else if (type === 'world_clock') {
      this.applyClockFields(msg);
      this.notifyClock();
    } else if (type === 'room_peers') {
      this.peers.clear();
      if (Array.isArray(msg.peers)) {
        for (const p of msg.peers) this.upsertPeer(p as Parameters<WorldMultiplayerClient['upsertPeer']>[0]);
      }
    } else if (type === 'peer_join') {
      this.upsertPeer(msg.peer as Parameters<WorldMultiplayerClient['upsertPeer']>[0]);
    } else if (type === 'peer_leave') {
      this.peers.delete(String(msg.peerId || ''));
    } else if (type === 'peer_transform') {
      const peer = this.peers.get(String(msg.peerId || ''));
      const t = msg.transform as {
        roomId: string;
        xMm: number;
        zMm: number;
        upMm?: number;
        heightMm?: number;
        duck?: boolean;
        yawMrad: number;
        posture: WorldPosture;
        locomotion: WorldLocomotion;
        wearMode: string;
        motion?: string;
        held?: SharedHeldItem | null;
      } & RidingSent;
      if (peer && t) {
        peer.roomId = t.roomId;
        peer.x = t.xMm / 1000;
        peer.z = t.zMm / 1000;
        peer.up = (t.upMm ?? 0) / 1000;
        if (typeof t.heightMm === 'number') peer.heightMm = t.heightMm;
        peer.duck = !!t.duck;
        peer.yawRad = t.yawMrad / 1000;
        peer.posture = t.posture;
        peer.locomotion = t.locomotion;
        peer.motion = t.motion || undefined;
        peer.held = t.held ?? undefined;
        Object.assign(peer, ridingIn(t));
        peer.wearMode = this.resolveWearMode(t.wearMode, peer.clothedOverride);
      }
    } else if (type === 'chat') {
      const fromId = String(msg.fromId || '');
      const sender = this.peers.get(fromId);
      if (sender?.muted || sender?.blocked) return;
      this.chat = [
        ...this.chat.slice(-49),
        {
          fromId,
          fromName: String(msg.fromName || 'Peer'),
          roomId: String(msg.roomId || 'living'),
          scope: msg.scope === 'world' ? 'world' : 'room',
          text: String(msg.text || ''),
          at: Number(msg.at) || Date.now(),
        },
      ];
    } else if (type === 'room_directory') {
      this.roomDirectory = (msg.rooms as typeof this.roomDirectory) || {};
      if (this.applyClockFields(msg)) this.notifyClock();
    } else if (type === 'companions_sync' && Array.isArray(msg.companions)) {
      this.companions = (msg.companions as Record<string, unknown>[]).map((c) => ({
        id: String(c.id),
        name: String(c.name),
        pronouns: String(c.pronouns || 'they'),
        roomId: String(c.roomId || 'living'),
        x: (Number(c.xMm) || 0) / 1000,
        z: (Number(c.zMm) || 0) / 1000,
        yawRad: (Number(c.yawMrad) || 0) / 1000,
        posture: (c.posture as WorldPosture) || 'stand',
      }));
    } else if (type === 'table_state' && msg.table) {
      const t = msg.table as SyncedTableState;
      this.tables.set(t.id, t);
    } else if (type === 'media_sync' && msg.screen) {
      const scr = msg.screen as SyncedScreenState;
      this.roomScreens.set(scr.roomId, scr);
    } else if (type === 'room_arrange_sync' && msg.arrange) {
      const arr = msg.arrange as SyncedRoomArrange;
      if (arr && typeof arr.roomId === 'string') this.roomArrangements.set(arr.roomId, arr);
    } else if (type === 'thing_physics_sync' && msg.thing) {
      const thing = msg.thing as SyncedLooseThing;
      if (thing && typeof thing.roomId === 'string' && typeof thing.id === 'string') {
        let bucket = this.roomThings.get(thing.roomId);
        if (!bucket) {
          bucket = new Map();
          this.roomThings.set(thing.roomId, bucket);
        }
        if (thing.action === 'pickup') bucket.delete(thing.id);
        else bucket.set(thing.id, thing);
      }
    } else if (type === 'consent_prompt' && msg.request) {
      const req = msg.request as ConsentPromptRequest;
      const sender = this.peers.get(req.fromId);
      if (!sender?.blocked) this.pendingPrompt = req;
    } else if (type === 'consent_response') {
      this.lastConsentNotice = msg.accepted ? `${msg.actionLabel || 'Interaction'} accepted.` : String(msg.reason || 'Interaction declined.');
    } else if (type === 'consent_cancelled') {
      this.pendingPrompt = null;
    } else if (type === 'kicked') {
      this.errorMessage = msg.banned ? 'You were banned from this server.' : String(msg.message || 'You were removed from this server.');
    }
    this.notify();
  }

  private send(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }

  /** Ask something of the life lived on the server. False when nobody is there to ask. */
  ask(wish: LifeWish): boolean {
    if (!this.connected || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.errorMessage = null;
    this.send(wish);
    return true;
  }

  sendTransform(input: {
    roomId: string;
    x: number;
    z: number;
    /** Above the ground: jumping, flying or on a roof. */
    up?: number;
    /** Physical standing height in millimetres when shared across worlds by size. */
    heightMm?: number;
    /** True while stooping through a tight doorway. */
    duck?: boolean;
    yawRad: number;
    posture: WorldPosture;
    locomotion: WorldLocomotion;
    wearMode: string;
    motion?: string;
    held?: SharedHeldItem | null;
    ride?: RemotePeerState['ride'];
    aboard?: RemotePeerState['aboard'];
    drone?: RemotePeerState['drone'];
    /** On the street, where positions run for kilometres. */
    outdoors?: boolean;
    force?: boolean;
  }): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!input.force && now - this.lastTransformMs < 55) return; // ~18 Hz quantized sync
    this.lastTransformMs = now;
    this.send({
      type: 'transform',
      roomId: input.roomId,
      outdoors: !!input.outdoors,
      x: input.x,
      z: input.z,
      up: input.up ?? 0,
      ...(input.heightMm !== undefined ? { heightMm: input.heightMm } : {}),
      ...(input.duck ? { duck: true } : {}),
      yawRad: input.yawRad,
      posture: input.posture,
      locomotion: input.locomotion,
      motion: input.motion,
      ...(input.held ? { held: input.held } : {}),
      ...(input.ride ? { ride: input.ride } : {}),
      ...(input.aboard ? { aboard: input.aboard } : {}),
      ...(input.drone ? { drone: input.drone } : {}),
      wearMode: this.clothedFallbackActive ? 'clothed' : input.wearMode,
    });
  }

  sendChat(text: string, scope: 'room' | 'world' = 'room'): void {
    if (!text.trim()) return;
    this.send({ type: 'chat', text: text.trim().slice(0, 400), scope });
  }

  sendRoomArrangeSync(arrange: SyncedRoomArrange): void {
    this.roomArrangements.set(arrange.roomId, arrange);
    this.send({ type: 'room_arrange_sync', ...arrange });
  }

  sendThingPhysicsSync(thing: SyncedLooseThing): void {
    let bucket = this.roomThings.get(thing.roomId);
    if (!bucket) {
      bucket = new Map();
      this.roomThings.set(thing.roomId, bucket);
    }
    if (thing.action === 'pickup') bucket.delete(thing.id);
    else bucket.set(thing.id, thing);
    this.send({ type: 'thing_physics_sync', ...thing });
  }

  getRoomArrange(roomId: string): SyncedRoomArrange | undefined {
    return this.roomArrangements.get(roomId);
  }

  getRoomThings(roomId: string): SyncedLooseThing[] {
    const bucket = this.roomThings.get(roomId);
    return bucket ? [...bucket.values()] : [];
  }

  joinTable(tableId: string, kind: 'chess' | 'checkers' | 'poker', state?: unknown): void {
    this.send({ type: 'table_join', tableId, kind, state });
  }

  sendTableMove(tableId: string, state: unknown): void {
    this.send({ type: 'table_move', tableId, state });
  }

  leaveTable(tableId: string): void {
    this.send({ type: 'table_leave', tableId });
  }

  requestInteraction(toId: string, actionLabel: string, category: 'social' | 'intimate' = 'social'): void {
    if (category === 'intimate' && this.clothedFallbackActive) {
      this.lastConsentNotice = 'Enable local 18+ opt-in before requesting adult interactions.';
      this.notify();
      return;
    }
    this.send({ type: 'consent_request', requestId: `c_${Date.now()}`, toId, actionLabel, category });
  }

  respondInteraction(requestId: string, accepted: boolean): void {
    this.send({ type: 'consent_response', requestId, accepted });
    this.pendingPrompt = null;
    this.notify();
  }

  clothePeer(id: string, clothed: boolean): void {
    const p = this.peers.get(id);
    if (!p) return;
    p.clothedOverride = clothed;
    p.wearMode = this.resolveWearMode(p.wearMode, clothed);
    this.notify();
  }

  hidePeer(id: string, hidden: boolean): void {
    const p = this.peers.get(id);
    if (!p) return;
    p.hidden = hidden;
    this.notify();
  }

  mutePeer(id: string, muted: boolean): void {
    const p = this.peers.get(id);
    if (!p) return;
    p.muted = muted;
    this.notify();
  }

  blockPeer(id: string, blocked: boolean): void {
    const p = this.peers.get(id);
    if (!p) return;
    p.blocked = blocked;
    p.muted = blocked;
    p.hidden = blocked;
    this.notify();
  }

  kickPeer(id: string): void {
    this.send({ type: 'admin_kick', targetId: id });
  }

  banPeer(id: string): void {
    this.send({ type: 'admin_ban', targetId: id });
  }

  sendActivityState(input: {
    state: 'idle' | 'sleeping' | 'auto-working' | 'busy';
    label?: string;
    endsAtWorldTime?: number | null;
    readyToSkip?: boolean;
  }): void {
    this.send({
      type: 'activity_state',
      state: input.state,
      label: input.label ?? '',
      endsAtWorldTime: input.endsAtWorldTime ?? null,
      readyToSkip: input.readyToSkip,
    });
  }

  sendHostClockControl(input: { paused?: boolean; rateMultiplier?: number; dayLengthMinutes?: number; skipVotePolicy?: 'all' | 'majority' }): void {
    this.send({
      type: 'host_clock_control',
      ...input,
    });
  }

  getScreenForRoom(roomId: string): SyncedScreenState | undefined {
    return this.roomScreens.get(roomId);
  }

  resolveMediaUrl(relOrAbs: string): string {
    if (!relOrAbs) return '';
    if (/^https?:\/\//i.test(relOrAbs) || /^blob:/i.test(relOrAbs)) return relOrAbs;
    return this.serverHttpBase ? `${this.serverHttpBase}${relOrAbs}` : relOrAbs;
  }

  sendMediaSync(payload: {
    roomId: string;
    screenId: string;
    sourceKind: 'channel' | 'reel' | 'video' | 'local';
    mediaId: string;
    title: string;
    url: string;
    reel?: unknown;
    playing: boolean;
    positionSec: number;
    adultOnly: boolean;
  }): void {
    this.send({ type: 'media_sync', ...payload });
  }

  async fetchServerMediaList(includeAdult: boolean): Promise<{ enabled: boolean; allowUpload: boolean; items: ServerMediaItem[] }> {
    if (!this.serverHttpBase) return { enabled: false, allowUpload: false, items: [] };
    try {
      const q = includeAdult ? '?adult=1' : '';
      const res = await fetch(`${this.serverHttpBase}/api/media/list${q}`, { cache: 'no-store' });
      if (!res.ok) return { enabled: false, allowUpload: false, items: [] };
      const data = (await res.json()) as { enabled?: boolean; allowUpload?: boolean; items?: ServerMediaItem[] };
      return { enabled: Boolean(data.enabled), allowUpload: Boolean(data.allowUpload), items: Array.isArray(data.items) ? data.items : [] };
    } catch {
      return { enabled: false, allowUpload: false, items: [] };
    }
  }

  async uploadServerMedia(filename: string, blob: Blob, adultOnly = false): Promise<{ ok: boolean; item?: ServerMediaItem; error?: string }> {
    if (!this.serverHttpBase) return { ok: false, error: 'Not connected to a world server.' };
    try {
      const res = await fetch(`${this.serverHttpBase}/api/media/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': blob.type || 'video/webm',
          'X-Media-Name': filename,
          ...(adultOnly ? { 'X-Media-Adult': '1' } : {}),
        },
        body: blob,
      });
      const data = (await res.json()) as { ok?: boolean; item?: ServerMediaItem; error?: string };
      return res.ok && data.ok ? { ok: true, item: data.item } : { ok: false, error: data.error || `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: String(err instanceof Error ? err.message : err) };
    }
  }

  /** Leave. `because`: why, when it wasn't the player's wish. */
  disconnect(because?: string): void {
    const ws = this.ws;
    clearTimeout(this.retry);
    this.life = null;
    this.lifeNeeded = this.reconnecting = false;
    if (because) this.errorMessage = because;
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.selfId = null;
    this.isHost = false;
    this.fastForwardActive = false;
    this.skipStatus = { activeCount: 0, skippableCount: 0, required: 0, earliestEnd: null, peers: [] };
    this.peers.clear();
    this.roomScreens.clear();
    this.roomArrangements.clear();
    this.roomThings.clear();
    this.companions = [];
    this.pendingPrompt = null;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close(1000, 'Left world');
    }
    this.notify();
  }
}

export const worldMultiplayer = new WorldMultiplayerClient();
