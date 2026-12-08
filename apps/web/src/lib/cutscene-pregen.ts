// Cutscene visual preferences, cache management & low-priority background pre-generation.
// Uses @lifesim/bundled `pregenerateCutscenes` on gpuRank 120 so live AI chat & foreground scenes always take priority.
import {
  activeImageSource,
  clearCutsceneCache,
  cutsceneCacheStats,
  pregenerateCutscenes,
  type CutsceneAiSourceMode,
  type PregenProgress,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';

export type CutsceneVisualMode = 'rig-2d' | 'skeleton-ref' | 'ai-auto';
export type CutsceneMotionMode = 'steady' | 'gentle';
export type CutsceneAutoRenderMode = 'auto' | 'on' | 'off';
export type CutsceneBgPregenMode = 'off' | 'base-model' | 'character-model' | 'both';

export interface CutscenePrefs {
  visualMode: CutsceneVisualMode;
  aiSourceMode: CutsceneAiSourceMode;
  motion: CutsceneMotionMode;
  autoRenderAi: CutsceneAutoRenderMode;
  bgPregen: CutsceneBgPregenMode;
}

const PREFS_KEY = 'lifesim.cutscene.prefs.v1';

export const DEFAULT_CUTSCENE_PREFS: CutscenePrefs = {
  visualMode: 'rig-2d',
  aiSourceMode: 'character-model',
  motion: 'steady',
  autoRenderAi: 'auto',
  bgPregen: 'off',
};

export function loadCutscenePrefs(): CutscenePrefs {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_CUTSCENE_PREFS };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_CUTSCENE_PREFS };
    const parsed = JSON.parse(raw) as Partial<CutscenePrefs>;
    return {
      visualMode: parsed.visualMode === 'skeleton-ref' || parsed.visualMode === 'ai-auto' ? parsed.visualMode : 'rig-2d',
      aiSourceMode: parsed.aiSourceMode === 'base-model' ? 'base-model' : 'character-model',
      motion: parsed.motion === 'gentle' ? 'gentle' : 'steady',
      autoRenderAi: parsed.autoRenderAi === 'on' || parsed.autoRenderAi === 'off' ? parsed.autoRenderAi : 'auto',
      bgPregen: parsed.bgPregen === 'base-model' || parsed.bgPregen === 'character-model' || parsed.bgPregen === 'both' ? parsed.bgPregen : 'off',
    };
  } catch {
    return { ...DEFAULT_CUTSCENE_PREFS };
  }
}

export function saveCutscenePrefs(patch: Partial<CutscenePrefs>): CutscenePrefs {
  const next = { ...loadCutscenePrefs(), ...patch };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore private browsing / quota errors.
    }
  }
  return next;
}

export function shouldAutoRenderCutsceneAi(prefs: CutscenePrefs, hasImageAi: boolean): boolean {
  if (!hasImageAi) return false;
  if (prefs.autoRenderAi === 'off') return false;
  return true;
}

export interface PregenStatus {
  running: boolean;
  mode: CutsceneAiSourceMode | 'both' | null;
  done: number;
  total: number;
  made: number;
  cached: number;
  failed: number;
  label: string;
}

const listeners = new Set<() => void>();
let ctl: AbortController | null = null;
let bgRanForGame: Game | null = null;
let bgTimer: ReturnType<typeof setTimeout> | undefined;

export const cutscenePregenState: PregenStatus = {
  running: false,
  mode: null,
  done: 0,
  total: 0,
  made: 0,
  cached: 0,
  failed: 0,
  label: '',
};

function notify() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore listener errors.
    }
  }
}

export function onCutscenePregenChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function stopCutscenePregen(): void {
  if (bgTimer) {
    clearTimeout(bgTimer);
    bgTimer = undefined;
  }
  ctl?.abort();
  ctl = null;
  if (cutscenePregenState.running) {
    cutscenePregenState.running = false;
    cutscenePregenState.label = 'Paused.';
    notify();
  }
}

export async function runCutscenePregen(
  game: Game,
  mode: CutsceneAiSourceMode | 'both',
): Promise<{ total: number; made: number; cached: number; failed: number }> {
  const src = activeImageSource(game);
  if (!src) {
    cutscenePregenState.running = false;
    cutscenePregenState.label = 'Connect an Image AI server in Model Setup first.';
    notify();
    return { total: 0, made: 0, cached: 0, failed: 0 };
  }
  stopCutscenePregen();
  ctl = new AbortController();
  Object.assign(cutscenePregenState, {
    running: true,
    mode,
    done: 0,
    total: 0,
    made: 0,
    cached: 0,
    failed: 0,
    label: `Starting ${mode} cutscene pack…`,
  });
  notify();

  try {
    const res = await pregenerateCutscenes(game, {
      mode,
      imageSource: src,
      signal: ctl.signal,
      gpuRank: 120,
      onProgress: (p: PregenProgress) => {
        Object.assign(cutscenePregenState, {
          running: true,
          mode,
          done: p.done,
          total: p.total,
          made: p.made,
          cached: p.cached,
          failed: p.failed,
          label: p.label,
        });
        notify();
      },
    });
    cutscenePregenState.running = false;
    cutscenePregenState.label = `Done: ${res.made} generated, ${res.cached} already cached${res.failed ? `, ${res.failed} failed` : ''}.`;
    notify();
    return res;
  } catch {
    cutscenePregenState.running = false;
    cutscenePregenState.label = 'Pre-generation stopped.';
    notify();
    return {
      total: cutscenePregenState.total,
      made: cutscenePregenState.made,
      cached: cutscenePregenState.cached,
      failed: cutscenePregenState.failed,
    };
  }
}

/** Called quietly from Play.svelte: starts low-priority background cutscene caching when opted in. */
export function cutscenePregenTick(game: Game | null): void {
  if (!game) return;
  const prefs = loadCutscenePrefs();
  if (prefs.bgPregen === 'off') return;
  if (cutscenePregenState.running || bgRanForGame === game) return;
  if (!activeImageSource(game)) return;
  bgRanForGame = game;
  if (bgTimer) clearTimeout(bgTimer);
  bgTimer = setTimeout(() => {
    void runCutscenePregen(game, prefs.bgPregen as CutsceneAiSourceMode | 'both');
  }, 1500);
}

export { clearCutsceneCache, cutsceneCacheStats };
