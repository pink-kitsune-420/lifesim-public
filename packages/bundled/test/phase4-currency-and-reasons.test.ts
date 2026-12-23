import { describe, expect, it } from 'vitest';
import { BUILTIN_CURRENCIES, DEFAULT_CURRENCY, Game, formatMoney, loadMods, money, setActiveCurrency, stripCurrencySuffix } from '@lifesim/engine';
import { cafeActivities, describePledge } from '@lifesim/mod-social';
import { CAFE_BREAK, HANG_OUT_STORY, cafeBoardChoice } from '../../../mods/social/src/outings';
import { DRAMA_STORIES } from '@lifesim/mod-drama';
import { writeDay } from '@lifesim/mod-diary';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const USD = BUILTIN_CURRENCIES.find((c) => c.id === 'usd')!;
const JPY = BUILTIN_CURRENCIES.find((c) => c.id === 'jpy')!;
const GOLD = BUILTIN_CURRENCIES.find((c) => c.id === 'gold')!;

describe('Phase 4 multi-currency parity and disabled-reason contracts', () => {
  it('formats compact and grouped money values across EUR, USD, JPY, and Gold', () => {
    expect(formatMoney(20, DEFAULT_CURRENCY)).toBe('€20.00');
    expect(formatMoney(20, DEFAULT_CURRENCY, { compact: true })).toBe('€20');
    expect(formatMoney(2.9, DEFAULT_CURRENCY, { compact: true })).toBe('€2.90');
    expect(formatMoney(1000, DEFAULT_CURRENCY, { grouped: true })).toBe('€1,000.00');

    expect(formatMoney(20, USD, { compact: true })).toBe('$20');
    expect(formatMoney(1000, USD, { grouped: true })).toBe('$1,000.00');

    expect(formatMoney(20, JPY, { compact: true, grouped: true })).toBe('¥3,000');
    expect(formatMoney(12, GOLD, { compact: true })).toBe('12 gp');

    try {
      setActiveCurrency(USD);
      expect(money(35, { compact: true })).toBe('$35');
      expect(stripCurrencySuffix('Coffee (€3)')).toBe('Coffee');
      expect(stripCurrencySuffix('Coffee ($3.50)')).toBe('Coffee');
      expect(stripCurrencySuffix('Coffee (¥450)')).toBe('Coffee');
      expect(stripCurrencySuffix('Potion (12 gp)')).toBe('Potion');
    } finally {
      setActiveCurrency(DEFAULT_CURRENCY);
    }
  });

  it('renders non-Euro currencies cleanly across aspirations, diary, social, drama, and style', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);

    const runChecks = (expectedSymbol: string) => {
      const g = Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      const savingsGoal = g.content.customRegistry<{ id: string; label: string }>('aspirations')?.get('savings');
      expect(savingsGoal?.label).toContain(expectedSymbol);
      expect(savingsGoal?.label).not.toContain('€');

      const laundry = g.content.actions.get('style.laundry');
      expect(laundry?.description).toContain(expectedSymbol);
      expect(laundry?.description).not.toContain('€');

      expect(cafeActivities[0]!.label).toContain(expectedSymbol);
      expect(cafeActivities[0]!.label).not.toContain('€');

      const cafeStart = CAFE_BREAK.steps.start!.choices.find((c) => c.id === 'coffee')!;
      const cafeLabel = typeof cafeStart.label === 'function' ? cafeStart.label({} as never) : cafeStart.label;
      expect(cafeLabel).toContain(expectedSymbol);
      expect(cafeLabel).not.toContain('€');

      const hangStart = HANG_OUT_STORY.steps.start!.choices.find((c) => c.id === 'coffee')!;
      const hangLabel = typeof hangStart.label === 'function' ? hangStart.label({} as never) : hangStart.label;
      expect(hangLabel).toContain(expectedSymbol);
      expect(hangLabel).not.toContain('€');

      const pledgeDesc = describePledge(g, {
        id: 'repay:p:n:0',
        kind: 'repay',
        by: 'player',
        to: 'npc',
        amount: 20,
        made: 0,
        due: 7 * 1440,
        status: 'open',
      });
      expect(pledgeDesc).toContain(expectedSymbol);
      expect(pledgeDesc).not.toContain('€');

      const burstPipe = DRAMA_STORIES.find((s) => s.id === 'drama.burst-pipe')!;
      const plumber = burstPipe.steps.start!.choices.find((c) => c.id === 'emergency')!;
      const plumberLabel = typeof plumber.label === 'function' ? plumber.label({} as never) : plumber.label;
      expect(plumberLabel).toContain(expectedSymbol);
      expect(plumberLabel).not.toContain('€');

      g.emit('stats.set', { who: g.player.id, values: { money: 0 } });
      const unavailable = plumber.available?.({ game: g, actor: g.player, vars: {} } as never);
      expect(typeof unavailable).toBe('string');
      expect(String(unavailable)).toContain(expectedSymbol);
      expect(String(unavailable)).not.toContain('€');

      g.emit('stats.set', { who: g.player.id, values: { money: 25 } });
      const diaryEntry = writeDay(g, 0, 0);
      expect(diaryEntry.text).toContain(expectedSymbol);
      expect(diaryEntry.text).not.toContain('€');
      expect(diaryEntry.recap).toContain(expectedSymbol);
      expect(diaryEntry.recap).not.toContain('€');
    };

    try {
      setActiveCurrency(USD);
      runChecks('$');
      setActiveCurrency(JPY);
      runChecks('¥');
    } finally {
      setActiveCurrency(DEFAULT_CURRENCY);
    }
  });

  it('returns an explicit string reason from cafeBoardChoice.available when checkers is missing', () => {
    const noCheckersMods = DEFAULT_MODS.filter((id) => id !== 'activities');
    const { content } = loadMods(BUNDLED_MODS, noCheckersMods);
    const g = Game.create(content, 'city.new-in-town', { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    const res = cafeBoardChoice.available({ game: g, actor: g.player, vars: {} } as never);
    expect(typeof res).toBe('string');
    expect(String(res).length).toBeGreaterThan(0);
  });
});
