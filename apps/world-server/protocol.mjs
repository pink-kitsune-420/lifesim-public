import { createHash } from 'node:crypto';

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const MAX_WS_FRAME_BYTES = 262144;

export function computeWebSocketAccept(key) {
  return createHash('sha1')
    .update(String(key) + WS_MAGIC, 'utf8')
    .digest('base64');
}

export function encodeWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf ?? ''), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

export function encodeWsText(obj) {
  return encodeWsFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
}

export function encodeWsClose(code = 1000, reason = '') {
  const r = Buffer.from(String(reason).slice(0, 120), 'utf8');
  const buf = Buffer.allocUnsafe(2 + r.length);
  buf.writeUInt16BE(code, 0);
  r.copy(buf, 2);
  return encodeWsFrame(0x8, buf);
}

/**
 * Incrementally parse RFC 6455 WebSocket frames from a socket buffer.
 * Returns `{ frames, rest, error }`.
 */
export function parseWsFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      const big = buffer.readBigUInt64BE(cursor);
      if (big > BigInt(MAX_WS_FRAME_BYTES)) {
        return { frames, rest: Buffer.alloc(0), error: 'Frame exceeds max size' };
      }
      payloadLen = Number(big);
      cursor += 8;
    }

    if (payloadLen > MAX_WS_FRAME_BYTES) {
      return { frames, rest: Buffer.alloc(0), error: 'Frame exceeds max size' };
    }

    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buffer.length) break;

    let payload;
    if (masked) {
      const mask = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
      payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buffer[cursor + i] ^ mask[i & 3];
      }
    } else {
      payload = Buffer.from(buffer.subarray(cursor, cursor + payloadLen));
    }
    cursor += payloadLen;
    frames.push({ opcode, payload });
    offset = cursor;
  }
  return { frames, rest: buffer.subarray(offset), error: null };
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const stripControl = (s, max) =>
  String(s ?? '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, max);
const safeId = (s, max = 64) =>
  typeof s === 'string' && !FORBIDDEN_KEYS.has(s) && /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,95}$/.test(s) ? s.slice(0, max) : '';
const finiteClamped = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null;
};

/** Sanitize a remote peer's held-item hand summary for compact transform sync. */
export function sanitizeHeldSummary(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = safeId(raw.id, 64);
  const label = stripControl(raw.label, 48);
  if (!id || !label) return null;
  const out = { id, label, twoHanded: raw.twoHanded === true };
  if (typeof raw.kind === 'string' && /^[a-z][a-z0-9_-]{0,31}$/i.test(raw.kind)) out.kind = raw.kind.slice(0, 32);
  if (typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color)) out.color = raw.color;
  return out;
}

/** Validate and clamp a peer-sent room arrangement (`home.arrange` / `home.nudge`) message. */
export function sanitizeRoomArrangeSync(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const roomId = safeId(raw.roomId, 96);
  const place = safeId(raw.place, 64);
  const room = safeId(raw.room, 64);
  const kind = raw.kind === 'home.arrange' || raw.kind === 'home.nudge' ? raw.kind : null;
  if (!roomId || !place || !room || !kind) return null;
  const rev = Number.isInteger(raw.rev) && raw.rev >= 0 ? Math.min(1_000_000_000, raw.rev) : 0;
  const out = { roomId, place, room, kind, rev };

  if (kind === 'home.arrange') {
    const lay = raw.layout;
    if (!lay || typeof lay !== 'object' || Array.isArray(lay)) return null;
    const w = finiteClamped(lay.w, 1, 60);
    const d = finiteClamped(lay.d, 1, 60);
    if (w === null || d === null || !Array.isArray(lay.pieces) || lay.pieces.length > 128) return null;
    const pieces = [];
    for (const p of lay.pieces) {
      if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
      const key = safeId(p.key, 48);
      const of = safeId(p.of, 48);
      const x = finiteClamped(p.x, -50, 50);
      const z = finiteClamped(p.z, -50, 50);
      const pw = finiteClamped(p.w, 0.05, 20);
      const pd = finiteClamped(p.d, 0.05, 20);
      const ph = finiteClamped(p.h, 0.05, 20);
      const turn = finiteClamped(p.turn ?? 0, -360, 360);
      if (!key || !of || x === null || z === null || pw === null || pd === null || ph === null || turn === null) return null;
      pieces.push({ key, of, x, z, w: pw, d: pd, h: ph, turn });
    }
    out.layout = { w, d, pieces };
  } else {
    const n = raw.nudge;
    if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
    const key = safeId(n.key, 48);
    const x = finiteClamped(n.x, -50, 50);
    const z = finiteClamped(n.z, -50, 50);
    if (!key || x === null || z === null) return null;
    const nudge = { key, x, z };
    if (n.turn !== undefined) {
      const turn = finiteClamped(n.turn, -360, 360);
      if (turn === null) return null;
      nudge.turn = turn;
    }
    out.nudge = nudge;
  }
  return out;
}

/** Validate and clamp a peer-sent loose-thing physics state update. */
export function sanitizeLooseThingSync(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const roomId = safeId(raw.roomId, 96);
  const id = safeId(raw.id, 64);
  const action = raw.action === 'settle' || raw.action === 'throw' || raw.action === 'pickup' || raw.action === 'break' ? raw.action : null;
  if (!roomId || !id || !action) return null;
  const lim = raw.outdoors === true ? 500 : 50;
  const x = finiteClamped(raw.x, -lim, lim);
  const y = finiteClamped(raw.y ?? 0, -20, 200);
  const z = finiteClamped(raw.z, -lim, lim);
  const vx = finiteClamped(raw.vx ?? 0, -25, 25);
  const vy = finiteClamped(raw.vy ?? 0, -25, 25);
  const vz = finiteClamped(raw.vz ?? 0, -25, 25);
  const yaw = finiteClamped(raw.yaw ?? 0, -6.29, 6.29);
  if (x === null || y === null || z === null || vx === null || vy === null || vz === null || yaw === null) return null;
  const out = { roomId, id, action, x, y, z, vx, vy, vz, yaw, outdoors: raw.outdoors === true };
  if (raw.label !== undefined) {
    const label = stripControl(raw.label, 48);
    if (label) out.label = label;
  }
  if (typeof raw.kind === 'string' && /^[a-z][a-z0-9_-]{0,31}$/i.test(raw.kind)) out.kind = raw.kind.slice(0, 32);
  return out;
}

/** Quantize transform fields (millimetres & milliradians) for compact high-rate room sync. */
export function quantizeTransform(input = {}) {
  const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  const posture = ['stand', 'sit', 'lie', 'kneel'].includes(input.posture) ? input.posture : 'stand';
  const locomotion = ['idle', 'walk', 'run'].includes(input.locomotion) ? input.locomotion : 'idle';
  const wearMode = ['clothed', 'basewear', 'uncensored'].includes(input.wearMode) ? input.wearMode : 'clothed';
  // What they are busy with, as a plain name each player's own game knows how to act out.
  const motion = typeof input.motion === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(input.motion) ? input.motion : '';
  // Rooms are small; the street runs for kilometres and counts from the middle of the map. Other worlds lie a long way out on it.
  const outdoors = input.outdoors === true;
  const limit = outdoors ? 400_000_000 : 50_000;
  const mm = (v, lim) => clampInt(Number(v) * 1000, -lim, lim);
  const { ride, aboard, drone } = outdoors ? input : {};
  const named = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(v);
  const onRide = ride && named(ride.mode);
  const sanitizeRideLook = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const look = {};
    if (named(raw.kind)) look.kind = raw.kind;
    if (named(raw.body)) look.body = raw.body;
    if (typeof raw.paint === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.paint)) look.paint = raw.paint;
    if (raw.wear === 0 || raw.wear === 1 || raw.wear === 2) look.wear = raw.wear;
    if (Array.isArray(raw.mods)) {
      const mods = raw.mods.filter((m) => named(m)).slice(0, 8);
      if (mods.length) look.mods = mods;
    }
    if (typeof raw.scale === 'number' && Number.isFinite(raw.scale)) {
      look.scale = Math.max(0.6, Math.min(2.0, Math.round(raw.scale * 100) / 100));
    }
    return Object.keys(look).length ? look : null;
  };
  const rideLook = onRide ? sanitizeRideLook(ride.look) : null;
  // Whose deck they are on, as that player is known here; nobody means their own.
  const onDeck = aboard && typeof aboard.of === 'string' && /^[\w:-]{0,64}$/.test(aboard.of);
  const held = sanitizeHeldSummary(input.held);
  return {
    roomId: String(input.roomId || 'living').slice(0, 96),
    outdoors,
    xMm: clampInt(input.x !== undefined ? Number(input.x) * 1000 : input.xMm, -limit, limit),
    zMm: clampInt(input.z !== undefined ? Number(input.z) * 1000 : input.zMm, -limit, limit),
    // Above the ground: jumping, flying or standing on a roof. Below it: in the water.
    upMm: clampInt(input.up !== undefined ? Number(input.up) * 1000 : input.upMm, outdoors ? -60_000 : 0, 200_000),
    yawMrad: clampInt(input.yawRad !== undefined ? Number(input.yawRad) * 1000 : input.yawMrad, -6284, 6284),
    posture,
    locomotion,
    wearMode,
    motion,
    ...(held ? { held } : {}),
    ride: onRide
      ? {
          mode: ride.mode,
          xMm: mm(ride.x, limit),
          zMm: mm(ride.z, limit),
          yawMrad: mm(ride.yaw, 6284),
          yMm: typeof ride.y === 'number' ? mm(ride.y, 400_000) : null,
          ...(rideLook ? { look: rideLook } : {}),
        }
      : null,
    aboard: onDeck ? { of: aboard.of, xMm: mm(aboard.x, 100_000), zMm: mm(aboard.z, 100_000), yawMrad: mm(aboard.yaw, 6284) } : null,
    // What they have sent out, and steer from where they stand.
    drone:
      drone && named(drone.kind)
        ? {
            kind: drone.kind,
            xMm: mm(drone.x, limit),
            yMm: mm(drone.y, 400_000),
            zMm: mm(drone.z, limit),
            yawMrad: mm(drone.yaw, 6284),
            loaded: drone.loaded === true,
          }
        : null,
  };
}

export function createRateLimiter({ maxTokens = 45, refillPerSec = 30 } = {}) {
  let tokens = maxTokens;
  let lastMs = Date.now();
  return {
    allow(now = Date.now(), cost = 1) {
      const dtSec = Math.max(0, (now - lastMs) / 1000);
      lastMs = now;
      tokens = Math.min(maxTokens, tokens + dtSec * refillPerSec);
      if (tokens < cost) return false;
      tokens -= cost;
      return true;
    },
  };
}
