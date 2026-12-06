import { describe, expect, it } from 'vitest';
import { loadMods, pauseLook, PAUSE_SECTIONS, PLAIN_LOOK, SLOTS, type ModDefinition } from '../src';

// T-1406: the pause screen's look and section names come from the setting.
const satchel: ModDefinition = {
  id: 'period',
  name: 'A period setting',
  version: '1.0.0',
  tags: ['setting'],
  setup(api) {
    api.look({
      id: 'period.satchel',
      title: 'Satchel',
      icon: 'bag',
      frame: 'satchel',
      font: 'serif',
      names: { people: 'Acquaintances', journal: 'Diary', money: 'Purse', jobs: 'Work' },
    });
  },
};

describe('T-1406: the pause screen dressed by the setting', () => {
  it('with no look, a plain pause screen with every section under its own name', () => {
    const { look, sections } = pauseLook(undefined);
    expect(look).toBe(PLAIN_LOOK);
    expect(sections.map((s) => s.id)).toEqual([...PAUSE_SECTIONS]);
    expect(sections.map((s) => s.label)).toEqual(['Me', 'Goals', 'People', 'Journal', 'Money', 'Jobs', 'Settings']);
  });

  it('a setting with another look renames the sections it names, and only those', () => {
    const content = loadMods([satchel], ['period']).content;
    const { look, sections } = pauseLook(content.looks.all().at(-1));
    expect(look.title).toBe('Satchel');
    expect(sections.map((s) => s.label)).toEqual(['Me', 'Goals', 'Acquaintances', 'Diary', 'Purse', 'Work', 'Settings']);
  });

  it('the old slot names still reach the same sections', () => {
    expect(SLOTS.you).toBe(SLOTS.me);
    expect(SLOTS.game).toBe(SLOTS.settings);
  });
});
