import {
  bloodOf,
  bloodShown,
  boutOf,
  boutStyle,
  BREATH_A_SECOND,
  CLEARS_A_SECOND,
  fightingStyles,
  finishBout,
  focusOf,
  foeName,
  legsLeft,
  magicThemeOf,
  partnerOf,
  spellsOf,
  STRAW,
  strike,
  styleTrouble,
  switchStyle,
  swordSkillOf,
  tellBlow,
  theirTrick,
  tricksFor,
  useTrick,
  weaponOf,
  type Blow,
  type Bout,
  type BoutEnding,
  type Guard,
  type Stroke,
  type Trick,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { session } from '../session.svelte';
import { Duel } from './duel';
import { outOf } from './fight-body';
import type { FxKind } from './fight-fx';
import { SwordPlay } from './sword-play';
import type { WorldController } from './world-controller';

/** What the screen shows of a bout. */
export interface FightView {
  foe: string;
  to: number;
  touches: { you: number; them: number };
  breath: { you: number; them: number };
  /** 0 to 100: at 100 they go down. */
  dazed: { you: number; them: number };
  /** Blood left, of 100. */
  blood: { you: number; them: number };
  /** In earnest: there is no stopping, only getting away. */
  real: boolean;
  /** What just happened, in words. */
  said: string;
  /** The stroke that is on its way. */
  coming: Stroke | null;
  /** What the other one is busy with. */
  casting: string | null;
  strokes: Record<Stroke, string>;
  guards: readonly [string, string];
  style: string;
  styles: { id: string; label: string; reason: string | null }[];
  tricks: Trick[];
  /** What spells draw on, for those who know any. */
  focus: { label: string; left: number } | null;
  /** Fought live here; otherwise the buttons take turns. */
  live: boolean;
}

const STROKE_KEYS: Record<string, Stroke> = { j: 'high', k: 'side', l: 'low', i: 'thrust' };
const GUARD_KEYS: Record<string, Guard> = { f: 'shield-high', c: 'shield-low' };
/** How long someone lies there before it is called. */
const FALL_MS = 2300;

/** The bout that is on, for whichever stage is showing. In views you walk about in it is fought live. */
export class FightState {
  view = $state.raw<FightView | null>(null);
  notice = $state<string | null>(null);
  /** How tall its controls are on the screen, in pixels. */
  height = $state(165);
  private play: SwordPlay | null = null;
  private duel: Duel | null = null;
  private ctrl: WorldController | null = null;
  private since = 0;
  private bout: Bout | null = null;
  private said = '';
  private key = '';
  private over: { at: number; winner: Blow['winner'] | null; ending?: BoutEnding } | null = null;
  private held: Guard[] = [];
  private motes = 0;
  private known: { at: string; tricks: Trick[]; styles: FightView['styles'] } | null = null;

  /** `live`: this view can show it as it happens. */
  constructor(private readonly live: boolean) {}

  update(ctrl: WorldController): void {
    const game = session.game;
    if (!game) return;
    this.ctrl = ctrl;
    const bout = boutOf(game.world);
    if (!bout || bout.who !== game.player.id) {
      if (this.duel) ctrl.endDuel();
      this.duel = this.play = this.bout = this.over = this.known = null;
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
      const { winner, ending } = this.over;
      this.over = null;
      session.mutate((g) => finishBout(g, winner ?? null, ending));
      return;
    }
    this.gather(now);
    const breath = this.breath();
    const { you, them } = this.play ?? {};
    const mine = boutStyle(game, bout, 'you');
    const rested = this.duel ? (now - this.since) / 1000 : 0;
    const dazed = (side: 'you' | 'them') => Math.round(Math.max(0, (bout[side].dazed ?? 0) - rested * CLEARS_A_SECOND));
    const { tricks, styles } = this.choices(game, bout, now);
    const view: FightView = {
      foe: foeName(game, bout.foe),
      to: bout.to,
      touches: { you: bout.you.touches, them: bout.them.touches },
      breath: { you: Math.round(breath.you / 2) * 2, them: Math.round(breath.them / 2) * 2 },
      dazed: { you: dazed('you'), them: dazed('them') },
      blood: { you: Math.round(bloodOf(game, bout.who)), them: bout.foe === STRAW ? 100 : Math.round(bloodOf(game, bout.foe)) },
      real: !!bout.real,
      said: this.said,
      coming: them && (them.phase === 'windup' || them.phase === 'swing') ? them.stroke : null,
      casting: (them?.phase === 'cast' && them.trick?.label) || null,
      strokes: mine.strokes,
      guards: mine.guards,
      style: mine.id,
      styles,
      // Busy with one already: the others wait.
      tricks: you?.phase === 'cast' ? tricks.map((t) => ({ ...t, reason: t.reason ?? 'In the middle of one.' })) : tricks,
      focus: spellsOf(game, bout.who).length ? { label: magicThemeOf(game).energy, left: Math.round(focusOf(game, bout.who)) } : null,
      live: !!this.duel,
    };
    const key = JSON.stringify(view);
    if (key !== this.key || !this.view) {
      this.key = key;
      this.view = view;
    }
  }

  /** What else can be done, looked up only when something has changed. */
  private choices(game: Game, bout: Bout, now: number): { tricks: Trick[]; styles: FightView['styles'] } {
    const at = `${session.version}|${Math.floor(now / 700)}`;
    if (this.known?.at !== at)
      this.known = {
        at,
        tricks: tricksFor(game, 'you'),
        styles: fightingStyles(game).map((s) => ({ id: s.id, label: s.label, reason: styleTrouble(game, bout.who, s, !!bout.real) })),
      };
    return this.known;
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
    const [my, theirStyle] = [boutStyle(game, bout, 'you'), boutStyle(game, bout, 'them')];
    const play = new SwordPlay({
      reach: mine.reach,
      theirReach: their.reach,
      pace: { you: my.pace, them: theirStyle.pace },
      real: !!bout.real,
      skill: swordSkillOf(game, bout.foe),
      likes: partnerOf(game, bout.foe)?.likes,
      straw,
      legs: legsLeft(game, bout.who),
      breath: () => this.breath(),
      land: (by, stroke, guard, timing, rested) => this.land(by, stroke, guard, timing, rested),
      trick: (by, trick) => this.trickDone(by, trick),
      theirTrick: (roll) => (session.game ? theirTrick(session.game, roll) : null),
    });
    this.play = play;
    this.duel = new Duel({
      foe: bout.foe,
      at,
      straw,
      play,
      weapons: { you: mine, them: their },
      holds: { you: my.hold, them: theirStyle.hold },
      shields: { you: !!bout.you.shield, them: !!bout.them.shield },
    });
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
    if (b) this.sparks(b);
    if (b?.winner || b?.ending) this.call(b.winner, b.ending);
    return b;
  }

  /** It is decided. Anyone going down gets the time to do it. */
  private call(winner: 'you' | 'them' | undefined, ending?: BoutEnding): void {
    const quick = !ending || ending === 'touches' || ending === 'parted';
    if (ending === 'parted') this.said = 'Someone has hold of you. It is over.';
    this.over = { at: performance.now() + (quick ? 1100 : FALL_MS), winner, ending };
  }

  private trickDone(by: 'you' | 'them', trick: Trick): { push?: number; over?: BoutEnding } | null {
    let res: ReturnType<typeof useTrick> | null = null;
    session.mutateLive((g) => {
      if (!boutOf(g.world)) return;
      res = useTrick(g, by, trick.key);
      this.said = res.said;
    });
    this.since = performance.now();
    const r = res as ReturnType<typeof useTrick> | null;
    if (!r) return null;
    if (r.worked) this.show(by, trick);
    if (r.winner || r.ending) this.call(r.winner, r.ending);
    if (r.ending === 'parted' && this.play) this.play.done = true;
    return { push: r.push, over: r.winner ? (r.ending ?? 'out') : undefined };
  }

  // ---- What it looks like

  private spot(side: 'you' | 'them', high: number, ahead = 0, left = 0): { x: number; y: number; z: number } | null {
    const at = side === 'you' ? this.ctrl?.getPlayer() : this.duel?.foe;
    return at ? outOf({ x: left, y: high, z: ahead }, { x: at.x, y: 0, z: at.z, yawRad: at.yawRad }) : null;
  }

  private sparks(b: Blow): void {
    const to = b.by === 'you' ? 'them' : 'you';
    const fx = this.ctrl?.fx;
    const high = b.stroke === 'low' ? 0.55 : b.stroke === 'high' ? 1.45 : 1.15;
    const at = this.spot(to, high, b.outcome === 'blocked' ? 0.45 : 0.12);
    if (!fx || !at || b.outcome === 'missed') return;
    if (b.warded) fx.add('shell', at, this.spot(to, 0)!, '#8fb4f0');
    if (b.outcome === 'blocked') fx.add('clash', at);
    else if (this.duel?.set.straw) fx.add('dust', at);
    else if ((b.kind === 'cut' || b.kind === 'pierce') && b.severity && session.game && bloodShown(session.game))
      fx.add('blood', at, at, '#9c1c28', b.limb ? 4 : b.severity);
  }

  /** Motes at the hand of whoever is casting. */
  private gather(now: number): void {
    if (!this.play || !this.ctrl || now - this.motes < 130) return;
    this.motes = now;
    for (const side of ['you', 'them'] as const) {
      const s = this.play[side];
      const at = s.phase === 'cast' && s.trick && this.spot(side, 1.45, 0.5, 0.12);
      if (at) this.ctrl.fx.add('gather', at, at, s.trick!.tint, s.t / s.lasts);
    }
  }

  private show(by: 'you' | 'them', trick: Trick): void {
    const to = trick.at === 'self' ? by : by === 'you' ? 'them' : 'you';
    const from = this.spot(by, 1.45, 0.5, 0.12);
    const target = this.spot(to, trick.look === 'glow' || trick.look === 'shell' ? 0 : 1.1);
    if (from && target) this.ctrl?.fx.add((trick.look ?? 'glow') as FxKind, from, target, trick.tint);
  }

  // ---- What you do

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

  /** A spell, or whatever else they have up their sleeve. */
  trick(key: string): void {
    const t = this.view?.tricks.find((x) => x.key === key);
    if (!t || t.reason) return;
    if (this.play) this.play.cast(t);
    else void this.turn(`trick:${key}`);
  }

  /** Another way of fighting, without stopping. */
  style(id: string): void {
    let trouble: string | null = null;
    session.mutate((g) => (trouble = switchStyle(g, id)));
    const game = session.game;
    const bout = game && boutOf(game.world);
    if (trouble) this.said = trouble;
    if (trouble || !bout || !this.duel || !this.play) return;
    const weapon = weaponOf(game, bout.you.weapon);
    const now = boutStyle(game, bout, 'you');
    if (!weapon) return;
    this.play.set.reach = weapon.reach;
    this.play.set.pace = { them: 1, ...this.play.set.pace, you: now.pace };
    Object.assign(this.duel.set, {
      weapons: { ...this.duel.set.weapons, you: weapon },
      holds: { ...this.duel.set.holds, you: now.hold },
      shields: { ...this.duel.set.shields, you: !!bout.you.shield },
    });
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
    const trick = /^[1-9]$/.test(k) ? this.view?.tricks[Number(k) - 1] : undefined;
    if (!stroke && !guard && !trick && k !== ' ') return false;
    e.preventDefault();
    if (e.repeat) return true;
    if (stroke) this.strike(stroke);
    else if (guard) this.guard(guard, true);
    else if (trick) this.trick(trick.key);
    else this.hop();
    return true;
  }

  release(e: KeyboardEvent): void {
    const guard = GUARD_KEYS[e.key.toLowerCase()];
    if (guard && this.held.includes(guard)) this.guard(guard, false);
  }
}
