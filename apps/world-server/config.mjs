import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';

export const WORLD_PROTOCOL_VERSION = 1;
export const AGE_GATE = 18;
export const HOST_TRUST_WARNING =
  'Be careful who you connect to: only connect to hosts/servers you trust. Connecting shares your IP address with the host and displays unmoderated player content/chat.';

export const DEFAULT_WORLD_CONFIG = Object.freeze({
  worldName: 'LifeSim Shared Neighborhood',
  inviteCode: '',
  maxPlayers: 16,
  bindMode: 'local', // 'local' | 'lan' | 'dedicated'
  port: 4182,
  editionPolicy: 'adult-opt-in-clothed-fallback', // 'base-only' | 'adult-opt-in-clothed-fallback'
  adultEnabled: true,
  enabledRooms: ['living', 'kitchen', 'bedroom', 'bathroom'],
  enabledMinigames: ['chess', 'checkers', 'poker', 'solitaire', 'cooking', 'dishwash', 'workout', 'minigames'],
  aiCompanionCount: 2,
  timeSpeed: 1,
  dayLengthMinutes: 120,
  skipVotePolicy: 'all', // 'all' | 'majority'
  afkTimeoutSec: 120,
  fastForwardRateMinPerSec: 60,
  serverNotice: 'Respect room boundaries, mutual consent, and host guidelines.',
  savePath: '',
  serveWebDir: '',
  /** Optional directory for HTTP Range byte-streamed videos (never enabled unless explicitly configured). */
  mediaDir: '',
  allowMediaUpload: false,
  mediaMaxUploadMb: 40,
  screenRemotePolicy: 'open', // 'open' | 'host-only'
  /** Which world to host a life in (play.ts): a setting, or one of its scenarios. */
  world: '',
});

export function hashInviteCode(code) {
  return createHash('sha256')
    .update(String(code ?? ''), 'utf8')
    .digest();
}

export function verifyInviteCode(expectedCode, providedCode) {
  const cleanExpected = String(expectedCode ?? '');
  if (!cleanExpected) return true;
  const a = hashInviteCode(cleanExpected);
  const b = hashInviteCode(String(providedCode ?? ''));
  return timingSafeEqual(a, b);
}

export function resolveBindHost(bindMode) {
  return bindMode === 'lan' || bindMode === 'dedicated' ? '0.0.0.0' : '127.0.0.1';
}

function isTailscaleIpv4(ip) {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

/**
 * Inspect local interfaces at runtime to produce copyable Local, LAN, and Tailscale URLs
 * without ever hardcoding workstation or personal network addresses.
 */
export function discoverInviteUrls(port, bindMode) {
  const out = [{ kind: 'local', label: 'Localhost', url: `http://127.0.0.1:${port}` }];
  if (bindMode === 'local') return out;
  const ifaces = networkInterfaces();
  for (const [name, list] of Object.entries(ifaces)) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!entry || entry.internal || entry.family !== 'IPv4') continue;
      if (isTailscaleIpv4(entry.address)) {
        out.push({ kind: 'tailscale', label: `Tailscale (${name})`, url: `http://${entry.address}:${port}` });
      } else {
        out.push({ kind: 'lan', label: `LAN (${name})`, url: `http://${entry.address}:${port}` });
      }
    }
  }
  return out;
}

export function loadWorldConfig(argv = process.argv.slice(2), env = process.env) {
  const cfg = { ...DEFAULT_WORLD_CONFIG };
  let configPath = env.WORLD_CONFIG || '';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--config' && argv[i + 1]) configPath = argv[++i];
  }
  if (configPath) {
    const raw = JSON.parse(readFileSync(path.resolve(configPath), 'utf8'));
    Object.assign(cfg, raw);
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) cfg.port = Number(argv[++i]);
    else if (arg === '--bind' && argv[i + 1]) cfg.bindMode = String(argv[++i]);
    else if (arg === '--name' && argv[i + 1]) cfg.worldName = String(argv[++i]);
    else if (arg === '--invite' && argv[i + 1]) cfg.inviteCode = String(argv[++i]);
    else if (arg === '--serve-web' && argv[i + 1]) cfg.serveWebDir = String(argv[++i]);
    else if (arg === '--save' && argv[i + 1]) cfg.savePath = String(argv[++i]);
    else if (arg === '--world' && argv[i + 1]) cfg.world = String(argv[++i]);
    else if (arg === '--day-length' && argv[i + 1]) cfg.dayLengthMinutes = Number(argv[++i]);
    else if (arg === '--media-dir' && argv[i + 1]) cfg.mediaDir = String(argv[++i]);
    else if (arg === '--allow-media-upload') cfg.allowMediaUpload = true;
    else if (arg === '--media-max-upload-mb' && argv[i + 1]) cfg.mediaMaxUploadMb = Number(argv[++i]);
    else if (arg === '--screen-remote' && argv[i + 1]) cfg.screenRemotePolicy = String(argv[++i]);
  }

  if (env.WORLD_PORT !== undefined) cfg.port = Number(env.WORLD_PORT);
  if (env.WORLD_BIND) cfg.bindMode = env.WORLD_BIND;
  if (env.WORLD_NAME) cfg.worldName = env.WORLD_NAME;
  if (env.WORLD_INVITE_CODE !== undefined) cfg.inviteCode = env.WORLD_INVITE_CODE;
  if (env.WORLD_ADULT !== undefined) cfg.adultEnabled = env.WORLD_ADULT === '1' || env.WORLD_ADULT === 'true';
  if (env.WORLD_SERVE_WEB) cfg.serveWebDir = env.WORLD_SERVE_WEB;
  if (env.WORLD_SAVE_PATH) cfg.savePath = env.WORLD_SAVE_PATH;
  if (env.WORLD_WORLD) cfg.world = env.WORLD_WORLD;
  if (env.WORLD_MEDIA_DIR) cfg.mediaDir = env.WORLD_MEDIA_DIR;
  if (env.WORLD_ALLOW_MEDIA_UPLOAD !== undefined)
    cfg.allowMediaUpload = env.WORLD_ALLOW_MEDIA_UPLOAD === '1' || env.WORLD_ALLOW_MEDIA_UPLOAD === 'true';
  if (env.WORLD_MEDIA_MAX_UPLOAD_MB !== undefined) cfg.mediaMaxUploadMb = Number(env.WORLD_MEDIA_MAX_UPLOAD_MB);
  if (env.WORLD_SCREEN_REMOTE) cfg.screenRemotePolicy = env.WORLD_SCREEN_REMOTE;
  if (env.WORLD_DAY_LENGTH_MINUTES !== undefined) cfg.dayLengthMinutes = Number(env.WORLD_DAY_LENGTH_MINUTES);
  if (env.WORLD_SKIP_VOTE_POLICY) cfg.skipVotePolicy = env.WORLD_SKIP_VOTE_POLICY;
  if (env.WORLD_AFK_TIMEOUT_SEC !== undefined) cfg.afkTimeoutSec = Number(env.WORLD_AFK_TIMEOUT_SEC);
  if (env.WORLD_FAST_FORWARD_RATE !== undefined) cfg.fastForwardRateMinPerSec = Number(env.WORLD_FAST_FORWARD_RATE);

  cfg.port = Number.isFinite(cfg.port) && cfg.port >= 0 && cfg.port <= 65535 ? Math.round(cfg.port) : DEFAULT_WORLD_CONFIG.port;
  cfg.maxPlayers = Math.max(1, Math.min(64, Math.round(Number(cfg.maxPlayers) || 16)));
  cfg.aiCompanionCount = Math.max(0, Math.min(8, Math.round(Number(cfg.aiCompanionCount) || 0)));
  cfg.timeSpeed = Math.max(0, Math.min(60, Number(cfg.timeSpeed) || 1));
  cfg.dayLengthMinutes = Math.max(1, Math.min(1440, Math.round(Number(cfg.dayLengthMinutes) || 120)));
  cfg.skipVotePolicy = cfg.skipVotePolicy === 'majority' ? 'majority' : 'all';
  cfg.afkTimeoutSec = Math.max(15, Math.min(3600, Math.round(Number(cfg.afkTimeoutSec) || 120)));
  cfg.fastForwardRateMinPerSec = Math.max(5, Math.min(240, Number(cfg.fastForwardRateMinPerSec) || 60));
  cfg.mediaMaxUploadMb = Math.max(1, Math.min(256, Math.round(Number(cfg.mediaMaxUploadMb) || 40)));
  cfg.screenRemotePolicy = cfg.screenRemotePolicy === 'host-only' ? 'host-only' : 'open';
  if (!['local', 'lan', 'dedicated'].includes(cfg.bindMode)) cfg.bindMode = 'local';
  if (!['base-only', 'adult-opt-in-clothed-fallback'].includes(cfg.editionPolicy)) {
    cfg.editionPolicy = cfg.adultEnabled ? 'adult-opt-in-clothed-fallback' : 'base-only';
  }
  if (cfg.editionPolicy === 'base-only') cfg.adultEnabled = false;
  return cfg;
}
