import { describe, expect, it } from 'vitest';
import { buildMenu, MENU_NOW, shortLabel, trendOf, type ActionOption } from '../src';

// T-1201: a short menu: Now, then More / Not yet / Go somewhere folded.
const opt = (label: string, category: string, extra: Partial<ActionOption> = {}): ActionOption => ({
  key: label,
  actionId: label,
  label,
  category,
  minutes: 15,
  enabled: true,
  listed: true,
  ...extra,
});
const ORDER = ['Work', 'Order', 'Needs', 'Shop', 'Leisure', 'Phone', 'Time'];

describe('the menu', () => {
  it('what is pressing comes first, then a way to wait; the rest folds', () => {
    const m = buildMenu(
      [
        opt('Wait 15 min', 'Time'),
        opt('Wait an hour', 'Time'),
        opt('Watch TV', 'Leisure'),
        opt('Eat noodles', 'Needs', { urgency: 0.6 }),
        opt('Sleep until rested', 'Needs', { urgency: 0.9 }),
        opt('Take a shower', 'Needs', { urgency: 0.1 }),
        opt('Put €50 into savings', 'Phone'),
        opt('Move flat', 'Phone', { enabled: false, reason: 'You need €690.' }),
        opt('Walk to the park', 'Travel'),
        opt('Walk to the café', 'Travel'),
        opt('Chat with Mara', 'Social', { target: 'mara' }),
        opt('Talk dialog line', 'Talk', { listed: false }),
      ],
      ORDER,
    );
    expect(m.now.map((o) => o.label)).toEqual(['Sleep until rested', 'Eat noodles', 'Wait 15 min']);
    expect(m.more.map(([c, os]) => [c, os.map((o) => o.label)])).toEqual([
      ['Needs', ['Take a shower']],
      ['Leisure', ['Watch TV']],
      ['Phone', ['Put €50 into savings']],
      ['Time', ['Wait an hour']],
    ]);
    expect(m.notYet.map((o) => [o.label, o.reason])).toEqual([['Move flat', 'You need €690.']]);
    expect(m.travel).toHaveLength(2);
    // Now (3) + More + Not yet + Go somewhere.
    expect(m.visible).toBe(6);
  });

  it('nothing pressing: the first things here, then a way to wait', () => {
    const m = buildMenu(
      [
        opt('Wait 15 min', 'Time'),
        opt('Quit your job', 'Work', { urgency: -1 }),
        opt('Order coffee', 'Order'),
        opt('Order pastry', 'Order'),
        opt('Order sandwich', 'Order'),
        opt('Watch TV', 'Leisure'),
      ],
      ORDER,
    );
    expect(m.now.map((o) => o.label)).toEqual(['Order coffee', 'Order pastry', 'Wait 15 min']);
    expect(m.now.length).toBeLessThanOrEqual(MENU_NOW);
  });

  it('short labels under a person: no repeated name', () => {
    expect(shortLabel('Hang out with Mara Kovač', 'Mara Kovač', 'her')).toBe('Hang out');
    expect(shortLabel('Go on a date with Mara Kovač (€15)', 'Mara Kovač', 'her')).toBe('Go on a date (€15)');
    expect(shortLabel('Ask Mara Kovač out', 'Mara Kovač', 'her')).toBe('Ask her out');
    expect(shortLabel('Offer to help Mara Kovač out this week', 'Mara Kovač', 'her')).toBe('Offer to help her out this week');
    expect(shortLabel('Talk to Tomasz Lenz', 'Tomasz Lenz', 'him')).toBe('Talk');
    expect(shortLabel('Introduce yourself', 'Mara Kovač', 'her')).toBe('Introduce yourself');
  });
});

describe('trends (T-1202)', () => {
  it('compares now with an hour ago; small moves and no history say nothing', () => {
    const s = [
      { t: 0, v: 60 },
      { t: 30, v: 58 },
      { t: 60, v: 55 },
    ];
    expect(trendOf(s, { t: 60, v: 55 })).toBe('down');
    expect(trendOf(s, { t: 90, v: 70 })).toBe('up');
    expect(trendOf(s, { t: 90, v: 57 })).toBeNull();
    expect(trendOf([{ t: 50, v: 90 }], { t: 60, v: 10 })).toBeNull();
  });
});
