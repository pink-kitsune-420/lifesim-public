// Realistic Clinical Health Layer: Bodily Symptoms, Doctor-Gated Lab Results, Physical Vitals,
// Pharmacy Home Monitoring Devices, GP Checkups & Specialist Consultations.
// 100% deterministic, event-sourced, replay-safe, and setting-free.

import { MINUTES_PER_DAY, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { formatGlucose, runClinicBloodwork, vitalsOf, vitalsReport } from './food-health';
import { chronicHealthOf, chronicHealthReport, summarizeChronicForClinic } from './health-conditions';

export type SymptomSeverity = 'positive' | 'mild' | 'moderate' | 'urgent';

export interface FeltSymptom {
  id: string;
  title: string;
  sensation: string;
  severity: SymptomSeverity;
  suggestDoctor: boolean;
  hint: string;
  category: 'metabolic' | 'hormone' | 'nutrient' | 'stress' | 'chronic' | 'acute';
}

export interface ComputedClinicalVitals {
  bpSys: number;
  bpDia: number;
  bpWord: string;
  hrBpm: number;
  tempC: number;
  peakFlowLpm: number;
  spo2Pct: number;
  vitDNgMl: number;
  ferritinNgMl: number;
  cortisolMcgDl: number;
}

export interface LabSnapshot {
  at: number;
  source: 'gp-bloodwork' | 'gp-checkup' | 'specialist' | 'home-device';
  sourceLabel: string;
  bpSys?: number;
  bpDia?: number;
  hrBpm?: number;
  tempC?: number;
  peakFlowLpm?: number;
  spo2Pct?: number;
  estradiolPgMl?: number;
  testosteroneNgDl?: number;
  cortisolMcgDl?: number;
  vitDNgMl?: number;
  vitDPct?: number;
  ferritinNgMl?: number;
  ironPct?: number;
  vitCPct?: number;
  proteinPct?: number;
  fiberPct?: number;
  hydrationPct?: number;
  immunityPct?: number;
  glucoseMgDl?: number;
  estimatedA1c?: number;
  timeInRangePct?: number;
  doctorNote: string;
}

export interface ClinicalRecord {
  /** Override for Realistic Labs (doctor/device-gated numbers). Undefined inherits world option `health.realisticLabs` (default true). */
  realisticLabs?: boolean;
  /** Most recent full GP bloodwork snapshot (valid 14 in-game days). */
  lastBloodwork?: LabSnapshot;
  /** Most recent physical checkup or home vitals reading (valid 7 in-game days). */
  lastVitalsCheck?: LabSnapshot;
  /** Most recent fingerstick glucose check (valid 4 hours). */
  lastFingerstick?: { at: number; glucoseMgDl: number };
  /** Most recent specialist consult. */
  lastSpecialistAt?: number;
  specialistPlan?: string;
  /** Active GP care plan timestamp. */
  carePlanUntil?: number;
  /** Rolling history of up to 12 clinic visits, blood panels & home readings. */
  history: LabSnapshot[];
}

export interface ClinicalVisibility {
  realisticLabs: boolean;
  /** True when Hormone, Vitamin, & A1C lab values are visible (sandbox mode OR recent GP bloodwork within 14d). */
  labsKnown: boolean;
  labsAgeHours: number | null;
  labsStale: boolean;
  /** True when BP, Heart Rate, Temp & Peak Flow are visible (sandbox mode OR GP checkup / home cuff within 7d). */
  vitalsKnown: boolean;
  vitalsAgeHours: number | null;
  /** True when Blood Glucose is streaming continuously (sandbox mode OR wearing a CGM). */
  glucoseLive: boolean;
  /** True when at least a recent glucose reading is known (CGM, fingerstick <=4h, or recent lab). */
  glucoseKnown: boolean;
  fingerstickAgeHours: number | null;
  hasCarePlan: boolean;
  ownedDevices: {
    glucometer: boolean;
    bpCuff: boolean;
    peakFlow: boolean;
    thermometer: boolean;
  };
}

export type HomeMonitorKind = 'glucometer' | 'bp-cuff' | 'peak-flow' | 'thermometer';

export const HOME_MONITOR_ITEMS: Record<HomeMonitorKind, { itemId: Id; label: string; short: string }> = {
  glucometer: { itemId: 'med.glucometer', label: 'Blood Glucose Meter', short: 'Check fingerstick glucose' },
  'bp-cuff': { itemId: 'med.bp-cuff', label: 'Home Blood Pressure Cuff', short: 'Measure BP & pulse' },
  'peak-flow': { itemId: 'med.peak-flow', label: 'Asthma Peak Flow Meter', short: 'Measure lung peak flow' },
  thermometer: { itemId: 'med.thermometer', label: 'Digital Thermometer', short: 'Check temperature' },
};

const LAB_VALID_MINUTES = 14 * MINUTES_PER_DAY;
const VITALS_VALID_MINUTES = 7 * MINUTES_PER_DAY;
const FINGERSTICK_VALID_MINUTES = 4 * 60;

export function clinicalRecordOf(game: Game, who: Id): ClinicalRecord {
  const raw = game.world.characters[who]?.flags.clinical as unknown as Partial<ClinicalRecord> | undefined;
  return {
    realisticLabs: raw?.realisticLabs,
    lastBloodwork: raw?.lastBloodwork,
    lastVitalsCheck: raw?.lastVitalsCheck,
    lastFingerstick: raw?.lastFingerstick,
    lastSpecialistAt: raw?.lastSpecialistAt,
    specialistPlan: raw?.specialistPlan,
    carePlanUntil: raw?.carePlanUntil,
    history: Array.isArray(raw?.history) ? [...raw.history] : [],
  };
}

/** Deterministic underlying clinical vitals (only revealed in full after doctor checkups, bloodwork, or home devices). */
export function computedClinicalVitals(game: Game, who: Id): ComputedClinicalVitals {
  const v = vitalsOf(game, who);
  const chronic = chronicHealthOf(game, who);
  const fitness = game.stat(who, 'skill.fitness');
  const caffeinated = game.hasCondition(who, 'caffeinated');
  const hasFlu = game.hasCondition(who, 'flu');

  const hypState = chronic['hypertension'];
  const potsState = chronic['pots'];
  const astState = chronic['asthma'];
  const thyState = chronic['hypothyroid'];

  const hypDailyActive = !!hypState?.lastDailyAt && game.world.time - hypState.lastDailyAt < 24 * 60;
  let bpSys = 114 + Math.round((v.hormones.cortisol - 30) * 0.28) + (caffeinated ? 6 : 0);
  let bpDia = 74 + Math.round((v.hormones.cortisol - 30) * 0.16) + (caffeinated ? 4 : 0);
  if (hypState) {
    bpSys += hypDailyActive ? 10 : 24 + Math.round(hypState.flare * 0.16);
    bpDia += hypDailyActive ? 6 : 13 + Math.round(hypState.flare * 0.1);
  }
  if (potsState && v.nutrients.hydration < 55) {
    bpSys -= 10;
    bpDia -= 6;
  }
  bpSys = Math.max(92, Math.min(168, bpSys));
  bpDia = Math.max(58, Math.min(104, bpDia));
  const bpWord = bpSys >= 140 || bpDia >= 90 ? 'High' : bpSys >= 128 || bpDia >= 84 ? 'Elevated' : bpSys < 98 ? 'Low' : 'Normal';

  let hrBpm = 70 - Math.round(Math.min(12, fitness * 0.14)) + Math.round((v.hormones.cortisol - 30) * 0.25);
  if (caffeinated) hrBpm += 7;
  if (hasFlu) hrBpm += 12;
  if (potsState && potsState.flare >= 30) hrBpm += Math.round(12 + potsState.flare * 0.22);
  if (v.nutrients.hydration < 45) hrBpm += 6;
  hrBpm = Math.max(52, Math.min(124, hrBpm));

  let tempC = 36.7;
  if (hasFlu) tempC = 38.3;
  else if (thyState && thyState.flare >= 45) tempC = 36.3;

  let peakFlowLpm = 490;
  let spo2Pct = 99;
  if (astState) {
    peakFlowLpm = Math.max(290, Math.round(480 - astState.flare * 2.1));
    spo2Pct = astState.flare >= 65 ? 95 : astState.flare >= 35 ? 97 : 99;
  }

  const vitDNgMl = Math.round(10 + v.nutrients.vitD * 0.56); // 10..66 ng/mL (optimal 30..60)
  const ferritinNgMl = Math.round(12 + v.nutrients.ironB12 * 1.05); // 12..117 ng/mL (optimal 40..100)
  const cortisolMcgDl = Math.round((5 + v.hormones.cortisol * 0.22) * 10) / 10; // 5..27 ug/dL

  return { bpSys, bpDia, bpWord, hrBpm, tempC, peakFlowLpm, spo2Pct, vitDNgMl, ferritinNgMl, cortisolMcgDl };
}

export function clinicalVisibility(game: Game, who: Id): ClinicalVisibility {
  const rec = clinicalRecordOf(game, who);
  const v = vitalsOf(game, who);
  const now = game.world.time;
  const realisticLabs = rec.realisticLabs ?? game.option<boolean>('health.realisticLabs') !== false;

  const labsAgeHours = rec.lastBloodwork ? Math.max(0, Math.floor((now - rec.lastBloodwork.at) / 60)) : null;
  const labsFresh = rec.lastBloodwork !== undefined && now - rec.lastBloodwork.at <= LAB_VALID_MINUTES;
  const labsKnown = !realisticLabs || labsFresh;
  const labsStale = realisticLabs && rec.lastBloodwork !== undefined && !labsFresh;

  const vitalsAgeHours = rec.lastVitalsCheck ? Math.max(0, Math.floor((now - rec.lastVitalsCheck.at) / 60)) : null;
  const vitalsKnown = !realisticLabs || (rec.lastVitalsCheck !== undefined && now - rec.lastVitalsCheck.at <= VITALS_VALID_MINUTES);

  const fingerstickAgeHours = rec.lastFingerstick ? Math.max(0, Math.floor((now - rec.lastFingerstick.at) / 60)) : null;
  const fingerstickFresh = rec.lastFingerstick !== undefined && now - rec.lastFingerstick.at <= FINGERSTICK_VALID_MINUTES;
  const glucoseLive = !realisticLabs || v.diabetes.cgmWorn;
  const glucoseKnown = glucoseLive || fingerstickFresh || labsFresh;

  return {
    realisticLabs,
    labsKnown,
    labsAgeHours,
    labsStale,
    vitalsKnown,
    vitalsAgeHours,
    glucoseLive,
    glucoseKnown,
    fingerstickAgeHours,
    hasCarePlan: (rec.carePlanUntil ?? -1) > now,
    ownedDevices: {
      glucometer: game.has(who, HOME_MONITOR_ITEMS.glucometer.itemId) > 0,
      bpCuff: game.has(who, HOME_MONITOR_ITEMS['bp-cuff'].itemId) > 0,
      peakFlow: game.has(who, HOME_MONITOR_ITEMS['peak-flow'].itemId) > 0,
      thermometer: game.has(who, HOME_MONITOR_ITEMS.thermometer.itemId) > 0,
    },
  };
}

/** Realistic bodily sensations & symptoms you can feel directly — even without lab work or devices. */
export function feltSymptomsOf(game: Game, who: Id): FeltSymptom[] {
  const out: FeltSymptom[] = [];
  const rep = vitalsReport(game, who);
  const v = rep.vitals;
  const chronic = chronicHealthReport(game, who).filter((c) => c.active);

  // Acute conditions
  if (game.hasCondition(who, 'flu')) {
    out.push({
      id: 'sym.flu',
      title: 'Feverish chills & body aches',
      sensation: 'Your head feels heavy, muscles ache, and waves of hot and cold come and go.',
      severity: 'urgent',
      suggestDoctor: true,
      hint: 'Rest at home, drink fluids, take flu tablets, or see the GP for a sick note.',
      category: 'acute',
    });
  }
  if (game.hasCondition(who, 'upset-stomach')) {
    out.push({
      id: 'sym.stomach',
      title: 'Queasy, knotted stomach',
      sensation: 'Your stomach feels unsettled after eating something past its best.',
      severity: 'moderate',
      suggestDoctor: false,
      hint: 'Sip cool water, rest, and toss spoiled items from your fridge or bag.',
      category: 'acute',
    });
  }
  if (game.hasCondition(who, 'sprained')) {
    out.push({
      id: 'sym.sprain',
      title: 'Swollen, tender ankle',
      sensation: 'Putting sudden weight on your ankle sends a sharp twinge up your calf.',
      severity: 'moderate',
      suggestDoctor: true,
      hint: 'See the GP clinic to have it strapped and speed recovery.',
      category: 'acute',
    });
  }

  // Metabolic / Blood Sugar sensations
  if (v.diabetes.glucoseMgDl < 70) {
    out.push({
      id: 'sym.hypo',
      title: 'Shaky hands & cold sweat',
      sensation: 'Sudden hollow hunger, light-headedness, and trembling fingers — classic signs of a blood sugar drop.',
      severity: 'urgent',
      suggestDoctor: false,
      hint: 'Take a Glucose Tablet right away or eat fruit/sweet carbs.',
      category: 'metabolic',
    });
  } else if (v.diabetes.mode !== 'none' && v.diabetes.glucoseMgDl > 205) {
    out.push({
      id: 'sym.hyper',
      title: 'Heavy thirst & sluggish focus',
      sensation: 'Dry mouth, tired eyes, and syrupy fatigue — feels like blood sugar is running high.',
      severity: 'moderate',
      suggestDoctor: true,
      hint: 'Check glucose with a CGM or fingerstick meter, hydrate, walk, or dose rapid insulin.',
      category: 'metabolic',
    });
  } else if (v.hormones.bloodSugar < 45) {
    out.push({
      id: 'sym.bs-dip',
      title: 'Mid-day energy slump',
      sensation: 'Feeling a little unfocused and hollow between meals.',
      severity: 'mild',
      suggestDoctor: false,
      hint: 'A meal with protein and fiber will steady your energy.',
      category: 'metabolic',
    });
  }

  // Hormone & HRT sensations
  if (v.cycle.mode === 'estrogen-hrt' || v.cycle.mode === 'testosterone-hrt') {
    if (rep.cycle.doseDue) {
      out.push({
        id: 'sym.hrt-due',
        title: 'Hormone rhythm dipping',
        sensation:
          v.cycle.mode === 'estrogen-hrt'
            ? 'Mild fatigue, subtle temperature flushes, and a slightly flatter mood — feels like it is time for your next estradiol dose.'
            : 'Lower energy and flatter drive — feels like your next testosterone dose is coming due.',
        severity: 'mild',
        suggestDoctor: false,
        hint: 'Take your scheduled HRT dose in Cycle / HRT, or visit the GP clinic for a hormone panel.',
        category: 'hormone',
      });
    } else if (rep.cycle.inTargetRange) {
      out.push({
        id: 'sym.hrt-steady',
        title: 'Steady, aligned hormone rhythm',
        sensation: 'Mood and comfort feel grounded and even on your current HRT schedule.',
        severity: 'positive',
        suggestDoctor: false,
        hint: 'Periodic GP bloodwork confirms exact Estradiol (E2) & Testosterone (T) levels.',
        category: 'hormone',
      });
    }
  } else if (v.cycle.mode === 'natural' && rep.cycle.phase === 'Menstrual') {
    out.push({
      id: 'sym.menstrual',
      title: 'Period cramps & low stamina',
      sensation: 'Dull lower-belly ache and heavier legs — your body is asking for warmth and iron-rich food.',
      severity: 'mild',
      suggestDoctor: false,
      hint: 'Warm meals, iron-rich foods, and gentle rest help.',
      category: 'hormone',
    });
  }

  // Nutrient & Hydration sensations
  if (v.nutrients.hydration < 45) {
    out.push({
      id: 'sym.dehydrated',
      title: 'Dry mouth & dull forehead headache',
      sensation: 'Your lips feel dry and a faint pressure sits behind your eyes.',
      severity: v.nutrients.hydration < 25 ? 'moderate' : 'mild',
      suggestDoctor: false,
      hint: 'Drink a glass of water at the tap or mix an electrolyte sachet.',
      category: 'nutrient',
    });
  }
  if (v.nutrients.ironB12 < 45) {
    out.push({
      id: 'sym.low-iron',
      title: 'Cold hands & quicker breathlessness',
      sensation: 'Fingers feel chilly and stairs take a little more breath than usual.',
      severity: v.nutrients.ironB12 < 25 ? 'moderate' : 'mild',
      suggestDoctor: true,
      hint: 'Ask the GP for a blood panel (ferritin/B12), eat spinach/beans/eggs/beef, or take Iron + B12.',
      category: 'nutrient',
    });
  }
  if (v.nutrients.vitD < 42) {
    out.push({
      id: 'sym.low-vitd',
      title: 'Achy muscles & low grey-day mood',
      sensation: 'Joints feel subtly stiff and motivation dips on overcast days.',
      severity: 'mild',
      suggestDoctor: true,
      hint: 'GP bloodwork can confirm Vitamin D levels; daylight walks, salmon, eggs, or Vitamin D3 drops help.',
      category: 'nutrient',
    });
  }

  // Stress & Circadian sensations
  if (v.hormones.cortisol > 62) {
    out.push({
      id: 'sym.stress',
      title: 'Tight shoulders & wired tension',
      sensation: 'Your jaw feels clenched and your pulse sits a little fast.',
      severity: v.hormones.cortisol > 75 ? 'moderate' : 'mild',
      suggestDoctor: false,
      hint: 'Unwind on the couch, take a walk outdoors, or get a full night of sleep.',
      category: 'stress',
    });
  }

  // Active Chronic Conditions (universal & modular — works automatically for ALL built-in & modded conditions!)
  for (const c of chronic) {
    if (c.flare >= 28) {
      out.push({
        id: `sym.chronic.${c.def.id}`,
        title: c.status === 'flaring' ? `${c.def.flareCondition.label} (${c.def.label})` : `Mild ${c.def.label.toLowerCase()} symptoms`,
        sensation:
          c.status === 'flaring'
            ? c.def.flareCondition.description
            : `${c.def.summary}${c.activeTriggers.length ? ` Aggravated by: ${c.activeTriggers.join(', ').toLowerCase()}.` : ''}`,
        severity: c.status === 'flaring' ? 'urgent' : 'mild',
        suggestDoctor: c.status === 'flaring',
        hint: c.def.flareCondition.remedyHint,
        category: 'chronic',
      });
    }
  }

  const order: Record<SymptomSeverity, number> = { urgent: 0, moderate: 1, mild: 2, positive: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

function saveClinical(game: Game, who: Id, next: ClinicalRecord): void {
  const trimmed: ClinicalRecord = { ...next, history: next.history.slice(-12) };
  game.emit('clinical.update', { who, record: trimmed as unknown as Json });
}

export function setRealisticLabsMode(game: Game, who: Id, enabled: boolean): { ok: boolean; message: string } {
  const cur = clinicalRecordOf(game, who);
  saveClinical(game, who, { ...cur, realisticLabs: enabled });
  return {
    ok: true,
    message: enabled
      ? 'Realistic Labs enabled — visit the GP clinic or use home monitors to reveal exact clinical numbers.'
      : 'Sandbox Numbers enabled — showing live raw hormone, vitamin, and vitals metrics.',
  };
}

/** GP Clinic physical checkup: measures BP, Heart Rate, Temp, Peak Flow, reviews symptoms, & writes a 14-day Care Plan. */
export function performGpCheckup(game: Game, who: Id): { ok: boolean; snapshot: LabSnapshot; message: string } {
  const cur = clinicalRecordOf(game, who);
  const cv = computedClinicalVitals(game, who);
  const syms = feltSymptomsOf(game, who).filter((s) => s.severity !== 'positive');
  const chronicNotes = summarizeChronicForClinic(game, who);

  const notes: string[] = [
    `BP ${cv.bpSys}/${cv.bpDia} mmHg (${cv.bpWord})`,
    `Pulse ${cv.hrBpm} bpm`,
    `Temp ${cv.tempC.toFixed(1)}°C`,
    `Peak Flow ${cv.peakFlowLpm} L/min (SpO2 ${cv.spo2Pct}%)`,
  ];
  if (chronicNotes.length) notes.push(`Conditions: ${chronicNotes.join(', ')}`);
  if (syms.some((s) => s.suggestDoctor)) {
    notes.push(
      `Noted symptoms: ${syms
        .filter((s) => s.suggestDoctor)
        .map((s) => s.title.toLowerCase())
        .join(', ')} — bloodwork recommended if not recent`,
    );
  } else {
    notes.push('Overall physical exam looks reassuring');
  }

  const doctorNote = `${notes.join(' · ')}.`;
  const snapshot: LabSnapshot = {
    at: game.world.time,
    source: 'gp-checkup',
    sourceLabel: 'GP Physical Checkup',
    bpSys: cv.bpSys,
    bpDia: cv.bpDia,
    hrBpm: cv.hrBpm,
    tempC: cv.tempC,
    peakFlowLpm: cv.peakFlowLpm,
    spo2Pct: cv.spo2Pct,
    doctorNote,
  };

  saveClinical(game, who, {
    ...cur,
    lastVitalsCheck: snapshot,
    carePlanUntil: Math.max(cur.carePlanUntil ?? 0, game.world.time + 14 * MINUTES_PER_DAY),
    history: [...cur.history, snapshot],
  });
  if (game.content.conditions.has('doctor-care-plan')) {
    game.addCondition(who, 'doctor-care-plan', 14 * 24);
  }
  if (game.char(who).isPlayer) {
    game.remember(who, [], `GP checkup: ${doctorNote}`, { kind: 'health', salience: 5 });
    game.narrate(
      `The doctor listens to your chest, checks your blood pressure and pulse, and goes over how you've been feeling. ${doctorNote}`,
      'good',
    );
  }
  return { ok: true, snapshot, message: doctorNote };
}

/** GP Clinic comprehensive bloodwork: unlocks dated Hormone (E2/T/Cortisol), Vitamin (Vit D/Ferritin/Vit C), & Metabolic (Glucose/A1C) panels! */
export function performGpBloodwork(game: Game, who: Id): { ok: boolean; snapshot: LabSnapshot; message: string } {
  const base = runClinicBloodwork(game, who);
  const cur = clinicalRecordOf(game, who);
  const rep = vitalsReport(game, who);
  const cv = computedClinicalVitals(game, who);
  const v = rep.vitals;

  const advice: string[] = [];
  if (v.cycle.mode === 'estrogen-hrt' || v.cycle.mode === 'testosterone-hrt') {
    advice.push(
      rep.cycle.inTargetRange
        ? `E2 ${rep.cycle.estradiolPgMl} pg/mL & T ${rep.cycle.testosteroneNgDl} ng/dL are right in your target range`
        : `E2 ${rep.cycle.estradiolPgMl} pg/mL & T ${rep.cycle.testosteroneNgDl} ng/dL are slightly off target — steady dosing or a specialist review can fine-tune your route`,
    );
  }
  if (v.diabetes.mode !== 'none') {
    advice.push(`Glucose ${rep.diabetes.formatted}, Est. A1C ${rep.diabetes.estimatedA1c}% (${rep.diabetes.timeInRangePct}% Time in Range)`);
  }
  if (cv.vitDNgMl < 30) advice.push(`Vitamin D is low (${cv.vitDNgMl} ng/mL) — Vitamin D3 drops or daylight walks recommended`);
  else advice.push(`Vitamin D healthy (${cv.vitDNgMl} ng/mL)`);
  if (cv.ferritinNgMl < 35) advice.push(`Ferritin/Iron is low (${cv.ferritinNgMl} ng/mL) — consider Iron + B12`);
  else advice.push(`Iron/Ferritin steady (${cv.ferritinNgMl} ng/mL)`);

  const doctorNote = `${advice.join(' · ')}.`;
  const snapshot: LabSnapshot = {
    at: game.world.time,
    source: 'gp-bloodwork',
    sourceLabel: 'GP Bloodwork & Hormone Panel',
    estradiolPgMl: rep.cycle.estradiolPgMl,
    testosteroneNgDl: rep.cycle.testosteroneNgDl,
    cortisolMcgDl: cv.cortisolMcgDl,
    vitDNgMl: cv.vitDNgMl,
    vitDPct: Math.round(v.nutrients.vitD),
    ferritinNgMl: cv.ferritinNgMl,
    ironPct: Math.round(v.nutrients.ironB12),
    vitCPct: Math.round(v.nutrients.vitC),
    proteinPct: Math.round(v.nutrients.protein),
    fiberPct: Math.round(v.nutrients.fiber),
    hydrationPct: Math.round(v.nutrients.hydration),
    immunityPct: Math.round(v.hormones.immunity),
    glucoseMgDl: Math.round(v.diabetes.glucoseMgDl),
    estimatedA1c: rep.diabetes.estimatedA1c,
    timeInRangePct: rep.diabetes.timeInRangePct,
    doctorNote,
  };

  saveClinical(game, who, {
    ...cur,
    lastBloodwork: snapshot,
    history: [...cur.history, snapshot],
  });
  return { ok: base.ok, snapshot, message: doctorNote };
}

/** Endocrinology / Specialist consultation at Clinic or Hospital: fine-tunes HRT, Diabetes, or Chronic Action Plan & calms flares. */
export function performSpecialistConsult(game: Game, who: Id): { ok: boolean; plan: string } {
  const cur = clinicalRecordOf(game, who);
  const rep = vitalsReport(game, who);
  const chronic = chronicHealthOf(game, who);
  const plans: string[] = [];

  if (rep.cycle.mode === 'estrogen-hrt') {
    plans.push(
      rep.cycle.inTargetRange
        ? `Endocrinology: Estrogen HRT (${rep.cycle.routeLabel}) looks wonderfully balanced — keep your current rhythm.`
        : `Endocrinology: Consider transdermal patches or weekly injections with steady blocker timing to smooth your E2/T curve.`,
    );
  } else if (rep.cycle.mode === 'testosterone-hrt') {
    plans.push(
      rep.cycle.inTargetRange
        ? `Endocrinology: Testosterone HRT (${rep.cycle.routeLabel}) is sitting cleanly in target range.`
        : `Endocrinology: Keep weekly injections or daily gel consistent and re-check trough levels in two weeks.`,
    );
  }

  if (rep.diabetes.mode !== 'none') {
    plans.push(
      rep.diabetes.timeInRangePct >= 70
        ? `Diabetes care: ${rep.diabetes.timeInRangePct}% Time in Range (Est. A1C ${rep.diabetes.estimatedA1c}%) — strong control.`
        : `Diabetes care: Pair higher-carb meals with protein/fiber, stay on daily ${rep.diabetes.dailyMedLabel}, and use rapid insulin early for highs.`,
    );
  }

  // Gently calm active chronic flares with a refreshed action plan
  const activeIds = Object.keys(chronic);
  if (activeIds.length) {
    const nextMap = { ...chronic };
    for (const cid of activeIds) {
      const st = nextMap[cid]!;
      nextMap[cid] = { ...st, flare: Math.max(0, Math.round(st.flare - 28)) };
    }
    game.emit('chronic.update', { who, map: nextMap as unknown as Json });
    plans.push(`Updated action plan for ${activeIds.length} chronic condition${activeIds.length === 1 ? '' : 's'} — symptom tension eased.`);
  }

  if (!plans.length) {
    plans.push('Preventive wellness review complete — sleep, balanced nutrition, and daylight walks are keeping your physiology strong.');
  }

  const plan = plans.join(' ');
  const cv = computedClinicalVitals(game, who);
  const snapshot: LabSnapshot = {
    at: game.world.time,
    source: 'specialist',
    sourceLabel: 'Specialist & Endocrinology Consult',
    bpSys: cv.bpSys,
    bpDia: cv.bpDia,
    hrBpm: cv.hrBpm,
    estradiolPgMl: rep.cycle.estradiolPgMl,
    testosteroneNgDl: rep.cycle.testosteroneNgDl,
    glucoseMgDl: Math.round(rep.diabetes.glucoseMgDl),
    estimatedA1c: rep.diabetes.estimatedA1c,
    doctorNote: plan,
  };

  saveClinical(game, who, {
    ...cur,
    lastSpecialistAt: game.world.time,
    specialistPlan: plan,
    lastVitalsCheck: snapshot,
    carePlanUntil: Math.max(cur.carePlanUntil ?? 0, game.world.time + 21 * MINUTES_PER_DAY),
    history: [...cur.history, snapshot],
  });
  if (game.content.conditions.has('doctor-care-plan')) {
    game.addCondition(who, 'doctor-care-plan', 21 * 24);
  }
  if (game.char(who).isPlayer) {
    game.remember(who, [], `Specialist consultation: ${plan}`, { kind: 'health', salience: 5 });
    game.narrate(`You meet with the specialist to review your regimen and symptoms. ${plan}`, 'good');
  }
  return { ok: true, plan };
}

/** Use a pharmacy-bought home monitoring device anytime (1-2 min) to reveal exact readings between GP visits! */
export function useHomeMonitor(game: Game, who: Id, device: HomeMonitorKind): { ok: boolean; message: string } {
  const spec = HOME_MONITOR_ITEMS[device];
  if (game.has(who, spec.itemId) <= 0) {
    return { ok: false, message: `You don't own a ${spec.label} yet — pick one up at the pharmacy.` };
  }
  const cur = clinicalRecordOf(game, who);
  const rep = vitalsReport(game, who);
  const cv = computedClinicalVitals(game, who);
  game.advance(2);

  if (device === 'glucometer') {
    const mg = Math.round(rep.vitals.diabetes.glucoseMgDl);
    const formatted = formatGlucose(mg, rep.diabetes.unit);
    const msg = `Fingerstick glucose reading: ${formatted} (${rep.diabetes.bandWord}).`;
    const snap: LabSnapshot = {
      at: game.world.time,
      source: 'home-device',
      sourceLabel: 'Home Blood Glucose Meter',
      glucoseMgDl: mg,
      doctorNote: msg,
    };
    saveClinical(game, who, { ...cur, lastFingerstick: { at: game.world.time, glucoseMgDl: mg }, history: [...cur.history, snap] });
    game.narrate(msg, 'info');
    return { ok: true, message: msg };
  }

  if (device === 'bp-cuff') {
    const msg = `Home BP cuff reads ${cv.bpSys}/${cv.bpDia} mmHg (${cv.bpWord}) · Pulse ${cv.hrBpm} bpm.`;
    const snap: LabSnapshot = {
      ...(cur.lastVitalsCheck ?? {}),
      at: game.world.time,
      source: 'home-device',
      sourceLabel: 'Home Blood Pressure Cuff',
      bpSys: cv.bpSys,
      bpDia: cv.bpDia,
      hrBpm: cv.hrBpm,
      doctorNote: msg,
    };
    saveClinical(game, who, { ...cur, lastVitalsCheck: snap, history: [...cur.history, snap] });
    game.narrate(msg, 'info');
    return { ok: true, message: msg };
  }

  if (device === 'peak-flow') {
    const msg = `Peak flow meter reads ${cv.peakFlowLpm} L/min (SpO2 ${cv.spo2Pct}%) — ${cv.peakFlowLpm >= 420 ? 'airways are open and clear.' : 'airways feel narrowed; consider your reliever inhaler.'}`;
    const snap: LabSnapshot = {
      ...(cur.lastVitalsCheck ?? {}),
      at: game.world.time,
      source: 'home-device',
      sourceLabel: 'Asthma Peak Flow Meter',
      peakFlowLpm: cv.peakFlowLpm,
      spo2Pct: cv.spo2Pct,
      doctorNote: msg,
    };
    saveClinical(game, who, { ...cur, lastVitalsCheck: snap, history: [...cur.history, snap] });
    game.narrate(msg, 'info');
    return { ok: true, message: msg };
  }

  const msg = `Digital thermometer reads ${cv.tempC.toFixed(1)}°C (${(cv.tempC * 1.8 + 32).toFixed(1)}°F)${cv.tempC >= 37.8 ? ' — running a fever.' : ' — normal temperature.'}`;
  const snap: LabSnapshot = {
    ...(cur.lastVitalsCheck ?? {}),
    at: game.world.time,
    source: 'home-device',
    sourceLabel: 'Digital Thermometer',
    tempC: cv.tempC,
    doctorNote: msg,
  };
  saveClinical(game, who, { ...cur, lastVitalsCheck: snap, history: [...cur.history, snap] });
  game.narrate(msg, 'info');
  return { ok: true, message: msg };
}

export function registerClinicalHealthSystem(api: ModApi): void {
  api.worldOption({
    id: 'health.realisticLabs',
    label: 'Realistic doctor-gated labs',
    type: 'boolean',
    default: true,
    description:
      'Feel realistic bodily symptoms day-to-day; visit the GP clinic for bloodwork/checkups (or buy home monitors) to reveal exact hormone, vitamin, A1C, and blood pressure numbers.',
  });

  api.condition({
    id: 'doctor-care-plan',
    label: 'Doctor care plan',
    description: 'Following an up-to-date GP or specialist care plan brings calm reassurance.',
    tone: 'good',
    category: 'physical',
    mood: 2,
    remedyHint: 'Renewed whenever you visit the GP clinic for a checkup or specialist consult.',
  });

  // Pharmacy Home Monitoring Devices (sold at any shop:pharmacy)
  api.item({
    id: 'med.glucometer',
    label: 'Blood Glucose Meter',
    price: 18.0,
    size: 'tiny',
    weightKg: 0.15,
    tags: ['device', 'medicine', 'diabetes', 'sold:pharmacy'],
    description: 'Pocket fingerstick meter for checking exact blood glucose (mg/dL or mmol/L) anytime.',
  });
  api.item({
    id: 'med.bp-cuff',
    label: 'Home Blood Pressure Cuff',
    price: 24.0,
    size: 'small',
    weightKg: 0.4,
    tags: ['device', 'medicine', 'chronic', 'sold:pharmacy'],
    description: 'Automatic upper-arm cuff for measuring exact Blood Pressure (mmHg) and Heart Rate at home.',
  });
  api.item({
    id: 'med.peak-flow',
    label: 'Asthma Peak Flow Meter',
    price: 14.0,
    size: 'tiny',
    weightKg: 0.12,
    tags: ['device', 'medicine', 'chronic', 'sold:pharmacy'],
    description: 'Handheld breathing meter that measures exact lung peak flow (L/min) for asthma tracking.',
  });
  api.item({
    id: 'med.thermometer',
    label: 'Digital Thermometer',
    price: 8.0,
    size: 'tiny',
    weightKg: 0.06,
    tags: ['device', 'medicine', 'sold:pharmacy'],
    description: 'Checks exact body temperature (°C / °F) when you feel feverish or run-down.',
  });

  api.event<{ who: Id; record: Json }>({
    id: 'clinical.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.clinical = structuredClone(d.record);
    },
    describe: () => null,
  });
}
