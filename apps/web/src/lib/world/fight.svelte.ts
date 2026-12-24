import {
  boutOf,
  BREATH_A_SECOND,
  finishBout,
  foeName,
  legsLeft,
  partnerOf,
  STRAW,
  strike,
  swordSkillOf,
  tellBlow,
  weaponOf,
  type Blow,
  type Bout,
  type Guard,
  type Stroke,
} from '@lifesim/bundled';
import { session } from '../session.svelte';
import { Duel } from './duel';
import { SwordPlay } from './sword-play';
import type { WorldController } from './world-controller';

/** What the screen shows of a bout. */
export interface FightView {
  foe: string;
  to: number;
  touches: { you: number; them: number };
  breath: { you: number; them: number };
  /** What just happened, in words. */
  said: string;
  /** The stroke that is on its way. */
  coming: Stroke | null;
  /** Fought live here; otherwise the buttons take turns. */
  live: boolean;
}

const STROKE_KEYS: Record<string, Stroke> = { j: 'high', k: 'side', l: 'low', i: 'thrust' };
const GUARD_KEYS: Record<string, Guard> = { f: 'shield-high', c: 'shield-low' };

/** The bout that is on, for whichever stage is showing. In views you walk about in it is fought live. */
export class FightState {
  view = $state.raw<FightView | null>(null);
  notice = $state<string | null>(null);
  private play: SwordPlay | null = null;
  private duel: Duel | null = null;
  private since = 0;
  private bout: Bout | null = null;
  private said = '';
  private key = '';
  private over: { at: number; winner: Blow['winner'] | null } | null = null;
  private held: Guard[] = [];

  /** `live`: this view can show it as it happens. */
  constructor(private readonly live: boolean) {}

  update(ctrl: WorldController): void {
    const game = session.game;
    if (!game) return;
    const bout = boutOf(game.world);
    if (!bout || bout.who !== game.player.id) {
      if (this.duel) ctrl.endDuel();
      this.duel = this.play = this.bout = this.over = null;
      this.held = [];
      if (this.view) this.view = null;
      return;
    }
    // A new bout, or another view that has to take this one up.
    if (this.live && (this.bout?.since !== bout.since || this.bout.foe !== bout.foe || (this.duel && ctrl.duel !== this.duel)))
      this.begin(ctrl, bout);
    this.bout = bout;
    const now = performance.now();
    if (this.over && now >= this.over.at) {
      const { winner } = this.over;
      this.over = null;
      session.mutate((g) => finishBout(g, winner ?? null));
      return;
    }
    const breath = this.breath();
    const coming = this.play && (this.play.them.phase === 'windup' || this.play.them.phase === 'swing') ? this.play.them.stroke : null;
    const view: FightView = {
      foe: foeName(game, bout.foe),
      to: bout.to,
      touches: { you: bout.you.touches, them: bout.them.touches },
      breath: { you: Math.round(breath.you / 2) * 2, them: Math.round(breath.them / 2) * 2 },
      said: this.said,
      coming,
      live: !!this.duel,
    };
    const key = JSON.stringify(view);
    if (key !== this.key || !this.view) {
      this.key = key;
      this.view = view;
    }
  }

  private begin(ctrl: WorldController, bout: Bout): void {
    const game = session.game!;
    this.said = '';
    this.since = performance.now();
    this.over = null;
    const straw = bout.foe === STRAW;
    const at = ctrl.foeSpot(straw ? null : bout.foe);
    const [mine, their] = [weaponOf(game, bout.you.weapon), weaponOf(game, bout.them.weapon)];
    if (!at || !mine || !their) {
      this.duel = this.play = null;
      return;
    }
    const play = new SwordPlay({
      reach: mine.reach,
      skill: swordSkillOf(game, bout.foe),
      likes: partnerOf(game, bout.foe)?.likes,
      straw,
      legs: legsLeft(game, bout.who),
      breath: () => this.breath(),
      land: (by, stroke, guard, timing, rested) => this.land(by, stroke, guard, timing, rested),
    });
    this.play = play;
    this.duel = new Duel({ foe: bout.foe, at, straw, play, weapons: { you: mine, them: their } });
    ctrl.beginDuel(this.duel);
  }

  /** The saved breath, and what has come back since. */
  private breath(): { you: number; them: number } {
    const bout = session.game && boutOf(session.game.world);
    if (!bout) return { you: 0, them: 0 };
    const back = this.duel ? (Math.min(8000, performance.now() - this.since) / 1000) * BREATH_A_SECOND : 0;
    return { you: Math.min(100, bout.you.breath + back), them: Math.min(100, bout.them.breath + back) };
  }

  private land(by: 'you' | 'them', stroke: Stroke, guard: Guard, timing: number, rested: number): Blow | null {
    let blow: Blow | null = null;
    session.mutateLive((g) => {
      const bout = boutOf(g.world);
      blow = bout && strike(g, by, stroke, guard, timing, rested);
      if (blow) this.said = tellBlow(g, blow, bout!.foe);
      else if (by === 'you') this.said = 'No breath left. Step back a moment.';
    });
    this.since = performance.now();
    const b = blow as Blow | null;
    if (b?.winner) this.over = { at: performance.now() + 1100, winner: b.winner };
    return b;
  }

  strike(stroke: Stroke): void {
    if (this.play) this.play.strike(stroke);
    else void this.turn(stroke);
  }

  guard(guard: Guard, on: boolean): void {
    this.held = this.held.filter((g) => g !== guard);
    if (on) this.held.push(guard);
    if (this.play) this.play.guard(this.held.at(-1) ?? 'none');
    else if (on) void this.turn('guard');
  }

  hop(): void {
    if (this.play) this.play.hop();
    else void this.turn('breathe');
  }

  /** The turn by turn way: one stroke of yours, one of theirs. */
  private async turn(move: string): Promise<void> {
    const res = await session.perform(`combat.move||${move}`);
    if (!res.ok) this.notice = res.reason ?? 'Not now.';
  }

  stop(): void {
    if (this.over) this.over.at = 0;
    else if (session.game) session.mutate((g) => finishBout(g, null));
  }

  letGo(): void {
    this.held = [];
    this.play?.guard('none');
  }

  /** True when the key was one of ours. */
  press(e: KeyboardEvent): boolean {
    if (!this.duel || e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key.toLowerCase();
    const stroke = STROKE_KEYS[k];
    const guard = GUARD_KEYS[k];
    if (!stroke && !guard && k !== ' ') return false;
    e.preventDefault();
    if (e.repeat) return true;
    if (stroke) this.strike(stroke);
    else if (guard) this.guard(guard, true);
    else this.hop();
    return true;
  }

  release(e: KeyboardEvent): void {
    const guard = GUARD_KEYS[e.key.toLowerCase()];
    if (guard && this.held.includes(guard)) this.guard(guard, false);
  }
}
