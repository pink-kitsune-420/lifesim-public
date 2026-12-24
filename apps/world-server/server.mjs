import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  AGE_GATE,
  HOST_TRUST_WARNING,
  WORLD_PROTOCOL_VERSION,
  discoverInviteUrls,
  loadWorldConfig,
  resolveBindHost,
  verifyInviteCode,
} from './config.mjs';
import { computeWebSocketAccept, createRateLimiter, encodeWsClose, encodeWsFrame, encodeWsText, parseWsFrames } from './protocol.mjs';
import { createWorldRoomManager } from './world-room.mjs';

const BLOCKED_PRIVATE_PREFIXES = ['/saves', '/settings', '/journal', '/dialogue', '/api/kv', '/api/ai', '/ai/v1'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

/** Safe inside a double-quoted attribute. */
const attribute = (s) => String(s).replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** One thing going wrong must not take the world down for everyone. */
const guarded = (fn) => {
  try {
    fn();
  } catch (err) {
    console.error('[world]', err);
  }
};

export function createWorldServer(userConfig = {}) {
  const config = { ...loadWorldConfig([]), ...userConfig };
  const hostSecretToken = randomUUID();

  const sendSocket = (socket, obj) => {
    if (!socket || socket.destroyed || !socket.writable) return;
    // Already packed, when the same thing goes to many.
    socket.write(Buffer.isBuffer(obj) ? obj : encodeWsText(obj));
  };

  // Without a life of its own the server only passes on what everyone does in their own game.
  const life = config.life ?? null;
  const rooms = createWorldRoomManager(config, sendSocket, life);
  const sockets = new Set();

  const server = createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || '/', 'http://world.invalid').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }

    // Strict host isolation: never serve or expose personal saves, FileKv, journal, or LLM keys.
    if (BLOCKED_PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && pathname === '/api/world/info') {
      const clock = rooms.getClockState();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          protocolVersion: WORLD_PROTOCOL_VERSION,
          worldName: config.worldName,
          editionPolicy: config.editionPolicy,
          adultEnabled: config.adultEnabled,
          requiresInviteCode: Boolean(config.inviteCode),
          maxPlayers: config.maxPlayers,
          playerCount: rooms.peerCount(),
          aiCompanionCount: config.aiCompanionCount,
          enabledRooms: config.enabledRooms,
          enabledMinigames: config.enabledMinigames,
          serverNotice: config.serverNotice,
          ageGate: AGE_GATE,
          hostTrustWarning: HOST_TRUST_WARNING,
          worldTime: clock.worldTime,
          worldDay: clock.worldDay,
          worldMinutes: clock.worldMinutes,
          dayLengthMinutes: clock.dayLengthMinutes,
          skipVotePolicy: clock.skipVotePolicy,
          afkTimeoutSec: config.afkTimeoutSec,
          ...(life ? { life: life.info() } : {}),
        }),
      );
      return;
    }

    // Optional static web bundle hosting on the same port
    if (req.method === 'GET' && config.serveWebDir) {
      const rootDir = path.resolve(config.serveWebDir);
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const full = path.resolve(rootDir, rel);
      if (full.startsWith(rootDir + path.sep) || full === rootDir) {
        if (existsSync(full) && statSync(full).isFile()) {
          const ext = path.extname(full);
          res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
          // The page says which world it came from, so it can lead there.
          res.end(
            life && rel === 'index.html'
              ? readFileSync(full, 'utf8').replace('</head>', `<meta name="lifesim-world" content="${attribute(config.worldName)}" /></head>`)
              : readFileSync(full),
          );
          return;
        }
      }
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.on('upgrade', (req, socket) => {
    if (!/^\/ws(\?|$)/.test(req.url || '') || (req.headers.upgrade || '').toLowerCase() !== 'websocket') {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const accept = computeWebSocketAccept(key);
    socket.write(
      ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'),
    );

    const ip = req.socket.remoteAddress || 'unknown';
    const limiter = createRateLimiter({ maxTokens: 60, refillPerSec: 35 });
    let peerId = null;
    let buf = Buffer.alloc(0);
    sockets.add(socket);

    const closeWith = (code, reason) => {
      try {
        socket.write(encodeWsClose(code, reason));
      } catch {
        // Ignore write-after-destroy
      }
      socket.end();
    };

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const parsed = parseWsFrames(buf);
      if (parsed.error) {
        closeWith(1009, parsed.error);
        return;
      }
      buf = parsed.rest;
      for (const frame of parsed.frames) {
        if (frame.opcode === 0x8) {
          socket.end();
          return;
        }
        if (frame.opcode === 0x9) {
          socket.write(encodeWsFrame(0xa, frame.payload));
          continue;
        }
        if (frame.opcode !== 0x1) continue;
        if (!limiter.allow()) {
          closeWith(4008, 'Rate limit exceeded');
          return;
        }
        let msg;
        try {
          msg = JSON.parse(frame.payload.toString('utf8'));
        } catch {
          continue;
        }

        if (!peerId) {
          if (msg?.type !== 'hello') {
            closeWith(4002, 'Expected hello');
            return;
          }
          // Mandatory server-side enforcement of 18+ and Host-Trust confirmations
          if (msg.confirmedAdult18 !== true || msg.confirmedHostTrust !== true) {
            sendSocket(socket, {
              type: 'error',
              code: 'CONSENT_REQUIRED',
              message: 'Explicit 18+ confirmation and Host-Trust warning acknowledgement are required before joining.',
            });
            closeWith(4003, '18+ and host-trust confirmation required');
            return;
          }
          if (!verifyInviteCode(config.inviteCode, msg.inviteCode)) {
            sendSocket(socket, { type: 'error', code: 'BAD_INVITE', message: 'Invalid invite code.' });
            closeWith(4001, 'Invalid invite code');
            return;
          }
          if (rooms.isBanned(ip, null)) {
            closeWith(4008, 'Banned from this server');
            return;
          }
          if (rooms.peerCount() >= config.maxPlayers) {
            closeWith(4009, 'World server is full');
            return;
          }
          peerId = `peer_${randomUUID().slice(0, 8)}`;
          const isHost = msg.hostToken === hostSecretToken || (ip === '127.0.0.1' && msg.claimHost === true && rooms.peerCount() === 0);
          rooms.addPeer({
            id: peerId,
            ip,
            socket,
            card: msg.card,
            adultOptIn: msg.adultOptIn === true,
            isHost,
            lifeToken: msg.lifeToken,
          });
          continue;
        }

        guarded(() => rooms.handleMessage(peerId, msg));
      }
    });

    const cleanup = () => {
      sockets.delete(socket);
      if (peerId) {
        rooms.removePeer(peerId);
        peerId = null;
      }
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  const timer = setInterval(() => guarded(() => rooms.tickWorld()), 2000);
  timer.unref();
  const clockTimer = setInterval(() => guarded(() => rooms.tickClock(0.25)), 250);
  clockTimer.unref();
  const lifeTimer = life && setInterval(() => guarded(() => life.keep()), 60_000);
  lifeTimer?.unref();

  return {
    config,
    hostSecretToken,
    server,
    listen(port = config.port, host = resolveBindHost(config.bindMode)) {
      return new Promise((resolve) => {
        server.listen(port, host, () => {
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : port);
        });
      });
    },
    close() {
      clearInterval(timer);
      clearInterval(clockTimer);
      if (lifeTimer) clearInterval(lifeTimer);
      rooms.close();
      life?.keep();
      for (const s of sockets) s.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

/** Start it from the command line, and stop it properly. */
export async function runWorldServer(cfg) {
  const app = createWorldServer(cfg);
  const actualPort = await app.listen(cfg.port, resolveBindHost(cfg.bindMode));
  const urls = discoverInviteUrls(actualPort, cfg.bindMode);
  console.log(`[LifeSim World Server] "${cfg.worldName}" (${cfg.editionPolicy})`);
  for (const u of urls) {
    console.log(`  - ${u.label}: ${u.url}`);
  }
  if (typeof process.send === 'function') {
    process.send({ port: actualPort, hostToken: app.hostSecretToken });
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.close().then(() => process.exit(0)));
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runWorldServer(loadWorldConfig());
