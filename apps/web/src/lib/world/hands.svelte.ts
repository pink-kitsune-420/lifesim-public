import { physicsRulesOf, remark } from '@lifesim/bundled';
import { session } from '../session.svelte';
import { inFront, IN_HAND, thingOnRay, type HandsNow } from './hands-on';
import { atHeight, type Ray } from './room-arrange';
import type { LooseThing } from './street-things';
import type { WorldController } from './world-controller';

/** The pointer has to move this far before it takes something along; less is a click. */
const DRAG_PX = 6;
/** Said by whoever something has just hit. */
const OUCH = ['Hey!', 'Ow!', 'Watch it!', 'What was that for?', 'Careful!'];

/** Hands as the screen knows them: the same things by button, by key and with the pointer. */
export class HandsState {
  now = $state.raw<HandsNow | null>(null);
  private ctrl: WorldController | null = null;
  private pressed: { thing: LooseThing; ray: Ray; x: number; y: number } | null = null;
  private swept: { y: number; at: { x: number; z: number } | null; t: number } | null = null;
  private heard = new Map<string, number>();
  constructor(private readonly say: (text: string) => void) {}

  /** Keys that are about what they hold, and not about menus. */
  get keys(): string[] {
    return !this.now ? [] : this.now.aiming ? ['f', 'escape'] : ['f'];
  }
  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const hands = ctrl.getHands();
    if (hands.due) session.mutate(() => hands.takeAlong());
    const next = hands.now;
    if (JSON.stringify(next) !== JSON.stringify(this.now)) this.now = next;
    for (const hit of ctrl.getTumbling().takeHits()) this.bumped(hit.who);
  }
  /** Nobody is hurt by it, but they do say something. */
  private bumped(who: string): void {
    const now = performance.now();
    if (now - (this.heard.get(who) ?? -Infinity) < 2500) return;
    this.heard.set(who, now);
    const text = OUCH[(who.length + Math.floor(now / 1000)) % OUCH.length]!;
    session.mutate((g) => g.world.characters[who] && remark(g, who, text));
  }

  /** Take something that lies there in the hands. */
  take(pile: string): void {
    const { ctrl } = this;
    const thing = ctrl && ctrl.getThingsAbout().find((t) => t.kind === 'item' && t.id === pile);
    if (!ctrl || !thing) return this.say("You can't reach that from here.");
    this.doing((hands) => {
      const own = ctrl.loosen(thing);
      return own ? hands.pickUp(own, ctrl.getHandsEnv()) : "You can't reach that from here.";
    });
  }
  /** With an open hand, away from them: it slides, or falls over. */
  push(pile: string): void {
    const { ctrl } = this;
    const thing = ctrl && ctrl.getThingsAbout().find((t) => t.kind === 'item' && t.id === pile);
    if (!ctrl || !thing) return this.say("You can't reach that from here.");
    const said = ctrl.getHands().shove(thing, ctrl.getHandsEnv());
    if (said) this.say(said);
  }
  private doing(what: (hands: ReturnType<WorldController['getHands']>) => string | null | void): void {
    const { ctrl } = this;
    if (!ctrl) return;
    let said: string | null | void = null;
    session.mutate(() => (said = what(ctrl.getHands())));
    if (said) this.say(said);
    ctrl.syncFromGame(false);
    this.update(ctrl);
  }
  setDown(): void {
    this.doing((hands) => hands.setDown());
  }
  stow(): void {
    this.doing((hands) => hands.stow());
  }
  /** Held down, the throw gets harder; let go, it flies. */
  windUp(): void {
    this.ctrl?.getHands().windUp();
  }
  throwIt(): void {
    if (this.now?.aiming || this.ctrl?.getHands().now?.aiming) this.doing((hands) => hands.throwIt());
  }
  calmDown(): void {
    this.ctrl?.getHands().calmDown();
  }
  turn(way: -1 | 0 | 1): void {
    const hands = this.ctrl?.getHands();
    if (hands) hands.turning = way;
  }
  /** A little further round: a twelfth of a turn. */
  nudge(way: 1 | -1): void {
    this.ctrl?.getHands().turnBy((way * Math.PI) / 12);
  }
  raise(by: number): void {
    this.ctrl?.getHands().raise(by);
  }

  /** `near` is what lies within reach, for taking it by key. True when the key was about hands. */
  press(e: KeyboardEvent, k: string, lies: string | undefined): boolean {
    const { now } = this;
    if (!now) {
      if (k !== 'z') return false;
      const near = lies ?? (this.ctrl && inFront(this.ctrl.getSmallThings(), this.ctrl.getPlayer())?.id);
      if (!near) return false;
      e.preventDefault();
      if (!e.repeat) e.shiftKey ? this.push(near) : this.take(near);
      return true;
    }
    if (k === 'escape' && !now.aiming) return false;
    if (!['z', 'f', 'v', 'q', 'r', 'escape', 'pageup', 'pagedown'].includes(k)) return false;
    e.preventDefault();
    if (k === 'pageup' || k === 'pagedown') this.raise(k === 'pageup' ? 0.06 : -0.06);
    else if (k === 'q' || k === 'r') this.turn(k === 'q' ? 1 : -1);
    else if (e.repeat) return true;
    else if (k === 'z') this.windUp();
    else if (k === 'f') this.setDown();
    else if (k === 'v') this.stow();
    else this.calmDown();
    return true;
  }
  release(k: string): void {
    if (k === 'z') this.throwIt();
    else if (k === 'q' || k === 'r') this.turn(0);
  }

  /** The window has lost the keyboard and the pointer. */
  letGo(): void {
    this.turn(0);
    this.calmDown();
    this.drop();
  }

  // ---------------------------------------------------------------------------------------------- with the pointer

  /** True when there is something there that the hand could take along. Until the pointer moves it is still a click. */
  down(ray: Ray, x: number, y: number, finger = false): boolean {
    const { ctrl } = this;
    this.pressed = null;
    if (!ctrl || !session.game || physicsRulesOf(session.game).still) return false;
    const me = ctrl.getPlayer();
    if (me.posture !== 'stand' || me.motion || me.stance) return false;
    const thing = thingOnRay(ctrl.getThingsAbout(), ray, me, finger ? 0.07 : 0.03);
    // One thing at a time: with something in hand, that is what the pointer moves.
    if (!thing || (this.now && thing.id !== IN_HAND)) return false;
    this.pressed = { thing, ray, x, y };
    return true;
  }
  /** With an open hand: whatever it comes across is pushed the way it goes, as fast as it goes. True when there is something there. */
  sweep(ray: Ray): boolean {
    const { ctrl } = this;
    this.swept = null;
    if (!ctrl || this.now || !session.game || physicsRulesOf(session.game).still) return false;
    const thing = thingOnRay(ctrl.getThingsAbout(), ray, ctrl.getPlayer(), 0.04);
    if (!thing) return false;
    this.swept = { y: thing.y + thing.h / 2, at: atHeight(ray, thing.y + thing.h / 2), t: performance.now() };
    return true;
  }
  private sweeping(ray: Ray): boolean {
    const { ctrl, swept } = this;
    if (!ctrl || !swept) return false;
    const now = performance.now();
    const at = atHeight(ray, swept.y);
    const dt = (now - swept.t) / 1000;
    if (!at || dt < 0.008) return true;
    if (swept.at) {
      const way = { x: (at.x - swept.at.x) / dt, z: (at.z - swept.at.z) / dt };
      const thing = Math.hypot(way.x, way.z) > 0.15 && thingOnRay(ctrl.getThingsAbout(), ray, ctrl.getPlayer(), 0.04);
      if (thing) ctrl.getHands().shove(thing, ctrl.getHandsEnv(), way);
    }
    Object.assign(swept, { at, t: now });
    return true;
  }
  get active(): boolean {
    return !!this.pressed || !!this.swept;
  }
  get moving(): boolean {
    return !!this.ctrl?.getHands().byHand;
  }
  /** True once it is taken along, and the pointer is the hand's. */
  move(ray: Ray, x: number, y: number): boolean {
    const { ctrl, pressed } = this;
    if (this.swept) return this.sweeping(ray);
    if (!ctrl || !pressed) return false;
    const hands = ctrl.getHands();
    if (!hands.byHand) {
      if (Math.hypot(x - pressed.x, y - pressed.y) < DRAG_PX) return false;
      let took = false;
      const start = () => {
        const own = ctrl.loosen(pressed.thing);
        took = !!own && hands.grab(own, ctrl.getHandsEnv(), pressed.ray);
      };
      // What is theirs has to be put on the ground first, and what stands on furniture has to come off it.
      if (pressed.thing.id === IN_HAND || pressed.thing.small) session.mutate(start);
      else start();
      if (!took) {
        this.pressed = null;
        return false;
      }
    }
    hands.point(ray);
    return true;
  }
  /** Let go. True when something was in hand, so that it wasn't a click. */
  drop(): boolean {
    const was = this.moving;
    this.pressed = this.swept = null;
    if (was) this.ctrl?.getHands().drop();
    return was;
  }
}
