import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { atSocket, chargeOf, setCharge, setWorldPosition } from '@lifesim/mod-core-life';
import { barsFor, batteryOf, contactOf, phoneOf, phoneStatus, phoneText, sendInteractiveText } from '../src';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const life = (options: Record<string, string | boolean> = {}) => {
  const g = Game.create(content, 'city.new-in-town', {
    seed: 23,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
    options: { 'power.cuts': 'never', ...options },
  });
  // Where a view has laid the town out.
  g.setFlag(undefined, 'townPlan', { districts: Object.fromEntries(Object.keys(g.world.districts).map((d, i) => [d, { cx: i, cy: 0 }])) });
  g.advance(15);
  return g;
};
const out = (g: Game, x: number, z: number, more = {}) => setWorldPosition(g, { place: g.player.location, room: null, x, z, yaw: 0, ...more });
const blackout = (g: Game, hours: number, districts = Object.keys(g.world.districts)) =>
  g.emit('world.mains', { cuts: Object.fromEntries(districts.map((d) => [d, { since: g.world.time - hours * 60, why: 'a test' }])) });
const friend = (g: Game) => Object.keys(g.world.characters).find((id) => id !== g.player.id)!;

describe('the battery', () => {
  it('runs down when you are out, and fills up at home', () => {
    const g = life();
    const me = g.player.id;
    expect(atSocket(g, me)).toBe(true);
    out(g, 400, 100);
    g.advance(600);
    const left = batteryOf(g, me);
    expect(left).toBeLessThan(75);
    expect(left).toBeGreaterThan(60);
    setWorldPosition(g, null);
    g.advance(120);
    expect(batteryOf(g, me)).toBeGreaterThan(90);
    expect(Game.replay(content, g.log).world.characters[me]!.flags.batteries).toEqual(g.player.flags.batteries);
  });
  it('is not a criminal charge: owning a phone keeps nobody out of a job or a licence', () => {
    const g = life();
    out(g, 400, 100);
    g.advance(300);
    expect(batteryOf(g, g.player.id)).toBeLessThan(100);
    // `charge` is where what somebody has to answer for is kept.
    expect(g.player.flags.charge ?? null).toBeNull();
  });
  it('never runs out for those who would rather not think about it', () => {
    const g = life({ 'phone.battery': 'never' });
    out(g, 400, 100);
    g.advance(3000);
    expect(batteryOf(g, g.player.id)).toBe(100);
  });
  it('does not charge while the power is out', () => {
    const g = life();
    setCharge(g, g.player.id, 'phone', 40);
    blackout(g, 1);
    expect(atSocket(g, g.player.id)).toBe(false);
  });
  it('stops you calling anyone when it is empty, and a power bank brings it back', () => {
    const g = life();
    const me = g.player.id;
    setCharge(g, me, 'phone', 0);
    out(g, 100, 100);
    expect(phoneStatus(g, me)).toMatchObject({ bars: 0, battery: 0 });
    g.setRelFlag(me, friend(g), 'hasNumber', true);
    expect(sendInteractiveText(g, friend(g), 'Hi').message).toMatch(/dead/);
    const text = g.options(me).filter((o) => o.category === 'Phone');
    expect(text.length).toBeGreaterThan(0);
    expect(text.every((o) => !o.enabled)).toBe(true);
    expect(text.some((o) => /dead/.test(o.reason ?? ''))).toBe(true);
    g.give(me, 'power-bank', 1);
    const charge = g.options(me, { action: 'core-life.charge' }).find((o) => o.variant === 'phone/power-bank')!;
    expect(g.perform(charge.key).ok).toBe(true);
    expect(batteryOf(g, me)).toBeGreaterThan(70);
    expect(chargeOf(g, me, 'power-bank')).toBe(0);
    expect(phoneStatus(g, me).why).toBeNull();
  });
});

describe('the signal', () => {
  it('fades with distance, and stops under water', () => {
    const g = life();
    const me = g.player.id;
    const bars = [100, 1500, 1900, 9000].map((x) => (out(g, x, 100), barsFor(g, me)));
    expect(bars[0]).toBe(4);
    expect([...bars].sort((a, b) => b - a)).toEqual(bars);
    expect(bars.at(-1)).toBe(0);
    out(g, 100, 100, { deep: 2 });
    expect(barsFor(g, me)).toBe(0);
    g.setOption('phone.service', 'everywhere');
    expect(barsFor(g, me)).toBe(4);
  });
  it('outlasts a power cut by a few hours, and no longer', () => {
    const g = life();
    blackout(g, 2);
    expect(barsFor(g, g.player.id)).toBe(4);
    blackout(g, 6);
    expect(phoneStatus(g, g.player.id).why).toMatch(/masts/);
    // One dark district is covered by the next.
    blackout(g, 6, [g.place(g.player.location).district]);
    expect(barsFor(g, g.player.id)).toBeGreaterThan(0);
  });
  it('keeps what could not get through, and brings it all at once', () => {
    const g = life();
    const c = contactOf(g, friend(g));
    out(g, 9000, 100);
    phoneText(g, c, false, 'Where are you?');
    phoneText(g, c, false, 'Hello?');
    const has = () => phoneOf(g).threads[c.key]?.msgs.map((m) => m.text) ?? [];
    expect(has()).not.toContain('Hello?');
    out(g, 100, 100);
    g.advance(15);
    expect(has().slice(-2)).toEqual(['Where are you?', 'Hello?']);
    expect(Game.replay(content, g.log).world.flags.phone).toEqual(g.world.flags.phone);
  });
});
