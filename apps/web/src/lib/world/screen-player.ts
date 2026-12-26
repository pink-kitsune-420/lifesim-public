// Shared live screen playback engine for in-world 3D TVs/projectors, theater modal,
// replayable MovieReels, optional WebM export, and multiplayer watch-party sync.
// Zero adult-specific strings live here; optional add-ons register channels & reels via neutral hooks.
import * as THREE from 'three';
import { externalScreenChannelsOf, type ExternalScreenChannel, type MovieReel } from '@lifesim/bundled';
import { worldMultiplayer, type SyncedScreenState } from './multiplayer-client';

export interface ScreenChannelDef {
  id: string;
  label: string;
  category: string;
  accentHex: string;
  tagline: string;
  adultOnly?: boolean;
  frames: readonly { heading: string; caption: string; moodHex: string }[];
}

export const BUILTIN_SCREEN_CHANNELS: readonly ScreenChannelDef[] = Object.freeze([
  {
    id: 'linden-news',
    label: 'Town Bulletin & Weather',
    category: 'News',
    accentHex: '#38bdf8',
    tagline: 'Daily headlines, council notes, and regional forecast.',
    frames: [
      { heading: 'Morning Bulletin', caption: 'Market stalls opening early along the central square.', moodHex: '#0f172a' },
      { heading: 'Regional Weather', caption: 'Clear skies moving across town through late afternoon.', moodHex: '#172554' },
      { heading: 'Civic Calendar', caption: 'Thursday Council Debate convenes at dusk.', moodHex: '#1e293b' },
    ],
  },
  {
    id: 'cozy-cooking',
    label: 'Hearth & Kitchen Live',
    category: 'Lifestyle',
    accentHex: '#fb923c',
    tagline: 'Slow-simmered recipes, pantry tips, and baking.',
    frames: [
      { heading: 'Fresh Prep', caption: 'Dice root vegetables finely and warm olive oil over medium heat.', moodHex: '#431407' },
      { heading: 'Golden Sear', caption: 'Let herbs bloom before pouring stock and covering the pot.', moodHex: '#7c2d12' },
    ],
  },
  {
    id: 'arcade-live',
    label: 'Arcade & Indie Hour',
    category: 'Entertainment',
    accentHex: '#c084fc',
    tagline: 'Highlights, strategy breakdowns, and live tournaments.',
    frames: [
      { heading: 'Top Plays', caption: 'Precision timing secures a dramatic endgame comeback.', moodHex: '#2e1065' },
      { heading: 'Creator Spotlight', caption: 'Independent builders share new mechanics and community builds.', moodHex: '#3b0764' },
    ],
  },
  {
    id: 'cinema-classics',
    label: 'Silver Screen Classics',
    category: 'Cinema',
    accentHex: '#fbbf24',
    tagline: 'Restored features, director cuts, and festival reels.',
    frames: [
      { heading: 'Matinee Feature', caption: 'Soft amber lamps glow across the harbor at twilight.', moodHex: '#1c1917' },
      { heading: 'Director Notes', caption: 'Long dolly shots let every character breathe in the frame.', moodHex: '#292524' },
    ],
  },
  {
    id: 'starlight-ambient',
    label: 'Starlight Ambient Loop',
    category: 'Ambient',
    accentHex: '#22d3ee',
    tagline: 'Slow drifting horizon glow for quiet evenings.',
    frames: [
      { heading: 'Night Drift', caption: 'Soft rhythmic light across calm glass waters.', moodHex: '#082f49' },
      { heading: 'Quiet Horizon', caption: 'Distant beacon lamps pulse gently through mist.', moodHex: '#083344' },
    ],
  },
]);

export type ActiveScreenSource = 'channel' | 'reel' | 'video' | 'local';

export interface ScreenPlayerSnapshot {
  sourceKind: ActiveScreenSource;
  mediaId: string;
  title: string;
  url: string;
  playing: boolean;
  muted: boolean;
  volume: number;
  positionSec: number;
  adultOnly: boolean;
  reel: MovieReel | null;
  activeBeatIndex: number;
  updatedBy: string;
  synced: boolean;
}

class LiveScreenPlayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private canvasTex: THREE.CanvasTexture | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private videoTex: THREE.VideoTexture | null = null;
  private objectUrl: string | null = null;
  private sourceKind: ActiveScreenSource = 'channel';
  private mediaId = 'linden-news';
  private title = 'Town Bulletin & Weather';
  private url = '';
  private reel: MovieReel | null = null;
  private playing = true;
  private muted = true;
  private volume = 0.6;
  private positionSec = 0;
  private adultOnly = false;
  private updatedBy = '';
  private listeners = new Set<() => void>();
  private lastDrawAt = 0;
  private mpRoomId = 'living';
  private mpOff: (() => void) | null = null;
  private lastAppliedSyncMs = 0;

  ensureDom(): void {
    if (typeof document === 'undefined' || this.canvas) return;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    this.canvas = c;
    this.ctx = c.getContext('2d');
    this.paintCanvas(0);
    if (!this.mpOff) {
      this.mpOff = worldMultiplayer.onChange(() => this.pullRemoteSync());
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isolate subscriber error
      }
    }
  }

  channels(actorAge?: number): ScreenChannelDef[] {
    const ext = externalScreenChannelsOf(actorAge).map((c: ExternalScreenChannel) => ({
      id: c.id,
      label: c.label,
      category: c.category,
      accentHex: c.accentHex || '#f472b6',
      tagline: c.tagline,
      adultOnly: c.adultOnly,
      frames: c.frames?.length ? c.frames : [{ heading: c.label, caption: c.tagline, moodHex: '#1f1633' }],
    }));
    return [...BUILTIN_SCREEN_CHANNELS, ...ext];
  }

  snapshot(): ScreenPlayerSnapshot {
    const beatCount = Math.max(1, this.reel?.beats.length ?? 1);
    const activeBeatIndex = Math.floor(this.positionSec / 4) % beatCount;
    return {
      sourceKind: this.sourceKind,
      mediaId: this.mediaId,
      title: this.title,
      url: this.url,
      playing: this.playing,
      muted: this.muted,
      volume: this.volume,
      positionSec: Math.round(this.positionSec * 10) / 10,
      adultOnly: this.adultOnly,
      reel: this.reel,
      activeBeatIndex,
      updatedBy: this.updatedBy,
      synced: worldMultiplayer.connected,
    };
  }

  setRoom(roomId: string): void {
    this.mpRoomId = roomId || 'living';
    this.pullRemoteSync();
  }

  private pullRemoteSync(): void {
    if (!worldMultiplayer.connected) return;
    const remote: SyncedScreenState | undefined = worldMultiplayer.getScreenForRoom(this.mpRoomId);
    if (!remote || remote.updatedAtMs <= this.lastAppliedSyncMs) return;
    this.lastAppliedSyncMs = remote.updatedAtMs;
    this.sourceKind = remote.sourceKind;
    this.mediaId = remote.mediaId;
    this.title = remote.title;
    this.url = remote.url;
    this.reel = (remote.reel as MovieReel | null) ?? null;
    this.playing = remote.playing;
    this.positionSec = remote.positionSec;
    this.adultOnly = remote.adultOnly;
    this.updatedBy = remote.updatedBy;
    if (this.sourceKind === 'video' && this.url) this.mountVideoUrl(this.url, false);
    this.paintCanvas(this.positionSec);
    this.notify();
  }

  private pushSync(): void {
    if (!worldMultiplayer.connected || this.sourceKind === 'local') return;
    worldMultiplayer.sendMediaSync({
      roomId: this.mpRoomId,
      screenId: 'main-tv',
      sourceKind: this.sourceKind,
      mediaId: this.mediaId,
      title: this.title,
      url: this.url,
      reel: this.sourceKind === 'reel' ? this.reel : null,
      playing: this.playing,
      positionSec: this.positionSec,
      adultOnly: this.adultOnly,
    });
  }

  selectChannel(channelId: string, actorAge?: number, broadcast = true): void {
    this.ensureDom();
    const ch = this.channels(actorAge).find((c) => c.id === channelId) ?? BUILTIN_SCREEN_CHANNELS[0]!;
    this.releaseVideo();
    this.sourceKind = 'channel';
    this.mediaId = ch.id;
    this.title = ch.label;
    this.url = '';
    this.reel = null;
    this.adultOnly = Boolean(ch.adultOnly);
    this.positionSec = 0;
    this.playing = true;
    this.paintCanvas(0);
    if (broadcast) this.pushSync();
    this.notify();
  }

  playReel(reel: MovieReel, broadcast = true): void {
    this.ensureDom();
    if (reel.webmUrl) {
      this.playVideoUrl(reel.webmUrl, reel.title, reel.id, reel.adultOnly, broadcast);
      return;
    }
    this.releaseVideo();
    this.sourceKind = 'reel';
    this.mediaId = reel.id;
    this.title = reel.title;
    this.url = '';
    this.reel = reel;
    this.adultOnly = reel.adultOnly;
    this.positionSec = 0;
    this.playing = true;
    this.paintCanvas(0);
    if (broadcast) this.pushSync();
    this.notify();
  }

  playVideoUrl(url: string, title: string, mediaId: string, adultOnly = false, broadcast = true): void {
    this.ensureDom();
    this.sourceKind = 'video';
    this.mediaId = mediaId;
    this.title = title;
    this.url = url;
    this.reel = null;
    this.adultOnly = adultOnly;
    this.positionSec = 0;
    this.playing = true;
    this.mountVideoUrl(url, false);
    if (broadcast) this.pushSync();
    this.notify();
  }

  playLocalFile(file: File): void {
    this.ensureDom();
    this.releaseVideo();
    const blobUrl = URL.createObjectURL(file);
    this.objectUrl = blobUrl;
    this.sourceKind = 'local';
    this.mediaId = `local:${file.name}`;
    this.title = file.name.replace(/\.[^.]+$/, '');
    this.url = blobUrl;
    this.reel = null;
    this.adultOnly = false;
    this.positionSec = 0;
    this.playing = true;
    this.mountVideoUrl(blobUrl, true);
    this.notify();
  }

  setPlaying(playing: boolean, broadcast = true): void {
    this.playing = playing;
    if (this.videoEl) {
      if (playing) void this.videoEl.play().catch(() => {});
      else this.videoEl.pause();
    }
    if (broadcast) this.pushSync();
    this.notify();
  }

  restart(broadcast = true): void {
    this.positionSec = 0;
    if (this.videoEl) this.videoEl.currentTime = 0;
    this.paintCanvas(0);
    if (broadcast) this.pushSync();
    this.notify();
  }

  setAudio(opts: { muted?: boolean; volume?: number }): void {
    if (opts.muted !== undefined) this.muted = opts.muted;
    if (opts.volume !== undefined) this.volume = Math.max(0, Math.min(1, opts.volume));
    if (this.videoEl) {
      this.videoEl.muted = this.muted;
      this.videoEl.volume = this.volume;
    }
    this.notify();
  }

  getCanvas(): HTMLCanvasElement | null {
    this.ensureDom();
    return this.canvas;
  }

  getVideoElement(): HTMLVideoElement | null {
    return this.videoEl;
  }

  private mountVideoUrl(url: string, isBlob: boolean): void {
    if (typeof document === 'undefined') return;
    if (!this.videoEl) {
      const v = document.createElement('video');
      v.playsInline = true;
      v.loop = true;
      v.muted = this.muted;
      v.volume = this.volume;
      if (!isBlob) v.crossOrigin = 'anonymous';
      this.videoEl = v;
      this.videoTex = new THREE.VideoTexture(v);
      this.videoTex.colorSpace = THREE.SRGBColorSpace;
    }
    this.videoEl.src = url;
    if (this.playing) void this.videoEl.play().catch(() => {});
  }

  private releaseVideo(): void {
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.removeAttribute('src');
      this.videoEl.load();
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  tick(dtSeconds: number): void {
    this.ensureDom();
    if (!this.playing) return;
    this.positionSec += Math.max(0, Math.min(0.25, dtSeconds));
    if (this.sourceKind === 'video' || this.sourceKind === 'local') {
      if (this.videoEl && this.videoTex) {
        this.videoTex.needsUpdate = true;
      }
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastDrawAt >= 66) {
      this.lastDrawAt = now;
      this.paintCanvas(this.positionSec);
      if (this.canvasTex) this.canvasTex.needsUpdate = true;
    }
  }

  getTexture(): THREE.Texture | null {
    this.ensureDom();
    if ((this.sourceKind === 'video' || this.sourceKind === 'local') && this.videoTex) return this.videoTex;
    if (!this.canvas) return null;
    if (!this.canvasTex) {
      this.canvasTex = new THREE.CanvasTexture(this.canvas);
      this.canvasTex.colorSpace = THREE.SRGBColorSpace;
    }
    return this.canvasTex;
  }

  private paintCanvas(tSec: number): void {
    const ctx = this.ctx;
    const c = this.canvas;
    if (!ctx || !c) return;
    paintReelOrChannelFrame(ctx, c.width, c.height, {
      reel: this.sourceKind === 'reel' ? this.reel : null,
      channel: this.channels().find((ch) => ch.id === this.mediaId) ?? BUILTIN_SCREEN_CHANNELS[0]!,
      timeSec: tSec,
    });
  }

  async recordReelToWebm(reel: MovieReel): Promise<Blob> {
    if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
      throw new Error('WebM recording is not supported in this browser.');
    }
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d');
    if (!ctx || typeof c.captureStream !== 'function') {
      throw new Error('Canvas stream capture is unavailable.');
    }
    const stream = c.captureStream(24);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const done = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });
    const totalSec = Math.min(
      8,
      Math.max(
        2,
        reel.beats.reduce((s, b) => s + Math.min(3, b.durationSec), 0),
      ),
    );
    const fallback = BUILTIN_SCREEN_CHANNELS[3]!;
    rec.start();
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const elapsed = (performance.now() - start) / 1000;
        paintReelOrChannelFrame(ctx, c.width, c.height, { reel, channel: fallback, timeSec: elapsed });
        if (elapsed >= totalSec) {
          rec.stop();
          resolve();
        } else {
          setTimeout(step, 42);
        }
      };
      step();
    });
    return done;
  }

  dispose(): void {
    this.releaseVideo();
    this.canvasTex?.dispose();
    this.canvasTex = null;
    this.videoTex?.dispose();
    this.videoTex = null;
    this.mpOff?.();
    this.mpOff = null;
  }
}

export function paintReelOrChannelFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: { reel: MovieReel | null; channel: ScreenChannelDef; timeSec: number },
): void {
  const { reel, channel, timeSec } = opts;
  const beats = reel?.beats?.length ? reel.beats : null;
  const idx = beats ? Math.floor(timeSec / 4) % beats.length : Math.floor(timeSec / 5) % channel.frames.length;
  const moodHex = beats ? beats[idx]!.moodHex : channel.frames[idx]!.moodHex;
  const accentHex = beats ? beats[idx]!.accentHex : channel.accentHex;
  const heading = beats ? beats[idx]!.heading : channel.frames[idx]!.heading;
  const caption = beats ? beats[idx]!.caption : channel.frames[idx]!.caption;
  const badge = beats ? `${reel!.title} · ${beats[idx]!.cameraAngle.toUpperCase()}` : `${channel.category.toUpperCase()} · LIVE`;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, moodHex);
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle moving ambient light sweep
  const sweepX = ((timeSec * 48) % (w + 180)) - 90;
  const glow = ctx.createRadialGradient(sweepX, h * 0.42, 16, sweepX, h * 0.42, 220);
  glow.addColorStop(0, accentHex + '44');
  glow.addColorStop(1, accentHex + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Animated stage silhouettes for MovieReels / stylized bars for channels
  if (beats) {
    const castCount = Math.max(1, Math.min(3, beats[idx]!.castNames.length || 1));
    for (let i = 0; i < castCount; i++) {
      const cx = w * (0.5 + (i - (castCount - 1) / 2) * 0.18) + Math.sin(timeSec * 1.8 + i) * 6;
      const cy = h * 0.56 + Math.cos(timeSec * 2.1 + i) * 3;
      ctx.fillStyle = 'rgba(248, 250, 252, 0.24)';
      ctx.beginPath();
      ctx.arc(cx, cy - 52, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, 24, 42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = accentHex + '55';
    for (let i = 0; i < 12; i++) {
      const bh = 16 + Math.abs(Math.sin(timeSec * 2.6 + i * 0.7)) * 68;
      ctx.fillRect(36 + i * 48, h - 106 - bh, 26, bh);
    }
  }

  // Top broadcast badge
  ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
  ctx.fillRect(18, 16, Math.min(w - 36, 360), 30);
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(32, 31, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(badge.slice(0, 42), 46, 36);

  // Lower-third title & caption bar
  ctx.fillStyle = 'rgba(9, 13, 22, 0.84)';
  ctx.fillRect(0, h - 92, w, 92);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, h - 92, w, 3);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText(heading.slice(0, 42), 22, h - 56);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(caption.slice(0, 68), 22, h - 26);

  // Progress bar
  const segLen = beats ? 4 : 5;
  const pct = (timeSec % segLen) / segLen;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, h - 5, w, 5);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, h - 5, w * pct, 5);
}

export const screenPlayer = new LiveScreenPlayer();
