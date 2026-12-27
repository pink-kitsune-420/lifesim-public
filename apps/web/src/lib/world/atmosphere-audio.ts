// Zero-asset procedural WebAudio ambient soundscapes driven by WorldProfile.atmosphere.soundscape.
// Muted/OFF by default so nothing auto-plays unexpectedly or breaks headless environments.
import type { WorldSoundscapeId } from '@lifesim/bundled';

export class WorldAtmosphereAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private soundscape: WorldSoundscapeId = 'modern-city';
  private enabled = false;
  private volume = 0.25;

  get isEnabled(): boolean {
    return this.enabled;
  }

  get currentVolume(): number {
    return this.volume;
  }

  get currentSoundscape(): WorldSoundscapeId {
    return this.soundscape;
  }

  setSoundscape(id: WorldSoundscapeId): void {
    if (this.soundscape === id && this.activeNodes.length > 0) return;
    this.soundscape = id;
    if (this.enabled) this.rebuildGraph();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.stopNodes();
      return;
    }
    this.ensureContext();
    this.rebuildGraph();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.25));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.14, this.ctx.currentTime, 0.08);
    }
  }

  private ensureContext(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.14;
      this.masterGain.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
      this.masterGain = null;
    }
  }

  private stopNodes(): void {
    for (const n of this.activeNodes) {
      try {
        if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') (n as OscillatorNode).stop();
        n.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    this.activeNodes = [];
  }

  private rebuildGraph(): void {
    this.stopNodes();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const ctx = this.ctx;
    const out = this.masterGain;
    const makeDrone = (freq: number, type: OscillatorType, gainVal: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.value = gainVal;
      osc.connect(g);
      g.connect(out);
      osc.start();
      this.activeNodes.push(osc, g);
    };

    const makeFilteredNoise = (cutoffHz: number, gainVal: number) => {
      const len = Math.max(1024, Math.floor(ctx.sampleRate * 2));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.sin(i * 12.9898) * 43758.5453;
        const frac = white - Math.floor(white) - 0.5;
        last = (last + 0.04 * frac) / 1.04;
        data[i] = last * 3.0;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoffHz;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      src.start();
      this.activeNodes.push(src, filter, g);
    };

    if (this.soundscape === 'hearth-village') {
      makeFilteredNoise(320, 0.55);
      makeDrone(92, 'triangle', 0.14);
    } else if (this.soundscape === 'steam-foundry') {
      makeFilteredNoise(460, 0.6);
      makeDrone(64, 'sawtooth', 0.08);
      makeDrone(128, 'sine', 0.1);
    } else if (this.soundscape === 'arcane-chime') {
      makeDrone(220, 'sine', 0.12);
      makeDrone(330, 'triangle', 0.07);
      makeDrone(528, 'sine', 0.04);
    } else if (this.soundscape === 'orbital-hum') {
      makeDrone(58, 'sine', 0.22);
      makeDrone(116, 'triangle', 0.08);
      makeFilteredNoise(180, 0.22);
    } else {
      makeFilteredNoise(260, 0.35);
      makeDrone(74, 'sine', 0.06);
    }
  }

  dispose(): void {
    this.stopNodes();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }

  /** Optional subtle UI/interaction chime gated strictly behind the Ambience toggle. */
  playChime(kind: 'interact' | 'success' | 'alert' = 'interact'): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;
    try {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const now = this.ctx.currentTime;
      osc.type = kind === 'alert' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(kind === 'success' ? 523.25 : kind === 'alert' ? 293.66 : 440, now);
      if (kind === 'success') osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.14);
      g.gain.setValueAtTime(Math.max(0.001, this.volume * 0.12), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      // Ignore WebAudio scheduling errors in restricted contexts.
    }
  }
}

export const atmosphereAudio = new WorldAtmosphereAudio();
