import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { ledgerProblems } from '@lifesim/mod-core-life';
import { candidates } from '@lifesim/mod-drama';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  activeStory,
  addCustomCalendarEvent,
  addCustomMedicalDef,
  addCustomStorylet,
  allCalendarEventsOf,
  attendCalendarEvent,
  careForNpc,
  customStoryletsOf,
  draftCalendarEventOffline,
  draftMedicalRuleOffline,
  draftStoryletOffline,
  exportFullWorldBundle,
  importFullWorldBundle,
  playCustomStoryletNow,
  setIdentityAnatomy,
  setStoryDirectorConfig,
  startInteractiveActivityWorkout,
  storyDirectorConfigOf,
  todayCalendarEvents,
  toggleChronicCondition,
  upcomingCalendarEvents,
  updateNpcBioLive,
} from '../src';

function createCity(seed = 91) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Sage', pronouns: 'they', age: 25 },
  });
  return { content, g };
}

describe('Story & World Director, AI Scene Card Awareness, Living Calendar & Full World Bundles', () => {
  it('steers drama boundaries & pacing, authors custom branching Storylets, plays them live, and replays identically', () => {
    const { content, g } = createCity(91);
    const mara = Object.values(g.world.characters).find((c) => !c.isPlayer && c.name.toLowerCase().includes('mara'))!;

    // Configure cozy boundaries & custom director prompt
    setStoryDirectorConfig(g, {
      genre: 'cozy-slice',
      pacing: 'quiet',
      directorPrompt: 'Warm slow-burn bakery & coffee shop friendship.',
      boundaries: { avoidRomance: true, avoidJobLoss: true, avoidSevereConflict: true, cozyStakesOnly: true },
      pinnedThreads: ['Open a cozy neighborhood bookshop'],
    });
    expect(storyDirectorConfigOf(g).pacing).toBe('quiet');
    expect(storyDirectorConfigOf(g).boundaries.avoidJobLoss).toBe(true);

    // Draft a 2-step custom storylet via Director Whisper (offline composer) naming Mara
    const draft = draftStoryletOffline(g, 'Have Mara invite me to a quiet rainy-day tea tasting', { autoEligible: true });
    expect(draft.spec.castNpcId).toBe(mara.id);
    expect(draft.spec.steps.length).toBe(2);

    expect(addCustomStorylet(g, draft.spec).ok).toBe(true);
    expect(customStoryletsOf(g).some((s) => s.id === draft.spec.id)).toBe(true);
    // Auto-eligible custom storylet joins drama candidates cleanly
    expect(candidates(g).length).toBeGreaterThan(0);

    // Launch custom storylet immediately and play through both steps!
    expect(playCustomStoryletNow(g, draft.spec.id).ok).toBe(true);
    expect(activeStory(g)?.id).toBe(draft.spec.id);
    const step1 = g.options(g.player.id, { action: 'story.choose' })[0];
    expect(step1).toBeTruthy();
    expect(g.perform(step1!.key).ok).toBe(true);
    // Moved to step 2 ('followup')
    expect(activeStory(g)?.step).toBe('followup');
    const step2 = g.options(g.player.id, { action: 'story.choose' })[0];
    expect(step2).toBeTruthy();
    expect(g.perform(step2!.key).ok).toBe(true);
    expect(activeStory(g)).toBeUndefined();

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('surfaces identity, neurodivergence, caregiving memories & director tone in AI Scene Cards', () => {
    const { content, g } = createCity(92);
    const me = g.player.id;
    const npc = Object.values(g.world.characters).find((c) => !c.isPlayer)!;
    g.emit('move', { who: me, to: npc.location });

    setIdentityAnatomy(g, me, { genderIdentity: 'nonbinary', pronounDisplay: 'they/she' }, { syncCycle: false });
    toggleChronicCondition(g, me, 'autism', true);
    setStoryDirectorConfig(g, { genre: 'mystery', directorPrompt: 'Gentle neighborhood mystery clues.' });
    expect(updateNpcBioLive(g, npc.id, 'Runs the quiet corner bookstall and collects vintage postcards.').ok).toBe(true);

    // Caregiving adds a lasting memory to the NPC so AI dialogue recalls it
    expect(careForNpc(g, npc.id, 'offer-quiet-break').ok).toBe(true);
    expect(g.memoriesOf(npc.id).some((m) => /sensory break/i.test(m.text))).toBe(true);

    const card = buildSceneCard(g, npc.id, me);
    expect(card.text).toContain('they/she');
    expect(card.text).toContain('noise-cancelling headphones');
    expect(card.text).toContain('Gentle neighborhood mystery clues.');
    expect(card.text).toContain('vintage postcards');

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('runs living town calendar events & round-trips a complete portable Full World Bundle', () => {
    const { content, g } = createCity(93);

    // Built-in recurring events appear within the next 7 days
    const up = upcomingCalendarEvents(g, 7);
    expect(up.some((o) => o.event.id === 'cal.quiet-book-night')).toBe(true);
    expect(up.some((o) => o.event.id === 'cal.farmers-market')).toBe(true);

    // Author & attend a custom sensory-friendly event scheduled for today (day 0 = Monday -> weekday 0)
    const evDraft = draftCalendarEventOffline('Monday Quiet Tea & Sketch Club');
    expect(evDraft.spec.weekday).toBe(0);
    expect(addCustomCalendarEvent(g, evDraft.spec).ok).toBe(true);
    expect(todayCalendarEvents(g).some((o) => o.event.id === evDraft.spec.id)).toBe(true);

    const att = attendCalendarEvent(g, evDraft.spec.id);
    expect(att.ok).toBe(true);
    expect(todayCalendarEvents(g).find((o) => o.event.id === evDraft.spec.id)?.attendedToday).toBe(true);

    // Also add a custom storylet & custom condition, then export/import Full World Bundle into a fresh save!
    const st = draftStoryletOffline(g, 'Cozy lantern walk by the canal');
    addCustomStorylet(g, st.spec);
    const cond = draftMedicalRuleOffline('Seasonal Low Mood', 'condition');
    addCustomMedicalDef(g, cond);
    setStoryDirectorConfig(g, { genre: 'cozy-slice', pinnedThreads: ['Build a community garden'] });

    const bundle = exportFullWorldBundle(g);
    expect(bundle.format).toBe('lifesim-world-bundle-v1');

    const { g: g2 } = createCity(94);
    const imp = importFullWorldBundle(g2, bundle);
    expect(imp.ok).toBe(true);
    expect(storyDirectorConfigOf(g2).genre).toBe('cozy-slice');
    expect(storyDirectorConfigOf(g2).pinnedThreads).toContain('Build a community garden');
    expect(customStoryletsOf(g2).some((s) => s.id === st.spec.id)).toBe(true);
    expect(allCalendarEventsOf(g2).some((e) => e.id === evDraft.spec.id)).toBe(true);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('launches interactive WorkoutStage sessions for scheduled classes, martial arts disciplines & workouts with exact replay', () => {
    const { content, g } = createCity(95);
    const me = g.player.id;

    // Start an interactive yoga/mobility class session & a boxing discipline session cleanly
    const cls = startInteractiveActivityWorkout(g, me, { kind: 'class', id: 'class.yoga-morning', title: 'Morning Yoga Flow' });
    expect(cls.ok).toBe(true);
    expect(cls.session?.steps.length).toBeGreaterThanOrEqual(2);

    const box = startInteractiveActivityWorkout(g, me, { kind: 'discipline', id: 'boxing', title: 'Boxing Drills' });
    expect(box.ok).toBe(true);
    expect(box.session?.steps.some((s) => s.exerciseId === 'ex.shadowboxing')).toBe(true);

    const wo = startInteractiveActivityWorkout(g, me, { kind: 'workout', title: 'Quick Workout' });
    expect(wo.ok).toBe(true);
    expect(wo.session?.steps.length).toBeGreaterThanOrEqual(2);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
