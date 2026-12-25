import {
  ammunitionOf,
  bloodOf,
  bodyLiquid,
  boutOf,
  boutStyle,
  drawSidearm,
  BREATH_A_SECOND,
  CLEARS_A_SECOND,
  finishBout,
  heatAfter,
  focusOf,
  foeName,
  legsLeft,
  liquidOf,
  liquidShown,
  looseShot,
  magicThemeOf,
  makeReady,
  partnerOf,
  setGap,
  shotArrives,
  shotChance,
  shotTrouble,
  spellsOf,
  STRAW,
  strike,
  stylesFor,
  styleTrouble,
  switchStyle,
  swordSkillOf,
  tellBlow,
  theirTrick,
  TOO_CLOSE,
  tricksFor,
  useTrick,
  weaponOf,
  type Blow,
  type Bout,
  type BoutEnding,
  type Guard,
  type Shot,
  type Stroke,
  type Trick,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { session } from '../session.svelte';
import { Duel } from './duel';
import { outOf } from './fight-body';
import type { FxKind } from './fight-fx';
import { bleedFrom, poolUnder } from './leave-marks';
import { flightTime, SwordPlay, type Shooting } from './sword-play';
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
  /** With something that shoots, or shot at: how far off they are, and what there is to shoot with. */
  range: {
    gap: number;
    /** In percent, for each of the four aims; null for someone without anything to shoot. */
    chance: Record<Stroke, number> | null;
    loaded: boolean;
    /** Left, if it is not lent. */
    ammo: number | null;
    /** How many are in it, and how many go in, for something that holds several. */
    mag: { left: number; of: number } | null;
    /** 0 to 100, for something that runs hot instead. */
    heat: number | null;
    /** What gets shot. */
    what: string;
    /** Why not, or null. */
    reason: string | null;
    /** It has to be made ready by hand. */
    spans: boolean;
    drawn: boolean;
    behind: boolean;
  } | null;
  /** Fought live here; otherwise the buttons take turns. */
  live: boolean;
}

const STROKE_KEYS: Record<string, Stroke> = { j: 'high', k: 'side', l: 'low', i: 'thrust' };
const GUARD_KEYS: Record<string, Guard> = { f: 'shield-high', c: 'shield-low' };
/** How high up each aim goes. */
const HEIGHT: Record<Stroke, number> = { high: 1.6, side: 1.3, thrust: 1.18, low: 0.6 };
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
      range: this.range(game, bout, ctrl),
      live: !!this.duel,
    };
    const key = JSON.stringify(view);
    if (key !== this.key || !this.view) {
      this.key = key;
      this.view = view;
    }
  }

  private gap(): number {
    return this.duel && this.ctrl ? this.duel.gap(this.ctrl.getPlayer()) : (this.bout?.gap ?? 1.3);
  }
  private range(game: Game, bout: Bout, ctrl: WorldController): FightView['range'] {
    const mine = weaponOf(game, bout.you.weapon)?.shoots;
    if (bout.gap === undefined && !mine) return null;
    const gap = this.duel ? this.duel.gap(ctrl.getPlayer()) : (bout.gap ?? 1.3);
    const s = { gap, ...(this.duel ? { moving: this.duel.moving('them'), cover: this.duel.cover() } : {}) };
    // To the nearest five: it is a feeling, not a reading.
    const chance = (aim: Stroke) => Math.max(1, Math.min(95, Math.round(shotChance(game, 'you', aim, s, 1, this.play?.you.still ?? 1) * 20) * 5));
    return {
      gap: Math.round(gap),
      chance: mine ? { high: chance('high'), side: chance('side'), low: chance('low'), thrust: chance('thrust') } : null,
      loaded: !!bout.you.loaded,
      ammo: mine ? (bout.you.ammo ?? null) : null,
      mag: mine?.holds ? { left: bout.you.mag ?? 0, of: mine.holds } : null,
      heat: mine?.heats ? Math.round(this.heat('you') * 20) * 5 : null,
      what: (mine && ammunitionOf(game, mine.ammo)?.label) || 'shot',
      reason: mine ? shotTrouble(game, 'you', gap) : null,
      spans: !!mine?.spans,
      drawn: this.play?.you.phase === 'aim',
      behind: (this.duel?.cover() ?? bout.you.cover ?? 0) >= 0.5,
    };
  }

  /** 0 to 1: how hot what one of them shoots with is right now. */
  private heat(side: 'you' | 'them'): number {
    const f = session.game && boutOf(session.game.world)?.[side];
    const l = f && weaponOf(session.game!, f.weapon)?.shoots;
    if (!f?.heat || !l?.heats) return 0;
    const s = this.play?.[side];
    // Stopped altogether, it only cools while it is being seen to.
    if (!f.loaded) return s?.phase === 'load' ? 1 - s.t / s.lasts : 1;
    return heatAfter(l, f.heat, s?.still ?? 0);
  }

  /** What else can be done, looked up only when something has changed. */
  private choices(game: Game, bout: Bout, now: number): { tricks: Trick[]; styles: FightView['styles'] } {
    const at = `${session.version}|${Math.floor(now / 700)}`;
    if (this.known?.at !== at)
      this.known = {
        at,
        tricks: tricksFor(game, 'you'),
        styles: stylesFor(game, bout.who, bout.real ? 'real' : bout.foe === STRAW ? 'target' : 'spar').map((s) => ({
          id: s.id,
          label: s.label,
          reason: styleTrouble(game, bout.who, s, !!bout.real),
        })),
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
    play.theyHaveShield = !!bout.them.shield;
    if (mine.shoots || their.shoots) play.set.shooting = this.shooting(mine.shoots, their.shoots);
    this.play = play;
    this.duel = new Duel({
      foe: bout.foe,
      at,
      stand: at.stand,
      straw,
      play,
      weapons: { you: this.shown(game, mine), them: this.shown(game, their) },
      between: (a, b) => ctrl.between(a, b),
      holds: { you: my.hold, them: theirStyle.hold },
      shields: { you: !!bout.you.shield, them: !!bout.them.shield },
    });
    ctrl.beginDuel(this.duel);
  }

  /** A weapon as a view needs it: with what lies on its string. */
  private shown(game: Game, w: NonNullable<ReturnType<typeof weaponOf>>) {
    return w.shoots ? { ...w, arrow: ammunitionOf(game, w.shoots.ammo)?.look } : w;
  }

  private shooting(you?: Shooting['with']['you'], them?: Shooting['with']['them']): Shooting {
    const now = () => (session.game ? boutOf(session.game.world) : null);
    return {
      with: { you, them },
      loaded: (side) => !!now()?.[side].loaded,
      empty: (side) => now()?.[side].ammo === 0,
      full: (side) => {
        const f = now()?.[side];
        const l = f && session.game ? weaponOf(session.game, f.weapon)?.shoots : undefined;
        if (l?.heats) return this.heat(side) < 0.05;
        const holds = l?.holds;
        return !holds || (f!.mag ?? 0) >= Math.min(holds, f!.ammo ?? holds);
      },
      heat: (side) => this.heat(side),
      cover: () => this.duel?.cover() ?? 0,
      loose: (by, aim, rested, still) => {
        let shot: Shot | null = null;
        session.mutateLive((g) => void (shot = looseShot(g, by, aim, 1, rested, still)));
        this.since = performance.now();
        if (shot) this.flies(shot, by);
        else if (by === 'you') this.said = 'No breath left to draw. Take a moment.';
        return shot;
      },
      arrive: (shot, guard, timing, gap) => {
        let blow: Blow | null = null;
        const to = shot.by === 'you' ? 'them' : 'you';
        const at = this.spot(to, 0);
        const room = !this.ctrl || this.ctrl.isOutside ? null : this.ctrl.getPlayer().roomId;
        session.mutateLive((g) => {
          const bout = boutOf(g.world);
          blow =
            bout &&
            shotArrives(g, shot, guard, timing, {
              gap,
              moving: this.duel?.moving(to) ?? 0,
              cover: this.duel?.cover() ?? 0,
              ...(at ? { at: { x: at.x, z: at.z, room } } : {}),
            });
          if (blow) this.said = tellBlow(g, blow, bout!.foe);
        });
        this.since = performance.now();
        const b = blow as Blow | null;
        if (b) this.lands(b, shot);
        if (b?.winner || b?.ending) this.call(b.winner, b.ending);
        return b;
      },
      ready: (side) => {
        session.mutateLive((g) => void makeReady(g, side));
        this.since = performance.now();
      },
      sidearm: () => {
        const gap = this.gap();
        session.mutateLive((g) => {
          setGap(g, gap);
          const was = boutOf(g.world)?.them.weapon;
          const had = (was && weaponOf(g, was)?.label.toLowerCase()) || 'bow';
          const w = drawSidearm(g);
          const bout = boutOf(g.world);
          if (!w || !bout || !this.play || !this.duel) return;
          const style = boutStyle(g, bout, 'them');
          this.said = `${foeName(g, bout.foe)} ${w.look === 'none' ? `throws the ${had} down` : `drops the ${had} for a ${w.label.toLowerCase()}`}.`;
          this.play.set.theirReach = w.reach;
          this.play.set.pace = { you: 1, ...this.play.set.pace, them: style.pace };
          this.play.set.shooting!.with.them = undefined;
          this.play.theyHaveShield = !!bout.them.shield;
          const { set } = this.duel;
          set.weapons = { ...set.weapons, them: w };
          set.holds = { you: 'shield', ...set.holds, them: style.hold };
          set.shields = { you: true, ...set.shields, them: !!bout.them.shield };
        });
      },
    };
  }

  /** Seen all the way: from the bow to whoever it is for. */
  private flies(shot: Shot, by: 'you' | 'them'): void {
    const g = session.game!;
    const w = weaponOf(g, shot.weapon)?.shoots;
    const look = ammunitionOf(g, shot.ammo)?.look;
    const from = this.spot(by, 1.42, w?.between ? (w.size > 0.5 ? 1.05 : 0.72) : 0.8);
    const to = this.spot(by === 'you' ? 'them' : 'you', HEIGHT[shot.aim], 0.1);
    if (!w || !look || !from || !to) return;
    this.ctrl?.fx.shoot(from, to, look, flightTime(this.gap(), w));
    const big = w.size > 0.5 ? 1.35 : 0.9;
    if (look.flash) this.ctrl?.fx.add('flash', from, this.spot(by, 1.46, 1.25)!, look.flash, big);
    if (look.glow) this.ctrl?.fx.add('zap', from, from, look.glow, big);
    if (w.loud) this.ctrl?.startle(from);
  }
  private lands(b: Blow, shot: Shot): void {
    const fx = this.ctrl?.fx;
    const look = session.game && ammunitionOf(session.game, shot.ammo)?.look;
    const to = b.by === 'you' ? 'them' : 'you';
    const at = this.spot(to, HEIGHT[shot.aim], 0.1);
    if (!fx || !look || !at) return;
    if (b.outcome !== 'missed') {
      this.sparks(b, true);
      if (look.glow) return fx.add('sear', at, at, look.glow);
      // Straw keeps what is shot into it.
      if (this.duel?.set.straw) fx.shoot(at, this.spot(to, HEIGHT[shot.aim] - 0.01, -0.12)!, look, 0.02, { sticks: true, arc: 0 });
      return;
    }
    // On past them, and into the ground.
    const past = this.spot(to, 0.02, -5 - ((shot.steady * 97) % 4), ((shot.steady * 53) % 2) - 1);
    const by = this.spot(to, HEIGHT[shot.aim], 0, 0.35);
    if (past && by) fx.shoot(by, past, look, 0.16, { sticks: true, arc: 0 });
    if (past && look.glow) fx.add('sear', { ...past, y: 0.05 }, undefined, look.glow);
    // It throws up earth where it ends.
    if (past && look.flash) fx.add('chips', { ...past, y: 0.05 }, undefined, '#a89878');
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
    const [down, ctrl] = [winner === 'you' ? 'them' : 'you', this.ctrl] as const;
    const at = quick || !winner ? null : this.spot(down, 0);
    if (at && ctrl)
      session.mutateLive((g) => {
        const who = this.idOf(g, down);
        if (who) poolUnder(g, ctrl, who, at);
      });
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

  private sparks(b: Blow, shot = false): void {
    const to = b.by === 'you' ? 'them' : 'you';
    const fx = this.ctrl?.fx;
    const high = b.stroke === 'low' ? 0.55 : b.stroke === 'high' ? 1.45 : 1.15;
    const at = this.spot(to, high, b.outcome === 'blocked' ? 0.45 : 0.12);
    if (!fx || !at || b.outcome === 'missed') return;
    if (b.warded) fx.add('shell', at, this.spot(to, 0)!, '#8fb4f0');
    if (b.outcome === 'blocked') fx.add('clash', at);
    else if (this.duel?.set.straw) fx.add('dust', at);
    else if ((b.kind === 'cut' || b.kind === 'pierce') && b.severity) this.bleeds(to, at, b, shot);
  }

  /** It flies for a moment, and stays where it lands. Hot light leaves next to nothing. */
  private bleeds(side: 'you' | 'them', at: { x: number; y: number; z: number }, b: Blow, shot: boolean): void {
    const [game, ctrl] = [session.game, this.ctrl];
    const who = game && this.idOf(game, side);
    const liquid = who && bodyLiquid(game, who);
    if (!ctrl || !liquid) return;
    const from = this.spot(side === 'you' ? 'them' : 'you', 0);
    const dir = from ? Math.atan2(at.z - from.z, at.x - from.x) : 0;
    if (liquidShown(game, liquid)) ctrl.fx.add('blood', at, at, liquidOf(game, liquid)!.color, b.limb ? 4 : b.severity);
    session.mutateLive((g) => bleedFrom(g, ctrl, who, at, dir, b.severity, shot));
  }
  private idOf(game: Game, side: 'you' | 'them'): string | null {
    const bout = boutOf(game.world);
    return bout ? (side === 'you' ? bout.who : bout.foe) : null;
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

  /** `held`: with a bow, drawn for as long as the button or key is down. */
  strike(stroke: Stroke, held = false): void {
    if (this.play) this.play.strike(stroke, held);
    else void this.turn(stroke);
  }

  /** Let go of the string. */
  loose(): void {
    this.play?.release();
  }

  /** The turn by turn way with distance between them: closer, further, ready, or out of sight. */
  move(move: 'close' | 'away' | 'load' | 'cover'): void {
    if (!this.play) void this.turn(move);
    else if (move === 'load') this.play.reload();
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
    const gap = this.gap();
    session.mutate((g) => {
      if (this.duel) setGap(g, gap);
      trouble = switchStyle(g, id);
      if (this.duel) setGap(g, gap);
    });
    const game = session.game;
    const bout = game && boutOf(game.world);
    if (trouble) this.said = trouble;
    if (trouble || !bout || !this.duel || !this.play) return;
    const weapon = weaponOf(game, bout.you.weapon);
    const now = boutStyle(game, bout, 'you');
    if (!weapon) return;
    if (weapon.shoots && !this.play.set.shooting) this.play.set.shooting = this.shooting(weapon.shoots);
    else if (this.play.set.shooting) this.play.set.shooting.with.you = weapon.shoots;
    this.play.set.reach = weapon.reach;
    this.play.set.pace = { them: 1, ...this.play.set.pace, you: now.pace };
    Object.assign(this.duel.set, {
      weapons: { ...this.duel.set.weapons, you: this.shown(game, weapon) },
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
    this.play?.release();
    this.play?.guard('none');
  }

  /** True when the key was one of ours. */
  press(e: KeyboardEvent): boolean {
    if (!this.duel || e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key.toLowerCase();
    const stroke = STROKE_KEYS[k];
    const guard = GUARD_KEYS[k];
    const trick = /^[1-9]$/.test(k) ? this.view?.tricks[Number(k) - 1] : undefined;
    const loads = k === 'r' && !!(this.view?.range?.mag || this.view?.range?.heat != null);
    if (!stroke && !guard && !trick && !loads && k !== ' ') return false;
    e.preventDefault();
    if (e.repeat) return true;
    if (stroke) this.strike(stroke, true);
    else if (guard) this.guard(guard, true);
    else if (trick) this.trick(trick.key);
    else if (loads) this.move('load');
    else this.hop();
    return true;
  }

  release(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    if (STROKE_KEYS[k]) this.loose();
    const guard = GUARD_KEYS[k];
    if (guard && this.held.includes(guard)) this.guard(guard, false);
  }
}
