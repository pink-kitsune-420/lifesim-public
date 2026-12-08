import { describe, expect, it } from 'vitest';
import { SLOTS, type PanelBlock } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import {
  exportFullWorldBundle,
  importFullWorldBundle,
  registerCustomDialoguePreset,
  setStoryDirectorConfig,
  storyDirectorConfigOf,
} from '@lifesim/mod-core-life';
import {
  activeTalk,
  draftPresetReply,
  playerVoiceProfileOf,
  reactiveSuggestionsFor,
  resolveDialoguePresetsFor,
  rewriteInPlayerVoice,
  setPlayerVoiceProfile,
  stylizeLineLocally,
  validatePlayerDraft,
  voicedQuickReplyFor,
  writtenSuggestions,
} from '../src';
import { FakeProvider } from './fake';
import { at, content, know, moveTo, start } from './scenes';

const offlineProvider = () => {
  const f = new FakeProvider();
  f.down = true;
  return f;
};

describe('player speaking voice, intro replies, and realistic pacing', () => {
  it('derives voice style from traits & mood and supports custom overrides', () => {
    const g = start(1);
    setProvider(content, offlineProvider());
    expect(playerVoiceProfileOf(g).styleId).toBe('warm');

    g.addTrait('player', 'shy');
    expect(playerVoiceProfileOf(g).styleId).toBe('shy');
    g.removeTrait('player', 'shy');

    g.addTrait('player', 'outgoing');
    expect(playerVoiceProfileOf(g).styleId).toBe('outgoing');
    g.removeTrait('player', 'outgoing');

    g.addTrait('player', 'grumpy');
    expect(playerVoiceProfileOf(g).styleId).toBe('direct');
    g.removeTrait('player', 'grumpy');

    setPlayerVoiceProfile(g, { voiceStyle: 'witty', voiceNote: 'dry espresso jokes' });
    const prof = playerVoiceProfileOf(g);
    expect(prof.selectedStyle).toBe('witty');
    expect(prof.styleId).toBe('witty');
    expect(prof.label).toBe('Dry & witty');
    expect(prof.customNote).toBe('dry espresso jokes');
  });

  it('offers 3 voice-matched introduction replies when a stranger introduces themself', () => {
    const g = start(2);
    setProvider(content, offlineProvider());
    at(g, 0, 8, 30);
    moveTo(g, 'player', 'oldtown.cafe');
    setPlayerVoiceProfile(g, { voiceStyle: 'witty' });

    g.emit('approach.add', { who: 'mara', reason: 'stranger', at: g.world.time });
    const approachOpt = g.options().find((o) => o.actionId === 'talk.approached' && o.target === 'mara');
    expect(approachOpt).toBeTruthy();
    expect(g.perform(approachOpt!.key).ok).toBe(true);

    const talk = activeTalk(g)!;
    expect(talk.reason).toBe('stranger');
    expect(talk.suggestions).toHaveLength(3);
    expect(talk.suggestions.every((s) => /\bAlex\b/.test(s.text))).toBe(true);
    expect(talk.suggestions.some((s) => /\bMara\b/.test(s.text))).toBe(true);
    expect(talk.suggestions.some((s) => s.text.includes('sketch'))).toBe(false);

    const panel = g.panels(SLOTS.dialog, { viewer: 'player' }).find((p) => p.id === 'talk.dialog')!;
    const firstActions = panel.blocks.find((b) => b.type === 'actions') as Extract<PanelBlock, { type: 'actions' }>;
    expect(firstActions.actions).toHaveLength(3);
    expect(firstActions.label).toContain("Alex's voice (Dry & witty)");
    for (const act of firstActions.actions) expect(act.minutes).toBeUndefined();

    const inputBlock = panel.blocks.find((b) => b.type === 'input') as Extract<PanelBlock, { type: 'input' }>;
    expect(inputBlock.minutes).toBeUndefined();
    expect(inputBlock.voice).toEqual({ speakerName: 'Alex', styleLabel: 'Dry & witty', npcId: 'mara' });
  });

  it('expands shorthand locally and uses AI when enabled for rewriteInPlayerVoice', async () => {
    const g = start(3);
    setProvider(content, offlineProvider());
    moveTo(g, 'player', 'oldtown.cafe');
    know(g, 'mara', 'player');
    g.perform('talk.start|mara|');

    setPlayerVoiceProfile(g, { voiceStyle: 'shy' });
    const localRes = await rewriteInPlayerVoice(g, 'mara', "tell her i'm alex and just moved here");
    expect(localRes.mode).toBe('local');
    expect(localRes.text).toMatch(/I'm Alex/i);
    expect(localRes.text).toMatch(/^(Um,|Oh —|I'm)/);

    const directLocal = stylizeLineLocally('ask how her day is', {
      ...playerVoiceProfileOf(g),
      styleId: 'direct',
    });
    expect(directLocal).toBe('How is your day?');

    const askLocal = stylizeLineLocally('ask how the coffee is', {
      ...playerVoiceProfileOf(g),
      styleId: 'direct',
    });
    expect(askLocal).toBe('How is the coffee?');

    // Creative expansion of short seed ("hello") when Mara just asked "Sorry, do I know you?"
    const profWarm = { ...playerVoiceProfileOf(g), styleId: 'warm' as const };
    const take0 = stylizeLineLocally('hello', profWarm, { lastNpcLine: 'A barista glances over. "Sorry, do I know you?"', variant: 0 });
    const take1 = stylizeLineLocally('hello', profWarm, { lastNpcLine: 'A barista glances over. "Sorry, do I know you?"', variant: 1 });
    const take2 = stylizeLineLocally('hello', profWarm, { lastNpcLine: 'A barista glances over. "Sorry, do I know you?"', variant: 2 });
    expect(take0).not.toBe('Hello.');
    expect(take0).toContain('Alex');
    expect(new Set([take0, take1, take2]).size).toBe(3);

    const fake = new FakeProvider(() => ({ say: "Hey Mara — I'm Alex, just moved down the block." }));
    setProvider(content, fake);
    const aiRes = await rewriteInPlayerVoice(g, 'mara', "tell her i'm alex and just moved nearby");
    expect(aiRes.mode).toBe('ai');
    expect(aiRes.text).toBe("Hey Mara — I'm Alex, just moved down the block.");
    expect(fake.requests.some((r) => r.schemaName === 'player_voice')).toBe(true);
    setProvider(content, null);
  });

  it('reacts directly to NPC lines (stranger greeting + ongoing cues) alongside scene hooks', () => {
    const g = start(5);
    setProvider(content, offlineProvider());
    at(g, 0, 8, 30);
    moveTo(g, 'player', 'oldtown.cafe');

    // Simulate player walking up to Mara at the Espresso Counter when she asks "Sorry, do I know you?"
    g.emit('talk.start', { with: 'mara', place: 'oldtown.cafe' });
    g.emit('talk.line', {
      line: { by: 'mara', text: 'A barista with paint on her fingers glances over. "Sorry, do I know you?"', t: g.world.time, source: 'template' },
      suggestions: null,
    });
    const sug = writtenSuggestions(g, 'mara', 'player');
    expect(sug).toHaveLength(3);
    expect(sug[0]!.text).toContain('Alex');
    expect(sug[0]!.text).toMatch(/not yet|haven't met|don't think/i);
    expect(sug[2]!.text).toBe('Did you sketch this café?');

    // Ongoing cue: NPC mentions long day / tiredness
    g.emit('talk.line', {
      line: { by: 'mara', text: 'Mara manages a smile. "Hey. Long day."', t: g.world.time, source: 'template' },
      suggestions: null,
    });
    const comfortSug = reactiveSuggestionsFor(g, 'mara', 'player');
    expect(comfortSug).toHaveLength(3);
    expect(comfortSug.some((s) => s.intent === 'comfort')).toBe(true);
  });

  it('advances 1 minute per 3 exchanges instead of 2 min per line, and Leave is instant', () => {
    const g = start(4);
    setProvider(content, offlineProvider());
    at(g, 0, 10, 0);
    know(g, 'mara', 'player');
    moveTo(g, 'player', 'oldtown.cafe');

    const startTime = g.world.time;
    expect(g.perform('talk.start|mara|').ok).toBe(true);
    expect(g.world.time).toBe(startTime);

    // Exchanges 1 & 2 take 0 min (~20s each)
    expect(g.perform('talk.say|mara|s0').ok).toBe(true);
    expect(g.world.time).toBe(startTime);
    expect(g.perform('talk.say|mara|s1').ok).toBe(true);
    expect(g.world.time).toBe(startTime);

    // Exchange 3 completes a 1-minute conversational beat
    expect(g.perform('talk.type|mara|', undefined, { input: 'Great spot for morning light.' }).ok).toBe(true);
    expect(g.world.time).toBe(startTime + 1);

    // Leave is instant (0 min)
    const beforeLeave = g.world.time;
    expect(g.perform('talk.leave|mara|').ok).toBe(true);
    expect(g.world.time).toBe(beforeLeave);
  });

  it('voices every More replies option consistently in the character voice', () => {
    const g = start(6);
    setProvider(content, offlineProvider());
    know(g, 'mara', 'player');
    moveTo(g, 'player', 'oldtown.cafe');
    g.perform('talk.start|mara|');

    setPlayerVoiceProfile(g, { voiceStyle: 'shy' });
    const shyAsk = g.options().find((o) => o.key === 'talk.say|mara|ask')!.label;
    const shyJoke = g.options().find((o) => o.key === 'talk.say|mara|joke')!.label;

    setPlayerVoiceProfile(g, { voiceStyle: 'witty' });
    const wittyAsk = g.options().find((o) => o.key === 'talk.say|mara|ask')!.label;
    const wittyFlirt = g.options().find((o) => o.key === 'talk.flirt|mara|')!.label;

    expect(shyAsk).not.toBe(wittyAsk);
    expect(shyAsk).toMatch(/um|quiet|sorry|often/i);
    expect(shyJoke).not.toBe(voicedQuickReplyFor(g, 'mara', 'joke'));
    expect(wittyFlirt.length).toBeGreaterThan(15);
  });

  it('resolves world-aware presets, respects romance bounds, drafts with or without cues, and bundles custom presets', async () => {
    const g = start(7);
    setProvider(content, offlineProvider());
    at(g, 0, 10, 0);
    know(g, 'mara', 'player');
    moveTo(g, 'player', 'oldtown.cafe');
    g.perform('talk.start|mara|');

    const presets = resolveDialoguePresetsFor(g, 'mara');
    const planAct = presets.find((p) => p.id === 'plan-activity')!;
    expect(planAct).toBeTruthy();
    expect(planAct.topics.some((t) => /Meet at |coffee|checkers|chess/i.test(t))).toBe(true);
    expect(planAct.linkedActions.length).toBeGreaterThan(0);
    expect(presets.some((p) => p.id === 'plan-date')).toBe(true);

    // Director avoidRomance hides romantic presets cleanly
    setStoryDirectorConfig(g, {
      ...storyDirectorConfigOf(g),
      boundaries: { ...storyDirectorConfigOf(g).boundaries, avoidRomance: true },
    });
    const noRom = resolveDialoguePresetsFor(g, 'mara');
    expect(noRom.some((p) => p.id === 'flirt' || p.id === 'plan-date')).toBe(false);

    // Guided drafting without cue + with cue + cycling variations
    setPlayerVoiceProfile(g, { voiceStyle: 'warm' });
    const emptyCueDraft = await draftPresetReply(g, 'mara', 'plan-activity', '', { variant: 0 });
    expect(emptyCueDraft.mode).toBe('local');
    expect(emptyCueDraft.text.length).toBeGreaterThan(15);

    const cueDraft0 = await draftPresetReply(g, 'mara', 'plan-activity', 'Meet at Riverside Park', { variant: 0 });
    const cueDraft1 = await draftPresetReply(g, 'mara', 'plan-activity', 'Meet at Riverside Park', { variant: 1 });
    expect(cueDraft0.text).toContain('Riverside Park');
    expect(cueDraft0.text).not.toBe(cueDraft1.text);

    // Live AI preset drafting
    const fake = new FakeProvider(() => ({ say: 'Mara, want to grab a walk around Riverside Park later?' }));
    setProvider(content, fake);
    const aiDraft = await draftPresetReply(g, 'mara', 'plan-activity', 'Riverside Park');
    expect(aiDraft.mode).toBe('ai');
    expect(aiDraft.text).toContain('Riverside Park');

    // Custom preset + World Bundle round-trip
    registerCustomDialoguePreset(g, {
      id: 'custom.vent',
      label: 'Vent a little',
      icon: '😮‍💨',
      intent: 'chat',
      placeholder: 'What has been bugging you…',
      promptHint: 'Let off steam warmly without being rude.',
      topicChips: ['Moving stress', 'Long morning'],
    });
    expect(resolveDialoguePresetsFor(g, 'mara').some((p) => p.id === 'custom.vent')).toBe(true);

    const bundle = exportFullWorldBundle(g);
    expect(bundle.customDialoguePresets).toHaveLength(1);

    const g2 = start(8);
    expect(importFullWorldBundle(g2, bundle).ok).toBe(true);
    expect(resolveDialoguePresetsFor(g2, 'mara').some((p) => p.id === 'custom.vent')).toBe(true);
  });

  it('guards against role-inversion, weather/time hallucinations, stranger leaks, and truncation', async () => {
    const g = start(9);
    at(g, 0, 7, 45);
    moveTo(g, 'player', 'oldtown.cafe');
    g.world.flags.weather = { label: 'Rain', line: 'Steady drizzle.' } as never;
    g.perform('talk.start|mara|');

    const buggyHallucination =
      "Well, it's been a lovely day so far with this gorgeous sunshine! I've spent most of it sketching down by the park. How about you? What's made your day great so far?";
    const checkBuggy = validatePlayerDraft(g, 'mara', buggyHallucination, {
      cueText: 'How their day is going',
      intent: 'ask',
      presetId: 'ask',
    });
    expect(checkBuggy.ok).toBe(false);
    expect(checkBuggy.issues).toEqual(expect.arrayContaining(['wrong-weather', 'wrong-time', 'role-inversion', 'invented-activity']));

    // Stranger name leak guard before knowsName
    const checkStrangerLeak = validatePlayerDraft(g, 'mara', 'Hey Mara, how is your morning going?', {
      cueText: 'How their day is going',
      intent: 'ask',
      presetId: 'ask',
    });
    expect(checkStrangerLeak.ok).toBe(false);
    expect(checkStrangerLeak.issues.some((i) => i.startsWith('unknown-person'))).toBe(true);

    // Retry on bad first AI answer -> accepts clean grounded second answer
    let call = 0;
    const retryProvider = new FakeProvider(() => {
      call++;
      return call === 1 ? { say: buggyHallucination } : { say: "Hey, how's your morning going so far?" };
    });
    setProvider(content, retryProvider);
    const res = await draftPresetReply(g, 'mara', 'ask', 'How their day is going');
    expect(res.mode).toBe('ai');
    expect(res.text).toBe("Hey, how's your morning going so far?");
    expect(retryProvider.requests).toHaveLength(2);
    expect(retryProvider.requests[0]!.messages[1]!.content).toContain('Weather: Rain');
    expect(retryProvider.requests[0]!.messages[0]!.content).not.toContain('sketching');
    expect(retryProvider.requests[0]!.messages[1]!.content).not.toContain('sketching');

    // Local ask phrasing is also natural and clean
    setProvider(content, offlineProvider());
    const localAsk = await draftPresetReply(g, 'mara', 'ask', 'How their day is going');
    expect(localAsk.mode).toBe('local');
    expect(localAsk.text).toBe("Hey, how's your day going so far?");
  });
});
