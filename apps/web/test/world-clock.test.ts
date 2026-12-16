import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import {
  DAY_LENGTH_PRESETS,
  FAST_FORWARD_RATE_MIN_PER_SEC,
  TIME_RATE_PRESETS,
  WorldClockAccumulator,
  classifyTimedActionKind,
  createEphemeralGameMirror,
  gameMinutesPerRealSecond,
  isSkippableActionKind,
} from '../src/lib/world/world-clock';

describe('world clock & ephemeral multiplayer mirror', () => {
  it('computes accurate day-scale rates from 24 min up to 1:1 real-time (1440 min)', () => {
    expect(DAY_LENGTH_PRESETS).toContain(120);
    expect(DAY_LENGTH_PRESETS).toContain(1440);
    expect(TIME_RATE_PRESETS).toContain(0);
    expect(TIME_RATE_PRESETS).toContain(60);

    // 120 real minutes = 24 in-game hours => 1 in-game min per 5 real sec => 0.2 min/sec
    expect(gameMinutesPerRealSecond(120, 1)).toBeCloseTo(0.2, 6);
    expect(gameMinutesPerRealSecond(120, 10)).toBeCloseTo(2.0, 6);
    // 1:1 Real-Time (1440 min) => 1 in-game min per 60 real sec
    expect(gameMinutesPerRealSecond(1440, 1)).toBeCloseTo(1 / 60, 6);
    expect(FAST_FORWARD_RATE_MIN_PER_SEC).toBe(60);
  });

  it('accumulates fractional minutes into integer ticks cleanly', () => {
    const acc = new WorldClockAccumulator();
    expect(acc.step(1.0, 0.2)).toBe(0);
    expect(acc.step(2.0, 0.2)).toBe(0);
    expect(acc.step(2.0, 0.2)).toBe(1);
    expect(acc.step(10.0, 0.2)).toBe(2);
    acc.reset();
    expect(acc.step(1.0, 0.2)).toBe(0);
  });

  it('classifies sleeping & auto-working as skippable timed states', () => {
    expect(classifyTimedActionKind('core-life.sleep')).toBe('sleeping');
    expect(classifyTimedActionKind('work.shift')).toBe('auto-working');
    expect(classifyTimedActionKind('core-life.cook')).toBe('busy');
    expect(isSkippableActionKind('sleeping')).toBe(true);
    expect(isSkippableActionKind('auto-working')).toBe(true);
    expect(isSkippableActionKind('busy')).toBe(false);
  });

  it('isolates ephemeral MP mirror from Singleplayer Game state and ticks timed activities continuously', async () => {
    const { content } = loadMods(BUNDLED_MODS, [...DEFAULT_MODS]);
    const scenarioId = content.scenarios.all()[0]!.id;
    const spGame = Game.create(content, scenarioId, {
      player: { name: 'Alex', pronouns: 'they', age: 24 },
      seed: 42,
    });
    const spStartTime = spGame.world.time;
    const spStartEnergy = spGame.stat(spGame.player.id, 'need.energy');

    const mirror = createEphemeralGameMirror(spGame, 12 * 60 + 30, 'rain');
    expect(mirror.world.time).toBe(12 * 60 + 30);
    expect((mirror.world.flags.weather as { id?: string })?.id).toBe('rain');

    // Start a timed activity (Wait 60 min or Sleep) in the mirror without mutating SP
    const waitOpt = mirror.options().find((o) => o.actionId === 'core-life.wait' && o.enabled && o.minutes >= 15);
    expect(waitOpt).toBeTruthy();
    const handle = await mirror.beginTimedActivity(waitOpt!.key);
    expect('finish' in handle).toBe(true);
    if ('finish' in handle) {
      mirror.advance(handle.minutes, (s) => handle.tick(s));
      const res = handle.finish();
      expect(res.ok).toBe(true);
    }

    // Singleplayer Game MUST remain 100% untouched
    expect(spGame.world.time).toBe(spStartTime);
    expect(spGame.stat(spGame.player.id, 'need.energy')).toBe(spStartEnergy);
    expect(mirror.world.time).toBeGreaterThan(12 * 60 + 30);
  });
});
