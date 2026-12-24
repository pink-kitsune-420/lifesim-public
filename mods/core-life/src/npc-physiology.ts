import { zoneRepair } from './body-capabilities';
import { recordMeal } from './digestion';
// 3-Tier Deterministic NPC Medical & Human Body Simulation + Caregiving Interactions.
// Tier 1 (same place or close friend/partner): hourly physiology update + autonomous self-care + contagion
// Tier 2 (acquaintances / same district): lightweight 6-hour step
// Tier 3 (background residents): zero-cost lazy catch-up computed deterministically on demand
// 100% deterministic, event-sourced, replay-safe, and configurable via MedicalSimConfig.

import { Rng, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { applyBodyZoneTraining, bodyConditioningOf, bodyConditioningReport, recoverBodyZones } from './body-conditioning';
import { BODY_ZONE_BY_ID } from './body-zones-data';
import { absorbNutrients, vitalsOf } from './food-health';
import { chronicHealthOf, chronicHealthReport, toggleChronicCondition } from './health-conditions';
import {
  defaultIdentityAnatomyForPronouns,
  genderIdentityLabel,
  identityAnatomyOf,
  setIdentityAnatomy,
  useSensoryDecompression,
  type GenderIdentityId,
} from './mind-body-identity';
import {
  activeSubstancesOf,
  acuteAilmentDefsRegistry,
  applyFirstAid,
  contractAcuteAilment,
  inflictLocalizedInjury,
  injuryDefsRegistry,
  medicalConfigOf,
  medicalOverviewReport,
  medicalStateOf,
  runClinicalTriageAndDiagnose,
  stepCharacterMedicalHour,
  takeSubstance,
} from './medical-sim';
import { placeVenueKind } from './training';

export type NpcChronotype = 'early' | 'balanced' | 'night-owl';
export type NpcFitnessArchetype = 'athletic' | 'active' | 'balanced' | 'desk';

export interface NpcPhysiologyProfile {
  initializedAt: number;
  archetype: NpcFitnessArchetype;
  chronotype: NpcChronotype;
  /** Last game minute this NPC's physiology was stepped (for Tier 3 lazy catch-up). */
  lastSteppedAt: number;
}

export type NpcCareActionId =
  'offer-water' | 'share-meal' | 'offer-first-aid' | 'suggest-clinic' | 'spot-workout' | 'offer-quiet-break' | 'check-in-listen';

export interface NpcCareOption {
  id: NpcCareActionId;
  label: string;
  note: string;
  available: boolean;
}

export interface NpcWellbeingView {
  enabled: boolean;
  inspectorMode: boolean;
  trustTier: 'stranger' | 'acquaintance' | 'trusted' | 'inspector';
  archetype: NpcFitnessArchetype;
  chronotype: NpcChronotype;
  /** Respectful pronoun display string (e.g. 'she/her', 'he/they', 'they/them'). */
  pronounDisplay: string;
  /** Gender identity label (shown when trusted or in Inspector mode). */
  identityLabel: string | null;
  /** Always-visible observable body/health clues (facial flush, rubbing shoulder, energetic stride). */
  clues: string[];
  /** Trust-gated or inspector-visible structured summary lines. */
  sharedDetails: string[];
  /** Full vitals & medical snapshot (shown when trustTier === 'trusted' or 'inspector'). */
  overview: ReturnType<typeof medicalOverviewReport> | null;
  topMuscles: { id: string; label: string; level: number; tier: string }[];
  chronicLabels: string[];
  careOptions: NpcCareOption[];
}

function hashSeed(game: Game, salt: string): number {
  const s = `${game.world.seed}|npc-phys|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function roll(game: Game, salt: string): number {
  return Rng.fromSeed(hashSeed(game, salt)).next();
}

export function npcPhysiologyProfileOf(game: Game, npcId: Id): NpcPhysiologyProfile | null {
  const c = game.world.characters[npcId];
  return (c?.flags.npcPhysiology as unknown as NpcPhysiologyProfile | undefined) ?? null;
}

function deriveNpcArchetypeAndChrono(game: Game, npcId: Id): { archetype: NpcFitnessArchetype; chronotype: NpcChronotype } {
  const c = game.world.characters[npcId];
  const bio = `${c?.bio ?? ''} ${c?.descriptor ?? ''} ${c?.name ?? ''}`.toLowerCase();
  const archetype: NpcFitnessArchetype = /coach|trainer|sensei|box|martial|athlete|runner|gym|dojo|yoga|swim/.test(bio)
    ? 'athletic'
    : /barista|chef|cook|nurse|doctor|courier|mechanic|carpenter|florist|baker|server|guard/.test(bio)
      ? 'active'
      : /dev|coder|engineer|writer|editor|accountant|designer|student|librarian|clerk/.test(bio)
        ? 'desk'
        : roll(game, `${npcId}|arch`) < 0.25
          ? 'athletic'
          : roll(game, `${npcId}|arch2`) < 0.65
            ? 'active'
            : 'balanced';
  const rChrono = roll(game, `${npcId}|chrono`);
  const chronotype: NpcChronotype = rChrono < 0.3 ? 'early' : rChrono < 0.72 ? 'balanced' : 'night-owl';
  return { archetype, chronotype };
}

/** Deterministically seed an NPC's human body & health baseline once (from world seed + role/bio). */
export function ensureNpcPhysiologyProfile(game: Game, npcId: Id): NpcPhysiologyProfile | null {
  const cfg = medicalConfigOf(game);
  if (!cfg.npcPhysiology) return null;
  const c = game.world.characters[npcId];
  if (!c || c.isPlayer) return null;
  const existing = npcPhysiologyProfileOf(game, npcId);
  if (existing) return existing;

  const { archetype, chronotype } = deriveNpcArchetypeAndChrono(game, npcId);

  const profile: NpcPhysiologyProfile = {
    initializedAt: game.world.time,
    archetype,
    chronotype,
    lastSteppedAt: game.world.time,
  };
  game.emit('npc.physiology-profile', { who: npcId, profile: profile as unknown as Json });

  // Seed realistic baseline body conditioning matching their lifestyle
  if (archetype === 'athletic') {
    applyBodyZoneTraining(game, npcId, ['cardio', 'shoulders', 'quads', 'abs'], {
      secondaryZones: ['upper-back', 'calves', 'mobility'],
      intensity: 2.2,
      setsWorked: 4,
    });
    recoverBodyZones(game, npcId, 16);
  } else if (archetype === 'active') {
    applyBodyZoneTraining(game, npcId, ['calves', 'forearms', 'cardio'], {
      secondaryZones: ['quads', 'upper-back'],
      intensity: 1.7,
      setsWorked: 2,
    });
    recoverBodyZones(game, npcId, 14);
  } else if (archetype === 'balanced') {
    applyBodyZoneTraining(game, npcId, ['cardio', 'mobility'], {
      secondaryZones: ['quads'],
      intensity: 1.2,
      setsWorked: 1,
    });
    recoverBodyZones(game, npcId, 12);
  }

  // Seed natural human health & neurodivergent diversity (scaled by npcPrevalenceMult)
  const prevChance = Math.min(0.65, 0.28 * cfg.npcPrevalenceMult);
  if (roll(game, `${npcId}|chronic-roll`) < prevChance) {
    const physicalPool = ['asthma', 'migraine', 'allergies', 'insomnia', 'chronic-pain'];
    const mentalNeuroPool = ['autism', 'adhd', 'anxiety', 'depression', 'social-anxiety'];
    const pool = cfg.npcNeuroAndIdentityDiversity && cfg.mentalHealthAndNeuro ? [...physicalPool, ...mentalNeuroPool] : physicalPool;
    const pick = pool[Math.floor(roll(game, `${npcId}|chronic-pick`) * pool.length)]!;
    toggleChronicCondition(game, npcId, pick, true);
  }

  // Deterministically seed diverse NPC gender identity & pronouns when enabled
  if (cfg.npcNeuroAndIdentityDiversity && !c.flags.identityAnatomy) {
    const base = defaultIdentityAnatomyForPronouns(c.pronouns);
    const idRoll = roll(game, `${npcId}|gender-id`);
    let genderIdentity: GenderIdentityId = base.genderIdentity;
    let pronounDisplay = base.pronounDisplay;
    if (c.pronouns === 'they') {
      genderIdentity = idRoll < 0.65 ? 'nonbinary' : idRoll < 0.85 ? 'genderfluid' : 'agender';
      pronounDisplay = 'they/them';
    } else if (idRoll < 0.14) {
      genderIdentity = c.pronouns === 'she' ? 'trans-woman' : 'trans-man';
      pronounDisplay = c.pronouns === 'she' ? 'she/her' : 'he/him';
    } else if (idRoll < 0.22) {
      genderIdentity = 'nonbinary';
      pronounDisplay = c.pronouns === 'she' ? 'she/they' : 'he/they';
    }
    setIdentityAnatomy(game, npcId, { genderIdentity, pronounDisplay }, { syncCycle: false });
  }

  return profile;
}

/** Lazily catch up any NPC's physiology deterministically on demand (Tier 3 -> live). */
export function catchUpNpcPhysiology(game: Game, npcId: Id): void {
  const cfg = medicalConfigOf(game);
  if (!cfg.npcPhysiology) return;
  const c = game.world.characters[npcId];
  if (!c || c.isPlayer) return;
  const prof = ensureNpcPhysiologyProfile(game, npcId);
  if (!prof) return;

  const elapsedHours = Math.floor((game.world.time - prof.lastSteppedAt) / 60);
  if (elapsedHours <= 0) return;
  const hrs = Math.min(48, elapsedHours);

  stepCharacterMedicalHour(game, npcId, hrs);
  recoverBodyZones(game, npcId, hrs * 0.8);

  // Autonomous NPC self-care & realistic life events during elapsed hours
  const st = medicalStateOf(game, npcId);
  const subs = activeSubstancesOf(game, npcId);

  // 1. Morning coffee habit for balanced/active/desk adults (skipNeedStats preserves coarse/fine LOD energy parity)
  const mod = game.world.time % 1440;
  if (cfg.substancesAndMeds && mod >= 450 && mod <= 660 && !subs.some((s) => s.def.id === 'sub.caffeine')) {
    if (roll(game, `${npcId}|coffee|${Math.floor(game.world.time / 1440)}`) < 0.42) {
      takeSubstance(game, npcId, 'sub.caffeine', { silent: true, skipNeedStats: true });
    }
  }

  // 2. Autonomous self-care when ill or dehydrated
  if (st.electrolytes < 45) {
    takeSubstance(game, npcId, 'sub.electrolytes', { silent: true, skipNeedStats: true });
  }
  const activeAils = Object.values(st.ailments);
  if (activeAils.length > 0) {
    const untreat = activeAils.find((a) => !a.treated);
    if (untreat && roll(game, `${npcId}|selfcare|${Math.floor(game.world.time / 360)}`) < 0.35) {
      if (untreat.defId === 'ail.pollen-allergy') takeSubstance(game, npcId, 'sub.antihistamine', { silent: true, skipNeedStats: true });
      else takeSubstance(game, npcId, 'sub.ibuprofen', { silent: true, skipNeedStats: true });
    }
  }

  // 3. Occasional realistic everyday ailment or minor training strain (scaled cleanly by config multipliers)
  const dayBucket = Math.floor(game.world.time / 1440);
  if (cfg.acuteIllnesses && activeAils.length === 0) {
    const illRoll = roll(game, `${npcId}|ill|${dayBucket}`);
    if (illRoll < 0.012 * cfg.illnessRiskMult * cfg.npcPrevalenceMult) {
      const ails = ['ail.common-cold', 'ail.tension-headache', 'ail.pollen-allergy'];
      const chosen = ails[Math.floor(roll(game, `${npcId}|ill-pick|${dayBucket}`) * ails.length)]!;
      contractAcuteAilment(game, npcId, chosen, { severity: 1, silent: true });
    }
  }
  if (cfg.localizedInjuries && prof.archetype === 'athletic' && Object.keys(st.injuries).length === 0) {
    if (roll(game, `${npcId}|inj|${dayBucket}`) < 0.008 * cfg.injuryRiskMult * cfg.npcPrevalenceMult) {
      const injs = ['inj.shoulder-tendinitis', 'inj.hamstring-strain', 'inj.ankle-sprain'];
      const chosen = injs[Math.floor(roll(game, `${npcId}|inj-pick|${dayBucket}`) * injs.length)]!;
      inflictLocalizedInjury(game, npcId, chosen, { severity: 1, cause: 'training', silent: true });
    }
  }

  game.emit('npc.physiology-profile', {
    who: npcId,
    profile: { ...prof, lastSteppedAt: game.world.time } as unknown as Json,
  });
}

/** Build the trust-gated (or inspector-mode) Wellbeing & Care view for any NPC. */
export function npcWellbeingView(game: Game, npcId: Id): NpcWellbeingView {
  const cfg = medicalConfigOf(game);
  const c = game.world.characters[npcId];
  if (!cfg.npcPhysiology || !c || c.isPlayer) {
    return {
      enabled: false,
      inspectorMode: false,
      trustTier: 'stranger',
      archetype: 'balanced',
      chronotype: 'balanced',
      pronounDisplay: c?.pronouns === 'she' ? 'she/her' : c?.pronouns === 'he' ? 'he/him' : 'they/them',
      identityLabel: null,
      clues: [],
      sharedDetails: [],
      overview: null,
      topMuscles: [],
      chronicLabels: [],
      careOptions: [],
    };
  }

  const derived = deriveNpcArchetypeAndChrono(game, npcId);
  const prof = npcPhysiologyProfileOf(game, npcId) ?? {
    initializedAt: game.world.time,
    archetype: derived.archetype,
    chronotype: derived.chronotype,
    lastSteppedAt: game.world.time,
  };
  const overview = medicalOverviewReport(game, npcId);
  const fam = game.axis(game.player.id, npcId, 'familiarity');
  const aff = game.axis(game.player.id, npcId, 'affection');

  const trustTier: NpcWellbeingView['trustTier'] = cfg.npcVitalsInspector
    ? 'inspector'
    : fam >= 35 || aff >= 25
      ? 'trusted'
      : fam >= 12 || aff >= 10
        ? 'acquaintance'
        : 'stranger';

  // Observable external clues (always realistic, never leaking hidden numbers!)
  const clues: string[] = [];
  const chronicActive = chronicHealthReport(game, npcId).filter((x) => x.active);
  for (const a of overview.activeAilments) clues.push(a.def.visibleClue);
  for (const inj of overview.activeInjuries) clues.push(inj.def.visibleClue);
  if (overview.state.coreTempC >= 37.8) clues.push('looks slightly flushed');
  if (overview.state.sleepDebtHours >= 5) clues.push('has tired eyes from a short night');
  if (overview.activeSubstances.some((s) => s.def.id === 'sub.caffeine' && s.level >= 0.45)) clues.push('bright-eyed with fresh coffee energy');
  if (chronicActive.some((x) => x.def.id === 'autism')) clues.push('wearing comfortable noise-cancelling headphones');
  if (chronicActive.some((x) => x.def.id === 'depression' && x.flare >= 25)) clues.push('seems a little quiet and low on spoons today');
  if (chronicActive.some((x) => (x.def.id === 'anxiety' || x.def.id === 'social-anxiety') && x.flare >= 25)) {
    clues.push('fidgeting gently and scanning the busy room');
  }

  const condReport = bodyConditioningReport(game, npcId);
  const soreZone = condReport.find((z) => z.recovery === 'sore');
  if (soreZone) clues.push(`stretching out sore ${soreZone.meta.shortLabel.toLowerCase()}`);
  if (clues.length === 0) {
    clues.push(prof.archetype === 'athletic' ? 'looks energized and athletic' : 'seems comfortable and steady');
  }

  // Trust-gated shared details
  const sharedDetails: string[] = [];
  if (trustTier !== 'stranger') {
    for (const a of overview.activeAilments) {
      sharedDetails.push(`Dealing with ${a.def.label} (~${Math.ceil(a.ailment.hoursLeft)}h left${a.ailment.treated ? ', treating' : ''})`);
    }
    for (const inj of overview.activeInjuries) {
      sharedDetails.push(`Recovering from ${inj.def.label} (${Math.round(inj.injury.healProgress)}% healed)`);
    }
    if (trustTier === 'trusted' || trustTier === 'inspector') {
      for (const ch of chronicActive) {
        sharedDetails.push(`Manages ${ch.def.label}${ch.status === 'flaring' ? ' (flaring right now)' : ''}`);
      }
      if (overview.activeSubstances.length) {
        sharedDetails.push(`Active: ${overview.activeSubstances.map((s) => s.def.label).join(', ')}`);
      }
    }
  }

  const topMuscles = [...condReport]
    .filter((z) => z.level >= 8)
    .sort((a, b) => b.level - a.level)
    .slice(0, 4)
    .map((z) => ({ id: z.meta.id, label: z.meta.shortLabel, level: Math.round(z.level), tier: z.tier }));

  // Contextual caregiving options when standing in the same place as this NPC
  const samePlace = c.location === game.player.location;
  const venue = placeVenueKind(game.world.places[game.player.location], game.player.id);
  const hasAnyUnwell = overview.activeAilments.length > 0 || overview.activeInjuries.length > 0 || overview.state.coreTempC >= 37.6;
  const careOptions: NpcCareOption[] = [];

  if (samePlace) {
    careOptions.push({
      id: 'offer-water',
      label: 'Offer Water / Electrolytes',
      note: 'Hydrates & eases fatigue (+affection)',
      available: true,
    });
    careOptions.push({
      id: 'share-meal',
      label: hasAnyUnwell ? 'Share Warm Care Meal / Soup' : 'Share a Healthy Snack',
      note: hasAnyUnwell ? 'Speeds illness recovery & lifts mood' : 'Boosts nutrients & mood',
      available: true,
    });
    if (overview.activeInjuries.length > 0 || overview.activeAilments.some((a) => a.def.treatedBySubstances?.includes('sub.ibuprofen'))) {
      careOptions.push({
        id: 'offer-first-aid',
        label:
          overview.activeInjuries.length > 0
            ? overview.activeInjuries[0]!.repair.tissue === 'living'
              ? 'Help with Ice / Wrap First-Aid'
              : 'Offer manual repair'
            : 'Offer Painkiller & Rest',
        note: 'Actively speeds healing & relieves pain',
        available: true,
      });
    }
    if (hasAnyUnwell) {
      careOptions.push({
        id: 'suggest-clinic',
        label: 'Encourage a Clinic Checkup',
        note: 'Helps them get diagnosed & treated',
        available: true,
      });
    }
    if (venue === 'gym' || venue === 'dojo' || venue === 'park') {
      careOptions.push({
        id: 'spot-workout',
        label: 'Train & Spot Together (20m)',
        note: 'Boosts conditioning for both of you',
        available: game.stat(game.player.id, 'need.energy') >= 16,
      });
    }
    if (cfg.mentalHealthAndNeuro) {
      const hasNeuroOrSensory = chronicActive.some((x) => ['autism', 'adhd', 'anxiety', 'social-anxiety', 'ptsd'].includes(x.def.id));
      if (hasNeuroOrSensory) {
        careOptions.push({
          id: 'offer-quiet-break',
          label: 'Offer a Quiet Sensory Break',
          note: 'Steps away from noise & eases sensory load (+affection)',
          available: true,
        });
      }
      careOptions.push({
        id: 'check-in-listen',
        label: 'Check In & Listen Warmly',
        note: 'Genuine supportive chat easing stress & low-spoon days',
        available: true,
      });
    }
  }

  const idProf = identityAnatomyOf(game, npcId);
  return {
    enabled: true,
    inspectorMode: cfg.npcVitalsInspector,
    trustTier,
    archetype: prof.archetype,
    chronotype: prof.chronotype,
    pronounDisplay: idProf.pronounDisplay,
    identityLabel: trustTier === 'trusted' || trustTier === 'inspector' ? genderIdentityLabel(idProf) : null,
    clues,
    sharedDetails,
    overview: trustTier === 'trusted' || trustTier === 'inspector' ? overview : null,
    topMuscles,
    chronicLabels: chronicActive.map((x) => x.def.label),
    careOptions,
  };
}

/** Perform a caregiving or partner-training interaction with an NPC, genuinely updating their physiology! */
export function careForNpc(game: Game, npcId: Id, action: NpcCareActionId): { ok: boolean; message: string } {
  const c = game.world.characters[npcId];
  if (!c || c.isPlayer) return { ok: false, message: 'Character not found.' };
  catchUpNpcPhysiology(game, npcId);
  const name = game.displayName(game.player.id, npcId);

  if (action === 'offer-water') {
    takeSubstance(game, npcId, 'sub.electrolytes', { silent: true });
    recordMeal(game, npcId, {}, 'drink');
    absorbNutrients(game, npcId, { hydration: 24 });
    game.relate(game.player.id, npcId, { familiarity: 2, affection: 3 });
    game.advance(5);
    const msg = `You bring ${name} cool water and electrolytes — they look visibly steadier.`;
    game.narrate(msg, 'good');
    return { ok: true, message: msg };
  }

  if (action === 'share-meal') {
    // Prefer sharing a leftover meal from player inventory if carried
    const hasLeftover = (game.player.inventory['leftover-meal'] ?? 0) > 0;
    if (hasLeftover) game.give(game.player.id, 'leftover-meal', -1);
    recordMeal(game, npcId, { hydration: 20, fiber: 16 }, 'meal');
    absorbNutrients(game, npcId, { protein: 24, vitC: 22, hydration: 20, fiber: 16 });
    game.addStats(npcId, { 'need.food': 28, 'need.energy': 10 });
    // Warm care meal speeds up active acute ailment recovery!
    const st = medicalStateOf(game, npcId);
    if (Object.keys(st.ailments).length > 0) {
      stepCharacterMedicalHour(game, npcId, 6);
    }
    game.relate(game.player.id, npcId, { familiarity: 3, affection: 5 });
    game.remember(
      npcId,
      [game.player.id],
      hasLeftover ? 'brought me a warm home-cooked meal when I needed it' : 'made warm soup and tea to look after me',
      { kind: 'caregiving', salience: 7 },
    );
    game.advance(15);
    const msg = hasLeftover
      ? `You share a warm home-cooked meal with ${name} — their colour picks up right away.`
      : `You put together a warm soup and tea for ${name} — it helps them rest and recover faster.`;
    game.narrate(msg, 'good');
    return { ok: true, message: msg };
  }

  if (action === 'offer-first-aid') {
    const st = medicalStateOf(game, npcId);
    const firstInj = Object.values(st.injuries)[0];
    if (firstInj) {
      const service = zoneRepair(game, npcId, firstInj.zoneId).tissue !== 'living';
      const care = applyFirstAid(game, npcId, firstInj.zoneId, service ? 'repair' : 'ice');
      if (!care.ok) return care;
      const zoneLabel = BODY_ZONE_BY_ID[firstInj.zoneId]?.shortLabel ?? firstInj.zoneId;
      game.relate(game.player.id, npcId, { familiarity: 3, affection: 5 });
      game.remember(
        npcId,
        [game.player.id],
        service ? `helped repair my ${zoneLabel.toLowerCase()}` : `helped ice and wrap my sore ${zoneLabel.toLowerCase()}`,
        {
          kind: 'caregiving',
          salience: 7,
        },
      );
      const msg = service
        ? `You help repair the damage to ${name}’s ${zoneLabel.toLowerCase()}.`
        : `You help ice and wrap ${name}'s ${zoneLabel.toLowerCase()} — they thank you warmly.`;
      game.narrate(msg, 'good');
      return { ok: true, message: msg };
    }
    takeSubstance(game, npcId, 'sub.ibuprofen', { silent: true });
    game.relate(game.player.id, npcId, { familiarity: 2, affection: 4 });
    game.advance(5);
    const msg = `You offer ${name} ibuprofen and a quiet moment to sit — their tension eases.`;
    game.narrate(msg, 'good');
    return { ok: true, message: msg };
  }

  if (action === 'suggest-clinic') {
    runClinicalTriageAndDiagnose(game, npcId, 0);
    game.relate(game.player.id, npcId, { familiarity: 2, affection: 3 });
    const msg = `${name} takes your advice and books a quick clinic checkup to get properly treated.`;
    game.narrate(msg, 'good');
    return { ok: true, message: msg };
  }

  if (action === 'offer-quiet-break') {
    useSensoryDecompression(game, npcId, 'quiet-room');
    game.relate(game.player.id, npcId, { familiarity: 3, affection: 5 });
    game.remember(npcId, [game.player.id], 'invited me to take a quiet sensory break away from the noise', {
      kind: 'caregiving',
      salience: 7,
    });
    const msg = `You invite ${name} into a quieter corner for an unhurried sensory break — their shoulders visibly relax.`;
    game.narrate(msg, 'good');
    return { ok: true, message: msg };
  }

  if (action === 'check-in-listen') {
    const ch = { ...chronicHealthOf(game, npcId) };
    let updated = false;
    for (const cid of ['depression', 'anxiety', 'social-anxiety', 'ptsd', 'ocd', 'autism', 'adhd']) {
      if (ch[cid]) {
        ch[cid] = { ...ch[cid]!, flare: Math.max(0, ch[cid]!.flare - 32) };
        updated = true;
      }
    }
    if (updated) game.emit('chronic.update', { who: npcId, map: ch as unknown as Json });
    game.addStats(game.player.id, { 'need.social': 8, 'need.fun': 5 });
    game.relate(game.player.id, npcId, { familiarity: 4, affection: 5 });
    game.remember(npcId, [game.player.id], 'checked in on me and really listened without any pressure', {
      kind: 'caregiving',
      salience: 7,
    });
    game.advance(15);
    const msg = `You sit with ${name} and really listen, no pressure or rush — they tell you it made their whole day lighter.`;
    game.narrate(msg, 'good');
    return { ok: true, message: msg };
  }

  // spot-workout
  if (game.stat(game.player.id, 'need.energy') < 16) {
    return { ok: false, message: 'Too tired to train together right now.' };
  }
  applyBodyZoneTraining(game, game.player.id, ['chest', 'upper-back', 'cardio'], {
    secondaryZones: ['shoulders', 'abs'],
    intensity: 1.5,
    setsWorked: 2,
  });
  applyBodyZoneTraining(game, npcId, ['chest', 'upper-back', 'cardio'], {
    secondaryZones: ['shoulders', 'abs'],
    intensity: 1.5,
    setsWorked: 2,
  });
  game.addStats(game.player.id, { 'need.energy': -10, 'need.fun': 8, 'need.social': 10 });
  game.relate(game.player.id, npcId, { familiarity: 4, affection: 4 });
  game.remember(npcId, [game.player.id], 'spotted me through a focused partner workout', { kind: 'fitness', salience: 6 });
  game.advance(20);
  const msg = `You and ${name} run a focused partner workout, spotting each other through clean sets.`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

export function registerNpcPhysiologySystem(api: ModApi): void {
  api.event<{ who: Id; profile: Json }>({
    id: 'npc.physiology-profile',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.npcPhysiology = structuredClone(d.profile);
    },
    describe: () => null,
  });

  // 3-Tier Deterministic LOD Tick (every 6h):
  // - Only steps NPCs with active medical state or initialized profiles so 60-day logs stay lean & LOD-invariant.
  // - Unvisited NPCs remain zero-cost Tier 3 and catch up deterministically on demand via catchUpNpcPhysiology().
  api.system({
    id: 'core-life.npc-physiology-tick',
    every: 360,
    run(game) {
      const cfg = medicalConfigOf(game);
      if (!cfg.npcPhysiology) return;

      const curHour = Math.floor(game.world.time / 60);
      const players = game.players().map((id) => game.char(id));
      const ailDefs = new Map(acuteAilmentDefsRegistry(game).map((a) => [a.id, a]));

      for (const c of Object.values(game.world.characters)) {
        if (c.isPlayer) continue;
        const prof = npcPhysiologyProfileOf(game, c.id);
        const st = medicalStateOf(game, c.id);
        const hasActiveState = st.doses.length > 0 || Object.keys(st.injuries).length > 0 || Object.keys(st.ailments).length > 0;
        if (!prof && !hasActiveState) continue;

        const near = players.filter((p) => p.location === c.location);
        if (near.length || hasActiveState || players.some((p) => game.axis(p.id, c.id, 'familiarity') >= 25)) {
          catchUpNpcPhysiology(game, c.id);
          if (near.length && cfg.acuteIllnesses) {
            const npcSt = medicalStateOf(game, c.id);
            for (const act of Object.values(npcSt.ailments)) {
              const def = ailDefs.get(act.defId);
              if (!def?.contagious) continue;
              for (const me of near) {
                const vit = vitalsOf(game, me.id);
                const immuneResist = vit.nutrients.vitC >= 60 ? 0.6 : 1.0;
                if (roll(game, `spread|${c.id}|${me.id}|${curHour}|${def.id}`) < 0.04 * cfg.illnessRiskMult * immuneResist) {
                  game.as(me.id, () => contractAcuteAilment(game, me.id, def.id, { severity: 1, from: c.id }));
                }
              }
            }
          }
        }
      }
    },
  });
}

// Re-export convenience read-only snapshots for debugging/inspectors
export { bodyConditioningOf, chronicHealthOf, injuryDefsRegistry };
