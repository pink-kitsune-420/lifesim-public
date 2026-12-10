export type VisemeId = 'REST' | 'AA' | 'EE' | 'IH' | 'OH' | 'OO' | 'MBP' | 'FV' | 'L' | 'TH' | 'SZ' | 'SH';

export interface VisemeWeights {
  id: VisemeId;
  jawOpen: number;
  lipOpen: number;
  lipPurse: number;
  lipWide: number;
  lipRoll: number;
  tongueOut: number;
  tongueLift: number;
  tongueLateral: number;
  palateLift: number;
}

export const VISEME_SHAPES: Record<VisemeId, VisemeWeights> = {
  REST: {
    id: 'REST',
    jawOpen: 0.02,
    lipOpen: 0.02,
    lipPurse: 0,
    lipWide: 0,
    lipRoll: 0,
    tongueOut: 0,
    tongueLift: 0,
    tongueLateral: 0,
    palateLift: 0,
  },
  AA: {
    id: 'AA',
    jawOpen: 0.62,
    lipOpen: 0.72,
    lipPurse: 0.05,
    lipWide: 0.25,
    lipRoll: 0.08,
    tongueOut: 0.02,
    tongueLift: -0.25,
    tongueLateral: 0,
    palateLift: 0.42,
  },
  EE: {
    id: 'EE',
    jawOpen: 0.18,
    lipOpen: 0.34,
    lipPurse: 0,
    lipWide: 0.72,
    lipRoll: 0.12,
    tongueOut: 0.06,
    tongueLift: 0.18,
    tongueLateral: 0,
    palateLift: 0.3,
  },
  IH: {
    id: 'IH',
    jawOpen: 0.28,
    lipOpen: 0.42,
    lipPurse: 0.04,
    lipWide: 0.42,
    lipRoll: 0.05,
    tongueOut: 0.04,
    tongueLift: 0.08,
    tongueLateral: 0,
    palateLift: 0.25,
  },
  OH: {
    id: 'OH',
    jawOpen: 0.44,
    lipOpen: 0.56,
    lipPurse: 0.58,
    lipWide: -0.15,
    lipRoll: 0.32,
    tongueOut: 0,
    tongueLift: -0.15,
    tongueLateral: 0,
    palateLift: 0.36,
  },
  OO: {
    id: 'OO',
    jawOpen: 0.24,
    lipOpen: 0.28,
    lipPurse: 0.88,
    lipWide: -0.25,
    lipRoll: 0.45,
    tongueOut: 0,
    tongueLift: -0.1,
    tongueLateral: 0,
    palateLift: 0.28,
  },
  MBP: {
    id: 'MBP',
    jawOpen: 0.04,
    lipOpen: 0,
    lipPurse: 0.12,
    lipWide: 0,
    lipRoll: -0.35,
    tongueOut: 0,
    tongueLift: 0,
    tongueLateral: 0,
    palateLift: 0.1,
  },
  FV: {
    id: 'FV',
    jawOpen: 0.14,
    lipOpen: 0.16,
    lipPurse: 0.08,
    lipWide: 0.15,
    lipRoll: -0.25,
    tongueOut: 0.02,
    tongueLift: 0,
    tongueLateral: 0,
    palateLift: 0.18,
  },
  L: {
    id: 'L',
    jawOpen: 0.26,
    lipOpen: 0.35,
    lipPurse: 0.05,
    lipWide: 0.15,
    lipRoll: 0.05,
    tongueOut: 0.22,
    tongueLift: 0.72,
    tongueLateral: 0,
    palateLift: 0.24,
  },
  TH: {
    id: 'TH',
    jawOpen: 0.22,
    lipOpen: 0.3,
    lipPurse: 0.04,
    lipWide: 0.18,
    lipRoll: 0.04,
    tongueOut: 0.45,
    tongueLift: 0.18,
    tongueLateral: 0,
    palateLift: 0.2,
  },
  SZ: {
    id: 'SZ',
    jawOpen: 0.12,
    lipOpen: 0.22,
    lipPurse: 0.06,
    lipWide: 0.32,
    lipRoll: 0.06,
    tongueOut: 0.08,
    tongueLift: 0.28,
    tongueLateral: 0,
    palateLift: 0.22,
  },
  SH: {
    id: 'SH',
    jawOpen: 0.2,
    lipOpen: 0.28,
    lipPurse: 0.62,
    lipWide: -0.1,
    lipRoll: 0.38,
    tongueOut: 0.05,
    tongueLift: 0.32,
    tongueLateral: 0,
    palateLift: 0.28,
  },
};

export interface VisemeKeyframe {
  viseme: VisemeId;
  startSec: number;
  endSec: number;
}

export interface VisemeTimeline {
  keyframes: VisemeKeyframe[];
  durationSec: number;
}

const DEFAULT_SPEECH_PHRASE = 'Hello! Look how naturally my lips, tongue, and eyes move while speaking.';

function charPairToViseme(ch: string, next: string): { viseme: VisemeId; step: number; weight: number } {
  const pair = ch + next;
  if (pair === 'th') return { viseme: 'TH', step: 2, weight: 1.0 };
  if (pair === 'sh' || pair === 'ch') return { viseme: 'SH', step: 2, weight: 1.0 };
  if (pair === 'oo' || pair === 'ou' || pair === 'ow') return { viseme: 'OO', step: 2, weight: 1.1 };
  if (pair === 'ee' || pair === 'ea') return { viseme: 'EE', step: 2, weight: 1.1 };
  if (ch === 'm' || ch === 'b' || ch === 'p') return { viseme: 'MBP', step: 1, weight: 0.85 };
  if (ch === 'f' || ch === 'v') return { viseme: 'FV', step: 1, weight: 0.9 };
  if (ch === 'l' || ch === 'n' || ch === 'd' || ch === 't') return { viseme: 'L', step: 1, weight: 0.8 };
  if (ch === 's' || ch === 'z' || ch === 'c') return { viseme: 'SZ', step: 1, weight: 0.85 };
  if (ch === 'o') return { viseme: 'OH', step: 1, weight: 1.05 };
  if (ch === 'u' || ch === 'w' || ch === 'q') return { viseme: 'OO', step: 1, weight: 1.0 };
  if (ch === 'e' || ch === 'y') return { viseme: 'EE', step: 1, weight: 0.95 };
  if (ch === 'i') return { viseme: 'IH', step: 1, weight: 0.95 };
  if (ch === 'a') return { viseme: 'AA', step: 1, weight: 1.1 };
  if (ch === ' ' || ch === ',' || ch === '.' || ch === '!' || ch === '?') {
    return { viseme: 'REST', step: 1, weight: ch === ' ' ? 0.5 : 1.4 };
  }
  return { viseme: 'IH', step: 1, weight: 0.7 };
}

export function textToVisemeTimeline(text: string, wordsPerSec = 3.1): VisemeTimeline {
  const clean = (text && text.trim() ? text : DEFAULT_SPEECH_PHRASE).toLowerCase();
  const baseUnit = 0.085 * (3.1 / Math.max(0.8, wordsPerSec));
  const keyframes: VisemeKeyframe[] = [];
  let t = 0;
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i]!;
    const next = clean[i + 1] ?? '';
    const mapped = charPairToViseme(ch, next);
    const dur = baseUnit * mapped.weight;
    const prev = keyframes[keyframes.length - 1];
    if (prev && prev.viseme === mapped.viseme && mapped.viseme === 'REST') {
      prev.endSec += dur;
    } else {
      keyframes.push({ viseme: mapped.viseme, startSec: t, endSec: t + dur });
    }
    t += dur;
    i += mapped.step;
  }
  if (keyframes.length === 0) {
    keyframes.push({ viseme: 'REST', startSec: 0, endSec: 0.4 });
    t = 0.4;
  }
  return { keyframes, durationSec: Math.max(0.2, t) };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sampleVisemeTimeline(timeline: VisemeTimeline, elapsedSec: number, loop = true): VisemeWeights {
  const { keyframes, durationSec } = timeline;
  if (keyframes.length === 0) return VISEME_SHAPES.REST;
  const t = loop ? ((elapsedSec % durationSec) + durationSec) % durationSec : Math.min(durationSec, Math.max(0, elapsedSec));

  let idx = 0;
  for (let i = 0; i < keyframes.length; i++) {
    if (t >= keyframes[i]!.startSec && t <= keyframes[i]!.endSec) {
      idx = i;
      break;
    }
  }
  const cur = keyframes[idx]!;
  const nxt = keyframes[(idx + 1) % keyframes.length]!;
  const span = Math.max(0.001, cur.endSec - cur.startSec);
  const localT = Math.max(0, Math.min(1, (t - cur.startSec) / span));
  const blend = localT > 0.55 ? (1 - Math.cos(((localT - 0.55) / 0.45) * Math.PI)) * 0.5 : 0;

  const a = VISEME_SHAPES[cur.viseme];
  const b = VISEME_SHAPES[nxt.viseme];
  return {
    id: blend > 0.5 ? b.id : a.id,
    jawOpen: lerp(a.jawOpen, b.jawOpen, blend),
    lipOpen: lerp(a.lipOpen, b.lipOpen, blend),
    lipPurse: lerp(a.lipPurse, b.lipPurse, blend),
    lipWide: lerp(a.lipWide, b.lipWide, blend),
    lipRoll: lerp(a.lipRoll, b.lipRoll, blend),
    tongueOut: lerp(a.tongueOut, b.tongueOut, blend),
    tongueLift: lerp(a.tongueLift, b.tongueLift, blend),
    tongueLateral: lerp(a.tongueLateral, b.tongueLateral, blend),
    palateLift: lerp(a.palateLift, b.palateLift, blend),
  };
}
