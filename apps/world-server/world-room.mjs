import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { encodeWsText, quantizeTransform, sanitizeLooseThingSync, sanitizeRoomArrangeSync } from './protocol.mjs';

const DEFAULT_TABLETOP_POLICY = {
  disablePvpAutoplay: true,
  disablePvpHints: true,
  allowPveAssist: true,
  turnClockSec: 0,
  timeoutPolicy: 'auto-play',
  allowCashStakes: true,
  spectatorsSeeHoleCards: false,
  defaultCardCensorStyle: 'classic-back',
};

const VALID_TURN_CLOCKS = new Set([0, 30, 60, 120]);
const VALID_CENSOR_STYLES = new Set(['classic-back', 'pixel-blur', 'frosted-bar', 'custom-pack']);

export function normalizeTabletopPolicy(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_TABLETOP_POLICY };
  return {
    disablePvpAutoplay: typeof raw.disablePvpAutoplay === 'boolean' ? raw.disablePvpAutoplay : DEFAULT_TABLETOP_POLICY.disablePvpAutoplay,
    disablePvpHints: typeof raw.disablePvpHints === 'boolean' ? raw.disablePvpHints : DEFAULT_TABLETOP_POLICY.disablePvpHints,
    allowPveAssist: typeof raw.allowPveAssist === 'boolean' ? raw.allowPveAssist : DEFAULT_TABLETOP_POLICY.allowPveAssist,
    turnClockSec: typeof raw.turnClockSec === 'number' && VALID_TURN_CLOCKS.has(raw.turnClockSec) ? raw.turnClockSec : 0,
    timeoutPolicy: raw.timeoutPolicy === 'forfeit' ? 'forfeit' : 'auto-play',
    allowCashStakes: typeof raw.allowCashStakes === 'boolean' ? raw.allowCashStakes : DEFAULT_TABLETOP_POLICY.allowCashStakes,
    spectatorsSeeHoleCards: Boolean(raw.spectatorsSeeHoleCards),
    defaultCardCensorStyle: VALID_CENSOR_STYLES.has(raw.defaultCardCensorStyle) ? raw.defaultCardCensorStyle : 'classic-back',
  };
}

/**
 * Strip opponent hole cards from outgoing poker table payloads per peer without mutating server state.
 * Spectators see face-down/censored cards unless `policy.spectatorsSeeHoleCards` is explicitly enabled.
 */
export function sanitizeTableForPeer(table, peerId, rawPolicy) {
  const policy = normalizeTabletopPolicy(rawPolicy);
  if (!table || typeof table !== 'object') return table;
  const out = { ...table, seats: Array.isArray(table.seats) ? [...table.seats] : [], policy };
  if (table.kind !== 'poker' || !table.state || typeof table.state !== 'object') return out;
  const st = table.state;
  if (st.stage === 'showdown' || st.showdown === true) return out;
  const isSpectator = !out.seats.includes(peerId);
  if (isSpectator && policy.spectatorsSeeHoleCards) return out;

  const nextState = { ...st };
  const mask = (cards) => ({
    hidden: true,
    count: Array.isArray(cards) ? cards.length : typeof cards?.count === 'number' ? cards.count : 2,
    style: policy.defaultCardCensorStyle,
  });

  if (st.hands && typeof st.hands === 'object' && !Array.isArray(st.hands)) {
    const cleanHands = {};
    for (const [seatKey, hand] of Object.entries(st.hands)) {
      cleanHands[seatKey] = seatKey === peerId ? hand : mask(hand);
    }
    nextState.hands = cleanHands;
  }
  if (Array.isArray(st.seats)) {
    nextState.seats = st.seats.map((seat) => {
      if (!seat || typeof seat !== 'object') return seat;
      const seatId = seat.peerId ?? seat.actorId ?? seat.id;
      if (seatId === peerId) return seat;
      const copy = { ...seat };
      if ('cards' in copy && copy.cards !== undefined) copy.cards = mask(copy.cards);
      if ('holeCards' in copy && copy.holeCards !== undefined) copy.holeCards = mask(copy.holeCards);
      return copy;
    });
  }
  out.state = nextState;
  return out;
}

/** `life`: the game run here for everyone (life.ts), when this server hosts one. */
export function createWorldRoomManager(config, sendFn, life = null) {
  const peers = new Map(); // peerId -> { id, ip, name, pronouns, adultOptIn, isHost, card, transform, mutedBy, socket }
  const bannedIps = new Set();
  const bannedPeerIds = new Set();
  const tables = new Map(); // tableId -> { id, kind, hostId, seats: string[], revision, state }
  const roomScreens = new Map(); // roomId -> SyncedScreen
  const roomArrangements = new Map(); // roomId -> latest sanitized arrange/nudge
  const roomThings = new Map(); // roomId -> Map<thingId, sanitized loose thing>
  const sendRoomPhysicsSnapshot = (socket, roomId) => {
    const arr = roomArrangements.get(roomId);
    if (arr) sendFn(socket, { type: 'room_arrange_sync', fromId: 'server', arrange: arr });
    const things = roomThings.get(roomId);
    if (things && things.size > 0) {
      for (const thing of things.values()) sendFn(socket, { type: 'thing_physics_sync', fromId: 'server', thing });
    }
  };
  const pendingConsents = new Map(); // reqId -> { id, fromId, toId, actionLabel, createdAt }
  let worldTime = 9 * 60; // Monotonic total minutes since Day 1 00:00
  let weather = 'clear';
  let companionTick = 0;
  let paused = false;
  let rateMultiplier = Math.max(0, Math.min(60, Number.isFinite(config.timeSpeed) ? config.timeSpeed : 1));
  let dayLengthMinutes = Math.max(1, Math.min(1440, Number(config.dayLengthMinutes) || 120));
  let skipVotePolicy = config.skipVotePolicy === 'majority' ? 'majority' : 'all';
  let fastForwardActive = false;
  let lastClockBroadcastMs = 0;
  let lastBroadcastKey = '';

  const derivedClockFields = () => {
    const wholeTime = Math.floor(worldTime);
    const dayIndex = Math.floor(wholeTime / 1440);
    return {
      worldTime,
      worldDay: dayIndex + 1,
      worldMinutes: wholeTime % 1440,
      weekday: dayIndex % 7,
    };
  };

  // Optional persistent host-disk world state (strictly isolated from player personal saves / FileKv)
  const loadSavedWorld = () => {
    if (!config.savePath || !existsSync(config.savePath)) return;
    try {
      const data = JSON.parse(readFileSync(config.savePath, 'utf8'));
      if (Number.isFinite(data.worldTime)) worldTime = Math.max(0, data.worldTime);
      else if (Number.isFinite(data.worldMinutes)) worldTime = Math.max(0, data.worldMinutes);
      if (typeof data.weather === 'string') weather = data.weather;
      if (Number.isFinite(data.dayLengthMinutes)) dayLengthMinutes = Math.max(1, Math.min(1440, data.dayLengthMinutes));
      if (data.skipVotePolicy === 'majority' || data.skipVotePolicy === 'all') skipVotePolicy = data.skipVotePolicy;
    } catch {
      // Ignore corrupt optional world save
    }
  };
  const persistWorld = () => {
    if (!config.savePath) return;
    try {
      const clock = derivedClockFields();
      mkdirSync(path.dirname(path.resolve(config.savePath)), { recursive: true });
      writeFileSync(
        config.savePath,
        JSON.stringify(
          {
            worldName: config.worldName,
            worldTime,
            worldMinutes: clock.worldMinutes,
            worldDay: clock.worldDay,
            weather,
            dayLengthMinutes,
            skipVotePolicy,
            savedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
      );
    } catch {
      // Non-fatal
    }
  };
  loadSavedWorld();
  if (life?.time != null) worldTime = life.time;

  // ---- a life lived here ----
  /** Tell everyone who is in the world what has happened in it. */
  const tellLife = () => {
    const batches = life.take();
    if (!batches.length) return;
    const packed = encodeWsText({ type: 'life_batch', batches });
    for (const p of peers.values()) if (p.who) sendFn(p.socket, packed);
  };
  const enterLife = (peer, who, token) => {
    // Somewhere else they were still at it: they are here now.
    for (const other of peers.values())
      if (other.who === who && other !== peer) {
        other.who = null;
        sendFn(other.socket, { type: 'kicked', banned: false, message: 'This life was opened somewhere else.' });
        other.socket.end();
      }
    life.enter(who);
    tellLife();
    if (peers.size === 1 || worldTime < life.time) worldTime = life.time;
    peer.who = who;
    peer.name = life.nameOf(who);
    sendFn(peer.socket, { type: 'life_state', who, ...(token ? { token } : {}), save: life.state() });
    for (const p of peers.values()) if (p !== peer) sendFn(p.socket, { type: 'peer_who', peerId: peer.id, who, name: peer.name });
  };
  const beginLife = (peer, player) => {
    try {
      const { who, token } = life.begin(player);
      enterLife(peer, who, token);
    } catch (err) {
      sendFn(peer.socket, { type: 'life_refused', message: err instanceof Error ? err.message : 'That did not work.' });
    }
  };
  /** What everyone is in the middle of, for the vote to let time run. */
  const watchLife = () => {
    for (const p of peers.values()) {
      if (!p.who) continue;
      const busy = life.busy(p.who);
      if (busy && !p.activityEndsAtWorldTime) p.readyToSkip = false;
      p.activityState = busy ? 'auto-working' : 'idle';
      p.activityLabel = busy?.label ?? '';
      p.activityEndsAtWorldTime = busy?.until ?? null;
    }
  };

  const effectivePeerWear = (viewer, target) => {
    if (!config.adultEnabled || !viewer.adultOptIn) return 'clothed';
    return target.transform.wearMode;
  };

  const effectiveScreenForViewer = (viewer, screen) => {
    if (!screen) return null;
    if (screen.adultOnly && (!config.adultEnabled || !viewer.adultOptIn)) {
      return {
        ...screen,
        sourceKind: 'channel',
        mediaId: 'standby',
        title: 'Standby Screen',
        url: '',
        reel: null,
        playing: false,
        adultFiltered: true,
      };
    }
    return screen;
  };

  const publicPeerSummary = (viewer, target) => ({
    id: target.id,
    name: target.name,
    pronouns: target.pronouns,
    isHost: target.isHost,
    adultOptIn: target.adultOptIn,
    card: target.card,
    activityState: target.activityState,
    activityLabel: target.activityLabel,
    readyToSkip: target.readyToSkip,
    ...(target.who ? { who: target.who } : {}),
    transform: {
      ...target.transform,
      wearMode: effectivePeerWear(viewer, target),
    },
  });

  const evaluateConsensusSkip = (nowMs = Date.now()) => {
    const afkMs = Math.max(15, Number(config.afkTimeoutSec) || 120) * 1000;
    const peerStates = [];
    let activeCount = 0;
    let skippableCount = 0;
    let earliestEnd = null;
    for (const p of peers.values()) {
      const skippable = p.activityState === 'sleeping' || p.activityState === 'auto-working' || p.readyToSkip === true;
      const afk = !skippable && nowMs - p.lastInputAt >= afkMs;
      if (!afk) {
        activeCount++;
        if (skippable) {
          skippableCount++;
          if (Number.isFinite(p.activityEndsAtWorldTime) && p.activityEndsAtWorldTime > worldTime) {
            earliestEnd = earliestEnd === null ? p.activityEndsAtWorldTime : Math.min(earliestEnd, p.activityEndsAtWorldTime);
          }
        }
      }
      peerStates.push({
        id: p.id,
        name: p.name,
        state: p.activityState,
        label: p.activityLabel,
        readyToSkip: p.readyToSkip,
        afk,
        endsAtWorldTime: p.activityEndsAtWorldTime,
      });
    }
    const required = skipVotePolicy === 'majority' ? Math.floor(activeCount / 2) + 1 : activeCount;
    const active = !paused && activeCount > 0 && skippableCount >= required;
    return { active, earliestEnd, activeCount, skippableCount, required, peers: peerStates };
  };

  const worldClockPayload = (nowMs = Date.now()) => {
    const consensus = evaluateConsensusSkip(nowMs);
    fastForwardActive = consensus.active;
    const clock = derivedClockFields();
    return {
      type: 'world_clock',
      ...clock,
      weather,
      paused,
      rateMultiplier,
      dayLengthMinutes,
      skipVotePolicy,
      fastForwardActive,
      skipStatus: {
        activeCount: consensus.activeCount,
        skippableCount: consensus.skippableCount,
        required: consensus.required,
        earliestEnd: consensus.earliestEnd,
        peers: consensus.peers,
      },
    };
  };

  const roomDirectoryPayload = () => {
    const rooms = {};
    for (const p of peers.values()) {
      const rid = p.transform.roomId;
      if (!rooms[rid]) rooms[rid] = [];
      rooms[rid].push({ id: p.id, name: p.name, posture: p.transform.posture });
    }
    const clock = derivedClockFields();
    return {
      type: 'room_directory',
      rooms,
      worldTime: clock.worldTime,
      worldDay: clock.worldDay,
      worldMinutes: clock.worldMinutes,
      weather,
      playerCount: peers.size,
    };
  };

  const broadcastAll = (msg, excludeId = null) => {
    for (const p of peers.values()) {
      if (excludeId && p.id === excludeId) continue;
      sendFn(p.socket, msg);
    }
  };

  const broadcastSameRoom = (roomId, msgFn, excludeId = null) => {
    for (const p of peers.values()) {
      if (p.transform.roomId !== roomId) continue;
      if (excludeId && p.id === excludeId) continue;
      const payload = typeof msgFn === 'function' ? msgFn(p) : msgFn;
      if (payload) sendFn(p.socket, payload);
    }
  };

  const companionsPayload = () => {
    const names = ['Mira', 'Kai', 'Rowan', 'Soren', 'Lyra', 'Theo', 'Nadia', 'Eli'];
    const out = [];
    for (let i = 0; i < config.aiCompanionCount; i++) {
      const t = companionTick * 0.15 + i * 1.4;
      out.push({
        id: `host-ai:${i + 1}`,
        name: names[i % names.length],
        pronouns: i % 3 === 0 ? 'she' : i % 3 === 1 ? 'they' : 'he',
        roomId: config.enabledRooms[i % config.enabledRooms.length] || 'living',
        xMm: Math.round(Math.sin(t) * 1100),
        zMm: Math.round(Math.cos(t * 0.7) * 900),
        yawMrad: Math.round(Math.atan2(Math.cos(t), -Math.sin(t)) * 1000),
        posture: i % 2 === 0 ? 'sit' : 'stand',
      });
    }
    return { type: 'companions_sync', companions: out };
  };

  return {
    peerCount: () => peers.size,
    isBanned: (ip, peerId) => bannedIps.has(ip) || (peerId ? bannedPeerIds.has(peerId) : false),
    addPeer({ id, ip, socket, card, adultOptIn, isHost, lifeToken }) {
      const cleanName =
        String(card?.name || 'Traveler')
          .trim()
          .slice(0, 32) || 'Traveler';
      const pronouns = ['she', 'he', 'they'].includes(card?.pronouns) ? card.pronouns : 'they';
      const nowMs = Date.now();
      const peer = {
        id,
        ip,
        socket,
        name: cleanName,
        pronouns,
        /** Who they are in the life lived here, once they have come into it. */
        who: null,
        adultOptIn: Boolean(adultOptIn && config.adultEnabled),
        isHost: Boolean(isHost),
        activityState: 'idle',
        activityLabel: '',
        activityEndsAtWorldTime: null,
        readyToSkip: false,
        lastInputAt: nowMs,
        card: {
          name: cleanName,
          pronouns,
          skin: typeof card?.skin === 'string' ? card.skin : '#e8c1a0',
          hair: typeof card?.hair === 'string' ? card.hair : '#3d2820',
          hairStyle: typeof card?.hairStyle === 'string' ? card.hairStyle : 'long',
          topStyle: typeof card?.topStyle === 'string' ? card.topStyle : 'tee',
          bottomStyle: typeof card?.bottomStyle === 'string' ? card.bottomStyle : 'trousers',
          top: typeof card?.top === 'string' ? card.top : '#38598b',
          bottom: typeof card?.bottom === 'string' ? card.bottom : '#2b3240',
        },
        transform: quantizeTransform({
          roomId: config.enabledRooms[0] || 'living',
          x: 0,
          z: 0,
          yawRad: 0,
          posture: 'stand',
          locomotion: 'idle',
          wearMode: adultOptIn && config.adultEnabled ? card?.wearMode || 'clothed' : 'clothed',
        }),
      };
      peers.set(id, peer);

      // Send initial snapshot of peers in the same room + directory + tables + companions + clock
      const sameRoomPeers = [];
      for (const other of peers.values()) {
        if (other.id !== id && other.transform.roomId === peer.transform.roomId) {
          sameRoomPeers.push(publicPeerSummary(peer, other));
        }
      }
      const clock = worldClockPayload(nowMs);
      sendFn(socket, {
        type: 'welcome',
        selfId: id,
        isHost: peer.isHost,
        worldName: config.worldName,
        adultEnabled: config.adultEnabled,
        editionPolicy: config.editionPolicy,
        tabletopPolicy: normalizeTabletopPolicy(config.tabletopPolicy),
        worldTime: clock.worldTime,
        worldDay: clock.worldDay,
        worldMinutes: clock.worldMinutes,
        weekday: clock.weekday,
        weather,
        paused,
        rateMultiplier,
        dayLengthMinutes,
        skipVotePolicy,
        fastForwardActive: clock.fastForwardActive,
        skipStatus: clock.skipStatus,
        peers: sameRoomPeers,
        tables: [...tables.values()].map((t) => sanitizeTableForPeer(t, id, config.tabletopPolicy)),
        ...(life ? { life: life.info() } : {}),
      });
      const known = life?.known(lifeToken);
      if (known) enterLife(peer, known);
      else if (life) sendFn(socket, { type: 'life_needed' });
      sendFn(socket, companionsPayload());
      const initScreen = roomScreens.get(peer.transform.roomId);
      if (initScreen) sendFn(socket, { type: 'media_sync', screen: effectiveScreenForViewer(peer, initScreen) });
      sendRoomPhysicsSnapshot(socket, peer.transform.roomId);
      broadcastAll(clock);
      broadcastAll(roomDirectoryPayload());
      broadcastSameRoom(peer.transform.roomId, (viewer) => ({ type: 'peer_join', peer: publicPeerSummary(viewer, peer) }), id);
      return peer;
    },
    removePeer(id) {
      const peer = peers.get(id);
      if (!peer) return;
      peers.delete(id);
      if (peer.who) {
        life.leave(peer.who);
        tellLife();
      }
      for (const [reqId, req] of pendingConsents.entries()) {
        if (req.fromId === id || req.toId === id) {
          pendingConsents.delete(reqId);
          const other = peers.get(req.fromId === id ? req.toId : req.fromId);
          if (other) sendFn(other.socket, { type: 'consent_cancelled', requestId: reqId });
        }
      }
      for (const t of tables.values()) {
        if (t.seats.includes(id)) {
          t.seats = t.seats.filter((s) => s !== id);
          t.revision++;
          broadcastSameRoom(peer.transform.roomId, (viewer) => ({
            type: 'table_state',
            table: sanitizeTableForPeer(t, viewer.id, config.tabletopPolicy),
          }));
        }
      }
      broadcastSameRoom(peer.transform.roomId, { type: 'peer_leave', peerId: id }, id);
      broadcastAll(roomDirectoryPayload());
      broadcastAll(worldClockPayload(Date.now()));
    },
    getClockState() {
      return worldClockPayload(Date.now());
    },
    handleMessage(id, msg) {
      const peer = peers.get(id);
      if (!peer || !msg || typeof msg.type !== 'string') return;
      const nowMs = Date.now();

      if (msg.type === 'transform') {
        const prevRoom = peer.transform.roomId;
        const prevX = peer.transform.xMm;
        const prevZ = peer.transform.zMm;
        const prevUp = peer.transform.upMm;
        const next = quantizeTransform(msg);
        // The host picks which rooms are open. The street always is, and the space above it, but only under their own names.
        const allowed = next.outdoors
          ? /^(street:[a-z0-9]{1,16}|space:[a-z0-9]{1,16}(:[\w-]{1,24}){1,3})$/.test(next.roomId)
          : life
            ? /^[a-z0-9][a-z0-9:._/-]{0,95}$/i.test(next.roomId)
            : !config.enabledRooms.length || config.enabledRooms.includes(next.roomId);
        if (!allowed) {
          // Stay put: a position only means something in the room it was sent for.
          Object.assign(next, { roomId: prevRoom, outdoors: peer.transform.outdoors, xMm: prevX, zMm: prevZ, upMm: prevUp });
        }
        if (!peer.adultOptIn || !config.adultEnabled) next.wearMode = 'clothed';
        const movedDistMm = Math.hypot(next.xMm - prevX, next.zMm - prevZ, next.upMm - prevUp);
        if (movedDistMm > 50 || next.roomId !== prevRoom || next.locomotion === 'walk' || next.locomotion === 'run') {
          peer.lastInputAt = nowMs;
          if (!peer.who && (peer.readyToSkip || peer.activityState !== 'idle')) {
            peer.readyToSkip = false;
            peer.activityState = 'idle';
            peer.activityLabel = '';
            peer.activityEndsAtWorldTime = null;
            broadcastAll(worldClockPayload(nowMs));
          }
        }
        peer.transform = next;

        if (next.roomId !== prevRoom) {
          broadcastSameRoom(prevRoom, { type: 'peer_leave', peerId: id }, id);
          // Send new room peers to mover
          const peersInNewRoom = [];
          for (const other of peers.values()) {
            if (other.id !== id && other.transform.roomId === next.roomId) {
              peersInNewRoom.push(publicPeerSummary(peer, other));
            }
          }
          sendFn(peer.socket, { type: 'room_peers', roomId: next.roomId, peers: peersInNewRoom });
          const nextScreen = roomScreens.get(next.roomId);
          if (nextScreen) sendFn(peer.socket, { type: 'media_sync', screen: effectiveScreenForViewer(peer, nextScreen) });
          sendRoomPhysicsSnapshot(peer.socket, next.roomId);
          broadcastSameRoom(next.roomId, (viewer) => ({ type: 'peer_join', peer: publicPeerSummary(viewer, peer) }), id);
          broadcastAll(roomDirectoryPayload());
        } else {
          // Room-scoped 15-20 Hz transform broadcast: peers in other rooms do NOT receive this!
          broadcastSameRoom(
            next.roomId,
            (viewer) => ({
              type: 'peer_transform',
              peerId: id,
              transform: { ...next, wearMode: effectivePeerWear(viewer, peer) },
            }),
            id,
          );
        }
      } else if (life && msg.type === 'life_begin') {
        if (!peer.who) beginLife(peer, msg.player);
      } else if (life && msg.type.startsWith('life_')) {
        if (!peer.who) return;
        peer.lastInputAt = nowMs;
        if (msg.type === 'life_do') {
          const result = life.act(peer.who, msg.deed);
          tellLife();
          sendFn(peer.socket, { type: 'life_done', n: Number(msg.n) || 0, result });
        } else if (msg.type === 'life_change' && msg.change) {
          life.change(peer.who, msg.change);
          tellLife();
        } else if (msg.type === 'life_stop') {
          life.stop(peer.who);
          tellLife();
        } else if (msg.type === 'life_again') {
          tellLife();
          sendFn(peer.socket, { type: 'life_state', who: peer.who, save: life.state() });
        }
      } else if (msg.type === 'room_arrange_sync') {
        const arrange = sanitizeRoomArrangeSync({ ...msg, roomId: msg.roomId ?? peer.transform.roomId });
        if (!arrange || arrange.roomId !== peer.transform.roomId) return;
        roomArrangements.set(arrange.roomId, arrange);
        broadcastSameRoom(arrange.roomId, { type: 'room_arrange_sync', fromId: id, arrange }, id);
      } else if (msg.type === 'thing_physics_sync') {
        const thing = sanitizeLooseThingSync({ ...msg, roomId: msg.roomId ?? peer.transform.roomId });
        if (!thing || thing.roomId !== peer.transform.roomId) return;
        let bucket = roomThings.get(thing.roomId);
        if (!bucket) {
          bucket = new Map();
          roomThings.set(thing.roomId, bucket);
        }
        if (thing.action === 'pickup') {
          bucket.delete(thing.id);
        } else {
          if (!bucket.has(thing.id) && bucket.size >= 64) {
            const oldest = bucket.keys().next().value;
            if (oldest !== undefined) bucket.delete(oldest);
          }
          bucket.set(thing.id, thing);
        }
        broadcastSameRoom(thing.roomId, { type: 'thing_physics_sync', fromId: id, thing }, id);
      } else if (msg.type === 'chat') {
        const text = String(msg.text || '')
          .trim()
          .slice(0, 400);
        if (!text) return;
        const scope = msg.scope === 'world' ? 'world' : 'room';
        const payload = {
          type: 'chat',
          fromId: id,
          fromName: peer.name,
          roomId: peer.transform.roomId,
          scope,
          text,
          at: Date.now(),
        };
        if (scope === 'world') broadcastAll(payload);
        else broadcastSameRoom(peer.transform.roomId, payload);
      } else if (msg.type === 'table_join') {
        const tableId = String(msg.tableId || '').slice(0, 64);
        const kind = ['chess', 'checkers', 'poker'].includes(msg.kind) ? msg.kind : 'chess';
        if (!tableId) return;
        let t = tables.get(tableId);
        if (!t) {
          t = { id: tableId, kind, hostId: id, seats: [id], revision: 1, state: msg.state ?? null };
          tables.set(tableId, t);
        } else if (!t.seats.includes(id) && t.seats.length < (kind === 'poker' ? 4 : 2)) {
          t.seats.push(id);
          t.revision++;
        }
        broadcastSameRoom(peer.transform.roomId, (viewer) => ({
          type: 'table_state',
          table: sanitizeTableForPeer(t, viewer.id, config.tabletopPolicy),
        }));
      } else if (msg.type === 'table_move') {
        const tableId = String(msg.tableId || '');
        const t = tables.get(tableId);
        if (!t || !t.seats.includes(id)) return;
        t.state = msg.state ?? t.state;
        t.revision++;
        broadcastSameRoom(peer.transform.roomId, (viewer) => ({
          type: 'table_state',
          table: sanitizeTableForPeer(t, viewer.id, config.tabletopPolicy),
        }));
      } else if (msg.type === 'table_leave') {
        const t = tables.get(String(msg.tableId || ''));
        if (!t) return;
        t.seats = t.seats.filter((s) => s !== id);
        t.revision++;
        broadcastSameRoom(peer.transform.roomId, (viewer) => ({
          type: 'table_state',
          table: sanitizeTableForPeer(t, viewer.id, config.tabletopPolicy),
        }));
      } else if (msg.type === 'media_sync') {
        if (config.screenRemotePolicy === 'host-only' && !peer.isHost) {
          sendFn(peer.socket, { type: 'error', code: 'REMOTE_HOST_ONLY', message: 'Only the host can control shared screens.' });
          return;
        }
        const adultOnly = Boolean(msg.adultOnly);
        if (adultOnly && (!config.adultEnabled || !peer.adultOptIn)) {
          sendFn(peer.socket, {
            type: 'error',
            code: 'ADULT_SCREEN_DISABLED',
            message: 'Adult screen playback requires an adult-enabled server and 18+ opt-in.',
          });
          return;
        }
        const roomId = peer.transform.roomId;
        const sourceKind = ['channel', 'reel', 'video', 'local'].includes(msg.sourceKind) ? msg.sourceKind : 'channel';
        const state = {
          roomId,
          screenId: String(msg.screenId || 'main-tv').slice(0, 64),
          sourceKind,
          mediaId: String(msg.mediaId || 'linden-news').slice(0, 128),
          title: String(msg.title || 'Screen Broadcast').slice(0, 96),
          url: typeof msg.url === 'string' && /^(\/api\/media\/file\/[a-f0-9]{16}|https?:\/\/)/.test(msg.url) ? msg.url.slice(0, 512) : '',
          reel: sourceKind === 'reel' && msg.reel && typeof msg.reel === 'object' ? msg.reel : null,
          playing: Boolean(msg.playing),
          positionSec: Number.isFinite(msg.positionSec) ? Math.max(0, Number(msg.positionSec)) : 0,
          updatedAtMs: Date.now(),
          adultOnly,
          updatedBy: peer.name,
        };
        roomScreens.set(roomId, state);
        broadcastSameRoom(roomId, (viewer) => ({ type: 'media_sync', screen: effectiveScreenForViewer(viewer, state) }));
      } else if (msg.type === 'consent_request') {
        const target = peers.get(String(msg.toId || ''));
        if (!target || target.id === id || target.transform.roomId !== peer.transform.roomId) return;
        if (msg.category === 'intimate' && (!config.adultEnabled || !peer.adultOptIn || !target.adultOptIn)) {
          sendFn(peer.socket, {
            type: 'consent_response',
            requestId: String(msg.requestId || ''),
            accepted: false,
            reason: 'Both players must have 18+ opt-in enabled on an adult-enabled server.',
          });
          return;
        }
        const reqId = String(msg.requestId || `${id}:${Date.now()}`);
        const req = {
          id: reqId,
          fromId: id,
          fromName: peer.name,
          toId: target.id,
          category: msg.category === 'intimate' ? 'intimate' : 'social',
          actionLabel: String(msg.actionLabel || 'Interact').slice(0, 64),
          createdAt: Date.now(),
        };
        pendingConsents.set(reqId, req);
        sendFn(target.socket, { type: 'consent_prompt', request: req });
      } else if (msg.type === 'consent_response') {
        const req = pendingConsents.get(String(msg.requestId || ''));
        if (!req || req.toId !== id) return;
        pendingConsents.delete(req.id);
        const sender = peers.get(req.fromId);
        const accepted = Boolean(msg.accepted);
        if (sender) {
          sendFn(sender.socket, {
            type: 'consent_response',
            requestId: req.id,
            fromId: id,
            accepted,
            actionLabel: req.actionLabel,
          });
        }
      } else if (msg.type === 'activity_state' && peer.who) {
        // What they are doing is known here; whether they mind waiting is theirs to say.
        if (typeof msg.readyToSkip === 'boolean') peer.readyToSkip = msg.readyToSkip;
        peer.lastInputAt = nowMs;
        broadcastAll(worldClockPayload(nowMs));
      } else if (msg.type === 'activity_state') {
        const validStates = ['idle', 'sleeping', 'auto-working', 'busy'];
        const nextState = validStates.includes(msg.state) ? msg.state : 'idle';
        peer.activityState = nextState;
        peer.activityLabel = nextState === 'idle' ? '' : String(msg.label || '').slice(0, 64);
        peer.activityEndsAtWorldTime = nextState !== 'idle' && Number.isFinite(msg.endsAtWorldTime) ? Number(msg.endsAtWorldTime) : null;
        if (typeof msg.readyToSkip === 'boolean') peer.readyToSkip = msg.readyToSkip;
        else if (nextState === 'idle') peer.readyToSkip = false;
        peer.lastInputAt = nowMs;
        broadcastAll(worldClockPayload(nowMs));
      } else if (msg.type === 'host_clock_control') {
        if (!peer.isHost) return;
        if (typeof msg.paused === 'boolean') paused = msg.paused;
        if (Number.isFinite(msg.rateMultiplier)) rateMultiplier = Math.max(0, Math.min(60, Number(msg.rateMultiplier)));
        if (Number.isFinite(msg.dayLengthMinutes)) dayLengthMinutes = Math.max(1, Math.min(1440, Math.round(Number(msg.dayLengthMinutes))));
        if (msg.skipVotePolicy === 'all' || msg.skipVotePolicy === 'majority') skipVotePolicy = msg.skipVotePolicy;
        peer.lastInputAt = nowMs;
        broadcastAll(worldClockPayload(nowMs));
      } else if (msg.type === 'admin_kick' || msg.type === 'admin_ban') {
        if (!peer.isHost) return;
        const target = peers.get(String(msg.targetId || ''));
        if (!target || target.id === id) return;
        if (msg.type === 'admin_ban') {
          bannedIps.add(target.ip);
          bannedPeerIds.add(target.id);
        }
        sendFn(target.socket, { type: 'kicked', banned: msg.type === 'admin_ban' });
        target.socket.end();
        this.removePeer(target.id);
      }
    },
    close() {
      for (const id of [...peers.keys()]) this.removePeer(id);
    },
    tickClock(dtSeconds = 0.25, nowMs = Date.now()) {
      // A world with nobody in it waits for them.
      const living = life && [...peers.values()].some((p) => p.who);
      if (life && !living) return;
      if (life) watchLife();
      const dt = Math.max(0, Math.min(2, Number(dtSeconds) || 0));
      const consensus = evaluateConsensusSkip(nowMs);
      fastForwardActive = consensus.active;
      const ffRate = Math.max(5, Number(config.fastForwardRateMinPerSec) || 60);
      const baseRate = (1440 / (dayLengthMinutes * 60)) * rateMultiplier;
      const rate = paused ? 0 : consensus.active ? ffRate : baseRate;
      const prevWholeMin = Math.floor(worldTime);

      if (rate > 0 && dt > 0) {
        let nextTime = worldTime + dt * rate;
        if (consensus.active && consensus.earliestEnd !== null && nextTime >= consensus.earliestEnd) {
          nextTime = consensus.earliestEnd;
        }
        worldTime = nextTime;
      }

      if (life) {
        life.runTo(Math.floor(worldTime));
        weather = life.weather;
        tellLife();
      }

      // Expire completed skippable activities & readyToSkip when their target end time arrives.
      let stateChanged = false;
      for (const p of peers.values()) {
        if (p.activityState !== 'idle' && Number.isFinite(p.activityEndsAtWorldTime) && worldTime >= p.activityEndsAtWorldTime) {
          p.activityState = 'idle';
          p.activityLabel = '';
          p.activityEndsAtWorldTime = null;
          p.readyToSkip = false;
          stateChanged = true;
        }
      }
      if (stateChanged) {
        for (const p of peers.values()) {
          if (p.readyToSkip && p.activityState === 'idle') p.readyToSkip = false;
        }
      }

      // Deterministic daily weather roll at 05:00 if crossing day 05:00 boundary
      const curWholeMin = Math.floor(worldTime);
      if (!life && curWholeMin > prevWholeMin && curWholeMin % 1440 === 5 * 60) {
        const choices = ['clear', 'cloudy', 'breezy', 'rain', 'sunny'];
        weather = choices[Math.floor(curWholeMin / 1440) % choices.length] || 'clear';
      }

      if (peers.size > 0) {
        const payload = worldClockPayload(nowMs);
        const key = `${payload.paused}:${payload.rateMultiplier}:${payload.dayLengthMinutes}:${payload.skipVotePolicy}:${payload.fastForwardActive}:${payload.weather}:${JSON.stringify(payload.skipStatus)}`;
        const due = nowMs - lastClockBroadcastMs >= (payload.fastForwardActive ? 220 : 1000);
        if (stateChanged || key !== lastBroadcastKey || due) {
          lastBroadcastKey = key;
          lastClockBroadcastMs = nowMs;
          broadcastAll(payload);
        }
      }
    },
    tickWorld() {
      companionTick++;
      if (config.aiCompanionCount > 0 && peers.size > 0) {
        broadcastAll(companionsPayload());
      }
      persistWorld();
    },
  };
}
