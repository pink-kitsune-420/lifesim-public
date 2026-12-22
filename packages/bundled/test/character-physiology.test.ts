import { Game, loadMods } from '@lifesim/engine';
import { infect, ailmentOf } from '@lifesim/mod-health';
import { it, expect } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  biologyProfileOf,
  setBiologyProfile,
  setPlayerVisualLook,
  characterRigPaletteOf,
  abdominalPlan,
  respiratoryPlan,
  repairPlan,
  applyFirstAid,
  medicalOverviewReport,
  stepCharacterMedicalHour,
  inflictLocalizedInjury,
  contractAcuteAilment,
  configureDigestion,
  digestionOf,
  ingestPortion,
  chargeOrgans,
  storedMass,
  allMarkKinds,
  encodeMark,
  decodeMark,
  visibleMarks,
  healing,
  acceptsMark,
  type SkinMark,
} from '../src';
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
function start(look: Record<string, string> = {}) {
  const g = Game.create(content, 'city.new-in-town', { seed: 77, player: { name: 'Jo', pronouns: 'they', age: 25 } });
  const id = g.player.id;
  setPlayerVisualLook(g, look);
  return { g, id };
}
const android = { speciesModel: 'synthetic-android' };
const mark: SkinMark = { kind: 'cut', color: '#c76a51', size: 42, angle: 32, point: [0.2, 1.6, 0.4], normal: [0, 0, 1], days: 10 };
it('resolves saved profile and individual organ overrides independently', () => {
  const { g, id } = start(android);
  expect(biologyProfileOf(g, id).hasOrganicMetabolism).toBe(false);
  expect(abdominalPlan(characterRigPaletteOf(g))).toBe('processor');
  setBiologyProfile(g, id, { presetId: 'cyborg-hybrid' });
  expect(respiratoryPlan(characterRigPaletteOf(g))).toMatchObject({ pump: 'cyber', exchange: 'biological', medium: 'blood' });
  setPlayerVisualLook(g, { ...android, pumpType: 'fusion', lungType: 'bionic', abdominalType: 'enhanced' });
  expect(respiratoryPlan(characterRigPaletteOf(g))).toMatchObject({ pump: 'fusion', exchange: 'bionic' });
  configureDigestion(g, id, { enabled: true });
  expect(digestionOf(g, id)).toMatchObject({ synthetic: false, wiring: { stomach: 'cell', intestine: 'cell' } });
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});
it('keeps malformed preset names, booleans and transient commands out of the resolved profile', () => {
  const { g, id } = start();
  g.setFlag(id, 'biologyProfile', { presetId: 'constructor', usesBatteryNotFood: 'yes', organOverrides: [false] });
  expect(biologyProfileOf(g, id)).toMatchObject({ presetId: 'biological-human', usesBatteryNotFood: false, organOverrides: [] });
  expect(setBiologyProfile(g, id, { presetId: 'synthetic-android', applyPresetDefaults: true })).not.toHaveProperty('applyPresetDefaults');
});
it('keeps mechanical damage until service or self repair and routes the older injury system through the same care', () => {
  const { g, id } = start(android);
  expect(infect(g, id, 'flu')).toBe(false);
  expect(contractAcuteAilment(g, id, 'ail.common-cold').ok).toBe(false);
  expect(infect(g, id, 'sprain')).toBe(true);
  expect(ailmentOf(g, id, 'sprain')).toBeNull();
  const progress = () => medicalOverviewReport(g, id).activeInjuries[0]?.injury.healProgress;
  stepCharacterMedicalHour(g, id, 6);
  expect(progress()).toBe(0);
  expect(applyFirstAid(g, id, 'calves', 'ice').ok).toBe(false);
  expect(applyFirstAid(g, id, 'calves', 'repair').ok).toBe(true);
  expect(progress()).toBe(35);
  setPlayerVisualLook(g, { ...android, repairAbility: 'self-repair' });
  stepCharacterMedicalHour(g, id, 5);
  expect(progress()).toBeGreaterThan(35);
  stepCharacterMedicalHour(g, id, 50);
  expect(progress()).toBeUndefined();
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});
it('distinguishes matched prostheses from an ambiguous side and preserves tick progress while caring', () => {
  const { g, id } = start({ leftArmSlot: 'bionic-matte', rightArmSlot: 'bionic-chrome' });
  inflictLocalizedInjury(g, id, 'inj.wrist-sprain');
  inflictLocalizedInjury(g, id, 'inj.ankle-sprain');
  stepCharacterMedicalHour(g, id, 2);
  const progress = () => medicalOverviewReport(g, id).state.injuries;
  expect(progress().forearms?.healProgress).toBe(0);
  setPlayerVisualLook(g, { leftArmSlot: 'bionic-matte' });
  g.advance(180 - (g.world.time % 180) - 3);
  const prior = progress().calves!.healProgress;
  expect(applyFirstAid(g, id, 'forearms', 'wrap').ok).toBe(true);
  expect(progress().calves!.healProgress).toBeGreaterThan(prior);
});
it('pauses exhausted synthetic modules without destroying food and resumes after charging', () => {
  const { g, id } = start(android);
  configureDigestion(g, id, { enabled: true });
  g.advance(1700);
  ingestPortion(g, id, { solids: 100 });
  g.advance(120);
  const stalled = digestionOf(g, id)!;
  expect(stalled.bus.wh).toBe(0);
  expect(stalled.stomach.solids).toBe(100);
  chargeOrgans(g, id);
  g.advance(60);
  const s = digestionOf(g, id)!;
  expect(s.stomach.solids).toBeLessThan(100);
  expect(storedMass(s) + s.recovered + s.absorbed + s.discharged).toBeCloseTo(100, 7);
  expect(s.bus.wh + s.spentWh).toBeCloseTo(480 + s.externalWh + s.recoveredWh, 6);
  setPlayerVisualLook(g, { speciesModel: 'skeleton' });
  expect(digestionOf(g, id)?.enabled).toBe(false);
  configureDigestion(g, id, { enabled: true });
  expect(digestionOf(g, id)?.enabled).toBe(false);
  expect(digestionOf(Game.load(content, g.save()).game, id)).toEqual(digestionOf(g, id));
});
it('keeps the compact wire format and independent clocks for conditions and dressings', () => {
  for (const kind of allMarkKinds) {
    const code = encodeMark({ ...mark, kind, anchor: { part: 'extension', face: 65535, b: 0, c: 1, host: 1295 } });
    expect(code.length).toBeLessThanOrEqual(48);
    expect(decodeMark(code)?.kind).toBe(kind);
  }
  const entries = visibleMarks(
    {
      skinMark1: encodeMark({ ...mark, kind: 'freckles' }),
      skinMark2: encodeMark({ ...mark, kind: 'bruise' }),
      skinMark3: encodeMark({ ...mark, kind: 'gauze' }),
    },
    14400,
  );
  expect(entries.map((x) => x.days)).toEqual([10, 20, 10]);
  expect(healing(entries[1]!)).toMatchObject({ opening: 0, pigment: 0 });
  expect(healing(entries[2]!)).toMatchObject({ opening: 0, pigment: 1 });
});
it('keeps healing, skin substrate and pigmentation independent', () => {
  const slow = repairPlan({ repairAbility: 'slow' }),
    fast = repairPlan({ repairAbility: 'rapid' }),
    self = repairPlan({ ...android, repairAbility: 'self-repair' });
  expect(healing({ ...mark, repair: slow }).opening).toBeGreaterThan(healing({ ...mark, repair: fast }).opening);
  expect(healing({ ...mark, repair: fast }, 'rigid').opening).toBe(1);
  expect(healing({ ...mark, repair: self }, 'rigid')).toEqual({ pigment: 0, redness: 0, opening: 0 });
  expect(healing({ ...mark, repair: self, kind: 'piercing' }, 'rigid').opening).toBe(1);
  expect(acceptsMark('acne', 'skin', self)).toBe(false);
  expect(acceptsMark('bruise', 'skin', repairPlan({ lungType: 'radiator' }))).toBe(false);
  expect(acceptsMark('mole', 'skin', slow)).toBe(true);
  expect(acceptsMark('scuff', 'steel', slow)).toBe(true);
  expect(acceptsMark('clouding', 'translucent-gel')).toBe(true);
});
