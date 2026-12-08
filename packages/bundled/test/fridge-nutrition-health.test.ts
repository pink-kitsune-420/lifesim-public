import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  BUILTIN_CHRONIC_CONDITIONS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  absorbNutrients,
  chronicConditionsRegistry,
  chronicHealthReport,
  clinicalRecordOf,
  clinicalVisibility,
  computedClinicalVitals,
  configureHrt,
  discardSpoiledFood,
  drinkWater,
  eatKitchenItem,
  executeCookRecipe,
  feltSymptomsOf,
  formatGlucose,
  freshnessOf,
  homeContainerId,
  homeStorageSummary,
  immuneRiskMultiplier,
  itemGlycemicLoad,
  itemNutrients,
  kitchenStockOf,
  performGpBloodwork,
  performGpCheckup,
  performSpecialistConsult,
  recipeNutrients,
  recipesOf,
  refillChronicMedsFromBag,
  refillDiabetesSuppliesFromBag,
  refillHrtFromBag,
  registerChronicCondition,
  runClinicBloodwork,
  setCycleMode,
  setDiabetesMode,
  setGlucoseUnit,
  setRealisticLabsMode,
  takeChronicDailyMed,
  takeDailyDiabetesMed,
  takeGlucoseTab,
  takeHrtDose,
  takeRapidInsulin,
  takeSupplement,
  toggleCgm,
  toggleChronicCondition,
  topNutrientBadges,
  transferStorageItem,
  unpackGroceriesBag,
  useChronicRescue,
  useHomeMonitor,
  vitalsOf,
  vitalsReport,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 77) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Avery', pronouns: 'they', age: 25 } });

describe('Fridge, Freezer, Food Spoilage, Vitamins & Hormones', () => {
  it('provides Fridge, Freezer & Pantry containers, slows spoilage in Fridge/Freezer, and tosses spoiled food cleanly', () => {
    const g = start(301);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    const boxes = homeStorageSummary(g, 'player');
    expect(boxes.map((b) => b.kind)).toEqual(['closet', 'fridge', 'freezer', 'pantry', 'general']);

    // Put salmon in Pockets (ambient 24h), Fridge (96h), and Freezer (720h)
    g.give('player', 'ing.salmon', 3);
    const fridgeId = homeContainerId(homeId, 'fridge');
    const freezerId = homeContainerId(homeId, 'freezer');
    expect(transferStorageItem(g, 'player', 'person', fridgeId, 'ing.salmon', 1).ok).toBe(true);
    expect(transferStorageItem(g, 'player', 'person', freezerId, 'ing.salmon', 1).ok).toBe(true);

    // Advance 24 hours -> ambient salmon spoils, fridge stays fresh (>70), freezer stays ~97
    g.advance(24 * 60);
    const fAmb = freshnessOf(g, 'person', 'ing.salmon');
    const fFridge = freshnessOf(g, fridgeId, 'ing.salmon');
    const fFreezer = freshnessOf(g, freezerId, 'ing.salmon');

    expect(fAmb.state).toBe('spoiled');
    expect(fFridge.state).toBe('fresh');
    expect(fFreezer.freshness).toBeGreaterThan(fFridge.freshness);

    // Spoiled ambient salmon is excluded from cookable kitchenStockOf, while fridge + freezer salmon remain usable
    expect(kitchenStockOf(g, 'player')['ing.salmon']).toBe(2);

    // Toss spoiled salmon from pockets cleanly
    const tossed = discardSpoiledFood(g, 'player', 'person');
    expect(tossed.ok).toBe(true);
    expect(tossed.discarded).toBe(1);
    expect(g.has('player', 'ing.salmon')).toBe(0);

    // Dry pasta never spoils
    g.give('player', 'ing.pasta', 1);
    g.advance(48 * 60);
    expect(freshnessOf(g, 'person', 'ing.pasta').perishable).toBe(false);
    expect(freshnessOf(g, 'person', 'ing.pasta').state).toBe('fresh');

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('triggers upset stomach when eating spoiled food and routes unpacked groceries to Fridge & Pantry', () => {
    const g = start(302);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    // Unpack starter groceries bag -> perishables (eggs, milk, butter, sourdough) route to Fridge, dry (oats, honey) to Pantry
    const unp = unpackGroceriesBag(g, 'player');
    expect(unp.ok).toBe(true);
    const fridgeBox = homeStorageSummary(g, 'player').find((b) => b.kind === 'fridge')!;
    const pantryBox = homeStorageSummary(g, 'player').find((b) => b.kind === 'pantry')!;
    expect(fridgeBox.items.some((i) => i.id === 'ing.eggs' || i.id === 'ing.milk')).toBe(true);
    expect(pantryBox.items.some((i) => i.id === 'ing.oats' || i.id === 'ing.honey')).toBe(true);

    // Spoil berries in pockets and eat them -> triggers upset-stomach
    g.give('player', 'ing.berries', 1);
    g.emit('food.freshness.set', { container: 'person', item: 'ing.berries', freshness: 5 });
    const eatRes = eatKitchenItem(g, 'player', 'ing.berries');
    expect(eatRes.ok).toBe(true);
    expect(g.hasCondition('player', 'upset-stomach')).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('tracks food vitamins/nutrients, cooked meal nutrition, water, supplements, hormones, and Cycle/HRT modes', () => {
    const g = start(303);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    // Check nutrient profiles & badges on salmon and recipes
    expect(itemNutrients('ing.salmon').vitD).toBeGreaterThanOrEqual(30);
    const salmonRec = recipesOf(g).find((r) => 'ing.salmon' in r.ingredients) ?? recipesOf(g)[0]!;
    const badges = topNutrientBadges(recipeNutrients(salmonRec), 3);
    expect(badges.length).toBeGreaterThan(0);

    // Deplete nutrients via 18 hours passing, then cook a stovetop meal + drink water + take Multivitamin
    g.advance(18 * 60);
    const beforeVitals = vitalsOf(g, 'player');
    expect(beforeVitals.nutrients.hydration).toBeLessThan(70);

    expect(drinkWater(g, 'player').ok).toBe(true);
    expect(vitalsOf(g, 'player').nutrients.hydration).toBeGreaterThan(beforeVitals.nutrients.hydration);

    g.give('player', 'supp.multivitamin', 1);
    expect(takeSupplement(g, 'player', 'supp.multivitamin').ok).toBe(true);
    expect(vitalsOf(g, 'player').nutrients.vitC).toBeGreaterThan(beforeVitals.nutrients.vitC);

    // Cook a stovetop recipe and verify nutrition absorption + immune multiplier
    const stoveRec = recipesOf(g).find((r) => r.appliance === 'appliance:stovetop')!;
    for (const [id, qty] of Object.entries(stoveRec.ingredients)) g.give('player', id, qty);
    const cooked = executeCookRecipe(g, 'player', stoveRec, 85, 'auto');
    expect(cooked.ok).toBe(true);
    expect(immuneRiskMultiplier(g, 'player')).toBeLessThanOrEqual(0.85);

    // Optional Cycle / HRT modes: Natural 28-day cycle & Estrogen HRT dose logging
    setCycleMode(g, 'player', 'natural', 2);
    expect(vitalsReport(g, 'player').cycle.phase).toBe('Menstrual');
    expect(vitalsReport(g, 'player').cycle.day).toBe(2);

    setCycleMode(g, 'player', 'estrogen-hrt');
    expect(vitalsReport(g, 'player').cycle.doseDue).toBe(true);
    expect(takeHrtDose(g, 'player').ok).toBe(true);
    expect(vitalsReport(g, 'player').cycle.doseDue).toBe(false);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('simulates rich Estrogen & Testosterone HRT routes, blockers, E2/T curves, refills, milestones, and GP bloodwork', () => {
    const g = start(304);
    setCycleMode(g, 'player', 'estrogen-hrt', { route: 'injections', antiAndrogen: 'spiro', progesterone: true });
    expect(configureHrt(g, 'player', { route: 'patches', antiAndrogen: 'cypro', progesterone: true }).ok).toBe(true);

    // Log dose -> boosts E2, suppresses T, grants hormone-harmony & first-dose milestone
    const dose = takeHrtDose(g, 'player');
    expect(dose.ok).toBe(true);
    const rep = vitalsReport(g, 'player');
    expect(rep.cycle.route).toBe('patches');
    expect(rep.cycle.antiAndrogen).toBe('cypro');
    expect(rep.cycle.progesterone).toBe(true);
    expect(rep.cycle.estradiolPgMl!).toBeGreaterThanOrEqual(120);
    expect(rep.cycle.testosteroneNgDl!).toBeLessThanOrEqual(50);
    expect(rep.cycle.inTargetRange).toBe(true);
    expect(rep.cycle.milestones?.some((m) => m.id === 'first-dose')).toBe(true);
    expect(g.hasCondition('player', 'hormone-harmony')).toBe(true);

    // Pharmacy refill unpacking
    const beforeDoses = rep.cycle.dosesLeft!;
    g.give('player', 'med.estradiol', 1);
    expect(refillHrtFromBag(g, 'player').ok).toBe(true);
    expect(vitalsReport(g, 'player').cycle.dosesLeft).toBe(beforeDoses + 30);

    // GP clinic bloodwork unlocks first-labs milestone and stores summary
    const lab = runClinicBloodwork(g, 'player');
    expect(lab.ok).toBe(true);
    expect(lab.summary).toContain('E2');
    expect(vitalsReport(g, 'player').cycle.milestones?.some((m) => m.id === 'first-labs')).toBe(true);

    // Switch to Testosterone HRT (weekly injections) and verify T curve
    setCycleMode(g, 'player', 'testosterone-hrt', { route: 'injections' });
    expect(takeHrtDose(g, 'player').ok).toBe(true);
    const tRep = vitalsReport(g, 'player');
    expect(tRep.cycle.testosteroneNgDl!).toBeGreaterThanOrEqual(500);
    expect(tRep.cycle.inTargetRange).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('simulates realistic & forgiving Type 1 and Type 2 Diabetes with carbs, insulin, glucose tabs, CGM, and mmol/L units', () => {
    const g = start(305);
    expect(setDiabetesMode(g, 'player', 'type1').ok).toBe(true);
    expect(vitalsReport(g, 'player').diabetes.cgmWorn).toBe(true);

    // Unit switch mg/dL <-> mmol/L
    setGlucoseUnit(g, 'player', 'mmol');
    expect(formatGlucose(108, 'mmol')).toContain('mmol/L');
    setGlucoseUnit(g, 'player', 'mgdl');

    // High-carb meal spikes glucose -> rapid insulin + basal insulin bring it down smoothly
    expect(itemGlycemicLoad('ing.honey').glycemic).toBe('high');
    const beforeMg = vitalsOf(g, 'player').diabetes.glucoseMgDl;
    absorbNutrients(g, 'player', { protein: 2, fiber: 0 }, { sugary: true, carbsGrams: 55 });
    const afterCarb = vitalsOf(g, 'player').diabetes.glucoseMgDl;
    expect(afterCarb).toBeGreaterThan(beforeMg + 40);

    expect(takeRapidInsulin(g, 'player', 3).ok).toBe(true);
    expect(takeDailyDiabetesMed(g, 'player').ok).toBe(true);
    g.advance(2 * 60);
    expect(vitalsOf(g, 'player').diabetes.glucoseMgDl).toBeLessThan(afterCarb);

    // Simulate a low blood sugar -> Glucose tab immediately rescues and clears low-blood-sugar
    const cur = vitalsOf(g, 'player');
    g.emit('vitals.update', { who: 'player', vitals: { ...cur, diabetes: { ...cur.diabetes, glucoseMgDl: 62 } } as any });
    g.addCondition('player', 'low-blood-sugar', 2);
    expect(takeGlucoseTab(g, 'player').ok).toBe(true);
    expect(vitalsOf(g, 'player').diabetes.glucoseMgDl).toBeGreaterThanOrEqual(95);
    expect(g.hasCondition('player', 'low-blood-sugar')).toBe(false);

    // Pharmacy supply unpacking + CGM toggle
    g.give('player', 'med.insulin-pen', 1);
    g.give('player', 'med.glucose-tabs', 1);
    expect(refillDiabetesSuppliesFromBag(g, 'player').ok).toBe(true);
    expect(toggleCgm(g, 'player', false).ok).toBe(true);
    expect(vitalsReport(g, 'player').diabetes.cgmWorn).toBe(false);

    // Type 2 Metformin flow
    expect(setDiabetesMode(g, 'player', 'type2').ok).toBe(true);
    expect(takeDailyDiabetesMed(g, 'player').ok).toBe(true);
    expect(vitalsReport(g, 'player').diabetes.dailyMedDue).toBe(false);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('provides a universal modular chronic-conditions registry (Asthma, Migraines, ADHD, POTS, etc.) extensible by third-party mods', () => {
    // 1. Register a custom third-party mod condition declaratively via registerChronicCondition
    const customMod: ModDefinition = {
      id: 'test-eczema-mod',
      name: 'Test Eczema Mod',
      version: '0.1.0',
      requires: { 'core-life': '^0.3.0' },
      setup(api) {
        registerChronicCondition(api, {
          id: 'eczema',
          label: 'Eczema',
          category: 'musculoskeletal',
          summary: 'Dry sensitive skin that flares in cold air or stress.',
          careTips: 'Moisturize daily and stay hydrated.',
          dailyMed: {
            label: 'Daily Barrier Cream',
            itemId: 'med.barrier-cream',
            itemDef: { label: 'Barrier Cream (30 uses)', price: 8, description: 'Fragrance-free daily skin barrier moisturizer.' },
            dosesPerPack: 30,
            starterDoses: 10,
            narration: 'You smooth on daily barrier cream.',
          },
          rescueAction: {
            label: 'Soothing Ointment',
            reliefAmount: 70,
            narration: 'Cool soothing ointment calms the flare.',
          },
          flareCondition: {
            id: 'eczema-flare',
            label: 'Skin flare',
            description: 'Dry, itchy skin patch.',
            mood: -3,
            remedyHint: 'Use Soothing Ointment.',
          },
          triggers: [{ label: 'Low hydration', pressure: (g, who) => (vitalsOf(g, who).nutrients.hydration < 50 ? 20 : 0) }],
        });
      },
    };

    const loaded = loadMods([...BUNDLED_MODS, customMod], [...OFFLINE_MODS, 'test-eczema-mod']);
    const g = Game.create(loaded.content, 'city.new-in-town', { seed: 306, player: { name: 'Maya', pronouns: 'she', age: 27 } });

    // All 13 built-in conditions + custom mod condition are registered automatically
    const allDefs = chronicConditionsRegistry(g);
    expect(allDefs.length).toBe(BUILTIN_CHRONIC_CONDITIONS.length + 1);
    expect(allDefs.some((d) => d.id === 'asthma')).toBe(true);
    expect(allDefs.some((d) => d.id === 'eczema')).toBe(true);

    // Enable Asthma & custom Eczema
    expect(toggleChronicCondition(g, 'player', 'asthma', true).ok).toBe(true);
    expect(toggleChronicCondition(g, 'player', 'eczema', true).ok).toBe(true);

    // Simulate an asthma trigger (endorphins / exertion + high stress) -> flare builds -> Reliever Inhaler clears it!
    g.addCondition('player', 'endorphins', 6);
    const v = vitalsOf(g, 'player');
    g.emit('vitals.update', { who: 'player', vitals: { ...v, hormones: { ...v.hormones, cortisol: 75 } } as any });
    g.advance(4 * 60);

    const astBefore = chronicHealthReport(g, 'player').find((r) => r.def.id === 'asthma')!;
    expect(astBefore.flare).toBeGreaterThanOrEqual(60);
    expect(g.hasCondition('player', 'asthma-flare')).toBe(true);

    // Take Reliever Inhaler -> clears asthma-flare cleanly, then take Preventer Inhaler & unpack pharmacy refill
    expect(useChronicRescue(g, 'player', 'asthma').ok).toBe(true);
    expect(g.hasCondition('player', 'asthma-flare')).toBe(false);
    expect(takeChronicDailyMed(g, 'player', 'asthma').ok).toBe(true);
    expect(chronicHealthReport(g, 'player').find((r) => r.def.id === 'asthma')!.dailyDue).toBe(false);

    g.give('player', 'med.reliever-inhaler', 1);
    expect(refillChronicMedsFromBag(g, 'player', 'asthma').ok).toBe(true);

    // Custom mod condition works identically through the exact same universal API
    expect(takeChronicDailyMed(g, 'player', 'eczema').ok).toBe(true);
    expect(toggleChronicCondition(g, 'player', 'eczema', false).ok).toBe(true);

    expect(Game.replay(loaded.content, g.log).world).toEqual(g.world);
  });

  it('gates clinical lab numbers behind GP visits & home monitors while surfacing realistic bodily symptoms', () => {
    const g = start(307);

    // Realistic Labs ON by default -> exact labs & physical vitals require GP visits or home monitors
    const initVis = clinicalVisibility(g, 'player');
    expect(initVis.realisticLabs).toBe(true);
    expect(initVis.labsKnown).toBe(false);
    expect(initVis.vitalsKnown).toBe(false);

    // Enable Estrogen HRT, Type 1 Diabetes (CGM off), and Asthma + trigger realistic bodily symptoms
    setCycleMode(g, 'player', 'estrogen-hrt', { route: 'patches', antiAndrogen: 'spiro' });
    setDiabetesMode(g, 'player', 'type1', { cgmWorn: false });
    toggleChronicCondition(g, 'player', 'asthma', true);

    // Trigger hypo + low hydration -> realistic felt symptoms appear immediately without needing labs!
    const v = vitalsOf(g, 'player');
    g.emit('vitals.update', {
      who: 'player',
      vitals: {
        ...v,
        nutrients: { ...v.nutrients, hydration: 30, ironB12: 32 },
        diabetes: { ...v.diabetes, glucoseMgDl: 64 },
      } as any,
    });
    const syms = feltSymptomsOf(g, 'player');
    expect(syms.some((s) => s.id === 'sym.hypo')).toBe(true);
    expect(syms.some((s) => s.id === 'sym.dehydrated')).toBe(true);
    expect(syms.some((s) => s.id === 'sym.low-iron')).toBe(true);
    expect(syms.some((s) => s.id === 'sym.hrt-due')).toBe(true);

    // Home monitor fails if not owned, succeeds once purchased/owned and records reading
    expect(useHomeMonitor(g, 'player', 'glucometer').ok).toBe(false);
    g.give('player', 'med.glucometer', 1);
    g.give('player', 'med.bp-cuff', 1);
    g.give('player', 'med.peak-flow', 1);
    expect(useHomeMonitor(g, 'player', 'glucometer').ok).toBe(true);
    expect(clinicalVisibility(g, 'player').glucoseKnown).toBe(true);
    expect(useHomeMonitor(g, 'player', 'bp-cuff').ok).toBe(true);
    expect(useHomeMonitor(g, 'player', 'peak-flow').ok).toBe(true);
    expect(clinicalVisibility(g, 'player').vitalsKnown).toBe(true);

    // GP Checkup, Bloodwork & Specialist Consult unlock full labs, care plan, and lab history
    const check = performGpCheckup(g, 'player');
    expect(check.ok).toBe(true);
    expect(check.snapshot.bpSys).toBe(computedClinicalVitals(g, 'player').bpSys);
    expect(g.hasCondition('player', 'doctor-care-plan')).toBe(true);

    const blood = performGpBloodwork(g, 'player');
    expect(blood.ok).toBe(true);
    expect(blood.snapshot.estradiolPgMl).toBeGreaterThan(0);
    expect(blood.snapshot.vitDNgMl).toBeGreaterThan(0);
    expect(clinicalVisibility(g, 'player').labsKnown).toBe(true);

    const spec = performSpecialistConsult(g, 'player');
    expect(spec.ok).toBe(true);
    expect(clinicalRecordOf(g, 'player').history.length).toBeGreaterThanOrEqual(5);

    // Sandbox toggle reveals everything anytime
    setRealisticLabsMode(g, 'player', false);
    expect(clinicalVisibility(g, 'player').realisticLabs).toBe(false);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
