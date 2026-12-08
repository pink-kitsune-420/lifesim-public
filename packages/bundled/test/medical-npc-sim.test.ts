import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { ledgerProblems } from '@lifesim/mod-core-life';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  activeSubstancesOf,
  addCustomMedicalDef,
  administerVaccine,
  applyFirstAid,
  applyStartingIdentityAndHealth,
  attendTherapySession,
  bodyConditioningReport,
  careForNpc,
  catchUpNpcPhysiology,
  channelFocusFlow,
  chronicConditionsRegistry,
  chronicHealthReport,
  contractAcuteAilment,
  draftMedicalRuleOffline,
  exerciseDef,
  exportMedicalRulesPack,
  fillPrescription,
  genderIdentityLabel,
  gentleLowSpoonCare,
  identityAnatomyOf,
  importMedicalRulesPack,
  inflictLocalizedInjury,
  injuryDefsRegistry,
  medicalConfigOf,
  medicalOverviewReport,
  medicalStateOf,
  mindWellbeingReport,
  npcWellbeingView,
  practiceGenderAffirmation,
  progressiveOverloadHint,
  recordSleepSession,
  runClinicalTriageAndDiagnose,
  setIdentityAnatomy,
  setMedicalConfig,
  stepCharacterMedicalHour,
  substanceDefsRegistry,
  takeChronicDailyMed,
  takeSubstance,
  toggleChronicCondition,
  useSensoryDecompression,
  vitalsOf,
} from '../src';

function createCity(seed = 77) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Jordan', pronouns: 'they', age: 27 },
  });
  return { content, g };
}

describe('Modular Medical & Human Body Simulation + 3-Tier NPC Physiology', () => {
  it('supports presets, per-subsystem toggles, AI/offline custom rule authoring, and portable JSON rules pack round-trip', async () => {
    const { content, g } = createCity(71);

    expect(medicalConfigOf(g).preset).toBe('balanced');
    setMedicalConfig(g, { preset: 'clinical' });
    expect(medicalConfigOf(g).injuryRiskMult).toBeGreaterThan(1.2);
    setMedicalConfig(g, { preset: 'cozy', npcVitalsInspector: true });
    expect(medicalConfigOf(g).recoverySpeedMult).toBeGreaterThan(1.4);
    expect(medicalConfigOf(g).npcVitalsInspector).toBe(true);

    // Author a custom substance & custom localized injury via offline/AI designer
    const subDraft = draftMedicalRuleOffline('Double Matcha Focus Tonic', 'substance');
    expect(subDraft.kind).toBe('substance');
    expect(addCustomMedicalDef(g, subDraft).ok).toBe(true);
    expect(substanceDefsRegistry(g).some((s) => s.id === subDraft.def.id)).toBe(true);

    const injDraft = draftMedicalRuleOffline('Climber Wrist Strain', 'injury');
    expect(injDraft.kind).toBe('injury');
    expect(addCustomMedicalDef(g, injDraft).ok).toBe(true);
    expect(injuryDefsRegistry(g).some((i) => i.id === injDraft.def.id)).toBe(true);

    // Export pack and import cleanly into a brand-new world
    const pack = exportMedicalRulesPack(g);
    const { g: g2 } = createCity(72);
    const imp = importMedicalRulesPack(g2, pack);
    expect(imp.ok).toBe(true);
    expect(medicalConfigOf(g2).npcVitalsInspector).toBe(true);
    expect(substanceDefsRegistry(g2).some((s) => s.id === subDraft.def.id)).toBe(true);
    expect(injuryDefsRegistry(g2).some((i) => i.id === injDraft.def.id)).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('models closed-form pharmacokinetics, sleep quality penalties, localized injuries on BodyMap, and first-aid/physio rehab', () => {
    const { content, g } = createCity(73);
    const me = g.player.id;

    // Take caffeine -> active plasma rises & degrades overnight sleep quality
    expect(takeSubstance(g, me, 'sub.caffeine').ok).toBe(true);
    g.advance(45);
    const active = activeSubstancesOf(g, me);
    expect(active.some((s) => s.def.id === 'sub.caffeine' && s.pct >= 80)).toBe(true);

    const sleep = recordSleepSession(g, me, 7);
    expect(sleep.quality).toBeLessThan(82);

    // Inflict localized shoulder tendinitis -> appears on BodyMap & warns in progressiveOverloadHint
    const inf = inflictLocalizedInjury(g, me, 'inj.shoulder-tendinitis', { severity: 1, cause: 'heavy pressing' });
    expect(inf.ok).toBe(true);
    const shZone = bodyConditioningReport(g, me).find((z) => z.meta.id === 'shoulders')!;
    expect(shZone.injury?.label).toBe('Shoulder Tendinitis');

    const latRaise = exerciseDef(g, 'ex.lateral-raises')!;
    expect(progressiveOverloadHint(g, me, latRaise).soreWarning).toContain('injured');

    // First-aid ice + wrap + physio rehab accelerate recovery deterministically
    expect(applyFirstAid(g, me, 'shoulders', 'ice').ok).toBe(true);
    expect(applyFirstAid(g, me, 'shoulders', 'wrap').ok).toBe(true);
    expect(applyFirstAid(g, me, 'shoulders', 'physio-rehab').ok).toBe(true);
    expect(medicalStateOf(g, me).injuries.shoulders!.healProgress).toBeGreaterThanOrEqual(40);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('handles bacterial ailments, clinical triage prescriptions, pharmacy pickup, and flu vaccination with exact replay', () => {
    const { content, g } = createCity(74);
    const me = g.player.id;

    expect(contractAcuteAilment(g, me, 'ail.strep-throat', { severity: 2 }).ok).toBe(true);
    stepCharacterMedicalHour(g, me, 2);
    expect(medicalStateOf(g, me).coreTempC).toBeGreaterThan(37.2);

    // Clinic triage diagnoses strep throat and issues an Amoxicillin prescription
    const tri = runClinicalTriageAndDiagnose(g, me, 25);
    expect(tri.ok).toBe(true);
    expect(tri.prescriptionsIssued.length).toBe(1);
    const rxId = tri.prescriptionsIssued[0]!.id;

    // Pick up prescription at pharmacy -> starts antibiotic & clears faster
    const beforeLeft = medicalStateOf(g, me).ailments['ail.strep-throat']!.hoursLeft;
    expect(fillPrescription(g, me, rxId).ok).toBe(true);
    expect(activeSubstancesOf(g, me).some((s) => s.def.id === 'sub.antibiotic')).toBe(true);
    stepCharacterMedicalHour(g, me, 4);
    expect(medicalStateOf(g, me).ailments['ail.strep-throat']!.hoursLeft).toBeLessThan(beforeLeft - 6);

    // Flu vaccine grants 60-day protection
    expect(administerVaccine(g, me, 'vac.seasonal-flu', 15).ok).toBe(true);
    expect(medicalOverviewReport(g, me).fluVaccinated).toBe(true);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('simulates NPC physiology with 3-tier lazy catch-up, trust-gated clues, sandbox inspector, and caregiving actions', () => {
    const { content, g } = createCity(75);
    const npc = Object.values(g.world.characters).find((c) => !c.isPlayer)!;
    // Move player & NPC to the same venue for face-to-face caregiving
    g.emit('move', { who: g.player.id, to: npc.location });

    catchUpNpcPhysiology(g, npc.id);
    expect(contractAcuteAilment(g, npc.id, 'ail.common-cold', { severity: 1, silent: true }).ok).toBe(true);
    expect(inflictLocalizedInjury(g, npc.id, 'inj.ankle-sprain', { severity: 1, silent: true }).ok).toBe(true);

    // As a stranger, observable clues appear while full vitals remain hidden
    const strangerView = npcWellbeingView(g, npc.id);
    expect(strangerView.enabled).toBe(true);
    expect(strangerView.trustTier).toBe('stranger');
    expect(strangerView.clues.some((c) => /cold|ankle/i.test(c))).toBe(true);
    expect(strangerView.overview).toBeNull();
    expect(strangerView.careOptions.length).toBeGreaterThanOrEqual(3);

    // Enable Full NPC Vitals Inspector -> exposes full vitals & conditioning immediately
    setMedicalConfig(g, { npcVitalsInspector: true });
    const inspView = npcWellbeingView(g, npc.id);
    expect(inspView.trustTier).toBe('inspector');
    expect(inspView.overview).not.toBeNull();

    // Perform real caregiving: warm meal + first-aid + water improve NPC's actual medical state & affection!
    const affBefore = g.axis(g.player.id, npc.id, 'affection');
    const coldBefore = medicalStateOf(g, npc.id).ailments['ail.common-cold']!.hoursLeft;
    expect(careForNpc(g, npc.id, 'share-meal').ok).toBe(true);
    expect(careForNpc(g, npc.id, 'offer-first-aid').ok).toBe(true);
    expect(careForNpc(g, npc.id, 'offer-water').ok).toBe(true);

    expect(g.axis(g.player.id, npc.id, 'affection')).toBeGreaterThan(affBefore);
    expect(medicalStateOf(g, npc.id).ailments['ail.common-cold']!.hoursLeft).toBeLessThan(coldBefore);
    expect(medicalStateOf(g, npc.id).injuries.calves!.healProgress).toBeGreaterThan(0);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('models Autism, ADHD, Anxiety, Depression, sensory load, executive spoons, special-interest flow, therapy & custom conditions', () => {
    const { content, g } = createCity(81);
    const me = g.player.id;

    // Built-in catalog includes all 25 mental, neurodivergent & physical conditions
    const allIds = chronicConditionsRegistry(g).map((c) => c.id);
    for (const id of ['autism', 'adhd', 'anxiety', 'depression', 'social-anxiety', 'ocd', 'ptsd', 'bipolar', 'pcos', 'endometriosis']) {
      expect(allIds).toContain(id);
    }

    // Enable Autism + ADHD + Anxiety + Depression together
    for (const id of ['autism', 'adhd', 'anxiety', 'depression']) {
      expect(toggleChronicCondition(g, me, id, true).ok).toBe(true);
    }

    // Taking daily ADHD & Anxiety meds feeds directly into pharmacokinetic plasma curves after onset!
    expect(takeChronicDailyMed(g, me, 'adhd').ok).toBe(true);
    expect(takeChronicDailyMed(g, me, 'anxiety').ok).toBe(true);
    g.advance(60);
    const activeSubs = activeSubstancesOf(g, me).map((s) => s.def.id);
    expect(activeSubs).toContain('sub.stimulant');
    expect(activeSubs).toContain('sub.ssri');

    // Authentic strengths & coping tools: Special-Interest Deep Flow, Sensory Decompression, Low-Spoon Care & Therapy
    const mindBefore = mindWellbeingReport(g, me);
    expect(mindBefore.activeNeuroStrengths.length).toBeGreaterThanOrEqual(2);
    expect(channelFocusFlow(g, me, 'special-interest').ok).toBe(true);
    expect(g.hasCondition(me, 'neuro-flow')).toBe(true);
    expect(useSensoryDecompression(g, me, 'headphones').ok).toBe(true);
    expect(gentleLowSpoonCare(g, me).ok).toBe(true);
    expect(attendTherapySession(g, me, { style: 'cbt' }).ok).toBe(true);
    expect(mindWellbeingReport(g, me).state.therapySessions).toBe(1);

    // Author a custom chronic/mental condition offline and round-trip it in JSON Rules Pack
    const condDraft = draftMedicalRuleOffline('AuDHD Sensory Burnout', 'condition');
    expect(condDraft.kind).toBe('condition');
    expect(addCustomMedicalDef(g, condDraft).ok).toBe(true);
    expect(chronicConditionsRegistry(g).some((c) => c.id === condDraft.def.id)).toBe(true);
    expect(toggleChronicCondition(g, me, condDraft.def.id, true).ok).toBe(true);

    const pack = exportMedicalRulesPack(g);
    const { g: g2 } = createCity(82);
    expect(importMedicalRulesPack(g2, pack).ok).toBe(true);
    expect(chronicConditionsRegistry(g2).some((c) => c.id === condDraft.def.id)).toBe(true);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('supports decoupled Cis/Trans/Nonbinary identity, customizable anatomy, HRT/cycle sync & comfort-toggleable dysphoria', () => {
    const { content, g } = createCity(83);
    const me = g.player.id;

    // Apply Character Creation starting profile (e.g. Nonbinary transmasc with ovarian-uterine anatomy & Testosterone HRT + Autism/Anxiety)
    applyStartingIdentityAndHealth(g, me, {
      name: 'Rowan',
      pronouns: 'they',
      age: 26,
      identityAnatomy: {
        genderIdentity: 'trans-man',
        pronounDisplay: 'he/they',
        bodyFrame: 'androgynous',
        chestTrait: 'bound-compressed',
        reproductiveAnatomy: 'ovarian-uterine',
        menstruates: false,
        voicePitch: 'mid-androgynous',
        facialHair: 'light',
        startingCycleMode: 'testosterone-hrt',
      },
      startingConditions: ['autism', 'anxiety'],
    });

    const prof = identityAnatomyOf(g, me);
    expect(genderIdentityLabel(prof)).toBe('Transgender Man');
    expect(prof.pronounDisplay).toBe('he/they');
    expect(prof.chestTrait).toBe('bound-compressed');
    expect(vitalsOf(g, me).cycle.mode).toBe('testosterone-hrt');
    expect(
      chronicHealthReport(g, me)
        .filter((c) => c.active)
        .map((c) => c.def.id),
    ).toEqual(expect.arrayContaining(['autism', 'anxiety']));

    // Comfort toggle: disabling genderDysphoria hides dysphoria completely while Gender Euphoria STILL works!
    setIdentityAnatomy(g, me, { dysphoriaLevel: 65 }, { syncCycle: false });
    setMedicalConfig(g, { genderDysphoria: false });
    expect(mindWellbeingReport(g, me).dysphoriaVisible).toBe(false);
    expect(mindWellbeingReport(g, me).dysphoriaLevel).toBe(0);

    expect(practiceGenderAffirmation(g, me, 'affirming-outfit').ok).toBe(true);
    expect(mindWellbeingReport(g, me).hasEuphoria).toBe(true);
    expect(practiceGenderAffirmation(g, me, 'binder-rest').ok).toBe(true);

    // NPC neurodivergence & empathetic caregiving (offer-quiet-break + check-in-listen)
    const npc = Object.values(g.world.characters).find((c) => !c.isPlayer)!;
    g.emit('move', { who: me, to: npc.location });
    toggleChronicCondition(g, npc.id, 'autism', true);
    const view = npcWellbeingView(g, npc.id);
    expect(view.clues.some((c) => /headphones/i.test(c))).toBe(true);
    expect(view.careOptions.some((o) => o.id === 'offer-quiet-break')).toBe(true);
    expect(careForNpc(g, npc.id, 'offer-quiet-break').ok).toBe(true);
    expect(careForNpc(g, npc.id, 'check-in-listen').ok).toBe(true);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
