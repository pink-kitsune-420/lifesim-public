import { hookFish, landFish, lineOf, loseFish, type FishKind } from '@lifesim/bundled';
import { session } from '../session.svelte';
import { STRIKE_S, type CastSpot } from './angling';
import type { WorldController } from './world-controller';

/** What the panel shows while there is a line in the water. */
export interface AngleView {
  phase: 'wait' | 'bite' | 'reel' | 'shown';
  /** Bite: how much of the moment is left. Reel: how far out it is, and how near the line is to parting. */
  left: number;
  out: number;
  strain: number;
  running: boolean;
  caught?: string;
}

/** Fishing in the views you walk in: watches what the game says and plays the part in between. */
export class AnglingState {
  view = $state.raw<AngleView | null>(null);
  private ctrl: WorldController | null = null;
  private asked = false;

  async cast(ctrl: WorldController, spot: CastSpot, say: (text: string) => void): Promise<void> {
    if (!session.game || ctrl.angling || session.timedActivity) return;
    ctrl.castLine(spot);
    this.asked = true;
    try {
      const res = await session.perform('fishing.cast||');
      if (!res.ok) {
        ctrl.angling = null;
        say(res.reason ?? 'That did not work.');
      }
    } finally {
      this.asked = false;
    }
  }

  /** E, Space or the button: strike, or start reeling. */
  press(): void {
    const game = session.game;
    const a = this.ctrl?.angling;
    if (!game || !a) return;
    if (a.phase === 'bite') {
      const line = lineOf(game, game.player.id);
      if (!line) return;
      session.mutate((g) => hookFish(g, g.player.id));
      a.hook(line, this.kind(line.fish)?.fight ?? 0.3, game.stat(game.player.id, 'skill.fishing'));
    }
    if (a.play) a.play.holding = true;
  }
  release(): void {
    const play = this.ctrl?.angling?.play;
    if (play) play.holding = false;
  }
  /** Pull it in, or cut it loose. */
  stop(): void {
    const a = this.ctrl?.angling;
    if (a) a.left = true;
  }

  private kind(id: string): FishKind | undefined {
    return session.game?.content.customRegistry<FishKind>('fish')?.get(id);
  }

  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const a = ctrl.angling;
    const game = session.game;
    if (!a || !game) {
      if (this.view) this.view = null;
      return;
    }
    const me = game.player.id;
    const line = lineOf(game, me);
    const over = () => (ctrl.angling = null);
    if (a.left) {
      if (session.timedActivity) session.cancelTimedActivity();
      if (line) session.mutate((g) => loseFish(g, me, 'slipped'));
      over();
    } else if (a.phase === 'cast' || a.phase === 'wait') {
      if (line?.phase === 'bite') a.bite();
      else if (!this.asked && !session.timedActivity && a.settled) over();
    } else if (a.missed) {
      session.mutate((g) => loseFish(g, me, 'missed'));
      over();
    } else if (a.phase === 'reel' && (a.play?.end || !line)) {
      const end = a.play?.end;
      if (end === 'landed' && line) {
        const kind = this.kind(line.fish);
        session.mutate((g) => landFish(g, me));
        if (kind) a.show(kind, line.kg);
        else over();
      } else {
        if (line && end && end !== 'landed') session.mutate((g) => loseFish(g, me, end));
        over();
      }
    } else if (a.phase === 'shown' && a.t > 3.4) over();
    this.show(ctrl);
  }

  private show(ctrl: WorldController): void {
    const a = ctrl.angling;
    const round = (n: number) => Math.round(n * 50) / 50;
    const next: AngleView | null = a && {
      phase: a.phase === 'cast' ? 'wait' : a.phase,
      left: a.phase === 'bite' ? round(Math.max(0, 1 - a.t / STRIKE_S)) : 0,
      out: round(Math.min(1, a.play?.out ?? 1)),
      strain: round(Math.min(1, a.play?.strain ?? 0)),
      running: !!a.play?.running,
      ...(a.caught
        ? { caught: `${a.caught.fish.label}, ${a.caught.kg < 1 ? `${Math.round(a.caught.kg * 1000)} g` : `${a.caught.kg.toFixed(1)} kg`}` }
        : {}),
    };
    if (JSON.stringify(next) !== JSON.stringify(this.view)) this.view = next;
  }
}
