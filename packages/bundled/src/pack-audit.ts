// Automated Pack Authenticity Audit for built-in setting mods and community JSON packs.
// Verifies symmetric setting conflicts, era-vs-worldKit coherence, era-vs-mod-conflict hygiene,
// era-appropriate trafficMode, valid adult-only (18+) starting casts, and WorldProfile defaults.
// Zero randomness — strictly deterministic.

import { ADULT_AGE, Game, loadMods, type ModDefinition, type World } from '@lifesim/engine';
import {
  estimateRouteTrip,
  jobRolesOf,
  regionChainForDistrict,
  resolveAtlas,
  resolveWorldProfile,
  worldVerbsFor,
  type WorldEraFamily,
} from '@lifesim/mod-core-life';
import { wardrobeOf } from './garb';
import { characterRigPaletteOf } from './pose-rig';
import { carriageWidth, roadsOf, roadWidth } from './roads';
import { trafficModeOf, type TrafficMode, type WorldKitId } from './world-kits';
import { worldMapChunkDb } from './world-map-chunks';

export interface PackAuditIssue {
  packId: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface BuiltinPackAuditEntry {
  packId: string;
  label: string;
  worldKit: WorldKitId | null;
  trafficMode: TrafficMode;
  eraFamily: WorldEraFamily;
  techAge: string;
  residents: number;
  issues: PackAuditIssue[];
}

export interface BuiltinPackAuditReport {
  ok: boolean;
  entries: BuiltinPackAuditEntry[];
  errors: PackAuditIssue[];
  warnings: PackAuditIssue[];
}

const PRIMITIVE_FORBIDDEN_MODS = ['phone', 'internet', 'power', 'transport', 'drones', 'spacecraft', 'firearms'] as const;
const STEAM_FORBIDDEN_MODS = ['phone', 'internet', 'drones', 'spacecraft'] as const;

function pickScenario(mods: ModDefinition[], settingId: string) {
  const clashes = new Set(mods.find((s) => s.id === settingId)?.conflicts ?? []);
  const wanted = mods
    .filter((m) => m.id === settingId || (!m.tags?.includes('setting') && !clashes.has(m.id) && m.id !== 'ai' && m.id !== 'ai-dialogue'))
    .map((m) => m.id);
  const { content } = loadMods(mods, wanted);
  const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === settingId) ?? content.scenarios.all()[0];
  return { content, scenario };
}

/** Audit all built-in setting mods (`tags.includes('setting')`) for era/kit/conflict/traffic/adult invariants. */
export function auditBuiltinPacks(mods: readonly ModDefinition[]): BuiltinPackAuditReport {
  const modList = [...mods];
  const settings = modList.filter((m) => m.tags?.includes('setting'));
  const settingIds = settings.map((m) => m.id);
  const entries: BuiltinPackAuditEntry[] = [];
  const allErrors: PackAuditIssue[] = [];
  const allWarnings: PackAuditIssue[] = [];

  for (const mod of settings) {
    const issues: PackAuditIssue[] = [];
    const tags = mod.tags ?? [];
    const conflicts = new Set(mod.conflicts ?? []);

    // 1. Symmetric setting-to-setting conflicts
    for (const otherId of settingIds) {
      if (otherId === mod.id) continue;
      if (!conflicts.has(otherId)) {
        issues.push({
          packId: mod.id,
          severity: 'error',
          code: 'missing-setting-conflict',
          message: `Setting "${mod.id}" does not list "${otherId}" in conflicts.`,
        });
      }
    }

    // 2. Era-vs-mod-conflict hygiene
    const isPrimitive = tags.includes('age:primitive') || tags.includes('primitive');
    const isSteam = tags.includes('age:steam');
    const isSolarpunk = tags.includes('timeline:solarpunk') || tags.includes('solarpunk');
    const isArcaneIndustrial = tags.includes('timeline:arcane-industrial');

    if (isPrimitive) {
      for (const req of PRIMITIVE_FORBIDDEN_MODS) {
        if (!conflicts.has(req)) {
          issues.push({
            packId: mod.id,
            severity: 'error',
            code: 'primitive-missing-conflict',
            message: `Primitive pack "${mod.id}" must conflict with modern module "${req}".`,
          });
        }
      }
    }
    if (isSteam) {
      for (const req of STEAM_FORBIDDEN_MODS) {
        if (!conflicts.has(req)) {
          issues.push({
            packId: mod.id,
            severity: 'error',
            code: 'steam-missing-conflict',
            message: `Steam-era pack "${mod.id}" must conflict with modern module "${req}".`,
          });
        }
      }
    }

    // 3. Bootstrap game state & verify runtime worldKit, trafficMode, WorldProfile, and 18+ residents
    let worldKit: WorldKitId | null = null;
    let trafficMode: TrafficMode = 'modern';
    let eraFamily: WorldEraFamily = 'modern';
    let techAge = '';
    let residents = 0;

    try {
      const { content, scenario } = pickScenario(modList, mod.id);
      if (!scenario) {
        issues.push({
          packId: mod.id,
          severity: 'error',
          code: 'missing-scenario',
          message: `Setting "${mod.id}" does not register a startable scenario.`,
        });
      } else {
        const game = Game.create(content, scenario.id, {
          seed: 42,
          player: { name: 'Auditor', pronouns: 'they', age: ADULT_AGE, bio: '', appearance: {} as never },
        });
        const world: World = game.world;
        worldKit = (world.flags.worldKit as WorldKitId | undefined) ?? null;
        trafficMode = trafficModeOf(world);
        eraFamily = resolveWorldProfile(game).eraFamily;
        techAge = String(world.flags.techAge ?? '');
        const chars = Object.values(world.characters);
        residents = chars.length;

        // 18+ Adult-only invariant
        for (const ch of chars) {
          if (typeof ch.age === 'number' && ch.age < ADULT_AGE) {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'minor-character',
              message: `Character "${ch.id}" in "${mod.id}" has age ${ch.age} (< ${ADULT_AGE}).`,
            });
          }
        }

        // Era starter wardrobe check (non-modern kits must resolve a WardrobeDef and forbid modern sneakers/jeans)
        const nonModernKit = !!worldKit && worldKit !== 'ruined';
        if (nonModernKit || worldKit === 'ruined') {
          const wDef = wardrobeOf(game);
          if (!wDef) {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'missing-era-wardrobe',
              message: `Non-modern pack "${mod.id}" (kit="${worldKit}") has no registered era WardrobeDef.`,
            });
          } else {
            const strictHistoric =
              worldKit === 'primitive' || worldKit === 'medieval' || worldKit === 'industrial' || worldKit === 'steampunk' || worldKit === 'arcane';
            for (const ch of chars) {
              const pal = characterRigPaletteOf(game, ch.id);
              if (!pal.garb) {
                issues.push({
                  packId: mod.id,
                  severity: 'error',
                  code: 'missing-character-garb',
                  message: `Character "${ch.id}" in "${mod.id}" is missing era garb.`,
                });
              }
              if (strictHistoric && pal.shoeStyle === 'sneakers') {
                issues.push({
                  packId: mod.id,
                  severity: 'error',
                  code: 'modern-shoes-leak',
                  message: `Character "${ch.id}" in "${mod.id}" wears modern sneakers.`,
                });
              }
            }
          }
        }

        // Starting chunk plot-vs-carriageway overlap check
        const startPlace = world.places[game.player.location];
        if (startPlace?.district) {
          const dCoords = worldMapChunkDb.districtWorldCoords(world, startPlace.district);
          if (dCoords) {
            const chunk = worldMapChunkDb.getChunk(world, Math.floor(dCoords.x / 192), Math.floor(dCoords.y / 192));
            const { runs } = roadsOf(chunk);
            for (const p of chunk.plots) {
              const px = (chunk.cx * 512 + p.x) * (192 / 512);
              const pz = (chunk.cy * 512 + p.y) * (192 / 512);
              for (const r of runs) {
                const [along, across] = r.axis === 'x' ? [px, pz] : [pz, px];
                if (along > r.from && along < r.to && Math.abs(across - r.line) < Math.min(carriageWidth(r.kind), roadWidth(r.kind)) / 2) {
                  issues.push({
                    packId: mod.id,
                    severity: 'error',
                    code: 'plot-on-road',
                    message: `Plot "${p.name}" in "${mod.id}" overlaps carriageway "${r.kind.id}".`,
                  });
                }
              }
            }
          }
        }

        // Deterministic 1-day sim + replay parity check
        game.advance(1440);
        const replayed = Game.replay(content, game.log);
        if (JSON.stringify(replayed.world) !== JSON.stringify(world)) {
          issues.push({
            packId: mod.id,
            severity: 'error',
            code: 'replay-mismatch',
            message: `1-day replay parity failed for "${mod.id}".`,
          });
        }

        // World Atlas hierarchy & WorldVerb contract checks
        const atlas = resolveAtlas(game);
        for (const dId of Object.keys(world.districts)) {
          const chain = regionChainForDistrict(game, dId);
          const leaf = chain.at(-1);
          if (!leaf || leaf.kind !== 'settlement' || !leaf.districtIds?.includes(dId)) {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'atlas-district-unmapped',
              message: `District "${dId}" in "${mod.id}" is missing a valid World Atlas settlement chain.`,
            });
          }
        }
        if (atlas.routes.length === 0) {
          issues.push({
            packId: mod.id,
            severity: 'error',
            code: 'atlas-no-routes',
            message: `World Atlas for "${mod.id}" produced zero inter-settlement routes.`,
          });
        }
        for (const mode of ['hands-on', 'queued', 'managed'] as const) {
          if (worldVerbsFor(game, null, mode).length === 0) {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'world-verbs-empty',
              message: `No WorldVerb entries resolved for mode "${mode}" in "${mod.id}".`,
            });
          }
        }

        // Composable modular jobRoles & inter-city travel route estimation checks
        if (jobRolesOf(game).length === 0) {
          issues.push({
            packId: mod.id,
            severity: 'error',
            code: 'job-roles-empty',
            message: `No modular job roles resolved in "${mod.id}".`,
          });
        }
        const curDistrict = startPlace?.district;
        const curSettlement = curDistrict ? regionChainForDistrict(game, curDistrict).at(-1) : undefined;
        if (curSettlement) {
          const trip = atlas.routes
            .filter((r) => r.active !== false && (r.from === curSettlement.id || r.to === curSettlement.id))
            .map((r) => estimateRouteTrip(game, curSettlement.id, r.from === curSettlement.id ? r.to : r.from))
            .find((est) => est.ok);
          if (!trip) {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'atlas-route-travel-unavailable',
              message: `No active travelable route from "${curSettlement.id}" in "${mod.id}".`,
            });
          }
        }

        // Era-to-kit & traffic checks
        if (isPrimitive) {
          if (worldKit !== 'primitive') {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'primitive-wrong-kit',
              message: `Primitive pack "${mod.id}" uses worldKit="${worldKit ?? 'null'}" instead of "primitive".`,
            });
          }
          if (trafficMode !== 'none') {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'primitive-has-traffic',
              message: `Primitive pack "${mod.id}" has trafficMode="${trafficMode}" instead of "none".`,
            });
          }
        }

        if (isSteam) {
          if (worldKit !== 'industrial' && worldKit !== 'steampunk') {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'steam-wrong-kit',
              message: `Steam pack "${mod.id}" uses worldKit="${worldKit ?? 'null'}" instead of "industrial" or "steampunk".`,
            });
          }
          if (trafficMode === 'modern') {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'steam-modern-traffic',
              message: `Steam pack "${mod.id}" resolves to modern street traffic.`,
            });
          }
        }

        if (isSolarpunk) {
          if (worldKit !== 'solarpunk') {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'solarpunk-wrong-kit',
              message: `Solarpunk pack "${mod.id}" uses worldKit="${worldKit ?? 'null'}" instead of "solarpunk".`,
            });
          }
          if (trafficMode !== 'solarpunk') {
            issues.push({
              packId: mod.id,
              severity: 'error',
              code: 'solarpunk-wrong-traffic',
              message: `Solarpunk pack "${mod.id}" resolves to trafficMode="${trafficMode}" instead of "solarpunk".`,
            });
          }
        }

        if (isArcaneIndustrial && worldKit !== 'arcane') {
          issues.push({
            packId: mod.id,
            severity: 'error',
            code: 'arcane-wrong-kit',
            message: `Arcane-industrial pack "${mod.id}" uses worldKit="${worldKit ?? 'null'}" instead of "arcane".`,
          });
        }
      }
    } catch (err) {
      issues.push({
        packId: mod.id,
        severity: 'error',
        code: 'bootstrap-failed',
        message: `Failed to bootstrap "${mod.id}": ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    for (const iss of issues) {
      if (iss.severity === 'error') allErrors.push(iss);
      else allWarnings.push(iss);
    }

    entries.push({
      packId: mod.id,
      label: mod.name,
      worldKit,
      trafficMode,
      eraFamily,
      techAge,
      residents,
      issues,
    });
  }

  return {
    ok: allErrors.length === 0,
    entries,
    errors: allErrors,
    warnings: allWarnings,
  };
}

/** Non-blocking era-coherence advisory warnings for community JSON packs (used by checkPack & Pack Studio). */
export function auditJsonPackCoherence(pack: {
  id?: string;
  tags?: readonly string[];
  worldProfile?: { eraFamily?: string; capabilities?: { transit?: boolean; gridPower?: boolean } };
  vehicles?: readonly { id?: string; name?: string; mode?: string }[];
}): string[] {
  const warnings: string[] = [];
  const tags = (pack.tags ?? []).map((t) => t.toLowerCase());
  const isPrimitive = tags.includes('primitive') || tags.includes('age:primitive');
  const isSteam = tags.includes('age:steam') || tags.includes('steampunk') || tags.includes('industrial');
  const era = pack.worldProfile?.eraFamily?.toLowerCase();

  if (isPrimitive) {
    if (era && era !== 'medieval') {
      warnings.push(`Advisory: primitive pack declares worldProfile.eraFamily="${era}" (expected "medieval" with primitive visuals).`);
    }
    if (pack.worldProfile?.capabilities?.gridPower === true) {
      warnings.push('Advisory: primitive pack enables gridPower=true.');
    }
    if ((pack.vehicles ?? []).some((v) => /car|sedan|van|moped|scooter|ebike|hover/i.test(`${v.id ?? ''} ${v.name ?? ''} ${v.mode ?? ''}`))) {
      warnings.push('Advisory: primitive pack includes modern/motorized vehicles.');
    }
  }
  if (isSteam && era === 'modern') {
    warnings.push('Advisory: steam/industrial pack declares worldProfile.eraFamily="modern" (consider "industrial").');
  }
  if (tags.includes('solarpunk') && (pack.vehicles ?? []).some((v) => /diesel|coal|gasoline/i.test(`${v.id ?? ''} ${v.name ?? ''}`))) {
    warnings.push('Advisory: solarpunk pack includes fossil-fuel vehicles.');
  }
  return warnings;
}
