import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BIOLOGY_PRESET_LIST,
  PERCEPTION_CHANNEL_LIST,
  TACTILE_CURVE_LIST,
  BUNDLED_MODS,
  DEFAULT_MODS,
  applyBodyZoneTraining,
  biologyProfileOf,
  bodyConditioningOf,
  divergentNeedSummaryOf,
  evaluateTactileSensation,
  evaluateThermoregulation,
  generatePerceptionObservations,
  sensoryProfileOf,
  setBiologyProfile,
  setSensoryProfile,
  syntheticTrainingStateOf,
} from '@lifesim/bundled';

function createGame(seed = 42) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  return Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Tester', pronouns: 'they', age: 24 },
  });
}

describe('Trait-Composable Biology Profiles & Universal Sensory Perception / Feel Engine', () => {
  it('prevents organic muscle hypertrophy on Synthetic Androids unless canSimulateMyomerHypertrophy is enabled, advancing Servo/Firmware/Slots instead', () => {
    const g = createGame();
    const who = g.player.id;

    // Switch to Synthetic Android (hasOrganicMuscleGrowth = false, canSimulateMyomerHypertrophy = false)
    const androidProfile = setBiologyProfile(g, who, { presetId: 'synthetic-android' });
    expect(androidProfile.hasOrganicMuscleGrowth).toBe(false);
    expect(androidProfile.canSimulateMyomerHypertrophy).toBe(false);
    expect(androidProfile.usesBatteryNotFood).toBe(true);
    expect(androidProfile.circulatoryFluidId).toBe('cyan-synth-coolant');

    const beforeCond = bodyConditioningOf(g, who);
    const beforeQuadsLevel = beforeCond.quads!.level;
    const beforeServo = syntheticTrainingStateOf(g, who).servoCalibration;

    const trainRes = applyBodyZoneTraining(g, who, ['quads', 'core'], { intensity: 1.5 });
    expect(trainRes.syntheticTrainingApplied).toBe(true);

    const afterCond = bodyConditioningOf(g, who);
    const afterSynth = syntheticTrainingStateOf(g, who);
    // Crucial rule: robots do NOT gain organic muscle bulk by default
    expect(afterCond.quads!.level).toBe(beforeQuadsLevel);
    expect(afterSynth.servoCalibration).toBeGreaterThan(beforeServo);
    expect(afterSynth.firmwareOptimization).toBeGreaterThan(0);

    // Push past 40 combined calibration+firmware to verify Modular Upgrade Slot unlock
    for (let i = 0; i < 8; i++) applyBodyZoneTraining(g, who, ['core'], { intensity: 1.5 });
    expect(syntheticTrainingStateOf(g, who).modularUpgradeSlots).toBeGreaterThanOrEqual(3);

    // Explicit opt-in: enable Myomer Simulation -> now organic hypertrophy proceeds cleanly
    setBiologyProfile(g, who, { canSimulateMyomerHypertrophy: true });
    const resWithMyomer = applyBodyZoneTraining(g, who, ['quads'], { intensity: 1.5 });
    expect(resWithMyomer.syntheticTrainingApplied).toBeUndefined();
    expect(bodyConditioningOf(g, who).quads!.level).toBeGreaterThan(beforeQuadsLevel);
  });

  it('evaluates divergent biology presets, ectothermic thermoregulation, 7 perception channels, and 8 tactile feel curves', () => {
    expect(BIOLOGY_PRESET_LIST.length).toBe(6);
    expect(PERCEPTION_CHANNEL_LIST.length).toBe(7);
    expect(TACTILE_CURVE_LIST.length).toBe(8);

    const g = createGame(99);
    const who = g.player.id;

    // Ectotherm sluggish when cold, boosted when basking
    const ecto = setBiologyProfile(g, who, { presetId: 'genetically-altered-ectotherm' });
    const coldTherm = evaluateThermoregulation(ecto, 13, 0.2);
    const warmTherm = evaluateThermoregulation(ecto, 33, 0.2);
    expect(warmTherm.staminaMult).toBeGreaterThan(coldTherm.staminaMult);

    // Slime summary
    setBiologyProfile(g, who, { presetId: 'slime-gelatinous' });
    const slimeSummary = divergentNeedSummaryOf(g, who);
    expect(slimeSummary.profile.reformsGelMass).toBe(true);
    expect(slimeSummary.metrics.some((m) => m.id === 'gelMass')).toBe(true);

    // 7 Perception channels generate distinct environmental observations
    const allChannels = PERCEPTION_CHANNEL_LIST.map((c) => c.id);
    const sp = setSensoryProfile(g, who, {
      activeChannels: allChannels,
      feelCurve: 'cybernetic-haptic-bus',
      sensitivityPct: 120,
    });
    expect(sensoryProfileOf(g, who).activeChannels.length).toBe(7);
    const cues = generatePerceptionObservations(sp, { ambientTempC: 27, npcCount: 2, activeDevices: 3, inWaterOrRain: true });
    expect(cues.length).toBe(7);

    // Tactile curve differentiation
    const synthFeel = evaluateTactileSensation(sp, { modality: 'vibration', intensity01: 0.8 });
    const lowSens = evaluateTactileSensation(
      { activeChannels: ['standard-vision'], feelCurve: 'low-sensitivity-synthetic', sensitivityPct: 100 },
      { modality: 'vibration', intensity01: 0.8 },
    );
    expect(synthFeel.effectiveIntensity).toBeGreaterThan(lowSens.effectiveIntensity);
    expect(biologyProfileOf(g, who).presetId).toBe('slime-gelatinous');
  });
});
