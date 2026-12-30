import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  addCoOwner,
  applyStructureDamage,
  BUNDLED_MODS,
  callRepairService,
  canEditWorldTarget,
  CORE_MATERIALS,
  cutIn,
  DEFAULT_MODS,
  dryAt,
  gasLeakIn,
  inferMaterialForKind,
  isCoOwnerOf,
  materialOf,
  materialsOf,
  modsForSetting,
  MP_POLICY_FLAG,
  mpPolicyOf,
  removeCoOwner,
  repairRequirementsFor,
  repairStructure,
  resolveSalvageDrops,
  setMpPolicy,
  setSandboxRules,
  settingScenarios,
  STRUCTURE_DAMAGE_FLAG,
  structureDamageMapOf,
  structureIntegrityAt,
  worldVerbsFor,
  brokenThings,
} from '../src/index';
import { owedBy } from '../../../mods/core-life/src/broken';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Unified materials, structure damage/salvage, utility faults, repair crews & mp-policy', () => {
  it('registers canonical materials across settings and resolves salvage preferring loaded mod items', () => {
    for (const settingId of ['city', 'aldermere', 'stone-hearth', 'farlight']) {
      const { game } = bootSetting(settingId);
      const mats = materialsOf(game);
      expect(mats.length).toBeGreaterThanOrEqual(CORE_MATERIALS.length);
      expect(materialOf(game, 'steel')?.conductivity).toBeGreaterThan(0.8);
      expect(materialOf(game, 'wood')?.flammability).toBeGreaterThan(0.7);
      expect(materialOf(game, 'glass')?.maxIntegrity).toBe(30);
    }

    const { game } = bootSetting('city');
    expect(inferMaterialForKind('street-lamp')).toBe('steel');
    expect(inferMaterialForKind('power-pole')).toBe('steel');
    expect(inferMaterialForKind('utility-pipe')).toBe('copper');
    expect(inferMaterialForKind('window')).toBe('glass');
    expect(inferMaterialForKind('bench')).toBe('wood');
    expect(inferMaterialForKind('boulder')).toBe('stone');
    expect(inferMaterialForKind('building')).toBe('brick');

    const woodDrops = resolveSalvageDrops(game, 'wood');
    expect(woodDrops.length).toBeGreaterThan(0);
    for (const drop of woodDrops) {
      expect(game.content.items.has(drop.itemId)).toBe(true);
      expect(drop.qty).toBeGreaterThanOrEqual(1);
    }
    expect(woodDrops.some((d) => d.itemId === 'planks' || d.itemId === 'salvage.wood')).toBe(true);
    expect(resolveSalvageDrops(game, 'nonexistent')).toEqual([]);
  });

  it('tracks progressive integrity, breaks with salvage drops, bridges brokenThings, and prunes cleanly on repair', () => {
    const { game } = bootSetting('city');
    const actor = game.player.id;
    expect(game.world.flags[STRUCTURE_DAMAGE_FLAG]).toBeUndefined();
    expect(structureDamageMapOf(game.world)).toEqual({});

    // Wild wooden crate: no guard required, no debt incurred
    const hit1 = applyStructureDamage(game, {
      targetKind: 'prop',
      targetId: 'crate:test-1',
      label: 'Wild crate',
      materialId: 'wood',
      amount: 40,
      isWild: true,
      x: 120,
      z: 90,
      actorId: actor,
    });
    expect(hit1.ok).toBe(true);
    expect(hit1.justBroke).toBe(false);
    expect(hit1.record?.integrity).toBe(45);
    expect(hit1.salvaged).toEqual([]);

    const beforeInv = { ...game.player.inventory };
    const hit2 = applyStructureDamage(game, {
      targetKind: 'prop',
      targetId: 'crate:test-1',
      label: 'Wild crate',
      materialId: 'wood',
      amount: 60,
      isWild: true,
      x: 120,
      z: 90,
      actorId: actor,
    });
    expect(hit2.ok).toBe(true);
    expect(hit2.justBroke).toBe(true);
    expect(hit2.record?.broken).toBe(true);
    expect(hit2.salvaged.length).toBeGreaterThan(0);
    for (const drop of hit2.salvaged) {
      expect((game.player.inventory[drop.itemId] ?? 0) - (beforeInv[drop.itemId] ?? 0)).toBe(drop.qty);
    }
    expect(Object.keys(brokenThings(game.world)).length).toBe(1);
    expect(owedBy(game, actor)).toEqual([]);

    // Full repair clears structureDamage & brokenThings completely
    expect(repairStructure(game, 'crate:test-1', { full: true, actorId: actor })).toBe(true);
    expect(structureIntegrityAt(game.world, 'crate:test-1')).toBeUndefined();
    expect(game.world.flags[STRUCTURE_DAMAGE_FLAG]).toBeUndefined();
    expect(Object.keys(brokenThings(game.world)).length).toBe(0);
  });

  it('cascades utility faults on break and restores power, water, and gas via automated town repair crews', () => {
    const { game } = bootSetting('city');
    const districtId = game.world.places[game.player.location]!.district;
    const placeId = game.player.location;

    const pole = applyStructureDamage(game, {
      targetKind: 'utility-pole',
      targetId: 'pole:1',
      label: 'Corner power pole',
      amount: 200,
      districtId,
      x: 50,
      z: 50,
      confirmedGuard: true,
    });
    expect(pole.justBroke).toBe(true);
    expect(pole.utilityFault).toBe('power');
    expect(cutIn(game.world, districtId)).not.toBeNull();

    const pipe = applyStructureDamage(game, {
      targetKind: 'utility-pipe',
      targetId: 'pipe:1',
      label: 'Street water pipe',
      amount: 200,
      districtId,
      placeId,
      isUtility: true,
      x: 52,
      z: 50,
      confirmedGuard: true,
    });
    expect(pipe.justBroke).toBe(true);
    expect(pipe.utilityFault).toBe('water');
    expect(dryAt(game.world, placeId)).not.toBeNull();

    const valve = applyStructureDamage(game, {
      targetKind: 'gas-valve',
      targetId: 'gas:1',
      label: 'Main gas valve',
      amount: 200,
      districtId,
      x: 54,
      z: 50,
      confirmedGuard: true,
    });
    expect(valve.justBroke).toBe(true);
    expect(valve.utilityFault).toBe('gas');
    expect(gasLeakIn(game.world, districtId)).not.toBeNull();

    // Advance past 360-minute utility repair window AND the 240-minute system cadence (offset 35)
    game.advance(720);
    expect(structureDamageMapOf(game.world)).toEqual({});
    expect(game.world.flags[STRUCTURE_DAMAGE_FLAG]).toBeUndefined();
    expect(cutIn(game.world, districtId)).toBeNull();
    expect(dryAt(game.world, placeId)).toBeNull();
    expect(gasLeakIn(game.world, districtId)).toBeNull();
    expect(Object.keys(brokenThings(game.world))).toEqual([]);
  });

  it('enforces accidental-hit guard, world.mp-policy modes, co-owners, and sandboxRules.freeEdit', () => {
    const { game } = bootSetting('city');
    const actor = game.player.id;
    expect(mpPolicyOf(game.world).mode).toBe('law-plot');
    expect(game.world.flags[MP_POLICY_FLAG]).toBeUndefined();

    // Public lamp under law-plot requires confirmation and leaves zero state mutation when unconfirmed
    const guarded = applyStructureDamage(game, {
      targetKind: 'street-lamp',
      targetId: 'lamp:guard-1',
      label: 'Street lamp',
      amount: 120,
      x: 20,
      z: 20,
      actorId: actor,
    });
    expect(guarded.ok).toBe(false);
    expect(guarded.guarded).toBe(true);
    expect(guarded.guardWarning).toMatch(/utility|outage|fines/i);
    expect(structureIntegrityAt(game.world, 'lamp:guard-1')).toBeUndefined();

    // Confirmed break incurs consequence / debt
    const broken = applyStructureDamage(game, {
      targetKind: 'street-lamp',
      targetId: 'lamp:guard-1',
      label: 'Street lamp',
      amount: 120,
      x: 20,
      z: 20,
      actorId: actor,
      confirmedGuard: true,
    });
    expect(broken.ok).toBe(true);
    expect(broken.justBroke).toBe(true);
    expect(owedBy(game, actor).length).toBeGreaterThan(0);

    // Co-owner permission bypasses guard
    const otherPlace = Object.values(game.world.places).find((p) => p.id !== game.player.homeId && p.public)!;
    expect(canEditWorldTarget(game, actor, { kind: 'prop', placeId: otherPlace.id }).requiresGuard).toBe(true);
    addCoOwner(game, otherPlace.id, actor, actor);
    expect(isCoOwnerOf(game.world, otherPlace.id, actor)).toBe(true);
    expect(canEditWorldTarget(game, actor, { kind: 'prop', placeId: otherPlace.id }).requiresGuard).toBe(false);
    removeCoOwner(game, otherPlace.id, actor, actor);
    expect(game.world.flags[MP_POLICY_FLAG]).toBeUndefined();

    // free-edit policy bypasses guard even on public utility
    setMpPolicy(game, { mode: 'free-edit', actorId: actor });
    expect(canEditWorldTarget(game, actor, { kind: 'utility-pole', isUtility: true, isPublic: true }).requiresGuard).toBe(false);
    setMpPolicy(game, { mode: 'law-plot', actorId: actor });
    expect(game.world.flags[MP_POLICY_FLAG]).toBeUndefined();

    // sandboxRules.freeEdit bypasses guard without altering global mp-policy
    setSandboxRules(game, { freeEdit: true });
    expect(canEditWorldTarget(game, actor, { kind: 'utility-pole', isUtility: true, isPublic: true }).requiresGuard).toBe(false);
    setSandboxRules(game, { freeEdit: false });
    expect(game.world.flags.sandboxRules).toBeUndefined();
  });

  it('keeps replay, compaction, zero RNG drift, legacy v0.11 save loading, and world-verbs intact', () => {
    const { content, game } = bootSetting('city', 77);
    const rngBefore = JSON.stringify(game.rng);
    const districtId = game.world.places[game.player.location]!.district;

    setMpPolicy(game, { mode: 'coop-shared', actorId: game.player.id });
    applyStructureDamage(game, {
      targetKind: 'prop',
      targetId: 'bench:replay-1',
      label: 'Park bench',
      materialId: 'wood',
      amount: 35,
      districtId,
      isWild: true,
    });
    expect(JSON.stringify(game.rng)).toBe(rngBefore);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags[MP_POLICY_FLAG]).toEqual(game.world.flags[MP_POLICY_FLAG]);
    expect(replayed.world.flags[STRUCTURE_DAMAGE_FLAG]).toEqual(game.world.flags[STRUCTURE_DAMAGE_FLAG]);

    game.compact({ keepMinutes: 0, minFold: 1 });
    const compactedReplay = Game.replay(content, game.log);
    expect(compactedReplay.world.flags[MP_POLICY_FLAG]).toEqual(game.world.flags[MP_POLICY_FLAG]);
    expect(compactedReplay.world.flags[STRUCTURE_DAMAGE_FLAG]).toEqual(game.world.flags[STRUCTURE_DAMAGE_FLAG]);

    // Legacy v0.11 save without structureDamage or mpPolicy loads cleanly
    const { game: legacyGame } = bootSetting('city', 99);
    const save: SaveFile = legacyGame.save();
    const loaded = Game.load(content, save).game;
    expect(mpPolicyOf(loaded.world).mode).toBe('law-plot');
    expect(structureDamageMapOf(loaded.world)).toEqual({});

    // WorldVerbs registered
    const verbs = worldVerbsFor(game, 'structure');
    expect(verbs.some((v) => v.id === 'structure.break')).toBe(true);
    expect(verbs.some((v) => v.id === 'structure.salvage')).toBe(true);
    expect(verbs.some((v) => v.id === 'structure.repair')).toBe(true);
  });

  it('enforces realistic tool, skill, and material prerequisites for self-repair and supports calling a technician', () => {
    const { game } = bootSetting('city', 55);
    const actor = game.player.id;
    const districtId = game.world.places[game.player.location]!.district;

    applyStructureDamage(game, {
      targetKind: 'gas-valve',
      targetId: 'gas:req-1',
      label: 'Corner gas meter',
      amount: 200,
      districtId,
      x: 12,
      z: 14,
      confirmedGuard: true,
    });
    const rec = structureIntegrityAt(game.world, 'gas:req-1')!;
    expect(rec.broken).toBe(true);

    // Without repair tools / Making skill / materials, self-repair is blocked cleanly
    const lacking = repairRequirementsFor(game, rec, actor);
    expect(lacking.canSelfRepair).toBe(false);
    expect(lacking.missingReasons.length).toBeGreaterThan(0);
    expect(repairStructure(game, rec.id, { full: true, actorId: actor, checkRequirements: true })).toBe(false);
    expect(structureIntegrityAt(game.world, rec.id)?.broken).toBe(true);

    // Calling a repair technician charges money and fixes the gas meter + clears leak
    game.setStats(actor, { money: 200 });
    const moneyBefore = game.stat(actor, 'money');
    const svc = callRepairService(game, rec.id, { actorId: actor });
    expect(svc.ok).toBe(true);
    expect(svc.cost).toBe(lacking.serviceCost);
    expect(game.stat(actor, 'money')).toBe(moneyBefore - svc.cost);
    expect(structureIntegrityAt(game.world, rec.id)).toBeUndefined();
    expect(gasLeakIn(game.world, districtId)).toBeNull();

    // Self-repair succeeds once tools, skill, and materials are present
    applyStructureDamage(game, {
      targetKind: 'prop',
      targetId: 'bench:req-1',
      label: 'Timber bench',
      materialId: 'wood',
      amount: 200,
      isWild: true,
    });
    const benchRec = structureIntegrityAt(game.world, 'bench:req-1')!;
    game.give(actor, 'toolbox', 1);
    game.setStats(actor, { 'skill.making': 15 });
    const benchReq = repairRequirementsFor(game, benchRec, actor);
    for (const m of benchReq.requiredMaterials) game.give(actor, m.itemId, m.qty);
    expect(repairRequirementsFor(game, benchRec, actor).canSelfRepair).toBe(true);
    expect(repairStructure(game, benchRec.id, { full: true, actorId: actor, checkRequirements: true })).toBe(true);
    expect(structureIntegrityAt(game.world, benchRec.id)).toBeUndefined();
  });
});
