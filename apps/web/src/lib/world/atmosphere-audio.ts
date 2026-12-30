// Zero-asset procedural WebAudio ambient soundscapes driven by WorldProfile.atmosphere.soundscape.
// Muted/OFF by default so nothing auto-plays unexpectedly or breaks headless environments.
import type { LiveFoleyCue, WorldSoundscapeId } from '@lifesim/bundled';

const FOLEY_CAPTIONS: Readonly<Record<LiveFoleyCue, string>> = {
  'fridge-open': 'Fridge door unlatches with a soft hum',
  'fridge-close': 'Door clicks shut',
  chop: 'Rhythmic chopping on the board',
  sizzle: 'Gentle sizzle in the pan',
  boil: 'Soft bubbling and steam',
  splash: 'Running water and splashes',
  clink: 'Ceramic clink',
  'piece-clack': 'Wooden piece clacks on the board',
  'card-riffle': 'Cards riffle softly',
  'craft-tap': 'Steady work taps',
  'broom-sweep': 'Soft broom bristles sweeping the floor',
  'shower-water': 'Warm rushing water and steam',
  'door-creak': 'Wooden doors swinging open',
  'alarm-chime': 'Gentle alarm chime',
  'anvil-strike': 'Hammer rings on the workbench',
  'espresso-steam': 'Espresso machine steams gently',
  'register-chime': 'Register chimes with a sale',
  'gym-rep': 'Steady training rep',
  'key-clack': 'Typing steadily at the desk',
  complete: 'Step complete',
};

/** Pure accessibility caption for any procedural interaction foley cue. */
export function foleyCaption(cue: LiveFoleyCue): string {
  return FOLEY_CAPTIONS[cue] ?? 'Working…';
}

export class WorldAtmosphereAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private soundscape: WorldSoundscapeId = 'modern-city';
  private enabled = false;
  private volume = 0.25;
  private lastBumpMs = 0;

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

  /** Synthesize a brief muffled metallic vehicle bump, strictly gated by the sound toggle and volume. */
  playVehicleBump(intensity01 = 0.5): boolean {
    if (!this.enabled || this.volume <= 0.001) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastBumpMs < 180) return false;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return false;
    this.lastBumpMs = nowMs;
    const power = Math.max(0.15, Math.min(1, Number.isFinite(intensity01) ? intensity01 : 0.5));
    try {
      const ctx = this.ctx;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const gainPeak = Math.max(0.002, this.volume * 0.28 * power);

      // Low body thud
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(95 + 25 * power, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      oscGain.gain.setValueAtTime(gainPeak, now);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);

      // Short lowpass crunch burst
      const samples = Math.max(256, Math.floor(ctx.sampleRate * 0.12));
      const buf = ctx.createBuffer(1, samples, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < samples; i++) {
        const s = Math.sin(i * 19.317) * 43758.5453;
        data[i] = (s - Math.floor(s) - 0.5) * 2;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320 + 480 * power;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gainPeak * 0.65, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.13);
      return true;
    } catch {
      return false;
    }
  }

  /** Synthesize lightweight zero-binary procedural foley cues for live interactions. Strictly gated by `this.enabled`. */
  playFoley(cue: LiveFoleyCue): boolean {
    if (!this.enabled || this.volume <= 0.001) return false;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return false;
    try {
      const ctx = this.ctx;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const amp = Math.max(0.002, this.volume * 0.22);

      const tone = (freq0: number, freq1: number, dur: number, type: OscillatorType = 'sine', scale = 1) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq0, now);
        if (freq1 !== freq0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), now + dur);
        g.gain.setValueAtTime(amp * scale, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      };

      const burst = (cutoffHz: number, dur: number, scale = 0.7) => {
        const samples = Math.max(128, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, samples, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < samples; i++) {
          const s = Math.sin(i * 15.731 + now * 17) * 43758.5453;
          data[i] = (s - Math.floor(s) - 0.5) * 2;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = cutoffHz;
        const g = ctx.createGain();
        g.gain.setValueAtTime(amp * scale, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(filter);
        filter.connect(g);
        g.connect(ctx.destination);
        src.start(now);
        src.stop(now + dur + 0.01);
      };

      switch (cue) {
        case 'fridge-open':
          tone(110, 145, 0.14, 'triangle', 0.55);
          break;
        case 'fridge-close':
          tone(135, 68, 0.1, 'triangle', 0.6);
          break;
        case 'chop':
          tone(220, 95, 0.06, 'triangle', 0.75);
          burst(1200, 0.04, 0.35);
          break;
        case 'sizzle':
          burst(3400, 0.24, 0.45);
          break;
        case 'boil':
          burst(780, 0.2, 0.4);
          tone(340, 480, 0.09, 'sine', 0.22);
          break;
        case 'splash':
          burst(1650, 0.18, 0.5);
          break;
        case 'clink':
          tone(1520, 1180, 0.12, 'sine', 0.35);
          break;
        case 'piece-clack':
          tone(480, 190, 0.065, 'square', 0.25);
          break;
        case 'card-riffle':
          burst(2600, 0.13, 0.4);
          break;
        case 'craft-tap':
          tone(310, 140, 0.075, 'triangle', 0.6);
          break;
        case 'broom-sweep':
          burst(1150, 0.22, 0.42);
          break;
        case 'shower-water':
          burst(1950, 0.34, 0.48);
          break;
        case 'door-creak':
          tone(180, 110, 0.2, 'sawtooth', 0.18);
          break;
        case 'alarm-chime':
          tone(880, 1174.66, 0.22, 'sine', 0.42);
          break;
        case 'anvil-strike':
          tone(720, 260, 0.14, 'triangle', 0.72);
          burst(2200, 0.08, 0.35);
          break;
        case 'espresso-steam':
          burst(3100, 0.32, 0.44);
          break;
        case 'register-chime':
          tone(1046.5, 1318.5, 0.16, 'sine', 0.42);
          break;
        case 'gym-rep':
          tone(130, 82, 0.14, 'triangle', 0.5);
          break;
        case 'key-clack':
          burst(2400, 0.05, 0.28);
          break;
        case 'complete':
          tone(523.25, 659.25, 0.18, 'sine', 0.45);
          break;
      }
      return true;
    } catch {
      return false;
    }
  }
}

export const atmosphereAudio = new WorldAtmosphereAudio();
