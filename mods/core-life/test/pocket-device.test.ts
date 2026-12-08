import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  addPlayerDiaryNote,
  phoneOf,
  placeQuickCall,
  playerDiaryNotesOf,
  sendInteractiveText,
  snapDevicePhoto,
} from '@lifesim/bundled';
import {
  BUILTIN_POCKET_DEVICES,
  equipmentDefs,
  hasDeviceCapability,
  hasEquipmentTag,
  pocketDeviceReport,
  pocketDevicesRegistry,
  registerPocketDevice,
} from '../src/index';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content: cityContent } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const { content: townContent } = loadMods(BUNDLED_MODS, [...OFFLINE_MODS.filter((id) => id !== 'city'), 'town']);

function startScenario(scenario: string, seed = 42) {
  const activeContent = scenario.startsWith('town.') ? townContent : cityContent;
  return {
    content: activeContent,
    game: Game.create(activeContent, scenario, {
      seed,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    }),
  };
}

describe('universal modular pocket device registry & capabilities', () => {
  it('starts modern worlds with a budget smartphone covering basic apps but locking markets/camera/remote-work', () => {
    for (const scenario of ['city.new-in-town', 'town.cottage']) {
      const { game: g, content: activeContent } = startScenario(scenario);
      expect(g.has('player', 'budget-smartphone')).toBe(1);
      const rep = pocketDeviceReport(g, 'player');
      expect(rep.activeDevice?.id).toBe('budget-smartphone');
      expect(rep.activeDevice?.frame).toBe('smartphone');
      expect(rep.activeDevice?.shortLabel).toBe('Phone');
      expect(rep.activeDevice?.tier).toBe(1);
      expect(rep.hasCapability('messages')).toBe(true);
      expect(rep.hasCapability('contacts')).toBe(true);
      expect(rep.hasCapability('journal')).toBe(true);
      expect(rep.hasCapability('banking')).toBe(true);
      expect(rep.hasCapability('jobs')).toBe(true);
      expect(rep.hasCapability('web')).toBe(true);
      expect(rep.hasCapability('markets')).toBe(false);
      expect(rep.hasCapability('camera')).toBe(false);
      expect(rep.hasCapability('remote-work')).toBe(false);
      expect(rep.recommendedUpgrade?.id).toBe('midrange-smartphone');
      expect(rep.unlockHint('markets')).toContain('Midrange Smartphone');
      expect(rep.unlockHint('markets')).toContain('Refurbished Laptop');
      expect(Game.replay(activeContent, g.log).world).toEqual(g.world);
    }
  });

  it('upgrades capabilities seamlessly through midrange, flagship, or auxiliary laptop synergy', () => {
    const { game: g } = startScenario('city.new-in-town');

    // Buying a Midrange Smartphone unlocks markets + mobile street photography
    g.give('player', 'midrange-smartphone', 1);
    expect(pocketDeviceReport(g, 'player').activeDevice?.id).toBe('midrange-smartphone');
    expect(hasDeviceCapability(g, 'player', 'markets')).toBe(true);
    expect(hasDeviceCapability(g, 'player', 'camera')).toBe(true);
    expect(hasEquipmentTag(g, 'player', 'can:photograph')).toBe(true);
    expect(hasDeviceCapability(g, 'player', 'remote-work')).toBe(false);

    // Flagship Smartphone unlocks remote-work (can:freelance) and cloud-sync
    g.give('player', 'flagship-smartphone', 1);
    expect(pocketDeviceReport(g, 'player').activeDevice?.id).toBe('flagship-smartphone');
    expect(hasDeviceCapability(g, 'player', 'remote-work')).toBe(true);
    expect(hasDeviceCapability(g, 'player', 'cloud-sync')).toBe(true);
    expect(hasEquipmentTag(g, 'player', 'can:freelance')).toBe(true);

    // Dropping upgrades back down to only budget-smartphone + owning a laptop also unlocks markets & remote-work
    g.give('player', 'midrange-smartphone', -1);
    g.give('player', 'flagship-smartphone', -1);
    expect(hasDeviceCapability(g, 'player', 'markets')).toBe(false);
    g.give('player', 'laptop', 1);
    const auxRep = pocketDeviceReport(g, 'player');
    expect(auxRep.activeDevice?.id).toBe('budget-smartphone');
    expect(auxRep.auxItems.some((a) => a.id === 'laptop')).toBe(true);
    expect(auxRep.hasCapability('markets')).toBe(true);
    expect(auxRep.hasCapability('remote-work')).toBe(true);
  });

  it('degrades gracefully when the player sells or drops their smartphone', () => {
    const { game: g } = startScenario('city.new-in-town');
    g.give('player', 'budget-smartphone', -1);
    const rep = pocketDeviceReport(g, 'player');
    expect(rep.activeDevice).toBeNull();
    expect(rep.legacyNeedsRestore).toBe(false); // intentionally removed after starter grant
    expect(rep.hasCapability('messages')).toBe(false);
    expect(rep.hasCapability('web')).toBe(false);
    expect(rep.hasCapability('markets')).toBe(false);
    expect(rep.unlockHint('web')).toContain('Budget Smartphone');
  });

  it('keeps non-modern archetypes separate from modern gear shops and allows custom setting devices', () => {
    const { game: g } = startScenario('city.new-in-town');
    const reg = pocketDevicesRegistry(g)!;
    expect(reg.all().length).toBeGreaterThanOrEqual(BUILTIN_POCKET_DEVICES.length);

    const eqReg = equipmentDefs(g)!;
    expect(eqReg.get('pocket-diary')?.price).toBe(8);
    expect(eqReg.get('pocket-diary')?.soldAt).toBe('gear');
    expect(reg.get('pocket-diary')?.frame).toBe('ledger');
    expect(reg.get('pocket-diary')?.capabilities).toEqual(['journal']);
    expect(eqReg.get('pocket-ledger')?.soldAt).toBe('stationery');
    expect(reg.get('pocket-ledger')?.frame).toBe('ledger');
    expect(reg.get('pocket-ledger')?.shortLabel).toBe('Ledger');
    expect(reg.get('travelers-grimoire')?.soldAt).toBe('arcane');
    expect(reg.get('travelers-grimoire')?.frame).toBe('grimoire');
    expect(reg.get('travelers-grimoire')?.shortLabel).toBe('Grimoire');
    expect(eqReg.get('wrist-commlink')?.soldAt).toBe('cyber-gear');
    expect(reg.get('wrist-commlink')?.frame).toBe('commlink');
    expect(eqReg.get('budget-smartphone')?.soldAt).toBe('gear');

    const customSciFiMod: ModDefinition = {
      id: 'test-scifi',
      name: 'Test Sci-Fi',
      version: '1.0.0',
      requires: { 'core-life': '^0.3.0' },
      setup(api) {
        registerPocketDevice(api, {
          id: 'neural-pad',
          label: 'Neural Slate',
          shortLabel: 'Slate',
          frame: 'commlink',
          tier: 2,
          price: 310,
          soldAt: 'cyber-gear',
          description: 'Zero-latency neural slate.',
          capabilities: ['messages', 'contacts', 'journal', 'banking', 'markets', 'web'],
          customApps: [{ id: 'scanner', label: 'Bio-Scan', summary: 'Handheld vitals scanner' }],
          eras: ['sci-fi'],
        });
      },
    };
    const customBundle = loadMods([...BUNDLED_MODS, customSciFiMod], [...OFFLINE_MODS, 'test-scifi']).content;
    const g2 = Game.create(customBundle, 'city.new-in-town', { seed: 7, player: { name: 'Nova', pronouns: 'she', age: 22 } });
    expect(pocketDevicesRegistry(g2)?.get('neural-pad')?.label).toBe('Neural Slate');
    expect(pocketDevicesRegistry(g2)?.get('neural-pad')?.customApps?.[0]?.id).toBe('scanner');
  });

  it('supports interactive texting, quick calling, and snapping photos via @lifesim/mod-phone with exact replay', () => {
    const fullContent = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    ).content;
    const g = Game.create(fullContent, 'city.new-in-town', {
      seed: 19,
      player: { name: 'Alex', pronouns: 'they', age: 25 },
    });
    const npcId = Object.keys(g.world.characters).find((id) => id !== 'player')!;
    g.setRelFlag('player', npcId, 'hasNumber', true);

    const tx = sendInteractiveText(g, npcId, 'Hey, fancy grabbing tea later?');
    expect(tx.ok).toBe(true);
    expect(tx.reply).toBeTruthy();
    const thread = phoneOf(g).threads[npcId]!;
    expect(thread.msgs.length).toBeGreaterThanOrEqual(2);
    expect(thread.msgs.some((m) => m.me && m.text.includes('fancy grabbing tea'))).toBe(true);

    const callRes = placeQuickCall(g, npcId);
    expect(callRes.ok).toBe(true);
    expect(phoneOf(g).calls.some((c) => c.key === npcId)).toBe(true);

    const snap = snapDevicePhoto(g);
    expect(snap.ok).toBe(true);
    expect(g.world.memories.some((m) => m.text.includes('Snapped a photo'))).toBe(true);

    const noteRes = addPlayerDiaryNote(g, 'Ask Mara about her sketchbook next time.');
    expect(noteRes.ok).toBe(true);
    expect(playerDiaryNotesOf(g).some((n) => n.text.includes('sketchbook'))).toBe(true);

    expect(Game.replay(fullContent, g.log).world).toEqual(g.world);
  });
});
