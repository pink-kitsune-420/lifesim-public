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
