// Universal in-world Tabletop & Card Games engine (`tabletop-live`).
// Coordinates live tabletop sessions across Chess, Checkers, Poker, Solitaire, and custom JSON `board-rules`
// directly inside 2D Side, 2.5D, and 3D views with seated actors, multiplayer room tags, and floating banter.
// Setting-free, zero cross-mod imports, sparse/pruned flags, and zero `game.rng` mutation.

import { ADULT_AGE, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { diceFor } from './lines';
import { cancelLiveInteraction, startLiveInteraction, type LiveInteractionStep } from './live-interactions';
import { mpTabletopPolicyOf, type TabletopTimeoutPolicy } from './mp-policy';

export const TABLETOP_LIVE_FLAG = 'tabletopLive';

export type TabletopGameKind = 'chess' | 'checkers' | 'poker' | 'solitaire' | 'custom-board';

export interface TabletopGameEntry {
  id: string;
  title: string;
  kind: TabletopGameKind;
  minSeats: number;
  maxSeats: number;
  customRuleId?: string;
}

export interface TabletopSeat {
  seatIndex: number;
  actorId?: Id;
  label: string;
  isRemote?: boolean;
  isBot?: boolean;
}

export interface TabletopBanter {
  id: Id;
  actorId: Id;
  text: string;
  at: number;
}

export interface TabletopLiveSession {
  id: Id;
  placeId: Id;
  roomId?: Id;
  tableId: Id;
  gameKind: TabletopGameKind;
  gameId: string;
  title: string;
  customRuleId?: string;
  seats: TabletopSeat[];
  moveCount: number;
  turnIndex: number;
  multiplayerRoomId?: string;
  isPvp?: boolean;
  turnClockSec?: number;
  timeoutPolicy?: TabletopTimeoutPolicy;
  allowCashStakes?: boolean;
  banter?: TabletopBanter;
  startedAt: number;
}

export interface StartTabletopSessionOpts {
  actorId?: Id;
  tableId: Id;
  gameKind: TabletopGameKind;
  gameId?: string;
  title?: string;
  customRuleId?: string;
  companionId?: Id | null;
  multiplayerRoomId?: string | null;
  placeId?: Id;
  roomId?: Id;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
}

const BUILTIN_GAMES: readonly TabletopGameEntry[] = [
  { id: 'chess', title: 'Chess', kind: 'chess', minSeats: 2, maxSeats: 2 },
  { id: 'checkers', title: 'Checkers', kind: 'checkers', minSeats: 2, maxSeats: 2 },
  { id: 'poker', title: 'Poker (Hold’em)', kind: 'poker', minSeats: 2, maxSeats: 4 },
  { id: 'solitaire', title: 'Solitaire', kind: 'solitaire', minSeats: 1, maxSeats: 1 },
];

const BUILTIN_BOARD_RULE_IDS = new Set(['chess', 'american-checkers', 'checkers']);

const BOARD_BANTER: readonly string[] = [
  'Watch that diagonal.',
  'Interesting opening!',
  'I see what you are setting up.',
  'Good move — my turn to think.',
  'Let us see how that holds up.',
  'Nice tempo across the board.',
];

const CARD_BANTER: readonly string[] = [
  'Interesting bet.',
  'Keeping a straight face there?',
  'The flop changes everything.',
  'Feeling lucky this hand?',
  'Your move on the table.',
  'Clean shuffle — let us play.',
];

const SOLO_BANTER: readonly string[] = ['One column down...', 'Where is that ace hiding?', 'Clean sequence.', 'Almost turned the whole stack.'];

function isAdult(world: World, actorId: Id | undefined): boolean {
  if (!actorId) return false;
  const c = world.characters[actorId];
  return !!c && (typeof c.age !== 'number' || c.age >= ADULT_AGE);
}

function sessionsMapOf(world: World): Record<Id, TabletopLiveSession> {
  const raw = world.flags[TABLETOP_LIVE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, TabletopLiveSession>;
}

/** Discover built-in tabletop games plus any custom JSON `board-rules` registered by mods/packs (duck-typed). */
export function availableTabletopGamesOf(game: Game): TabletopGameEntry[] {
  const out: TabletopGameEntry[] = BUILTIN_GAMES.map((g) => ({ ...g }));
  const reg = game.content.customRegistry<{ id: Id; title?: string; name?: string }>('board-rules');
  if (reg) {
    for (const r of reg.all()) {
      if (!r || !r.id || BUILTIN_BOARD_RULE_IDS.has(r.id)) continue;
      if (out.some((e) => e.id === r.id)) continue;
      out.push({
        id: r.id,
        title: r.title ?? r.name ?? r.id,
        kind: 'custom-board',
        minSeats: 2,
        maxSeats: 2,
        customRuleId: r.id,
      });
    }
  }
  return out;
}

/** Sorted list of all active live tabletop sessions in the world. */
export function tabletopSessionsOf(world: World): TabletopLiveSession[] {
  return Object.values(sessionsMapOf(world)).sort((a, b) => a.tableId.localeCompare(b.tableId));
}

/** Find the active tabletop session that `actorId` is seated at, or `null`. */
export function tabletopSessionForActor(world: World, actorId: Id): TabletopLiveSession | null {
  for (const s of tabletopSessionsOf(world)) {
    if (s.seats.some((seat) => seat.actorId === actorId)) return s;
  }
  return null;
}

/** Recent banter entries from active tabletop sessions (used by floating SpeechBubbles across views). */
export function tabletopBanterOf(world: World): TabletopBanter[] {
  const out: TabletopBanter[] = [];
  for (const s of tabletopSessionsOf(world)) {
    if (s.banter) out.push(s.banter);
  }
  return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

function defaultTitleFor(kind: TabletopGameKind, gameId: string, customTitle?: string): string {
  if (customTitle) return customTitle;
  const builtin = BUILTIN_GAMES.find((g) => g.id === gameId || g.kind === kind);
  return builtin?.title ?? gameId;
}

function stepsForKind(kind: TabletopGameKind, title: string): LiveInteractionStep[] {
  const isCard = kind === 'poker' || kind === 'solitaire';
  if (isCard) {
    return [
      { id: 'deal', label: `Deal ${title}`, clip: 'deal-card', propKind: 'tabletop-board', foley: 'card-riffle', vfx: 'none', minutes: 1 },
      { id: 'play', label: `Play ${title}`, clip: 'deal-card', propKind: 'tabletop-board', foley: 'card-riffle', vfx: 'none', minutes: 10 },
    ];
  }
  return [
    { id: 'setup', label: `Set up ${title}`, clip: 'move-piece', propKind: 'tabletop-board', foley: 'piece-clack', vfx: 'none', minutes: 1 },
    { id: 'play', label: `Play ${title}`, clip: 'move-piece', propKind: 'tabletop-board', foley: 'piece-clack', vfx: 'none', minutes: 12 },
  ];
}

function pickBanterLine(game: Game, session: TabletopLiveSession, salt: string, customLine?: string): string {
  if (customLine && customLine.trim()) return customLine.trim().slice(0, 120);
  const pool = session.gameKind === 'solitaire' ? SOLO_BANTER : session.gameKind === 'poker' ? CARD_BANTER : BOARD_BANTER;
  const rng = diceFor(game, `tabletop:${session.tableId}:${session.moveCount}:${salt}`);
  return pool[rng.int(0, pool.length - 1)]!;
}

/** Start a deterministic live tabletop session, syncing the Live Interaction Spine camera & pose. */
export function startTabletopSession(game: Game, opts: StartTabletopSessionOpts): TabletopLiveSession | null {
  const actorId = opts.actorId ?? game.player.id;
  if (!isAdult(game.world, actorId)) return null;

  const actor = game.world.characters[actorId];
  if (!actor) return null;

  // Cleanly leave any previous tabletop session this actor was seated at.
  const prev = tabletopSessionForActor(game.world, actorId);
  if (prev && prev.tableId !== opts.tableId) {
    game.emit('world.tabletop.end', { tableId: prev.tableId });
  }

  const gameId = opts.gameId ?? opts.customRuleId ?? opts.gameKind;
  const title = defaultTitleFor(opts.gameKind, gameId, opts.title);
  const placeId = opts.placeId ?? actor.location ?? game.player.location;
  const seats: TabletopSeat[] = [{ seatIndex: 0, actorId, label: actor.name }];

  if (opts.gameKind !== 'solitaire') {
    const companion =
      opts.companionId && opts.companionId !== actorId && isAdult(game.world, opts.companionId) ? game.world.characters[opts.companionId] : undefined;
    if (companion) {
      seats.push({ seatIndex: 1, actorId: companion.id, label: companion.name });
    } else if (opts.multiplayerRoomId) {
      seats.push({ seatIndex: 1, label: 'Remote Seat', isRemote: true });
    } else {
      seats.push({ seatIndex: 1, label: 'House Partner', isBot: true });
    }
  }

  const policy = mpTabletopPolicyOf(game.world);
  const humanSeats = seats.filter((s) => !s.isBot).length;
  const isPvp = Boolean(opts.multiplayerRoomId) || humanSeats > 1;
  const session: TabletopLiveSession = {
    id: `tt:${opts.tableId}:${game.world.time}`,
    placeId,
    ...(opts.roomId ? { roomId: opts.roomId } : {}),
    tableId: opts.tableId,
    gameKind: opts.gameKind,
    gameId,
    title,
    ...(opts.customRuleId ? { customRuleId: opts.customRuleId } : {}),
    seats,
    moveCount: 0,
    turnIndex: 0,
    ...(opts.multiplayerRoomId ? { multiplayerRoomId: opts.multiplayerRoomId } : {}),
    ...(isPvp ? { isPvp: true } : {}),
    ...(policy.turnClockSec > 0 ? { turnClockSec: policy.turnClockSec } : {}),
    timeoutPolicy: policy.timeoutPolicy,
    allowCashStakes: policy.allowCashStakes,
    startedAt: game.world.time,
  };

  game.emit('world.tabletop.session', { session });

  startLiveInteraction(game, {
    actorId,
    stationKind: 'tabletop-game',
    stationId: opts.tableId,
    label: title,
    placeId,
    ...(opts.roomId ? { roomId: opts.roomId } : {}),
    focusCamera: true,
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    z: opts.z ?? 0,
    ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
    steps: stepsForKind(opts.gameKind, title),
    ...(opts.companionId && isAdult(game.world, opts.companionId) ? { companionIds: [opts.companionId] } : {}),
    meta: { tabletopKind: opts.gameKind, tabletopId: gameId, tableId: opts.tableId },
  });

  return tabletopSessionForActor(game.world, actorId);
}

/** Seat an adult resident or remote player at an active tabletop session (no duplicates, replaces bot if full). */
export function joinTabletopSeat(game: Game, tableId: Id, actorId: Id, opts?: { isRemote?: boolean; label?: string }): boolean {
  const session = sessionsMapOf(game.world)[tableId];
  if (!session) return false;
  if (!opts?.isRemote && !isAdult(game.world, actorId)) return false;
  if (session.seats.some((s) => s.actorId === actorId)) return false;

  const char = game.world.characters[actorId];
  const label = opts?.label ?? char?.name ?? actorId;
  const maxSeats = session.gameKind === 'solitaire' ? 1 : session.gameKind === 'poker' ? 4 : 2;
  const botSlot = session.seats.find((s) => s.isBot);

  if (!botSlot && session.seats.length >= maxSeats) return false;

  const seat: TabletopSeat = {
    seatIndex: botSlot ? botSlot.seatIndex : session.seats.length,
    actorId,
    label,
    ...(opts?.isRemote ? { isRemote: true } : {}),
  };
  game.emit('world.tabletop.seat', { tableId, seat, replaceBot: !!botSlot });
  return true;
}

/** Record a tabletop move and optionally emit deterministic banter via `diceFor` (zero `game.rng` mutation). */
export function recordTabletopMove(
  game: Game,
  tableId: Id,
  actorId: Id,
  opts?: { banterText?: string; forceBanter?: boolean },
): TabletopBanter | null {
  const session = sessionsMapOf(game.world)[tableId];
  if (!session) return null;

  const nextMoveCount = session.moveCount + 1;
  const nextTurnIndex = session.seats.length > 0 ? (session.turnIndex + 1) % session.seats.length : 0;

  let banter: TabletopBanter | undefined;
  const wantBanter = opts?.forceBanter || !!opts?.banterText || nextMoveCount === 1 || nextMoveCount % 2 === 0;
  if (wantBanter) {
    const adultOther = session.seats.find((s) => s.actorId && s.actorId !== actorId && !s.isBot && isAdult(game.world, s.actorId));
    const speakerId = adultOther?.actorId ?? actorId;
    const text = pickBanterLine(game, session, `${actorId}:${speakerId}`, opts?.banterText);
    banter = {
      id: `${tableId}:m${nextMoveCount}:${game.world.time}`,
      actorId: speakerId,
      text,
      at: game.world.time,
    };
  }

  game.emit('world.tabletop.move', {
    tableId,
    moveCount: nextMoveCount,
    turnIndex: nextTurnIndex,
    ...(banter ? { banter } : {}),
  });
  return banter ?? null;
}

/** Stand up from an active tabletop session, pruning `world.flags.tabletopLive` cleanly when empty. */
export function leaveTabletopSession(game: Game, actorId: Id = game.player.id): void {
  const cur = tabletopSessionForActor(game.world, actorId);
  if (cur) {
    game.emit('world.tabletop.end', { tableId: cur.tableId });
  }
  cancelLiveInteraction(game, actorId);
}

export function registerTabletopLive(api: ModApi): void {
  api.event<{ session: TabletopLiveSession }>({
    id: 'world.tabletop.session',
    reduce(world, d) {
      const next = {
        ...sessionsMapOf(world),
        [d.session.tableId]: {
          ...d.session,
          seats: d.session.seats.map((s) => ({ ...s })),
          ...(d.session.banter ? { banter: { ...d.session.banter } } : {}),
        },
      };
      world.flags[TABLETOP_LIVE_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ tableId: Id; seat: TabletopSeat; replaceBot?: boolean }>({
    id: 'world.tabletop.seat',
    reduce(world, d) {
      const prev = sessionsMapOf(world);
      const cur = prev[d.tableId];
      if (!cur) return;
      const seats = d.replaceBot
        ? cur.seats.map((s) => (s.seatIndex === d.seat.seatIndex ? { ...d.seat } : { ...s }))
        : [...cur.seats.map((s) => ({ ...s })), { ...d.seat }];
      world.flags[TABLETOP_LIVE_FLAG] = { ...prev, [d.tableId]: { ...cur, seats } } as unknown as Json;
    },
  });

  api.event<{ tableId: Id; moveCount: number; turnIndex: number; banter?: TabletopBanter }>({
    id: 'world.tabletop.move',
    reduce(world, d) {
      const prev = sessionsMapOf(world);
      const cur = prev[d.tableId];
      if (!cur) return;
      const updated: TabletopLiveSession = {
        ...cur,
        moveCount: d.moveCount,
        turnIndex: d.turnIndex,
        ...(d.banter ? { banter: { ...d.banter } } : cur.banter ? { banter: { ...cur.banter } } : {}),
      };
      world.flags[TABLETOP_LIVE_FLAG] = { ...prev, [d.tableId]: updated } as unknown as Json;
    },
  });

  api.event<{ tableId: Id }>({
    id: 'world.tabletop.end',
    reduce(world, d) {
      const prev = sessionsMapOf(world);
      if (!(d.tableId in prev)) return;
      const next = { ...prev };
      delete next[d.tableId];
      if (Object.keys(next).length === 0) delete world.flags[TABLETOP_LIVE_FLAG];
      else world.flags[TABLETOP_LIVE_FLAG] = next as unknown as Json;
    },
  });
}
