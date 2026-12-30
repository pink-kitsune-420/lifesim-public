import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const token = () => randomBytes(24).toString('base64url');
const assets = new Map(
  [
    ['/', 'guest.html'],
    ['/guest.js', 'guest.js'],
    ['/room.css', 'room.css'],
  ].map(([url, file]) => [url, readFileSync(new URL(file, import.meta.url))]),
);
const life = 6 * 60 * 60 * 1000;
const fail = (status, msg) => {
  throw Object.assign(new Error(msg), { status });
};
async function json(req) {
  let size = 0;
  const chunks = [];
  for await (const b of req) {
    size += b.length;
    if (size > 32768) fail(413, 'Message too large');
    chunks.push(b);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    fail(400, 'Invalid JSON');
  }
}
const isMove = (m) =>
  m &&
  Number.isInteger(m.from) &&
  m.from >= 0 &&
  m.from < 64 &&
  Number.isInteger(m.to) &&
  m.to >= 0 &&
  m.to < 64 &&
  (!m.promotion || ['q', 'r', 'b', 'n'].includes(m.promotion));
const same = (a, b) => a.from === b.from && a.to === b.to && a.promotion === b.promotion;
function sanitizeRules(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clocks = [0, 30, 60, 120];
  return {
    disablePvpAutoplay: typeof raw.disablePvpAutoplay === 'boolean' ? raw.disablePvpAutoplay : true,
    disablePvpHints: typeof raw.disablePvpHints === 'boolean' ? raw.disablePvpHints : true,
    turnClockSec: clocks.includes(raw.turnClockSec) ? raw.turnClockSec : 0,
    timeoutPolicy: raw.timeoutPolicy === 'forfeit' ? 'forfeit' : 'auto-play',
  };
}
function view(v) {
  if (
    !v ||
    !['american-checkers', 'standard-chess'].includes(v.definition) ||
    v.version !== 1 ||
    !Number.isSafeInteger(v.revision) ||
    v.revision < 0 ||
    !['host', 'guest'].includes(v.turn) ||
    typeof v.board !== 'string' ||
    !/^([.rRbB]{64}|[.prnbqkPRNBQK]{64})$/.test(v.board) ||
    !Array.isArray(v.moves) ||
    v.moves.length > 256 ||
    !v.moves.every(isMove) ||
    ![null, 'Host wins', 'Guest wins', 'Draw', 'Resigned'].includes(v.result)
  )
    fail(400, 'Invalid board view');
  return {
    definition: v.definition,
    version: v.version,
    revision: v.revision,
    turn: v.turn,
    board: v.board,
    moves: v.moves.map(({ from, to, promotion }) => ({ from, to, ...(promotion ? { promotion } : {}) })),
    result: v.result,
  };
}
export function createRelay({ origin, now = Date.now } = {}) {
  const rooms = new Map();
  const allowedOrigins = new Set(
    (origin ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (allowedOrigins.has(req.headers.origin)) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === 'GET' && assets.has(path)) {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        );
        res.writeHead(200, {
          'Content-Type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.js') ? 'application/javascript' : 'text/css',
        });
        res.end(assets.get(path));
        return;
      }
      const time = now();
      for (const [id, r] of rooms) if (time - r.hostSeen > life) rooms.delete(id);
      const invitation = /^\/join\/([\w-]{32})$/.exec(path);
      if (invitation && (req.method === 'GET' || req.method === 'HEAD')) {
        for (const [id, room] of rooms) {
          if (room.linkKey !== invitation[1]) continue;
          if (room.closed) fail(410, 'The host closed this room.');
          const fragment = room.invite ? 'seat=' + [id, room.invite, room.v.definition, room.v.version].join('.') : 'room=' + id;
          res.writeHead(302, { Location: '/#' + fragment });
          res.end();
          return;
        }
        fail(410, 'This invitation expired. Ask the host for a fresh guest link.');
      }
      if (path === '/rooms' && req.method === 'POST') {
        if (rooms.size >= 256) fail(503, 'No rooms available');
        const body = await json(req),
          v = view(body),
          rules = sanitizeRules(body.rules),
          id = token(),
          host = token(),
          invite = token(),
          watch = token(),
          linkKey = token();
        rooms.set(id, {
          host,
          invite,
          watch,
          linkKey,
          guest: null,
          guestSeen: 0,
          hostSeen: time,
          closed: false,
          v,
          rules,
          receipts: new Map(),
          pending: null,
        });
        send(201, { id, host, invite, watch, guestPath: '/join/' + linkKey, ...(rules ? { rules } : {}) });
        return;
      }
      const match = /^\/rooms\/([\w-]+)\/(join|view|move|host|publish|close|leave)$/.exec(path);
      if (!match) fail(404, 'Unknown route');
      const [, id, route] = match,
        r = rooms.get(id);
      if (!r) fail(410, 'Invitation expired');
      const key = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const method = ['view', 'host'].includes(route) ? 'GET' : 'POST';
      if (req.method !== method) fail(405, 'Wrong method');
      if (route === 'join') {
        if (r.closed || !r.invite || key !== r.invite) fail(410, 'Invitation already used or closed');
        const b = await json(req);
        if (b.definition !== r.v.definition || b.version !== r.v.version) fail(409, 'Rules version mismatch');
        r.invite = null;
        r.guest = token();
        r.guestSeen = time;
        send(200, { seat: r.guest });
        return;
      }
      if (route === 'host' || route === 'publish' || route === 'close') {
        if (key !== r.host) fail(403, 'Host seat required');
        r.hostSeen = time;
        if (route === 'close') {
          r.closed = true;
          r.pending = null;
          r.invite = null;
          send(200, { closed: true });
          return;
        }
        if (r.closed) fail(410, 'Room closed');
        if (route === 'publish') {
          const b = await json(req),
            v = view(b.view);
          if (v.definition !== r.v.definition || v.version !== r.v.version || v.revision < r.v.revision) fail(409, 'Stale host position');
          r.v = v;
          if (r.pending && b.receipt?.id === r.pending.id) {
            r.receipts.set(r.pending.id, { ...r.pending, status: b.receipt.ok ? 'accepted' : 'rejected', revision: v.revision });
            r.pending = null;
            if (r.receipts.size > 512) r.receipts.delete(r.receipts.keys().next().value);
          }
        }
        send(200, { pending: r.pending, guest: r.guest ? (time - r.guestSeen < 8500 ? 'connected' : 'disconnected') : 'waiting' });
        return;
      }
      const guest = !!r.guest && key === r.guest;
      if (!guest && !(route === 'view' && key === r.watch)) fail(403, 'This seat has no access');
      if (guest) r.guestSeen = time;
      if (route === 'view') {
        send(200, {
          ...r.v,
          ...(r.rules ? { rules: r.rules } : {}),
          closed: r.closed,
          hostOnline: !r.closed && time - r.hostSeen < 8500,
          guest: guest ? 'playing' : 'watching',
          pending: guest ? (r.pending?.id ?? null) : null,
        });
        return;
      }
      if (r.closed) fail(410, 'Host closed the room');
      if (route === 'leave') {
        r.guestSeen = 0;
        send(200, { left: true });
        return;
      }
      const b = await json(req);
      if (!isMove(b.move) || typeof b.id !== 'string' || !/^[-\w]{1,80}$/.test(b.id)) fail(400, 'Invalid move');
      if (b.version !== r.v.version || b.definition !== r.v.definition) fail(409, 'Rules version mismatch');
      const old = r.receipts.get(b.id) ?? (r.pending?.id === b.id ? r.pending : null);
      if (old) {
        if (old.expected !== b.expected || !same(old.move, b.move)) fail(409, 'Request id already used');
        send(200, old);
        return;
      }
      if (
        time - r.hostSeen >= 8500 ||
        r.pending ||
        r.v.turn !== 'guest' ||
        r.v.result ||
        r.v.revision !== b.expected ||
        !r.v.moves.some((m) => same(m, b.move))
      )
        fail(409, 'Wait for the host or refresh the board');
      r.pending = {
        id: b.id,
        definition: b.definition,
        version: b.version,
        expected: b.expected,
        move: { from: b.move.from, to: b.move.to, ...(b.move.promotion ? { promotion: b.move.promotion } : {}) },
        status: 'pending',
      };
      send(202, r.pending);
    } catch (e) {
      if (!res.headersSent) send(e.status ?? 500, { error: e.status ? e.message : 'Room request failed' });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.ROOM_PORT ?? 5205);
  const server = createRelay({ origin: process.env.ROOM_HOST_ORIGIN });
  server.listen(port, process.env.ROOM_BIND ?? '127.0.0.1', () => {
    process.send?.({ port: server.address().port });
    console.log('LifeSim match relay listening on ' + server.address().port);
  });
}
