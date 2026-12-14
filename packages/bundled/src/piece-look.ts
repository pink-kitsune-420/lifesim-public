import type { Game } from '@lifesim/engine';
import { garmentPieces, recordPieceLook, type PieceLook } from '@lifesim/mod-style';
import { CHARACTER_VISUAL_OPTIONS } from './procedural-art';
import { outerwearPath } from './garment-actions';
export type { PieceLook };
export type PieceLookPlan = { game: Game; stamp: number; serial: number; item: string; look: PieceLook | null };
export function supportsPieceLook(item: string, look: PieceLook) {
  const path = outerwearPath(look.topStyle);
  return (
    path?.item === item &&
    CHARACTER_VISUAL_OPTIONS.outfitColor.some((o) => o.id === look.outfitColor) &&
    (path.closure === 'zip' || look.jacketOpenPct === 0) &&
    [look.leftCuffPct, look.rightCuffPct, look.jacketOpenPct].every((x) => Number.isInteger(x) && x >= 0 && x <= 100)
  );
}
export function planPieceLook(game: Game, serial: number, look: PieceLook | null): PieceLookPlan | undefined {
  const p = garmentPieces(game).find((p) => p.kind === 'person' && p.serial === serial && p.slot === 'outerwear');
  if (!p || (look === null ? !p.look : !supportsPieceLook(p.item, look))) return;
  return Object.freeze({ game, serial, item: p.item, stamp: game.log.at(-1)?.seq ?? 0, look: look && Object.freeze({ ...look }) });
}
export function applyPieceLook(game: Game, plan: PieceLookPlan) {
  const fresh = planPieceLook(game, plan.serial, plan.look);
  if (game !== plan.game || fresh?.item !== plan.item || fresh.stamp !== plan.stamp || !recordPieceLook(game, plan.serial, plan.item, plan.look))
    return 'Garment changed. Review this copy again.';
}
