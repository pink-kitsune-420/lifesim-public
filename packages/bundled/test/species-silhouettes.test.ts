import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec, statureProfileFor } from '../src/pose-rig';

const opts = { age: 24, dressState: 'clothed' as const, bodyFrame: 'feminine' };
const pal = (spec: Record<string, string>) => rigPaletteFromVisualSpec(spec, opts);

describe('species silhouettes', () => {
  it('each kit reads differently from a human of the same settings', () => {
    const human = pal({ speciesModel: 'human' });
    const wolf = pal({ speciesModel: 'anthro-canine' });
    const cat = pal({ speciesModel: 'anthro-feline' });
    const bull = pal({ speciesModel: 'anthro-bovine' });
    const bird = pal({ speciesModel: 'anthro-avian' });
    const mouse = pal({ speciesModel: 'anthro-mouse' });
    // Lupine broad, feline slender, bovine heavy with a thick short neck.
    expect(wolf.shoulderScale!).toBeGreaterThan(human.shoulderScale!);
    expect(cat.buildScale!).toBeLessThan(human.buildScale!);
    expect(cat.buildScale!).toBeLessThan(wolf.buildScale!);
    expect(bull.buildScale!).toBeGreaterThan(wolf.buildScale!);
    expect(bull.neckPct!).toBeGreaterThan(110);
    expect(bull.neckLenPct!).toBeLessThan(100);
    // Avian light with a long neck; small mammals compact.
    expect(bird.neckLenPct!).toBeGreaterThan(110);
    expect(bird.buildScale!).toBeLessThan(human.buildScale!);
    expect(mouse.heightScale!).toBeLessThan(human.heightScale!);
  });

  it('heritage builds: orcs heavy with big hands, elves tall and slender, goblins with big hands', () => {
    const human = pal({ speciesModel: 'human' });
    const orc = pal({ speciesModel: 'orc' });
    const elf = pal({ speciesModel: 'elf' });
    const goblin = pal({ speciesModel: 'goblin' });
    expect(orc.buildScale!).toBeGreaterThan(human.buildScale!);
    expect(orc.handPct!).toBeGreaterThan(100);
    expect(elf.heightScale!).toBeGreaterThan(human.heightScale!);
    expect(elf.buildScale!).toBeLessThan(human.buildScale!);
    expect(goblin.handPct!).toBeGreaterThan(pal({ speciesModel: 'gnome' }).handPct!);
  });

  it("the Animal look's Human level keeps human proportions; heritage species keep theirs with any head", () => {
    expect(statureProfileFor({ speciesModel: 'anthro-equine', headMorph: 'human' })).toBeUndefined();
    expect(statureProfileFor({ speciesModel: 'anthro-equine' })).toBeDefined();
    expect(statureProfileFor({ speciesModel: 'orc', headMorph: 'human' })).toBeDefined();
    const human = pal({ speciesModel: 'human' });
    const humanLookHorse = pal({ speciesModel: 'anthro-equine', headMorph: 'human' });
    expect(humanLookHorse.heightScale).toBe(human.heightScale);
    expect(humanLookHorse.buildScale).toBe(human.buildScale);
  });

  it('authored settings still move the body inside a species profile', () => {
    const base = pal({ speciesModel: 'anthro-avian', neckLenPct: '100' });
    const longer = pal({ speciesModel: 'anthro-avian', neckLenPct: '110' });
    expect(longer.neckLenPct!).toBeGreaterThan(base.neckLenPct!);
    const wider = pal({ speciesModel: 'anthro-feline', waistPct: '120' });
    expect(wider.waistScale!).toBeGreaterThan(pal({ speciesModel: 'anthro-feline' }).waistScale!);
  });
});
