import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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

const MEDIA_MIME = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
};

function mediaIdFor(relPath) {
  return createHash('sha256').update(relPath, 'utf8').digest('hex').slice(0, 16);
}

function scanMediaDir(mediaDir, includeAdult) {
  if (!mediaDir) return [];
  const rootDir = path.resolve(mediaDir);
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) return [];
  const entries = [];
  const buckets = [
    { relBase: '', adultOnly: false },
    { relBase: 'uploads', adultOnly: false },
    ...(includeAdult ? [{ relBase: 'adult', adultOnly: true }] : []),
  ];
  for (const bucket of buckets) {
    const dir = bucket.relBase ? path.join(rootDir, bucket.relBase) : rootDir;
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const dirent of readdirSync(dir, { withFileTypes: true })) {
      if (!dirent.isFile()) continue;
      const ext = path.extname(dirent.name).toLowerCase();
      if (!(ext in MEDIA_MIME)) continue;
      const rel = bucket.relBase ? `${bucket.relBase}/${dirent.name}` : dirent.name;
      const full = path.resolve(rootDir, rel);
      if (!full.startsWith(rootDir + path.sep)) continue;
      const st = statSync(full);
      const id = mediaIdFor(rel);
      entries.push({
        id,
        title: path.basename(dirent.name, ext).replace(/[-_]+/g, ' '),
        filename: dirent.name,
        mime: MEDIA_MIME[ext],
        sizeBytes: st.size,
        adultOnly: bucket.adultOnly,
        url: `/api/media/file/${id}${bucket.adultOnly ? '?adult=1' : ''}`,
        _fullPath: full,
      });
    }
  }
  return entries.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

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
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, X-Media-Name, X-Media-Adult');
    res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Range, Content-Length');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', 'http://world.invalid');

    if (req.method === 'GET' && pathname === '/api/media/list') {
      const wantAdult = reqUrl.searchParams.get('adult') === '1' && config.adultEnabled;
      const items = scanMediaDir(config.mediaDir, wantAdult).map(({ _fullPath, ...pub }) => pub);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          enabled: Boolean(config.mediaDir),
          allowUpload: Boolean(config.mediaDir && config.allowMediaUpload),
          items,
        }),
      );
      return;
    }

    const mediaFileMatch = /^\/api\/media\/file\/([a-f0-9]{16})$/.exec(pathname);
    if (req.method === 'GET' && mediaFileMatch) {
      if (!config.mediaDir) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Media library disabled' }));
        return;
      }
      const allowAdult = reqUrl.searchParams.get('adult') === '1' && config.adultEnabled;
      const hit = scanMediaDir(config.mediaDir, allowAdult).find((m) => m.id === mediaFileMatch[1]);
      if (!hit) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Media file not found' }));
        return;
      }
      const total = hit.sizeBytes;
      const range = req.headers.range;
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', hit.mime);
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
        if (!m) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
          return;
        }
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= total) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
          return;
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': end - start + 1,
        });
        createReadStream(hit._fullPath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { 'Content-Length': total });
        createReadStream(hit._fullPath).pipe(res);
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/media/upload') {
      if (!config.mediaDir || !config.allowMediaUpload) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Media uploads are disabled on this server.' }));
        return;
      }
      const rawName = String(req.headers['x-media-name'] || 'movie.webm');
      const base = path
        .basename(rawName)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 80);
      const ext = path.extname(base).toLowerCase();
      if (!(ext in MEDIA_MIME)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unsupported media extension. Use .webm, .mp4, .ogv, or .m4v.' }));
        return;
      }
      const isAdult = String(req.headers['x-media-adult'] || '') === '1';
      if (isAdult && !config.adultEnabled) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Adult media uploads are disabled on this server.' }));
        return;
      }
      const maxBytes = Math.max(1, Number(config.mediaMaxUploadMb) || 40) * 1024 * 1024;
      const chunks = [];
      let total = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        total += chunk.length;
        if (total > maxBytes) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Upload exceeds server limit.' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        const rootDir = path.resolve(config.mediaDir);
        const subDir = isAdult ? 'adult' : 'uploads';
        const targetDir = path.join(rootDir, subDir);
        mkdirSync(targetDir, { recursive: true });
        const safeFile = `${Date.now()}_${base}`;
        const full = path.resolve(targetDir, safeFile);
        if (!full.startsWith(rootDir + path.sep)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid upload path.' }));
          return;
        }
        writeFileSync(full, Buffer.concat(chunks));
        const rel = `${subDir}/${safeFile}`;
        const id = mediaIdFor(rel);
        res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            item: {
              id,
              title: path.basename(base, ext).replace(/[-_]+/g, ' '),
              filename: safeFile,
              mime: MEDIA_MIME[ext],
              sizeBytes: total,
              adultOnly: isAdult,
              url: `/api/media/file/${id}${isAdult ? '?adult=1' : ''}`,
            },
          }),
        );
      });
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
          mediaLibraryEnabled: Boolean(config.mediaDir),
          allowMediaUpload: Boolean(config.mediaDir && config.allowMediaUpload),
          screenRemotePolicy: config.screenRemotePolicy,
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
