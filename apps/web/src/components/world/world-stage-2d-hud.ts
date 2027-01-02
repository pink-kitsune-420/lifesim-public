// Extracted 2D stage HUD/label drawing helpers from WorldStage2D.svelte.
import type { WorldStageActor } from './world-stage-state';

/** Truncate long actor labels cleanly at a word boundary for crisp 2D canvas pills. */
export function formatActorLabel2D(shortName: string | undefined | null, maxLen = 32): string {
  const raw = (shortName || '').trim();
  if (raw.length <= maxLen) return raw;
  return (
    raw
      .slice(0, maxLen)
      .replace(/\s+\S*$/, '')
      .trim() || raw.slice(0, maxLen - 1) + '…'
  );
}

/** Draw a compact name pill above an actor on a 2D world canvas. */
export function drawActorLabel2D(
  ctx: CanvasRenderingContext2D,
  actor: Pick<WorldStageActor, 'shortName' | 'isPlayer'>,
  px: number,
  y: number,
  selected: boolean,
): void {
  const lbl = formatActorLabel2D(actor.shortName);
  ctx.save();
  ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
  const tw = Math.max(32, ctx.measureText(lbl).width + 14);
  ctx.fillStyle = actor.isPlayer ? 'rgba(245, 158, 11, 0.94)' : selected ? 'rgba(251, 191, 36, 0.96)' : 'rgba(20, 22, 29, 0.88)';
  ctx.beginPath();
  ctx.roundRect?.(px - tw / 2, y - 9, tw, 17, 8);
  ctx.fill();
  ctx.fillStyle = actor.isPlayer || selected ? '#14161d' : '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lbl, px, y);
  ctx.restore();
}
