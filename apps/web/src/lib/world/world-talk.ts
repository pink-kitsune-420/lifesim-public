import { activeTalk } from '@lifesim/bundled';
import type { Game, RenderedPanel } from '@lifesim/engine';
import { isWalkableWorldMode, type WorldViewMode } from './world-view-mode';

/** The conversation to hold out in the world, when that is all that's open and there is a world to hold it in. */
export function worldTalk(panels: readonly RenderedPanel[], mode: WorldViewMode): RenderedPanel | null {
  const [only] = panels;
  return panels.length === 1 && only?.id === 'talk.dialog' && isWalkableWorldMode(mode) ? only : null;
}

/** Who the player is in conversation with, from the moment they ask to talk. */
export function talkPartnerOf(game: Game | null | undefined): string | null {
  if (!game) return null;
  const asked = game.pending?.actionId === 'talk.start' ? game.pending.target : undefined;
  return activeTalk(game)?.with ?? asked ?? null;
}
