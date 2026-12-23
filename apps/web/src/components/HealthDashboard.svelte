<script lang="ts">
  import { fmtDuration, money } from '@lifesim/engine';
  import { onDestroy } from 'svelte';
  import {
    ANTI_ANDROGEN_OPTIONS,
    BODY_FRAME_OPTIONS,
    CHEST_TRAIT_OPTIONS,
    CHRONIC_CATEGORIES,
    ENDOCRINE_BASELINE_OPTIONS,
    FACIAL_HAIR_OPTIONS,
    GENDER_IDENTITY_OPTIONS,
    HOME_MONITOR_ITEMS,
    HRT_ROUTES,
    PRONOUN_DISPLAY_PRESETS,
    VOICE_PITCH_OPTIONS,
    activeEditionAddon,
    anatomyExtensionsOf,
    isAdultHooksAllowed,
    onEditionChange,
    onAnatomyChange,
    administerVaccine,
    applyFirstAid,
    attendTherapySession,
    channelFocusFlow,
    chronicHealthOf,
    chronicHealthReport,
    clinicalRecordOf,
    clinicalVisibility,
    computedClinicalVitals,
    configureHrt,
    describeConditionEffects,
    environmentOf,
    microNeedsEnabled,
    microNeedsReport,
    drinkWater,
    feltSymptomsOf,
    fillPrescription,
    formatGlucose,
    genderIdentityLabel,
    gentleLowSpoonCare,
    identityAnatomyOf,
    medicalOverviewReport,
    mindWellbeingReport,
    performGpBloodwork,
    performGpCheckup,
    performSpecialistConsult,
    practiceGenderAffirmation,
    refillChronicMedsFromBag,
    refillDiabetesSuppliesFromBag,
    refillHrtFromBag,
    runClinicalTriageAndDiagnose,
    setCycleMode,
    setDiabetesMode,
    setGlucoseUnit,
    setIdentityAnatomy,
    setRealisticLabsMode,
    substanceDefsRegistry,
    takeChronicDailyMed,
    takeDailyDiabetesMed,
    takeGlucoseTab,
    takeHrtDose,
    takeRapidInsulin,
    takeSubstance,
    takeSupplement,
    toggleCgm,
    toggleChronicCondition,
    useChronicRescue,
    useHomeMonitor,
    useSensoryDecompression,
    vitalsReport,
    type AffirmationActionId,
    type AntiAndrogen,
    type BodyFrameTrait,
    type BodyZoneId,
    type ChestTrait,
    type ChronicCategory,
    type CycleMode,
    type DecompressionMethod,
    type DiabetesMode,
    type FacialHairTrait,
    type GenderIdentityId,
    type GlucoseUnit,
    type HomeMonitorKind,
    type HrtRoute,
    type IdentityAnatomyProfile,
    type ReproductiveAnatomyTrait,
    type VoicePitchTrait,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import AnatomyExtensionsPanel from './AnatomyExtensionsPanel.svelte';
  import MedicalRulesPanel from './MedicalRulesPanel.svelte';
  import HealthNutritionTab from './HealthNutritionTab.svelte';

  type HealthPage = 'home' | 'feel' | 'conditions' | 'mindBody' | 'nutrition' | 'clinic' | 'settings';
  const HEALTH_PAGE_META: Record<Exclude<HealthPage, 'home'>, { title: string; sub: string }> = {
    feel: { title: 'How You Feel & Care', sub: 'Felt symptoms, sleep recovery, electrolytes & first aid' },
    conditions: { title: 'Health Conditions', sub: 'Universal mental, neurodivergent & physical conditions' },
    mindBody: { title: 'Mind, Identity & Cycle', sub: 'Sensory load, affirming care, cycle & hormone rhythm' },
    nutrition: { title: 'Nutrition & Hydration', sub: 'Daily hydration, macros, vitamins & minerals' },
    clinic: { title: 'Clinic, Meds & Labs', sub: 'GP visits, prescriptions, bloodwork & glucose tracking' },
    settings: { title: 'Health Settings', sub: 'Simulation rules, lab visibility & custom preferences' },
  };

  let page = $state<HealthPage>('home');
  let bodySubTab = $state<'mind' | 'identity' | 'cycle'>('mind');
  let clinicSubTab = $state<'labs' | 'meds' | 'diabetes'>('labs');
  let condFilter = $state<'all' | 'active' | ChronicCategory>('all');
  let condSearch = $state('');
  let note = $state('');
  let addonTick = $state(0);
  onDestroy(onAnatomyChange(() => addonTick++));
  const offEdition = onEditionChange(() => addonTick++);
  onDestroy(() => offEdition());
  const activeAddon = $derived.by(() => {
    addonTick;
    return activeEditionAddon(session.game?.player.age);
  });
  const anatomyExts = $derived.by(() => {
    addonTick;
    return anatomyExtensionsOf({ includeAdult: isAdultHooksAllowed(session.game?.player.age) });
  });

  const fmtAge = (hours: number | null) => {
    if (hours === null) return 'Not tested yet';
    if (hours < 1) return 'Just tested';
    if (hours < 24) return `${hours}h ago`;
    const d = Math.floor(hours / 24);
    return `${d}d ago`;
  };

  const data = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const report = vitalsReport(g, me.id);
    const chronic = chronicHealthReport(g, me.id);
    const activeChronic = chronic.filter((c) => c.active);
    const clinical = clinicalRecordOf(g, me.id);
    const vis = clinicalVisibility(g, me.id);
    const symptoms = feltSymptomsOf(g, me.id);
    const liveVitals = computedClinicalVitals(g, me.id);
    const place = g.world.places[me.location];
    const atClinic = !!place?.tags.includes('clinic') && g.isOpen(place);
    const atSpecialist = !!(place?.tags.includes('clinic') || place?.tags.includes('hospital')) && g.isOpen(place);
    const atPharmacy = !!place?.tags.includes('shop:pharmacy') && g.isOpen(place);
    const medOverview = medicalOverviewReport(g, me.id);
    const mind = mindWellbeingReport(g, me.id);
    const identity = identityAnatomyOf(g, me.id);
    const identityLabel = genderIdentityLabel(identity);
    const allSubstances = substanceDefsRegistry(g);
    const quickSubs = allSubstances.filter((s) => !s.requiresPrescription);
    const clinicName = Object.values(g.world.places).find((p) => p.tags.includes('clinic'))?.name ?? 'the GP clinic';
    const pharmacyName = Object.values(g.world.places).find((p) => p.tags.includes('shop:pharmacy'))?.name ?? 'the pharmacy';

    const ownedSupps = g.content.items
      .all()
      .filter((it) => it.tags.includes('supplement') && (me.inventory[it.id] ?? 0) > 0)
      .map((it) => ({ id: it.id, label: it.label, qty: me.inventory[it.id] ?? 0 }));
    const ailments = Object.entries(me.conditions)
      .filter(([, until]) => until > g.world.time)
      .map(([id, until]) => {
        const def = g.content.conditions.get(id);
        return {
          id,
          label: def?.label ?? id,
          tone: def?.tone ?? 'neutral',
          desc: def?.description ?? '',
          remedy: def?.remedyHint ?? '',
          left: until - g.world.time,
        };
      })
      .filter(
        (c) =>
          c.tone === 'bad' ||
          c.id === 'well-nourished' ||
          c.id === 'immune-boost' ||
          c.id === 'hormone-harmony' ||
          c.id === 'doctor-care-plan' ||
          c.id === 'medicated' ||
          c.id === 'painkillers',
      );
    const atHome = !!me.homeId && me.location === me.homeId;
    const hrtBagRefills =
      report.cycle.mode === 'estrogen-hrt'
        ? (me.inventory['med.estradiol'] ?? 0)
        : report.cycle.mode === 'testosterone-hrt'
          ? (me.inventory['med.testosterone'] ?? 0)
          : 0;
    const diabBagSupplies =
      (me.inventory['med.insulin-pen'] ?? 0) +
      (me.inventory['med.glucose-tabs'] ?? 0) +
      (me.inventory['med.metformin'] ?? 0) +
      (me.inventory['med.cgm-sensor'] ?? 0);
    const chronicBagRefills = chronic.reduce((s, c) => s + (c.active ? c.dailyRefillsInBag + c.rescueRefillsInBag : 0), 0);

    // Choose displayed clinical snapshot values: live when in Sandbox mode, otherwise dated GP/home snapshot!
    const shownBp = !vis.realisticLabs
      ? `${liveVitals.bpSys}/${liveVitals.bpDia} mmHg`
      : clinical.lastVitalsCheck?.bpSys
        ? `${clinical.lastVitalsCheck.bpSys}/${clinical.lastVitalsCheck.bpDia} mmHg`
        : null;
    const shownHr = !vis.realisticLabs ? `${liveVitals.hrBpm} bpm` : clinical.lastVitalsCheck?.hrBpm ? `${clinical.lastVitalsCheck.hrBpm} bpm` : null;
    const shownTemp = !vis.realisticLabs
      ? `${liveVitals.tempC.toFixed(1)}°C`
      : clinical.lastVitalsCheck?.tempC
        ? `${clinical.lastVitalsCheck.tempC.toFixed(1)}°C`
        : null;
    const shownPeakFlow = !vis.realisticLabs
      ? `${liveVitals.peakFlowLpm} L/min`
      : clinical.lastVitalsCheck?.peakFlowLpm
        ? `${clinical.lastVitalsCheck.peakFlowLpm} L/min`
        : null;
    const shownE2 = !vis.realisticLabs
      ? report.cycle.estradiolPgMl
      : vis.labsKnown
        ? (clinical.lastBloodwork?.estradiolPgMl ?? report.cycle.estradiolPgMl)
        : null;
    const shownT = !vis.realisticLabs
      ? report.cycle.testosteroneNgDl
      : vis.labsKnown
        ? (clinical.lastBloodwork?.testosteroneNgDl ?? report.cycle.testosteroneNgDl)
        : null;
    const shownVitDNgMl = !vis.realisticLabs ? liveVitals.vitDNgMl : (clinical.lastBloodwork?.vitDNgMl ?? null);
    const shownFerritin = !vis.realisticLabs ? liveVitals.ferritinNgMl : (clinical.lastBloodwork?.ferritinNgMl ?? null);
    const shownA1c = !vis.realisticLabs
      ? report.diabetes.estimatedA1c
      : vis.labsKnown
        ? (clinical.lastBloodwork?.estimatedA1c ?? report.diabetes.estimatedA1c)
        : null;
    const nonPosSymptoms = symptoms.filter((s) => s.severity !== 'positive');
    const suggestDoctor = nonPosSymptoms.some((s) => s.suggestDoctor);
    const micro = microNeedsEnabled(g) ? microNeedsReport(g, me.id) : [];
    const liveEffects = g.modifiersOf(me.id);
    const env = environmentOf(g, me.id);
    const careKeys = new Map(
      g
        .options(me.id, { action: 'core-life.micro-care' })
        .filter((o) => o.enabled)
        .map((o) => [o.variant ?? '', o.key]),
    );

    return {
      report,
      chronic,
      activeChronic,
      clinical,
      vis,
      symptoms,
      nonPosSymptoms,
      suggestDoctor,
      micro,
      liveEffects,
      env,
      careKeys,
      atClinic,
      atSpecialist,
      clinicName,
      pharmacyName,
      ownedSupps,
      ailments,
      atHome,
      hrtBagRefills,
      diabBagSupplies,
      chronicBagRefills,
      shownBp,
      shownHr,
      shownTemp,
      shownPeakFlow,
      shownE2,
      shownT,
      shownVitDNgMl,
      shownFerritin,
      shownA1c,
      atPharmacy,
      medOverview,
      mind,
      identity,
      identityLabel,
      quickSubs,
      history: [...clinical.history].reverse(),
    };
  });

  function doFirstAid(zoneId: BodyZoneId, method: 'ice' | 'wrap' | 'physio-rehab' | 'repair') {
    session.mutate((g) => {
      note = applyFirstAid(g, g.player.id, zoneId, method).message;
    });
  }

  function doTriage() {
    session.mutate((g) => {
      note = runClinicalTriageAndDiagnose(g, g.player.id).message;
    });
  }

  function doFillRx(rxId: string) {
    session.mutate((g) => {
      note = fillPrescription(g, g.player.id, rxId).message;
    });
  }

  function doFluShot() {
    session.mutate((g) => {
      note = administerVaccine(g, g.player.id, 'vac.seasonal-flu', 15).message;
    });
  }

  async function doTend(key: string) {
    const res = await session.perform(key);
    note = res.ok ? '' : (res.reason ?? '');
  }

  function doTakeSub(id: string) {
    session.mutate((g) => {
      note = takeSubstance(g, g.player.id, id).message;
    });
  }

  function doDecompress(method: DecompressionMethod) {
    session.mutate((g) => {
      note = useSensoryDecompression(g, g.player.id, method).message;
    });
  }

  function doFocusFlow(kind: 'special-interest' | 'hyperfocus') {
    session.mutate((g) => {
      note = channelFocusFlow(g, g.player.id, kind).message;
    });
  }

  function doTherapy(style: 'cbt' | 'affirming' | 'community') {
    session.mutate((g) => {
      note = attendTherapySession(g, g.player.id, { style }).message;
    });
  }

  function doLowSpoon() {
    session.mutate((g) => {
      note = gentleLowSpoonCare(g, g.player.id).message;
    });
  }

  function patchIdentity(patch: Partial<IdentityAnatomyProfile>) {
    session.mutate((g) => {
      setIdentityAnatomy(g, g.player.id, patch);
      note = 'Updated your identity & anatomy profile.';
    });
  }

  function doAffirm(kind: AffirmationActionId) {
    session.mutate((g) => {
      note = practiceGenderAffirmation(g, g.player.id, kind).message;
    });
  }

  const filteredConditions = $derived.by(() => {
    const q = condSearch.trim().toLowerCase();
    return data.chronic
      .filter((c) => {
        if (condFilter === 'active' && !c.active) return false;
        if (condFilter !== 'all' && condFilter !== 'active' && c.def.category !== condFilter) return false;
        if (q && !`${c.def.label} ${c.def.summary} ${c.def.category}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(b.active) - Number(a.active) || b.flare - a.flare || a.def.label.localeCompare(b.def.label));
  });

  function toggleRealistic() {
    session.mutate((g) => {
      const r = setRealisticLabsMode(g, g.player.id, !data.vis.realisticLabs);
      note = r.message;
    });
  }

  function runCheckup() {
    session.mutate((g) => {
      g.advance(30);
      const r = performGpCheckup(g, g.player.id);
      note = r.message;
    });
  }

  function runBloodwork() {
    session.mutate((g) => {
      g.advance(35);
      const r = performGpBloodwork(g, g.player.id);
      note = r.message;
    });
  }

  function runSpecialist() {
    session.mutate((g) => {
      g.advance(45);
      const r = performSpecialistConsult(g, g.player.id);
      note = r.plan;
    });
  }

  function runMonitor(kind: HomeMonitorKind) {
    session.mutate((g) => {
      const r = useHomeMonitor(g, g.player.id, kind);
      note = r.message;
    });
  }

  function chooseCycle(mode: CycleMode) {
    session.mutate((g) => {
      setCycleMode(g, g.player.id, mode);
    });
    note =
      mode === 'off'
        ? 'Cycle & HRT tracking turned off.'
        : mode === 'natural'
          ? 'Natural 28-day cycle tracking enabled.'
          : mode === 'estrogen-hrt'
            ? 'Estrogen HRT enabled — choose your route, blocker, and progesterone below.'
            : 'Testosterone HRT enabled — choose your delivery route below.';
  }

  function updateHrt(patch: { route?: HrtRoute; antiAndrogen?: AntiAndrogen; progesterone?: boolean }) {
    session.mutate((g) => {
      const r = configureHrt(g, g.player.id, patch);
      note = r.message;
    });
  }

  function logDose() {
    session.mutate((g) => {
      const r = takeHrtDose(g, g.player.id);
      note =
        data.vis.realisticLabs && !data.vis.labsKnown
          ? 'Logged HRT dose — hormone rhythm feels steady. Visit the GP for bloodwork to check exact E2/T.'
          : r.message;
    });
  }

  function unpackHrtRefill() {
    session.mutate((g) => {
      const r = refillHrtFromBag(g, g.player.id);
      note = r.message;
    });
  }

  function chooseDiabetes(mode: DiabetesMode) {
    session.mutate((g) => {
      const r = setDiabetesMode(g, g.player.id, mode);
      const cur = chronicHealthOf(g, g.player.id);
      if (mode === 'type1' && !cur['diabetes-type1']) toggleChronicCondition(g, g.player.id, 'diabetes-type1', true);
      else if (mode === 'type2' && !cur['diabetes-type2']) toggleChronicCondition(g, g.player.id, 'diabetes-type2', true);
      else if (mode === 'none') {
        if (cur['diabetes-type1']) toggleChronicCondition(g, g.player.id, 'diabetes-type1', false);
        if (cur['diabetes-type2']) toggleChronicCondition(g, g.player.id, 'diabetes-type2', false);
      }
      note = r.message;
    });
    if (mode === 'none' && clinicSubTab === 'diabetes') clinicSubTab = 'labs';
  }

  function chooseUnit(unit: GlucoseUnit) {
    session.mutate((g) => {
      setGlucoseUnit(g, g.player.id, unit);
    });
  }

  function setCgm(worn: boolean) {
    session.mutate((g) => {
      const r = toggleCgm(g, g.player.id, worn);
      note = r.message;
    });
  }

  function doseRapid(units = 3) {
    session.mutate((g) => {
      const r = takeRapidInsulin(g, g.player.id, units);
      note = r.message;
    });
  }

  function doseDailyDiab() {
    session.mutate((g) => {
      const r = takeDailyDiabetesMed(g, g.player.id);
      note = r.message;
    });
  }

  function chewGlucoseTab() {
    session.mutate((g) => {
      const r = takeGlucoseTab(g, g.player.id);
      note = r.message;
    });
  }

  function unpackDiabSupplies() {
    session.mutate((g) => {
      const r = refillDiabetesSuppliesFromBag(g, g.player.id);
      note = r.message;
    });
  }

  function flipCondition(condId: string, enabled: boolean) {
    session.mutate((g) => {
      const r = toggleChronicCondition(g, g.player.id, condId, enabled);
      note = r.message;
    });
  }

  function runChronicDaily(condId: string) {
    session.mutate((g) => {
      const r = takeChronicDailyMed(g, g.player.id, condId);
      note = r.message;
    });
  }

  function runChronicRescue(condId: string) {
    session.mutate((g) => {
      const r = useChronicRescue(g, g.player.id, condId);
      note = r.message;
    });
  }

  function unpackChronicRefills(condId?: string) {
    session.mutate((g) => {
      const r = refillChronicMedsFromBag(g, g.player.id, condId);
      note = r.message;
    });
  }

  function useSupp(id: string) {
    session.mutate((g) => {
      const r = takeSupplement(g, g.player.id, id);
      note = r.message;
    });
  }

  function sipWater() {
    session.mutate((g) => {
      const r = drinkWater(g, g.player.id);
      note = r.message;
    });
  }

  const CYCLE_OPTIONS: { mode: CycleMode; label: string; desc: string }[] = [
    { mode: 'off', label: 'Off', desc: 'Hide cycle & HRT tracking' },
    { mode: 'natural', label: 'Natural 28-day cycle', desc: 'Menstrual, Follicular, Ovulatory & Luteal phases' },
    { mode: 'estrogen-hrt', label: 'Estrogen HRT', desc: 'Pills, gel, patches or injections + optional blocker/progesterone' },
    { mode: 'testosterone-hrt', label: 'Testosterone HRT', desc: 'Daily gel, patches or weekly injections with T/E2 GP labs' },
  ];

  const DIABETES_OPTIONS: { mode: DiabetesMode; label: string; desc: string }[] = [
    { mode: 'none', label: 'Non-diabetic', desc: 'Standard smooth blood sugar baseline' },
    { mode: 'type1', label: 'Type 1 Diabetes', desc: 'Meal carbs, rapid & basal insulin, glucose tabs & CGM' },
    { mode: 'type2', label: 'Type 2 Diabetes', desc: 'Glycemic load, daily Metformin, exercise & optional insulin' },
  ];
</script>

<div class="health-dash">
  {#if note}
    <p class="hd-note" role="status">{note}</p>
  {/if}

  {#if page === 'home'}
    <section class="sub-section">
      <h3 class="sub-h">How You Feel Right Now</h3>
      {#if data.symptoms.length === 0}
        <p class="feel-good-card">Your body feels calm, hydrated, and steady — no unusual aches, fatigue, or warning symptoms.</p>
      {:else}
        <ul class="sym-list" aria-label="Felt bodily symptoms">
          {#each data.symptoms as sym (sym.id)}
            <li class="sym-card {sym.severity}">
              <div class="mc-top">
                <strong>{sym.title}</strong>
                {#if sym.suggestDoctor}
                  <span class="doc-tag">Doctor visit helpful</span>
                {:else if sym.severity === 'positive'}
                  <span class="good-tag">Balanced</span>
                {/if}
              </div>
              <p class="sym-body">{sym.sensation}</p>
              <small>{sym.hint}</small>
            </li>
          {/each}
        </ul>
      {/if}
      {#if data.activeChronic.length > 0 || data.report.diabetes.mode !== 'none'}
        <div class="hd-actions" style="margin-top:0.2rem;">
          {#each data.activeChronic.slice(0, 4) as ac (ac.def.id)}
            <button type="button" class="hd-btn" onclick={() => (page = 'conditions')}>
              {ac.def.label} · {ac.statusWord}
            </button>
          {/each}
          {#if data.report.diabetes.mode !== 'none'}
            <button type="button" class="hd-btn primary" onclick={() => ((page = 'clinic'), (clinicSubTab = 'diabetes'))}>
              Open Glucose &amp; CGM Tracker →
            </button>
          {/if}
        </div>
      {/if}
    </section>

    <section class="sub-section" aria-label="Health pages">
      <h3 class="sub-h">Health Pages</h3>
      <div class="health-home-grid" role="navigation" aria-label="Health menu pages">
        <button type="button" class="health-page-card" onclick={() => (page = 'feel')}>
          <div class="hpc-top">
            <strong>How You Feel &amp; Care</strong>
            <span class="hpc-badge" class:warn-txt={data.suggestDoctor}>
              {data.nonPosSymptoms.length === 0
                ? 'Feeling well'
                : `${data.nonPosSymptoms.length} symptom${data.nonPosSymptoms.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <small class="hpc-sub">Symptoms, sleep recovery, electrolytes &amp; injuries</small>
        </button>

        <button type="button" class="health-page-card" onclick={() => (page = 'conditions')}>
          <div class="hpc-top">
            <strong>Health Conditions</strong>
            <span class="hpc-badge">{data.activeChronic.length > 0 ? `${data.activeChronic.length} active` : `Browse ${data.chronic.length}`}</span>
          </div>
          <small class="hpc-sub">Mental, neurodivergent &amp; physical conditions with effect clarity</small>
        </button>

        <button type="button" class="health-page-card" onclick={() => (page = 'mindBody')}>
          <div class="hpc-top">
            <strong>Mind, Identity &amp; Cycle</strong>
            <span class="hpc-badge">{data.report.cycle.phase}</span>
          </div>
          <small class="hpc-sub">Sensory spoons, euphoria &amp; cycle / HRT rhythm</small>
        </button>

        <button type="button" class="health-page-card" onclick={() => (page = 'nutrition')}>
          <div class="hpc-top">
            <strong>Nutrition &amp; Hydration</strong>
            <span class="hpc-badge">
              {Math.round(data.report.nutrients.find((n) => n.key === 'hydration')?.value ?? 100)}% water
            </span>
          </div>
          <small class="hpc-sub">Hydration, protein, fiber, vitamins &amp; minerals</small>
        </button>

        <button type="button" class="health-page-card" onclick={() => ((page = 'clinic'), (clinicSubTab = 'labs'))}>
          <div class="hpc-top">
            <strong>Clinic, Meds &amp; Labs</strong>
            <span class="hpc-badge">
              {data.medOverview.pendingPrescriptions.length > 0 ? `${data.medOverview.pendingPrescriptions.length} Rx` : 'GP & Rx'}
            </span>
          </div>
          <small class="hpc-sub">Doctor visits, prescriptions, bloodwork &amp; glucose</small>
        </button>

        <button type="button" class="health-page-card" onclick={() => (page = 'settings')}>
          <div class="hpc-top">
            <strong>Health Settings</strong>
            <span class="hpc-badge">Rules</span>
          </div>
          <small class="hpc-sub">Lab visibility, cycle &amp; medical sim preferences</small>
        </button>
      </div>
    </section>
  {:else}
    <div class="page-nav-head">
      <button type="button" class="hd-back-btn" onclick={() => (page = 'home')}>← Health</button>
      <div class="page-nav-title">
        <strong>{HEALTH_PAGE_META[page].title}</strong>
        <small>{HEALTH_PAGE_META[page].sub}</small>
      </div>
    </div>

    {#if page === 'mindBody'}
      <div class="sub-tabs" role="tablist" aria-label="Mind, identity and cycle sections">
        <button type="button" role="tab" aria-selected={bodySubTab === 'mind'} onclick={() => (bodySubTab = 'mind')}>Mind &amp; Neuro</button>
        <button type="button" role="tab" aria-selected={bodySubTab === 'identity'} onclick={() => (bodySubTab = 'identity')}>
          Identity &amp; Body
        </button>
        <button type="button" role="tab" aria-selected={bodySubTab === 'cycle'} onclick={() => (bodySubTab = 'cycle')}>Cycle / HRT</button>
      </div>
    {:else if page === 'clinic'}
      <div class="mode-strip">
        <div class="seg-toggle" role="group" aria-label="Health detail level">
          <button
            type="button"
            class="mode-pill"
            class:active={session.detailView === 'simple'}
            aria-pressed={session.detailView === 'simple'}
            onclick={() => session.setDetailView('simple')}
          >
            Everyday
          </button>
          <button
            type="button"
            class="mode-pill"
            class:active={session.detailView === 'detailed'}
            aria-pressed={session.detailView === 'detailed'}
            onclick={() => session.setDetailView('detailed')}
          >
            Full Clinical
          </button>
        </div>
        <button type="button" class="mode-pill" class:active={data.vis.realisticLabs} onclick={toggleRealistic}>
          {data.vis.realisticLabs ? 'Labs: Doctor-Gated' : 'Labs: Sandbox Open'}
        </button>
        {#if data.vis.hasCarePlan}
          <span class="care-badge">GP Care Plan active</span>
        {/if}
      </div>

      <div class="sub-tabs" role="tablist" aria-label="Clinic, medications and labs sections">
        <button type="button" role="tab" aria-selected={clinicSubTab === 'labs'} onclick={() => (clinicSubTab = 'labs')}>Doctor &amp; Labs</button>
        <button type="button" role="tab" aria-selected={clinicSubTab === 'meds'} onclick={() => (clinicSubTab = 'meds')}>
          Prescriptions &amp; Meds{#if data.medOverview.activeInjuries.length + data.medOverview.activeAilments.length + data.medOverview.pendingPrescriptions.length > 0}{' '}({data
              .medOverview.activeInjuries.length +
              data.medOverview.activeAilments.length +
              data.medOverview.pendingPrescriptions.length}){/if}
        </button>
        {#if data.report.diabetes.mode !== 'none'}
          <button type="button" role="tab" aria-selected={clinicSubTab === 'diabetes'} onclick={() => (clinicSubTab = 'diabetes')}>
            Glucose &amp; CGM
          </button>
        {/if}
      </div>
    {/if}
  {/if}

  {#if page === 'feel'}
    <section class="sub-section">
      <h3 class="sub-h">How Your Body Feels Right Now</h3>
      {#if data.symptoms.length === 0}
        <p class="feel-good-card">Your body feels calm, hydrated, and steady — no unusual aches, fatigue, or warning symptoms.</p>
      {:else}
        <ul class="sym-list" aria-label="Felt bodily symptoms">
          {#each data.symptoms as sym (sym.id)}
            <li class="sym-card {sym.severity}">
              <div class="mc-top">
                <strong>{sym.title}</strong>
                {#if sym.suggestDoctor}
                  <span class="doc-tag">Doctor visit helpful</span>
                {:else if sym.severity === 'positive'}
                  <span class="good-tag">Balanced</span>
                {/if}
              </div>
              <p class="sym-body">{sym.sensation}</p>
              <small>{sym.hint}</small>
            </li>
          {/each}
        </ul>
      {/if}
      {#if data.activeChronic.length > 0 || data.report.diabetes.mode !== 'none'}
        <div class="hd-actions" style="margin-top:0.2rem;">
          {#each data.activeChronic.slice(0, 4) as ac (ac.def.id)}
            <button type="button" class="hd-btn" onclick={() => (page = 'conditions')}>
              {ac.def.label} · {ac.statusWord}
            </button>
          {/each}
          {#if data.report.diabetes.mode !== 'none'}
            <button type="button" class="hd-btn primary" onclick={() => ((page = 'clinic'), (clinicSubTab = 'diabetes'))}>
              Open Glucose &amp; CGM Tracker →
            </button>
          {/if}
        </div>
      {/if}
    </section>

    {#if data.micro.length}
      <section class="sub-section" data-testid="micro-needs">
        <h3 class="sub-h">Condition-linked needs and surroundings</h3>
        <p class="env-line">
          {data.env.notes.length ? data.env.notes.join(' · ') : 'Comfortable surroundings'} · feels {data.env.temperature}
        </p>
        <ul class="meter-grid" aria-label="Condition-linked needs">
          {#each data.micro as m (m.def.id)}
            <li class="meter-card {m.status === 'fine' ? '' : m.status === 'low' ? 'warn' : 'bad'}">
              <div class="mc-top">
                <strong>{m.def.label}</strong>
                <span class="mc-word">{m.statusWord}</span>
              </div>
              <meter min="0" max="100" low="30" high="60" optimum="100" value={m.value} aria-label={m.def.label}></meter>
              <small>{m.def.description}</small>
              {#if data.careKeys.has(m.def.id)}
                <button type="button" class="hd-btn" onclick={() => doTend(data.careKeys.get(m.def.id)!)}>{m.def.care.label}</button>
              {/if}
            </li>
          {/each}
        </ul>
        {#if data.liveEffects.length}
          <ul class="live-fx" aria-label="What is affecting you right now">
            {#each data.liveEffects as fx, i (fx.source + i)}
              <li class="fx {fx.tone ?? 'neutral'}">
                <strong>{fx.label}</strong>
                {#if fx.mood}<span>Mood {fx.mood > 0 ? '+' : ''}{fx.mood}</span>{/if}
                {#each Object.entries(fx.minutes ?? {}) as [cat, mult] (cat)}
                  <span>{cat === '*' ? 'Everything' : cat} {mult > 1 ? '+' : '-'}{Math.round(Math.abs(mult - 1) * 100)}% time</span>
                {/each}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}

    <section class="sub-section">
      <h3 class="sub-h">Active Health &amp; Wellness States</h3>
      {#if data.ailments.length === 0}
        <p class="empty">Feeling well — no active illnesses, flares, or deficiencies.</p>
      {:else}
        <ul class="ail-list">
          {#each data.ailments as a (a.id)}
            <li class="ail-row {a.tone}">
              <div>
                <strong>{a.label}</strong> · <span>{fmtDuration(a.left)}</span>
                <small>{a.remedy || a.desc}</small>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="sub-section">
      <h3 class="sub-h">Sleep, Core Temp &amp; Electrolytes</h3>
      <div class="vitals-grid">
        <div class="lab-card">
          <div class="mc-top">
            <strong>Sleep Recovery</strong>
            <span class="mc-word">{data.medOverview.sleepLabel}</span>
          </div>
          <small>Last quality {data.medOverview.state.lastSleepQuality}% · Sleep debt {data.medOverview.state.sleepDebtHours.toFixed(1)}h</small>
        </div>
        <div class="lab-card">
          <div class="mc-top">
            <strong>Core Temperature</strong>
            <span class="mc-word">{data.medOverview.state.coreTempC.toFixed(1)}°C ({data.medOverview.tempLabel})</span>
          </div>
          <small>Responds to fever, weather exposure &amp; fever reducers</small>
        </div>
        <div class="lab-card">
          <div class="mc-top">
            <strong>Electrolytes</strong>
            <span class="mc-word">{Math.round(data.medOverview.state.electrolytes)}%</span>
          </div>
          <small>Drains in heat &amp; intense cardio; restored by Electrolyte Mix &amp; balanced meals</small>
        </div>
        <div class="lab-card">
          <div class="mc-top">
            <strong>Flu Vaccination</strong>
            <span class="mc-word">{data.medOverview.fluVaccinated ? 'Protected (60d)' : 'Not vaccinated'}</span>
          </div>
          <small>
            {data.medOverview.fluVaccinated ? 'Strong seasonal flu immunity active' : `Available at ${data.clinicName} or ${data.pharmacyName}`}
          </small>
        </div>
      </div>
    </section>

    <section class="sub-section">
      <h3 class="sub-h">Localized Injuries &amp; First-Aid Rehab</h3>
      {#if data.medOverview.activeInjuries.length === 0}
        <p class="feel-good-card">No localized strains or sprains — all body areas clear for training.</p>
      {:else}
        <ul class="sym-list">
          {#each data.medOverview.activeInjuries as item (item.injury.zoneId)}
            <li class="sym-card moderate">
              <div class="mc-top">
                <strong>{item.def.label} ({item.injury.zoneId})</strong>
                <span class="doc-tag">{Math.round(item.injury.healProgress)}% {item.repair.tissue === 'living' ? 'healed' : 'repaired'}</span>
              </div>
              <p class="sym-body">{item.def.summary}</p>
              <small>{item.def.careHint}</small>
              <div class="hd-actions">
                {#if item.repair.tissue !== 'living'}
                  <button type="button" class="hd-btn primary" onclick={() => doFirstAid(item.injury.zoneId, 'repair')}>Manual repair (25m)</button>
                {:else}
                  <button type="button" class="hd-btn" onclick={() => doFirstAid(item.injury.zoneId, 'ice')}>Ice (10m)</button>
                  <button type="button" class="hd-btn" onclick={() => doFirstAid(item.injury.zoneId, 'wrap')}>Wrap (5m)</button>
                  <button type="button" class="hd-btn primary" onclick={() => doFirstAid(item.injury.zoneId, 'physio-rehab')}>
                    Gentle Physio Rehab (25m)
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="sub-section">
      <h3 class="sub-h">Quick Comfort &amp; Over-the-Counter Care</h3>
      <div class="hd-actions">
        {#each data.quickSubs.slice(0, 6) as sub (sub.id)}
          <button type="button" class="hd-btn" onclick={() => doTakeSub(sub.id)}>Take {sub.label}</button>
        {/each}
        <button type="button" class="hd-btn primary" onclick={() => ((page = 'clinic'), (clinicSubTab = 'meds'))}>
          Open Clinic, Meds &amp; Labs →
        </button>
      </div>
    </section>
  {:else if page === 'clinic' && clinicSubTab === 'labs'}
    <!-- 2. GP Clinic Care & Home Monitoring Devices -->
    <section class="clinic-box">
      <div class="clinic-head">
        <div>
          <strong>Doctor Visits &amp; Home Monitors</strong>
          {#if data.atClinic}
            <p class="clinic-sub">You're at {data.clinicName} right now — book a free checkup, bloodwork panel, or specialist consult.</p>
          {:else}
            <p class="clinic-sub">
              Visit <strong>{data.clinicName}</strong> for free physical checkups &amp; bloodwork to reveal exact hormone, vitamin, A1C, and BP
              numbers — or pick up home monitors at <strong>{data.pharmacyName}</strong>.
            </p>
          {/if}
        </div>
      </div>

      <div class="nutr-actions">
        {#if data.atClinic}
          <button type="button" class="hd-btn primary" onclick={runCheckup}>GP Physical &amp; Vitals Checkup (30m)</button>
          <button type="button" class="hd-btn primary" onclick={runBloodwork}>Bloodwork &amp; Hormone Panel (35m)</button>
        {/if}
        {#if data.atSpecialist}
          <button type="button" class="hd-btn" onclick={runSpecialist}>Endocrinology / Specialist Consult (45m)</button>
        {/if}
        {#if data.vis.ownedDevices.glucometer}
          <button type="button" class="hd-btn" onclick={() => runMonitor('glucometer')}>{HOME_MONITOR_ITEMS.glucometer.short}</button>
        {/if}
        {#if data.vis.ownedDevices.bpCuff}
          <button type="button" class="hd-btn" onclick={() => runMonitor('bp-cuff')}>{HOME_MONITOR_ITEMS['bp-cuff'].short}</button>
        {/if}
        {#if data.vis.ownedDevices.peakFlow}
          <button type="button" class="hd-btn" onclick={() => runMonitor('peak-flow')}>{HOME_MONITOR_ITEMS['peak-flow'].short}</button>
        {/if}
        {#if data.vis.ownedDevices.thermometer}
          <button type="button" class="hd-btn" onclick={() => runMonitor('thermometer')}>{HOME_MONITOR_ITEMS.thermometer.short}</button>
        {/if}
      </div>
    </section>

    <!-- 3. Physical Vitals (BP, Pulse, Temp, Peak Flow) — collapsible in Simple Overview -->
    <details class="sub-details" open={session.detailView === 'detailed'}>
      <summary class="sub-h-summary">
        Clinical Vitals {#if data.vis.realisticLabs}· {data.vis.vitalsKnown
            ? `Checked ${fmtAge(data.vis.vitalsAgeHours)}`
            : 'GP checkup or home cuff needed'}{/if}
      </summary>
      <div class="vitals-grid">
        <div class="lab-card" class:locked={!data.shownBp}>
          <div class="mc-top">
            <strong>Blood Pressure</strong>
            <span class="mc-word">{data.shownBp ?? 'Not measured'}</span>
          </div>
          <small>{data.shownBp ? 'Optimal resting < 120/80 mmHg' : 'Check at GP clinic or with Home BP Cuff'}</small>
        </div>
        <div class="lab-card" class:locked={!data.shownHr}>
          <div class="mc-top">
            <strong>Resting Heart Rate</strong>
            <span class="mc-word">{data.shownHr ?? 'Not measured'}</span>
          </div>
          <small>{data.shownHr ? 'Normal adult range 55–90 bpm' : 'Measured during GP checkup or BP cuff'}</small>
        </div>
        <div class="lab-card" class:locked={!data.shownTemp}>
          <div class="mc-top">
            <strong>Body Temperature</strong>
            <span class="mc-word">{data.shownTemp ?? 'Not measured'}</span>
          </div>
          <small>{data.shownTemp ? 'Normal ~36.5–37.2°C' : 'Use a Digital Thermometer or see GP'}</small>
        </div>
        <div class="lab-card" class:locked={!data.shownPeakFlow}>
          <div class="mc-top">
            <strong>Lung Peak Flow</strong>
            <span class="mc-word">{data.shownPeakFlow ?? 'Not measured'}</span>
          </div>
          <small>{data.shownPeakFlow ? 'Clear airways > 420 L/min' : 'Check at GP or with Asthma Peak Flow Meter'}</small>
        </div>
      </div>
    </details>

    <!-- 4. Hormone & Physiology Panel (Everyday summary folded; expanded in Full Clinical) -->
    <details class="sub-details" open={session.detailView === 'detailed'}>
      <summary class="sub-h-summary">
        Hormone &amp; Physiology Panel {#if data.vis.realisticLabs}· {data.vis.labsKnown
            ? `Lab panel ${fmtAge(data.vis.labsAgeHours)}`
            : 'Requires GP bloodwork for exact values'}{/if}
      </summary>

      {#if data.report.cycle.mode !== 'off'}
        <div class="lab-strip" aria-label="Sex hormone lab levels">
          <div class="lab-card" class:good={data.shownE2 !== null && data.report.cycle.inTargetRange !== false} class:locked={data.shownE2 === null}>
            <div class="mc-top">
              <strong>Estradiol (E2)</strong>
              <span class="mc-word">{data.shownE2 !== null ? `${data.shownE2} pg/mL` : 'Lab test needed'}</span>
            </div>
            <small>Target: {data.report.cycle.e2Target}</small>
          </div>
          <div class="lab-card" class:good={data.shownT !== null && data.report.cycle.inTargetRange !== false} class:locked={data.shownT === null}>
            <div class="mc-top">
              <strong>Testosterone (T)</strong>
              <span class="mc-word">{data.shownT !== null ? `${data.shownT} ng/dL` : 'Lab test needed'}</span>
            </div>
            <small>Target: {data.report.cycle.tTarget}</small>
          </div>
        </div>
      {/if}

      <ul class="meter-grid" aria-label="Hormone levels">
        {#each data.report.hormones as h (h.id)}
          {@const unlocked = data.vis.labsKnown || (h.id === 'bloodSugar' && data.vis.glucoseLive)}
          <li class="meter-card {unlocked ? h.tone : 'locked'}">
            <div class="mc-top">
              <strong>{h.label}</strong>
              <span class="mc-word">{unlocked ? `${h.word} · ${h.value}%` : `${h.word} · Lab needed`}</span>
            </div>
            {#if unlocked}
              <meter min="0" max="100" value={h.value} aria-label={h.label}></meter>
            {/if}
            <small>{unlocked ? h.hint : `Felt state: ${h.word.toLowerCase()}. Get GP bloodwork to see exact lab metrics.`}</small>
          </li>
        {/each}
      </ul>
    </details>

    <!-- 5. Lab & Visit History -->
    {#if data.history.length > 0}
      <details class="sub-details" open={session.detailView === 'detailed'}>
        <summary class="sub-h-summary">Recent Doctor Visits &amp; Lab History ({data.history.length})</summary>
        <ul class="ail-list">
          {#each data.history.slice(0, 5) as snap, idx (`${snap.at}-${idx}`)}
            <li class="ail-row good">
              <div>
                <strong>{snap.sourceLabel}</strong> · <span>{fmtAge(Math.floor((session.game!.world.time - snap.at) / 60))}</span>
                <small>{snap.doctorNote}</small>
              </div>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  {:else if page === 'settings'}
    <section class="sub-section">
      <div class="rules-fold-body">
        <MedicalRulesPanel />
      </div>
    </section>
  {:else if page === 'mindBody' && bodySubTab === 'cycle'}
    <section class="cycle-box">
      <div class="cycle-head">
        <div>
          <strong>{data.report.cycle.label}</strong>
          <p class="cycle-phase">
            Status: <strong>{data.report.cycle.phase}</strong>{#if data.report.cycle.day}
              · Day {data.report.cycle.day} of 28{/if}{#if data.report.cycle.dosesLeft !== undefined}
              · {data.report.cycle.dosesLeft} doses on hand{/if}
          </p>
          <small>{data.report.cycle.summary}</small>
        </div>
        {#if data.report.cycle.mode === 'estrogen-hrt' || data.report.cycle.mode === 'testosterone-hrt'}
          <div class="row-actions">
            <button type="button" class="hd-btn primary" onclick={logDose}>
              {data.report.cycle.doseDue ? 'Take scheduled dose' : 'Log dose'}
            </button>
            {#if data.hrtBagRefills > 0}
              <button type="button" class="hd-btn" onclick={unpackHrtRefill}>Unpack pharmacy refill ({data.hrtBagRefills})</button>
            {/if}
          </div>
        {/if}
      </div>

      <div class="cycle-picker" role="group" aria-label="Cycle and HRT mode">
        {#each CYCLE_OPTIONS as opt (opt.mode)}
          <button
            type="button"
            class="cycle-btn"
            class:active={data.report.cycle.mode === opt.mode}
            aria-pressed={data.report.cycle.mode === opt.mode}
            onclick={() => chooseCycle(opt.mode)}
          >
            <strong>{opt.label}</strong>
            <small>{opt.desc}</small>
          </button>
        {/each}
      </div>

      {#if data.report.cycle.mode === 'estrogen-hrt' || data.report.cycle.mode === 'testosterone-hrt'}
        {@const isE = data.report.cycle.mode === 'estrogen-hrt'}
        <div class="lab-strip">
          <div class="lab-card" class:good={data.shownE2 !== null && data.report.cycle.inTargetRange} class:locked={data.shownE2 === null}>
            <div class="mc-top">
              <strong>Estradiol (E2)</strong>
              <span class="mc-word">{data.shownE2 !== null ? `${data.shownE2} pg/mL` : 'Lab test needed'}</span>
            </div>
            <small>
              Target range: {data.report.cycle.e2Target}{#if data.shownE2 === null}
                · Visit {data.clinicName} for bloodwork{/if}
            </small>
          </div>
          <div class="lab-card" class:good={data.shownT !== null && data.report.cycle.inTargetRange} class:locked={data.shownT === null}>
            <div class="mc-top">
              <strong>Testosterone (T)</strong>
              <span class="mc-word">{data.shownT !== null ? `${data.shownT} ng/dL` : 'Lab test needed'}</span>
            </div>
            <small>
              Target range: {data.report.cycle.tTarget}{#if data.shownT === null}
                · Visit {data.clinicName} for bloodwork{/if}
            </small>
          </div>
        </div>

        <div class="sub-section">
          <h3 class="sub-h">Delivery Route</h3>
          <div class="pill-row" role="group" aria-label="HRT delivery route">
            {#each HRT_ROUTES.filter((r) => (isE ? r.forEstrogen : r.forTestosterone)) as r (r.id)}
              <button
                type="button"
                class="pill-btn"
                class:active={data.report.cycle.route === r.id}
                aria-pressed={data.report.cycle.route === r.id}
                onclick={() => updateHrt({ route: r.id })}
              >
                <strong>{r.label}</strong>
                <small>{r.note}</small>
              </button>
            {/each}
          </div>
        </div>

        {#if isE}
          <div class="sub-section">
            <h3 class="sub-h">Anti-Androgen &amp; Progesterone</h3>
            <div class="pill-row" role="group" aria-label="Anti-androgen blocker">
              {#each ANTI_ANDROGEN_OPTIONS as aa (aa.id)}
                <button
                  type="button"
                  class="pill-btn"
                  class:active={data.report.cycle.antiAndrogen === aa.id}
                  aria-pressed={data.report.cycle.antiAndrogen === aa.id}
                  onclick={() => updateHrt({ antiAndrogen: aa.id })}
                >
                  <strong>{aa.label}</strong>
                  <small>{aa.desc}</small>
                </button>
              {/each}
            </div>
            <label class="toggle-row">
              <input
                type="checkbox"
                checked={!!data.report.cycle.progesterone}
                onchange={(e) => updateHrt({ progesterone: (e.currentTarget as HTMLInputElement).checked })}
              />
              <span><strong>Evening Bioidentical Progesterone</strong> — gently supports nighttime melatonin &amp; calm sleep.</span>
            </label>
          </div>
        {/if}

        {#if data.report.cycle.lastLabSummary}
          <p class="lab-note"><strong>Latest GP Bloodwork:</strong> {data.report.cycle.lastLabSummary}</p>
        {:else}
          <p class="empty">
            Tip: Visit {data.clinicName} for free hormone bloodwork &amp; endocrinology consults, or refill scripts at {data.pharmacyName}.
          </p>
        {/if}

        {#if data.report.cycle.milestones?.length}
          <div class="sub-section">
            <h3 class="sub-h">HRT Milestones</h3>
            <ul class="mile-list">
              {#each data.report.cycle.milestones as m (m.id)}
                <li><strong>{m.label}</strong> — <span>{m.note}</span></li>
              {/each}
            </ul>
          </div>
        {/if}
      {/if}
    </section>
  {:else if page === 'clinic' && clinicSubTab === 'diabetes'}
    <section class="cycle-box">
      <div class="cycle-picker" role="group" aria-label="Diabetes profile">
        {#each DIABETES_OPTIONS as opt (opt.mode)}
          <button
            type="button"
            class="cycle-btn"
            class:active={data.report.diabetes.mode === opt.mode}
            aria-pressed={data.report.diabetes.mode === opt.mode}
            onclick={() => chooseDiabetes(opt.mode)}
          >
            <strong>{opt.label}</strong>
            <small>{opt.desc}</small>
          </button>
        {/each}
      </div>

      <div class="glucose-hero {data.vis.glucoseKnown ? data.report.diabetes.tone : 'ok'}">
        <div>
          <span class="gh-eyebrow">
            {data.vis.glucoseLive ? 'Live CGM Blood Glucose' : 'Blood Glucose'} · {data.report.diabetes.modeLabel}
          </span>
          <div class="gh-reading">
            {#if data.vis.glucoseLive}
              <strong>{data.report.diabetes.formatted}</strong>
              <span class="gh-arrow" title={data.report.diabetes.trend.label}>{data.report.diabetes.trend.arrow}</span>
              <span class="gh-band">{data.report.diabetes.bandWord}</span>
            {:else if data.vis.glucoseKnown && data.clinical.lastFingerstick}
              <strong>{formatGlucose(data.clinical.lastFingerstick.glucoseMgDl, data.report.diabetes.unit)}</strong>
              <span class="gh-band">Fingerstick · {fmtAge(data.vis.fingerstickAgeHours)}</span>
            {:else if data.vis.labsKnown && data.clinical.lastBloodwork?.glucoseMgDl}
              <strong>{formatGlucose(data.clinical.lastBloodwork.glucoseMgDl, data.report.diabetes.unit)}</strong>
              <span class="gh-band">GP Lab · {fmtAge(data.vis.labsAgeHours)}</span>
            {:else}
              <strong>Unmeasured</strong>
              <span class="gh-band">Wear CGM or use Glucometer</span>
            {/if}
          </div>
          <small>{data.report.diabetes.hint}</small>
        </div>
        <div class="gh-metrics">
          <div class="unit-switch" role="group" aria-label="Glucose display units">
            <button type="button" class:active={data.report.diabetes.unit === 'mgdl'} onclick={() => chooseUnit('mgdl')}>mg/dL</button>
            <button type="button" class:active={data.report.diabetes.unit === 'mmol'} onclick={() => chooseUnit('mmol')}>mmol/L</button>
          </div>
          {#if data.report.diabetes.mode !== 'none'}
            <div class="gh-mini">
              {#if data.vis.glucoseLive}
                <span>Time in Range: <strong>{data.report.diabetes.timeInRangePct}%</strong></span>
              {/if}
              <span>
                Est. A1C: <strong>{data.shownA1c !== null ? `${data.shownA1c}%` : 'GP lab needed'}</strong>
              </span>
              {#if data.report.diabetes.insulinOnBoard > 0}
                <span>Active Insulin: <strong>{data.report.diabetes.insulinOnBoard}u</strong></span>
              {/if}
            </div>
          {/if}
        </div>
      </div>

      {#if data.report.diabetes.mode !== 'none'}
        <div class="nutr-actions">
          {#if data.vis.ownedDevices.glucometer}
            <button type="button" class="hd-btn" onclick={() => runMonitor('glucometer')}>Check Fingerstick Glucose</button>
          {/if}
          <button type="button" class="hd-btn primary" onclick={() => doseRapid(3)}>
            Take Rapid Insulin (3u) · {data.report.diabetes.insulinDoses} left
          </button>
          <button type="button" class="hd-btn" class:primary={data.report.diabetes.dailyMedDue} onclick={doseDailyDiab}>
            Take {data.report.diabetes.dailyMedLabel}
            {#if data.report.diabetes.mode === 'type2'}
              ({data.report.diabetes.metforminTabs} left){/if}
            {#if data.report.diabetes.dailyMedDue}
              · Due{/if}
          </button>
          <button type="button" class="hd-btn" class:primary={data.report.diabetes.band === 'low'} onclick={chewGlucoseTab}>
            Eat Glucose Tab (+38 mg/dL) · {data.report.diabetes.glucoseTabs} left
          </button>
          {#if data.diabBagSupplies > 0}
            <button type="button" class="hd-btn" onclick={unpackDiabSupplies}>Unpack Pharmacy Supplies ({data.diabBagSupplies})</button>
          {/if}
        </div>

        <label class="toggle-row">
          <input type="checkbox" checked={data.report.diabetes.cgmWorn} onchange={(e) => setCgm((e.currentTarget as HTMLInputElement).checked)} />
          <span><strong>Wear CGM Sensor</strong> — displays live glucose &amp; trend arrow in the HUD bar and glycemic load on kitchen meals.</span>
        </label>
      {:else}
        <p class="empty">
          Enable Type 1 or Type 2 Diabetes above to track meal carbs &amp; glycemic load, insulin/Metformin dosing, glucose tablets, CGM alerts, and
          GP A1C checkups.
        </p>
      {/if}
    </section>
  {:else if page === 'conditions'}
    <section class="cycle-box">
      <div class="cond-toolbar">
        <input
          type="search"
          class="cond-search"
          bind:value={condSearch}
          placeholder="Search asthma, migraines, ADHD, POTS, allergies…"
          aria-label="Filter health conditions"
        />
        {#if data.chronicBagRefills > 0}
          <button type="button" class="hd-btn primary" onclick={() => unpackChronicRefills()}>
            Unpack Pharmacy Refills ({data.chronicBagRefills})
          </button>
        {/if}
      </div>

      <div class="cat-chips" role="group" aria-label="Condition categories">
        <button type="button" class:active={condFilter === 'all'} onclick={() => (condFilter = 'all')}>All ({data.chronic.length})</button>
        <button type="button" class:active={condFilter === 'active'} onclick={() => (condFilter = 'active')}>
          Active ({data.activeChronic.length})
        </button>
        {#each CHRONIC_CATEGORIES as cat (cat.id)}
          <button type="button" class:active={condFilter === cat.id} onclick={() => (condFilter = cat.id)}>{cat.label}</button>
        {/each}
      </div>

      <ul class="cond-list" aria-label="Modular health conditions">
        {#each filteredConditions as c (c.def.id)}
          {@const fx = describeConditionEffects(c.def)}
          <li class="cond-card {c.active ? c.tone : 'inactive'}">
            <div class="cond-head">
              <div>
                <strong>{c.def.label}</strong>
                {#if c.active}
                  <span class="cond-badge {c.tone}">{c.statusWord}</span>
                {/if}
                <p class="cond-summary">{c.def.summary}</p>
                {#if c.def.strengthNote}
                  <p class="cond-strength">Strength: {c.def.strengthNote}</p>
                {/if}
              </div>
              <button
                type="button"
                class="hd-btn"
                class:primary={!c.active}
                aria-pressed={c.active}
                onclick={() => flipCondition(c.def.id, !c.active)}
              >
                {c.active ? 'Turn off' : 'Enable'}
              </button>
            </div>

            <div class="cond-fx-row" aria-label="Symptoms and need effects for {c.def.label}">
              <span class="fx-pill sym" title={fx.symptomDesc}>Flare symptom: {fx.symptomName}</span>
              {#each fx.flareChips as ch (ch.label)}
                <span class="fx-pill {ch.kind}" title={ch.detail}>{ch.label}</span>
              {/each}
              {#each fx.buffChips as ch (ch.label)}
                <span class="fx-pill buff" title={ch.detail}>{ch.label}</span>
              {/each}
            </div>

            <details class="cond-mech">
              <summary>Symptoms, triggers &amp; how care helps</summary>
              <div class="cond-mech-body">
                <p><strong>Flare effect (&ge;60%):</strong> {fx.symptomName} — {fx.symptomDesc}</p>
                {#if fx.triggerLabels.length}
                  <p>
                    <strong>Built up by:</strong>
                    {fx.triggerLabels.join(' · ')}
                  </p>
                {/if}
                <p>
                  <strong>How care helps:</strong>
                  {[fx.dailyEffect, fx.rescueEffect, fx.recoveryLabel].filter(Boolean).join(' · ')}
                </p>
              </div>
            </details>

            {#if c.active && c.state}
              <div class="cond-meter-row">
                <span>Symptom feel</span>
                <meter min="0" max="100" low="30" high="60" optimum="0" value={c.flare} aria-label="{c.def.label} symptom pressure"></meter>
                <strong>{data.vis.realisticLabs ? c.statusWord : `${c.flare}%`}</strong>
              </div>

              {#if c.activeTriggers.length}
                <div class="trig-row">
                  <span>Active triggers:</span>
                  {#each c.activeTriggers as tr (tr)}
                    <span class="trig-chip">{tr}</span>
                  {/each}
                </div>
              {/if}

              <div class="nutr-actions">
                {#if c.def.dailyMed}
                  <button type="button" class="hd-btn" class:primary={c.dailyDue} onclick={() => runChronicDaily(c.def.id)}>
                    {c.def.dailyMed.label}
                    {#if c.def.dailyMed.itemId}
                      ({c.state.dailyDosesLeft}){/if}
                    {#if c.dailyDue}
                      · Due{/if}
                  </button>
                {/if}
                {#if c.def.rescueAction}
                  <button type="button" class="hd-btn" class:primary={c.status === 'flaring'} onclick={() => runChronicRescue(c.def.id)}>
                    {c.def.rescueAction.label}
                    {#if c.def.rescueAction.itemId}
                      ({c.state.rescueDosesLeft}){/if}
                  </button>
                {/if}
                {#if c.dailyRefillsInBag + c.rescueRefillsInBag > 0}
                  <button type="button" class="hd-btn" onclick={() => unpackChronicRefills(c.def.id)}>Refill from bag</button>
                {/if}
                {#if c.def.id === 'diabetes-type1' || c.def.id === 'diabetes-type2'}
                  <button type="button" class="hd-btn primary" onclick={() => ((page = 'clinic'), (clinicSubTab = 'diabetes'))}>
                    Open Glucose &amp; CGM Tracker →
                  </button>
                {/if}
              </div>
              <small class="care-tip">{c.def.careTips}</small>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {:else if page === 'nutrition'}
    <HealthNutritionTab
      atHome={data.atHome}
      ownedSupps={data.ownedSupps}
      realisticLabs={data.vis.realisticLabs}
      labsKnown={data.vis.labsKnown}
      clinicName={data.clinicName}
      nutrients={data.report.nutrients}
      shownVitDNgMl={data.shownVitDNgMl}
      shownFerritin={data.shownFerritin}
      onSipWater={sipWater}
      onUseSupp={useSupp}
    />
  {:else if page === 'clinic' && clinicSubTab === 'meds'}
    <section class="sub-section">
      <h3 class="sub-h">Active Substances &amp; Pharmacokinetics</h3>
      {#if data.medOverview.activeSubstances.length === 0}
        <p class="empty">No active caffeine, analgesics, or medications in your bloodstream right now.</p>
      {:else}
        <ul class="meter-grid">
          {#each data.medOverview.activeSubstances as sub (sub.def.id)}
            <li class="meter-card">
              <div class="mc-top">
                <strong>{sub.def.label}</strong>
                <span class="mc-word">{sub.pct}% · {sub.stage}</span>
              </div>
              <meter min="0" max="100" value={sub.pct} aria-label={sub.def.label}></meter>
              <small>{sub.def.summary}</small>
            </li>
          {/each}
        </ul>
      {/if}
      <div class="hd-actions">
        {#each data.quickSubs.slice(0, 6) as sub (sub.id)}
          <button type="button" class="hd-btn" onclick={() => doTakeSub(sub.id)}>Take {sub.label}</button>
        {/each}
      </div>
    </section>

    <section class="sub-section">
      <h3 class="sub-h">Acute Illnesses, Clinical Triage &amp; Prescriptions</h3>
      {#if data.medOverview.activeAilments.length > 0}
        <ul class="sym-list">
          {#each data.medOverview.activeAilments as item (item.ailment.defId)}
            <li class="sym-card moderate">
              <div class="mc-top">
                <strong>{item.def.label}</strong>
                <span class="doc-tag">~{Math.ceil(item.ailment.hoursLeft)}h left{item.ailment.treated ? ' · Treating' : ''}</span>
              </div>
              <p class="sym-body">{item.def.summary}</p>
              <small>{item.def.careHint}</small>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">No active colds, bacterial infections, or acute ailments.</p>
      {/if}

      {#if data.medOverview.pendingPrescriptions.length > 0}
        <div class="hd-actions">
          {#each data.medOverview.pendingPrescriptions as rx (rx.id)}
            <button type="button" class="hd-btn primary" disabled={!data.atPharmacy} onclick={() => doFillRx(rx.id)}>
              {data.atPharmacy ? `Pick up ${rx.label} (${money(rx.cost, { compact: true })})` : `Rx ready: ${rx.label} (visit ${data.pharmacyName})`}
            </button>
          {/each}
        </div>
      {/if}

      <div class="hd-actions">
        <button type="button" class="hd-btn primary" disabled={!data.atClinic} onclick={doTriage}>
          {data.atClinic ? `Clinic Triage, Diagnosis & Rx (${money(25, { compact: true })})` : `Visit ${data.clinicName} for Triage & Rx`}
        </button>
        {#if !data.medOverview.fluVaccinated}
          <button type="button" class="hd-btn" disabled={!data.atClinic && !data.atPharmacy} onclick={doFluShot}>
            {data.atClinic || data.atPharmacy
              ? `Get Seasonal Flu Vaccine (${money(15, { compact: true })})`
              : `Flu Vaccine at ${data.clinicName} / ${data.pharmacyName}`}
          </button>
        {/if}
      </div>
    </section>
  {:else if page === 'mindBody' && bodySubTab === 'mind'}
    {#if !data.mind.enabled}
      <p class="empty">
        Mental Health &amp; Neurodivergence simulation is toggled off. Re-enable it anytime under <strong>Health Settings</strong>.
      </p>
    {:else}
      <section class="sub-section">
        <h3 class="sub-h">Sensory Load, Social Battery &amp; Executive Spoons</h3>
        <div class="vitals-grid">
          <div class="lab-card">
            <div class="mc-top">
              <strong>Sensory Load</strong>
              <span class="mc-word">{Math.round(data.mind.state.sensoryLoad)}% · {data.mind.venueSensoryLabel}</span>
            </div>
            <meter min="0" max="100" low="35" high="70" optimum="15" value={data.mind.state.sensoryLoad} aria-label="Sensory load"></meter>
            <small>Lower is calmer · Current venue sensory level: {Math.round(data.mind.venueSensoryScore)}%</small>
          </div>
          <div class="lab-card">
            <div class="mc-top">
              <strong>Social Battery</strong>
              <span class="mc-word">{Math.round(data.mind.state.socialBattery)}%</span>
            </div>
            <meter min="0" max="100" low="30" optimum="80" value={data.mind.state.socialBattery} aria-label="Social battery"></meter>
            <small>Recharges in quiet spaces, solo hobbies, or with trusted friends</small>
          </div>
          <div class="lab-card">
            <div class="mc-top">
              <strong>Executive Spoons</strong>
              <span class="mc-word">{Math.round(data.mind.state.executiveSpoons)}%</span>
            </div>
            <meter min="0" max="100" low="30" optimum="80" value={data.mind.state.executiveSpoons} aria-label="Executive spoons"></meter>
            <small>Mental energy for task switching, focus &amp; daily life</small>
          </div>
          <div class="lab-card">
            <div class="mc-top">
              <strong>Flow &amp; Support</strong>
              <span class="mc-word">{data.mind.inFlow ? 'Deep Flow active!' : `${data.mind.state.therapySessions} sessions`}</span>
            </div>
            <small>Counseling, stimming &amp; special-interest flow keep your mind thriving</small>
          </div>
        </div>
      </section>

      {#if data.mind.activeNeuroStrengths.length > 0}
        <section class="sub-section">
          <h3 class="sub-h">Your Strengths &amp; Flow</h3>
          <ul class="sym-list">
            {#each data.mind.activeNeuroStrengths as st (st)}
              <li class="sym-card positive"><p class="sym-body">{st}</p></li>
            {/each}
          </ul>
          <div class="hd-actions">
            <button type="button" class="hd-btn primary" onclick={() => doFocusFlow('special-interest')}>
              Enter Special-Interest Deep Flow (3h)
            </button>
            <button type="button" class="hd-btn" onclick={() => doFocusFlow('hyperfocus')}> Channel ADHD Hyperfocus Burst (3h) </button>
          </div>
        </section>
      {/if}

      <section class="sub-section">
        <h3 class="sub-h">Sensory Decompression, Low-Spoon Care &amp; Therapy</h3>
        <div class="hd-actions">
          <button type="button" class="hd-btn" onclick={() => doDecompress('headphones')}>Noise-Cancelling Headphones (10m)</button>
          <button type="button" class="hd-btn" onclick={() => doDecompress('stimming')}>Stim &amp; Regulate Freely (10m)</button>
          <button type="button" class="hd-btn" onclick={() => doDecompress('quiet-room')}>Quiet Room Reset (20m)</button>
          <button type="button" class="hd-btn" onclick={() => doDecompress('weighted-rest')}>Weighted Blanket Rest (25m)</button>
          <button type="button" class="hd-btn" onclick={doLowSpoon}>Gentle Low-Spoon Care (15m)</button>
        </div>
        <div class="hd-actions">
          <button type="button" class="hd-btn primary" onclick={() => doTherapy('cbt')}>
            CBT / Counseling Session ({money(35, { compact: true })} · 45m)
          </button>
          <button type="button" class="hd-btn" onclick={() => doTherapy('affirming')}>
            Affirming Therapy ({money(35, { compact: true })} · 45m)
          </button>
          <button type="button" class="hd-btn" onclick={() => doTherapy('community')}>Community Peer Support (Free · 45m)</button>
        </div>
      </section>

      <section class="sub-section">
        <h3 class="sub-h">Quick Mental &amp; Neurodivergence Toggles</h3>
        <div class="hd-actions">
          {#each data.chronic.filter((c) => c.def.category === 'neurodivergent' || c.def.category === 'mental') as mc (mc.def.id)}
            <button
              type="button"
              class="hd-btn"
              class:primary={mc.active}
              aria-pressed={mc.active}
              onclick={() => flipCondition(mc.def.id, !mc.active)}
            >
              {mc.active ? '✓ ' : '+ '}{mc.def.label}
            </button>
          {/each}
        </div>
      </section>
    {/if}
  {:else if page === 'mindBody' && bodySubTab === 'identity'}
    <section class="sub-section">
      <h3 class="sub-h">Gender Identity &amp; Pronouns (Completely Decoupled from Anatomy)</h3>
      <p class="cond-summary">
        Current profile: <strong>{data.identityLabel}</strong> · Pronouns: <strong>{data.identity.pronounDisplay}</strong>
      </p>
      <div class="id-grid">
        <label class="id-field">
          <span>Gender Identity</span>
          <select
            value={data.identity.genderIdentity}
            onchange={(e) => patchIdentity({ genderIdentity: (e.currentTarget as HTMLSelectElement).value as GenderIdentityId })}
          >
            {#each GENDER_IDENTITY_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        {#if data.identity.genderIdentity === 'custom'}
          <label class="id-field">
            <span>Custom Identity Label</span>
            <input
              type="text"
              value={data.identity.customGenderLabel ?? ''}
              maxlength="36"
              placeholder="e.g. Demigirl, Transmasc NB, Two-Spirit…"
              onchange={(e) => patchIdentity({ customGenderLabel: (e.currentTarget as HTMLInputElement).value })}
            />
          </label>
        {/if}
        <label class="id-field">
          <span>Pronoun Display</span>
          <input
            type="text"
            value={data.identity.pronounDisplay}
            maxlength="28"
            list="pronoun-presets"
            onchange={(e) => patchIdentity({ pronounDisplay: (e.currentTarget as HTMLInputElement).value || 'they/them' })}
          />
          <datalist id="pronoun-presets">
            {#each PRONOUN_DISPLAY_PRESETS as p (p)}
              <option value={p}></option>
            {/each}
          </datalist>
        </label>
      </div>
    </section>

    <section class="sub-section">
      <h3 class="sub-h">Customizable Anatomy &amp; Endocrine Profile</h3>
      <div class="id-grid">
        <label class="id-field">
          <span>Body Frame</span>
          <select
            value={data.identity.bodyFrame}
            onchange={(e) => patchIdentity({ bodyFrame: (e.currentTarget as HTMLSelectElement).value as BodyFrameTrait })}
          >
            {#each BODY_FRAME_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="id-field">
          <span>Chest</span>
          <select
            value={data.identity.chestTrait}
            onchange={(e) => patchIdentity({ chestTrait: (e.currentTarget as HTMLSelectElement).value as ChestTrait })}
          >
            {#each CHEST_TRAIT_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="id-field">
          <span>{activeAddon?.anatomyFieldLabel ?? 'Endocrine & Cycle Baseline'}</span>
          <select
            value={data.identity.reproductiveAnatomy}
            onchange={(e) => patchIdentity({ reproductiveAnatomy: (e.currentTarget as HTMLSelectElement).value as ReproductiveAnatomyTrait })}
          >
            {#each activeAddon?.anatomyOptions ?? ENDOCRINE_BASELINE_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="id-field">
          <span>Voice Pitch</span>
          <select
            value={data.identity.voicePitch}
            onchange={(e) => patchIdentity({ voicePitch: (e.currentTarget as HTMLSelectElement).value as VoicePitchTrait })}
          >
            {#each VOICE_PITCH_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="id-field">
          <span>Facial Hair</span>
          <select
            value={data.identity.facialHair}
            onchange={(e) => patchIdentity({ facialHair: (e.currentTarget as HTMLSelectElement).value as FacialHairTrait })}
          >
            {#each FACIAL_HAIR_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="id-check">
          <input
            type="checkbox"
            checked={data.identity.menstruates}
            onchange={(e) => patchIdentity({ menstruates: (e.currentTarget as HTMLInputElement).checked })}
          />
          <span>Track natural menstrual cycle (syncs with Cycle / HRT)</span>
        </label>
      </div>
      {#if anatomyExts.length > 0}
        <div style="margin-top: 0.75rem;">
          <AnatomyExtensionsPanel
            extensions={anatomyExts}
            values={data.identity.customAnatomy ?? {}}
            onChange={(next) => patchIdentity({ customAnatomy: next })}
          />
        </div>
      {/if}
      <div class="hd-actions">
        <button type="button" class="hd-btn primary" onclick={() => ((page = 'mindBody'), (bodySubTab = 'cycle'))}>
          Open Cycle &amp; HRT Regimen ({data.report.cycle.phase}) →
        </button>
      </div>
    </section>

    <section class="sub-section">
      <h3 class="sub-h">Gender Euphoria &amp; Affirming Self-Care</h3>
      <p class="cond-summary">
        {#if data.mind.hasEuphoria}
          <strong>Gender Euphoria active!</strong> Feeling genuinely comfortable and affirmed in your own skin.
        {:else if data.mind.dysphoriaVisible}
          Mild dysphoria pressure ({Math.round(data.mind.dysphoriaLevel)}%) — affirming steps or peer support ease it warmly.
        {:else}
          Affirming moments logged: {data.identity.euphoriaCount}. (Dysphoria triggers can be toggled anytime in Health Settings; Euphoria is always
          available!)
        {/if}
      </p>
      <div class="hd-actions">
        <button type="button" class="hd-btn primary" onclick={() => doAffirm('affirming-outfit')}>Wear Affirming Outfit (10m)</button>
        <button type="button" class="hd-btn" onclick={() => doAffirm('affirming-style')}>Freshen Hair &amp; Style (10m)</button>
        <button type="button" class="hd-btn" onclick={() => doAffirm('voice-practice')}>Voice Resonance Practice (15m)</button>
        <button type="button" class="hd-btn" onclick={() => doAffirm('peer-support')}>Check In with Supportive Friends (20m)</button>
        {#if data.identity.chestTrait === 'bound-compressed'}
          <button type="button" class="hd-btn" onclick={() => doAffirm('binder-rest')}>Take Safe Binder Stretch Break (10m)</button>
        {/if}
      </div>
    </section>
  {/if}
</div>

<style>
  .health-dash {
    display: grid;
    gap: 0.7rem;
  }
  .hd-top-bar {
    display: grid;
    gap: 0.4rem;
  }
  .hd-summary {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.35rem;
  }
  .hd-summary::-webkit-scrollbar {
    display: none;
  }
  .hd-stat {
    flex: 1 0 auto;
    padding: 0.34rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.05rem;
    white-space: nowrap;
  }
  .hd-stat span {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .hd-stat strong {
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .warn-txt {
    color: var(--warn) !important;
  }
  .mode-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .seg-toggle {
    display: inline-flex;
    gap: 0.25rem;
  }
  .mode-pill {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.2rem 0.62rem;
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
  }
  .mode-pill.active {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .care-badge {
    padding: 0.16rem 0.52rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--good);
    color: var(--good);
    font-size: 0.7rem;
    font-weight: 700;
  }
  .sub-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .sub-tabs button {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 9px;
    padding: 0.28rem 0.65rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .sub-tabs button[aria-selected='true'] {
    border-color: var(--sodium);
    color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 12%, var(--sunken));
  }
  .rules-fold-body {
    margin-top: 0.55rem;
  }
  .hd-note {
    margin: 0;
    padding: 0.42rem 0.65rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border-left: 3px solid var(--sodium);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .feel-good-card {
    margin: 0;
    padding: 0.5rem 0.68rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    border-left: 3px solid var(--good);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .sym-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .sym-card {
    padding: 0.5rem 0.65rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.16rem;
  }
  .sym-card.urgent {
    border-left: 3px solid var(--bad);
  }
  .sym-card.moderate {
    border-left: 3px solid var(--warn);
  }
  .sym-card.mild {
    border-left: 3px solid var(--sodium);
  }
  .sym-card.positive {
    border-left: 3px solid var(--good);
  }
  .sym-body {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--paper);
    line-height: 1.35;
  }
  .sym-card small {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .doc-tag {
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: var(--warn);
    color: var(--ink-on-accent);
    font-size: 0.66rem;
    font-weight: 700;
  }
  .good-tag {
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    border: 1px solid var(--good);
    color: var(--good);
    font-size: 0.66rem;
    font-weight: 700;
  }
  .clinic-box {
    padding: 0.55rem 0.68rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.45rem;
  }
  .clinic-sub {
    margin: 0.15rem 0 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .vitals-grid,
  .lab-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.45rem;
  }
  .lab-card {
    padding: 0.5rem 0.65rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.15rem;
  }
  .lab-card.good {
    border-left: 3px solid var(--good);
  }
  .lab-card.locked,
  .meter-card.locked {
    border-style: dashed;
    opacity: 0.92;
  }
  .lab-card small {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .meter-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .meter-card {
    padding: 0.55rem 0.65rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.25rem;
  }
  .meter-card.warn {
    border-color: var(--warn);
  }
  .meter-card.good {
    border-left: 3px solid var(--good);
  }
  .mc-top {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.4rem;
    font-size: var(--t-xs);
  }
  .mc-top strong {
    color: var(--paper);
  }
  .mc-word {
    color: var(--sodium);
    font-weight: 700;
  }
  .meter-card meter {
    width: 100%;
    height: 0.45rem;
  }
  .meter-card small {
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .nutr-actions,
  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .hd-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.3rem 0.65rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .hd-btn:hover {
    border-color: var(--sodium);
  }
  .hd-btn.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .cycle-box {
    display: grid;
    gap: 0.65rem;
  }
  .cycle-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .cycle-phase {
    margin: 0.15rem 0;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .cycle-head small {
    font-size: 0.74rem;
    color: var(--muted);
  }
  .cycle-picker,
  .pill-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.4rem;
  }
  .cycle-btn,
  .pill-btn {
    text-align: left;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    display: grid;
    gap: 0.12rem;
    cursor: pointer;
  }
  .cycle-btn strong,
  .pill-btn strong {
    font-size: var(--t-xs);
  }
  .cycle-btn small,
  .pill-btn small {
    font-size: 0.7rem;
    color: var(--muted);
    line-height: 1.3;
  }
  .cycle-btn.active,
  .pill-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .cycle-btn.active small,
  .pill-btn.active small {
    color: color-mix(in srgb, var(--ink-on-accent) 82%, transparent);
  }
  .sub-section {
    display: grid;
    gap: 0.35rem;
  }
  .toggle-row {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
    color: var(--paper);
    cursor: pointer;
  }
  .lab-note {
    margin: 0;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border-left: 3px solid var(--good);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mile-list {
    margin: 0;
    padding-left: 1.1rem;
    display: grid;
    gap: 0.25rem;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mile-list span {
    color: var(--muted);
  }
  .glucose-hero {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.65rem 0.75rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .glucose-hero.good {
    border-left: 4px solid var(--good);
  }
  .glucose-hero.ok {
    border-left: 4px solid var(--sodium);
  }
  .glucose-hero.warn {
    border-left: 4px solid var(--warn);
  }
  .gh-eyebrow {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .gh-reading {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    margin: 0.15rem 0;
  }
  .gh-reading strong {
    font-size: 1.35rem;
    color: var(--paper);
  }
  .gh-arrow {
    font-size: 1.15rem;
    color: var(--sodium);
    font-weight: 700;
  }
  .gh-band {
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    background: var(--raised);
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--paper);
  }
  .glucose-hero small {
    font-size: 0.74rem;
    color: var(--muted);
  }
  .gh-metrics {
    display: grid;
    gap: 0.35rem;
    align-content: start;
    justify-items: end;
  }
  .unit-switch {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 999px;
    overflow: hidden;
  }
  .unit-switch button {
    border: 0;
    background: var(--raised);
    color: var(--muted);
    padding: 0.2rem 0.55rem;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
  .unit-switch button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .gh-mini {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .gh-mini strong {
    color: var(--paper);
  }
  .cond-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .cond-search {
    flex: 1 1 12rem;
    padding: 0.38rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .cat-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .cat-chips button {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.22rem 0.58rem;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
  .cat-chips button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .cond-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
  }
  .cond-card {
    padding: 0.55rem 0.68rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.4rem;
  }
  .cond-card.good {
    border-left: 3px solid var(--good);
  }
  .cond-card.ok {
    border-left: 3px solid var(--sodium);
  }
  .cond-card.warn {
    border-left: 3px solid var(--warn);
  }
  .cond-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
  }
  .cond-head .hd-btn {
    flex-shrink: 0;
    white-space: nowrap;
  }
  .cond-badge {
    margin-left: 0.4rem;
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    background: var(--raised);
    color: var(--paper);
  }
  .cond-badge.warn {
    background: var(--warn);
    color: var(--ink-on-accent);
  }
  .cond-badge.good {
    color: var(--good);
  }
  .cond-summary {
    margin: 0.15rem 0 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .cond-meter-row {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.72rem;
    color: var(--muted);
  }
  .cond-meter-row meter {
    width: 100%;
    height: 0.42rem;
  }
  .trig-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .trig-chip {
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--warn);
    font-weight: 600;
  }
  .care-tip {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .cond-fx-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem;
  }
  .fx-pill {
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
  }
  .fx-pill.sym {
    border-color: color-mix(in srgb, var(--warn) 45%, var(--line));
    color: var(--paper);
  }
  .fx-pill.mood,
  .fx-pill.drain {
    border-color: color-mix(in srgb, var(--bad) 50%, var(--line));
    color: var(--bad);
  }
  .fx-pill.buff {
    border-color: color-mix(in srgb, var(--good) 50%, var(--line));
    color: var(--good);
  }
  .cond-mech {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .cond-mech summary {
    cursor: pointer;
    font-weight: 700;
    color: var(--muted);
    list-style: none;
  }
  .cond-mech summary::-webkit-details-marker {
    display: none;
  }
  .cond-mech summary::before {
    content: '▸ ';
  }
  .cond-mech[open] summary::before {
    content: '▾ ';
    color: var(--sodium);
  }
  .cond-mech-body {
    margin-top: 0.35rem;
    padding: 0.42rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.25rem;
    line-height: 1.4;
  }
  .cond-mech-body p {
    margin: 0;
  }
  .cond-mech-body strong {
    color: var(--paper);
  }
  .sub-h {
    margin: 0 0 0.3rem;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .ail-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .ail-row {
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border-left: 3px solid var(--line);
    font-size: var(--t-xs);
  }
  .ail-row.bad {
    border-left-color: var(--bad);
  }
  .ail-row.good {
    border-left-color: var(--good);
  }
  .ail-row small {
    display: block;
    color: var(--muted);
    margin-top: 0.1rem;
  }
  .empty {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .cond-strength {
    margin: 0.2rem 0 0;
    font-size: var(--t-xs);
    color: var(--good);
  }
  .id-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.55rem;
    align-items: end;
  }
  .id-field {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .id-field select,
  .id-field input {
    padding: 0.42rem 0.55rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .id-check {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: var(--t-xs);
    color: var(--paper);
    padding: 0.4rem 0;
    cursor: pointer;
  }
  .sub-details {
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    padding: 0.45rem 0.65rem;
  }
  .sub-h-summary {
    cursor: pointer;
    font-size: var(--t-xs);
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    list-style: none;
  }
  .sub-details[open] .sub-h-summary {
    margin-bottom: 0.45rem;
    color: var(--paper);
  }
  .health-home-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .health-page-card {
    display: grid;
    gap: 0.25rem;
    padding: 0.65rem 0.78rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    text-align: left;
    font: inherit;
    cursor: pointer;
    transition:
      border-color 140ms ease,
      background 140ms ease;
  }
  .health-page-card:hover {
    border-color: var(--accent);
    background: var(--panel);
  }
  .hpc-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .hpc-top strong {
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .hpc-badge {
    font-size: var(--t-xs);
    color: var(--accent);
    white-space: nowrap;
  }
  .hpc-sub {
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.3;
  }
  .page-nav-head {
    position: sticky;
    top: 0;
    z-index: var(--z-sticky);
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--panel);
  }
  :global(.pause) .page-nav-head {
    position: static;
  }
  .hd-back-btn {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.34rem 0.65rem;
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .hd-back-btn:hover {
    border-color: var(--accent);
  }
  .page-nav-title {
    display: grid;
    gap: 0.05rem;
  }
  .page-nav-title strong {
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .page-nav-title small {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .env-line {
    margin: 0 0 0.4rem;
    color: var(--ink-dim);
    font-size: 0.85rem;
  }
  .live-fx {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .live-fx .fx {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: baseline;
    padding: 0.2rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 0.8rem;
    background: var(--panel-elevated);
  }
  .live-fx .fx.bad {
    border-color: color-mix(in srgb, var(--warn, #c77) 60%, var(--line));
  }
  .live-fx .fx.good {
    border-color: color-mix(in srgb, var(--good, #7a7) 60%, var(--line));
  }
</style>
