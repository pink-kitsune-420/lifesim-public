import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  BASE_HAIR_ZONES,
  DEFAULT_MODS,
  applyCharacterBodyHairSpec,
  applyElectrolysisSession,
  applyLaserHairReduction,
  bodyHairOf,
  characterRigPaletteOf,
  hairVisualStage,
  setBodyHairEnabled,
  setBodyHairPreset,
  setCycleMode,
  shaveHairZones,
  trimHairZones,
  waxHairZones,
} from '@lifesim/bundled';

function makeTestGame() {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  const scenarioId = content.scenarios.all()[0]!.id;
  const g = Game.create(content, scenarioId, {
    player: { name: 'Tester', age: 23, pronouns: 'they', visualLook: { hairColor: 'dark-brown', skin: 'fair' } },
    seed: 42,
  });
  applyCharacterBodyHairSpec(g, g.player.id, {
    name: 'Tester',
    age: 23,
    pronouns: 'they',
    bodyHairPreset: 'natural-full',
    bodyHairEnabled: true,
  });
  return g;
}

describe('Inclusive Body Hair Simulation (Phase 4)', () => {
  it('initializes all 7 Base anatomical zones and progresses smoothly via world clock ticks', () => {
    const g = makeTestGame();
    const me = g.player.id;
    const init = bodyHairOf(g, me);
    for (const z of BASE_HAIR_ZONES) {
      expect(init.zones[z]).toBeDefined();
    }

    // Shave legs smooth, verify stage is smooth, then advance 48 hours -> stubble!
    shaveHairZones(g, me, ['legs']);
    expect(hairVisualStage(bodyHairOf(g, me).zones.legs)).toBe('smooth');

    g.advance(48 * 60);
    const after48h = bodyHairOf(g, me).zones.legs!;
    expect(after48h.lengthMm).toBeGreaterThanOrEqual(0.35);
    expect(hairVisualStage(after48h)).toBe('stubble');

    // Advance another 14 days -> short/natural
    g.advance(14 * 24 * 60);
    const after16d = bodyHairOf(g, me).zones.legs!;
    expect(['short', 'natural']).toContain(hairVisualStage(after16d));
  });

  it('waxing pulls from root with ~11-day smooth delay while trimming sets clean target length', () => {
    const g = makeTestGame();
    const me = g.player.id;

    waxHairZones(g, me, ['legs'], 11);
    expect(hairVisualStage(bodyHairOf(g, me).zones.legs)).toBe('smooth');

    // After 5 days waxed zone stays smooth
    g.advance(5 * 24 * 60);
    expect(bodyHairOf(g, me).zones.legs!.lengthMm).toBe(0);
    expect(hairVisualStage(bodyHairOf(g, me).zones.legs)).toBe('smooth');

    // After another 9 days (14 days total), follicle tip has re-emerged and regrown
    g.advance(9 * 24 * 60);
    expect(bodyHairOf(g, me).zones.legs!.lengthMm).toBeGreaterThan(0.35);

    trimHairZones(g, me, ['arms'], 2.5);
    expect(bodyHairOf(g, me).zones.arms!.lengthMm).toBeCloseTo(2.5, 1);
  });

  it('modulates growth rates by HRT endocrine mode and exposes bodyHair on RigPalette', () => {
    const gE = makeTestGame();
    const gT = makeTestGame();
    shaveHairZones(gE, gE.player.id, ['chest', 'face']);
    shaveHairZones(gT, gT.player.id, ['chest', 'face']);
    setCycleMode(gE, gE.player.id, 'estrogen-hrt');
    setCycleMode(gT, gT.player.id, 'testosterone-hrt');

    gE.advance(5 * 24 * 60);
    gT.advance(5 * 24 * 60);

    expect(bodyHairOf(gT, gT.player.id).zones.chest!.lengthMm).toBeGreaterThan(bodyHairOf(gE, gE.player.id).zones.chest!.lengthMm);
    const pal = characterRigPaletteOf(gT, gT.player.id, 'casual', { dressState: 'basewear' });
    expect(pal.bodyHair?.zones.chest).toBeDefined();
  });

  it('models Laser contrast reduction and pigment-independent 100% permanent Electrolysis', () => {
    const g = makeTestGame();
    const me = g.player.id;

    // Laser on dark hair vs blonde hair shows pigment contrast sensitivity
    const darkLaser = applyLaserHairReduction(g, me, 'legs', { hairColorId: 'black', skinToneHex: '#f4cab5' });
    const blondeLaser = applyLaserHairReduction(g, me, 'arms', { hairColorId: 'blonde', skinToneHex: '#f4cab5' });
    expect(darkLaser.gain).toBeGreaterThan(blondeLaser.gain);
    expect(blondeLaser.lowContrastTip).toBe(true);

    // Electrolysis reaches 100% permanent zero regrowth regardless of hair/skin color
    applyElectrolysisSession(g, me, 'arms');
    applyElectrolysisSession(g, me, 'arms');
    const done = applyElectrolysisSession(g, me, 'arms');
    expect(done.complete).toBe(true);
    expect(bodyHairOf(g, me).zones.arms!.permanentReduction).toBe(1);

    // Advancing 30 days leaves electrolysis-cleared zone at 0 mm permanently
    g.advance(30 * 24 * 60);
    expect(bodyHairOf(g, me).zones.arms!.lengthMm).toBe(0);
    expect(hairVisualStage(bodyHairOf(g, me).zones.arms)).toBe('smooth');
  });

  it('supports No Body Hair Growth toggle and presets', () => {
    const g = makeTestGame();
    const me = g.player.id;
    setBodyHairEnabled(g, me, false);
    expect(bodyHairOf(g, me).enabled).toBe(false);
    g.advance(14 * 24 * 60);
    expect(bodyHairOf(g, me).zones.legs!.lengthMm).toBe(0);

    setBodyHairEnabled(g, me, true);
    setBodyHairPreset(g, me, 'heavy');
    expect(bodyHairOf(g, me).zones.chest!.naturalDensity).toBeGreaterThan(0.4);
  });
});
