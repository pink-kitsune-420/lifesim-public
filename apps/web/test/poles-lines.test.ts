import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { breakLine, BUNDLED_MODS, DEFAULT_MODS, setWorldPosition } from '@lifesim/bundled';
import { buildPowerProp, poleTransformerParts, serviceDropParts, wirePointAt } from '../src/lib/world/power-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { WorldController } from '../src/lib/world/world-controller';
import { interactablesNear } from '../src/lib/world/interactables';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'power.cuts': 'never' };
const start = () => Game.create(content, 'city.new-in-town', { seed: 7, player, options: OPTIONS });

describe('utility pole hardware, service drops, cable & telegraph lines', () => {
  it('builds climbing pegs, cross-arm braces, and lower-rack comm brackets on power-pole and telegraph-pole', () => {
    const powerPole = buildPowerProp('power-pole', 0.3, 0.3);
    const telePole = buildPowerProp('telegraph-pole', 0.28, 0.28);
    expect(powerPole.length).toBeGreaterThan(15);
    expect(telePole.length).toBeGreaterThan(15);
    // Telegraph pole has aqua-green glass insulators.
    expect(telePole.some((p) => p.c === '#6bb5aa')).toBe(true);
    // Transformer drum is offset toward the building.
    const xfmr = poleTransformerParts(0, 6);
    expect(xfmr.some((p) => p.s === 'cyl' && p.c === '#7c848c')).toBe(true);
  });

  it('anchors cable service drop hardware outside the building wall (transformer + weatherhead + meter + NID)', () => {
    const pole = { x: 10, y: 0, z: 0 };
    const house = { x: 10, y: 0, z: 8, w: 8, d: 6, h: 7 };
    const parts = serviceDropParts(pole, house, 'cable');
    // Electric meter glass dome & copper ground wire.
    expect(parts.some((p) => p.c === '#c7dde6')).toBe(true);
    expect(parts.some((p) => p.c === '#b87333')).toBe(true);
    // Insulated dark cable drop & NID box.
    expect(parts.some((p) => p.c === '#1f242a')).toBe(true);
    expect(parts.some((p) => p.c === '#8c949c')).toBe(true);
    // Hardware sits on or just outside north wall (local z = 8 - 3 - 0.08 = 4.92), never inside center z = 8.
    const meter = parts.find((p) => p.c === '#c7dde6')!;
    expect(meter.z).toBeLessThan(house.z - house.d / 2 + 0.05);
    expect(meter.z).toBeGreaterThan(house.z - house.d / 2 - 0.35);

    const teleParts = serviceDropParts(pole, house, 'telegraph');
    expect(teleParts.some((p) => p.c === '#6bb5aa')).toBe(true);
    expect(teleParts.some((p) => p.c === '#6e5238')).toBe(true);
  });

  it('emits climbable poles and wireSpans on curated chunks in both cable and telegraph eras', () => {
    const g = start();
    const open = new OpenWorld(g.world);
    const allChunks = [];
    for (let cx = -2; cx <= 2; cx++) for (let cy = -2; cy <= 2; cy++) allChunks.push(open.chunk(cx, cy));
    const cablePoles = allChunks.flatMap((c) => c.poles ?? []);
    const cableSpans = allChunks.flatMap((c) => c.wireSpans ?? []);
    expect(cablePoles.length).toBeGreaterThan(0);
    expect(cableSpans.some((s) => s.kind === 'cable')).toBe(true);
    expect(cableSpans.some((s) => s.kind === 'power')).toBe(true);

    // Telegraph age emits telegraph poles and wires.
    const g2 = start();
    g2.world.flags.techAge = 'steam' as never;
    const open2 = new OpenWorld(g2.world);
    const teleChunks = [];
    for (let cx = -2; cx <= 2; cx++) for (let cy = -2; cy <= 2; cy++) teleChunks.push(open2.chunk(cx, cy));
    const telePoles = teleChunks.flatMap((c) => c.poles ?? []);
    const teleSpans = teleChunks.flatMap((c) => c.wireSpans ?? []);
    expect(telePoles.some((p) => p.kind === 'telegraph')).toBe(true);
    expect(teleSpans.some((s) => s.kind === 'telegraph')).toBe(true);
  });

  it('climbs a utility pole, crosses insulated cable safely, gets shocked on live power, and crosses power when dead', () => {
    const g = start();
    const open = new OpenWorld(g.world);
    let found: { pole: NonNullable<ReturnType<OpenWorld['polesNear']>>[number]; cable: any; power: any } | null = null;
    for (let cx = -2; cx <= 2 && !found; cx++) {
      for (let cy = -2; cy <= 2 && !found; cy++) {
        const c = open.chunk(cx, cy);
        for (const p of c.poles ?? []) {
          const spans = open.wireSpansForPole(p.id);
          const cable = spans.find((s) => s.kind === 'cable');
          const power = spans.find((s) => s.kind === 'power');
          if (cable && power) {
            found = { pole: p, cable, power };
            break;
          }
        }
      }
    }
    expect(found).not.toBeNull();
    const { pole, cable, power } = found!;

    // Put player outside beside the pole using setWorldPosition.
    setWorldPosition(g, { place: g.player.location, room: null, x: pole.x + 0.5, z: pole.z + 0.5, yaw: 0 });
    const outdoorCtrl = new WorldController(g);
    const outdoorOpen = outdoorCtrl.getOpenWorld();
    outdoorOpen.chunkAt(pole.x, pole.z);
    outdoorOpen.chunkAt(cable.b.x, cable.b.z);

    // Climb pole.
    expect(outdoorCtrl.climbPole(pole)).toBe(true);
    expect(outdoorCtrl.onPoleOrLine?.mode).toBe('pole');

    // Climb up to cable rack (5.5 m).
    outdoorCtrl.climbPoleBy(5.5);
    for (let i = 0; i < 120; i++) outdoorCtrl.step(0.05, { moveX: 0, moveZ: 0 });
    expect(outdoorCtrl.onPoleOrLine!.up).toBeGreaterThan(4.5);

    // At the lower rack, insulated cable crossing is offered.
    const cablePrompts = interactablesNear(g, outdoorCtrl, false);
    expect(cablePrompts.some((i) => i.kind === 'pole' && /Cross cable line/.test(i.verb))).toBe(true);

    // Climb to the upper cross-arm (7.55 m): live power shock warning is now offered too.
    outdoorCtrl.climbPoleBy(2.5);
    for (let i = 0; i < 80; i++) outdoorCtrl.step(0.05, { moveX: 0, moveZ: 0 });
    const prompts = interactablesNear(g, outdoorCtrl, false);
    expect(prompts.some((i) => i.kind === 'pole' && /LIVE/.test(i.verb))).toBe(true);

    // Crossing insulated cable succeeds and follows exact catenary height.
    expect(outdoorCtrl.crossWire(cable.id)).toBe(true);
    expect(outdoorCtrl.onPoleOrLine?.mode).toBe('wire');
    const mid = wirePointAt(cable.a, cable.b, cable.sag, 0.5);
    expect(mid.y).toBeLessThan(cable.a.y);

    // Walk along the cable span to the far pole.
    const dir = cable.poleAId === pole.id ? 1 : -1;
    for (let i = 0; i < 400 && outdoorCtrl.onPoleOrLine?.mode === 'wire'; i++) {
      outdoorCtrl.step(0.05, { moveX: 0, moveZ: 0, ahead: dir });
    }
    expect(outdoorCtrl.onPoleOrLine?.mode).toBe('pole');
    expect(outdoorCtrl.onPoleOrLine?.pole.id).not.toBe(pole.id);

    // Trying to cross the LIVE upper power line shocks the player and drops them off.
    expect(outdoorCtrl.crossWire(power.id)).toBe(false);
    expect(outdoorCtrl.takeLineHazard()?.kind).toBe('shock');
    expect(outdoorCtrl.onPoleOrLine).toBeNull();

    // When district power is cut, crossing the dead power wire succeeds!
    breakLine(g, `mains:${power.district}`, 'worn', { hours: 4 });
    expect(outdoorCtrl.climbPole(pole)).toBe(true);
    expect(outdoorCtrl.crossWire(power.id)).toBe(true);
    expect(outdoorCtrl.onPoleOrLine?.mode).toBe('wire');
    expect(outdoorCtrl.takeLineHazard()).toBeNull();
  });
});
