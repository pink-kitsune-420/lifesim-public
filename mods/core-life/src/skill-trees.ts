// Universal Modular Skill-Tree & Practice-Node Registry (Culinary, Computing, Charisma, Creative, & Modded Domains).
// 100% deterministic, event-sourced, replay-safe, and setting-free.
// Any mod can register new skill domains and progression trees via `registerSkillTree(api, def)`.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { ATTRIBUTES } from './character-state';
import { containerItemCount, homeContainerId } from './carry';

export type SkillTreeTierKey = 'foundation' | 'intermediate' | 'advanced';
export type SkillNodeStatus = 'mastered' | 'practiced' | 'ready' | 'locked';

export interface SkillNodeDef {
  id: Id;
  label: string;
  summary: string;
  minutes: number;
  energyCost: number;
  xpGain: number;
  /** Optional attribute stat boosted alongside the main skill (e.g. attr.mind, attr.creativity). */
  bonusStatId?: Id;
  bonusStatGain?: number;
  /** Node IDs that must be practiced at least once before unlocking this node. */
  prereqNodeIds?: Id[];
  /** Optional venue tags that satisfy location requirements (if omitted, practiceable anywhere). */
  requiredPlaceTagsAnyOf?: string[];
  /** Optional equipment/item IDs that unlock this practice node (owned in bag or home stash). */
  requiredGearAnyOf?: Id[];
  /** Optional minigame launcher hook (e.g. 'kitchen' | 'train'). */
  minigameHook?: 'kitchen' | 'train';
  /** Number of practice sessions to mark this node Mastered (default 3). */
  masteryTarget?: number;
  perkNote: string;
}

export interface SkillTreeTierDef {
  key: SkillTreeTierKey;
  label: string;
  tagline: string;
  nodes: SkillNodeDef[];
}

export interface SkillTreeDef {
  id: Id;
  domain: string;
  skillStatId: Id;
  label: string;
  shortLabel: string;
  subtitle: string;
  accent: string;
  tiers: SkillTreeTierDef[];
}

export interface SkillNodeReport {
  def: SkillNodeDef;
  count: number;
  masteryTarget: number;
  status: SkillNodeStatus;
  canPractice: boolean;
  reason?: string;
}

export interface SkillTreeReport {
  tree: SkillTreeDef;
  skillLevelValue: number;
  tiers: {
    key: SkillTreeTierKey;
    label: string;
    tagline: string;
    nodes: SkillNodeReport[];
  }[];
  totalNodes: number;
  practicedNodes: number;
  masteredNodes: number;
}

const REGISTRY_ID = 'skill-trees';

export const BUILTIN_SKILL_TREES: readonly SkillTreeDef[] = [
  // 1. Culinary Arts
  {
    id: 'tree.culinary',
    domain: 'culinary',
    skillStatId: 'skill.cooking',
    label: 'Culinary Arts',
    shortLabel: 'Culinary',
    subtitle: 'From crisp knife habits and pan heat control to original flavor pairing.',
    accent: '#f59e0b',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Everyday kitchen rhythm, slicing & seasoning balance',
        nodes: [
          {
            id: 'node.culinary.knife',
            label: 'Knife Skills & Mise en Place',
            summary: 'Practice clean dicing rhythm and prep organization before the burner turns on.',
            minutes: 20,
            energyCost: 4,
            xpGain: 3.2,
            bonusStatId: ATTRIBUTES.composure,
            bonusStatGain: 0.25,
            minigameHook: 'kitchen',
            perkNote: 'Sharper prep rhythm & steadier kitchen confidence.',
          },
          {
            id: 'node.culinary.heat',
            label: 'Pan Heat & Seasoning Control',
            summary: 'Learn when oil shimmers, when broth simmers, and how salt lifts every dish.',
            minutes: 20,
            energyCost: 4,
            xpGain: 3.4,
            minigameHook: 'kitchen',
            perkNote: 'Wider thermal sweet-spot feel & fewer scorched pans.',
          },
        ],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Sauces, layering & confident hands-on cooking',
        nodes: [
          {
            id: 'node.culinary.sauces',
            label: 'Pan Sauces & Aromatics',
            summary: 'Build quick garlic-butter glazes, herb reductions, and savory noodle broths.',
            minutes: 25,
            energyCost: 5,
            xpGain: 4.0,
            bonusStatId: ATTRIBUTES.creativity,
            bonusStatGain: 0.35,
            prereqNodeIds: ['node.culinary.heat'],
            minigameHook: 'kitchen',
            perkNote: 'Elevates simple pantry meals into delicious plates.',
          },
          {
            id: 'node.culinary.baking',
            label: 'Gentle Simmering & Baking Craft',
            summary: 'Master patience with golden crusts, warm oats, and delicate batters.',
            minutes: 30,
            energyCost: 5,
            xpGain: 4.2,
            bonusStatId: ATTRIBUTES.composure,
            bonusStatGain: 0.3,
            prereqNodeIds: ['node.culinary.knife'],
            minigameHook: 'kitchen',
            perkNote: 'Consistent chef-grade quality across baking & simmer dishes.',
          },
        ],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Improvised fridge cooking & signature mastery',
        nodes: [
          {
            id: 'node.culinary.improv',
            label: 'Freestyle Flavor Pairing',
            summary: 'Combine whatever is fresh in the fridge into balanced restaurant-worthy meals.',
            minutes: 30,
            energyCost: 6,
            xpGain: 5.0,
            bonusStatId: ATTRIBUTES.creativity,
            bonusStatGain: 0.5,
            prereqNodeIds: ['node.culinary.sauces'],
            minigameHook: 'kitchen',
            perkNote: 'Unlocks effortless freestyle invention & signature consistency.',
          },
        ],
      },
    ],
  },

  // 2. Computing & Tech
  {
    id: 'tree.computing',
    domain: 'computing',
    skillStatId: 'skill.computing',
    label: 'Computing & Tech',
    shortLabel: 'Computing',
    subtitle: 'Keyboard mastery, scripting, web apps, and calm systems problem-solving.',
    accent: '#38bdf8',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Clean workflows, shortcuts & first scripts',
        nodes: [
          {
            id: 'node.tech.basics',
            label: 'Shortcuts & Clean Workflows',
            summary: 'Practice fast navigation, text editing, and organized project notes.',
            minutes: 25,
            energyCost: 5,
            xpGain: 3.4,
            bonusStatId: ATTRIBUTES.mind,
            bonusStatGain: 0.3,
            perkNote: 'Faster everyday computer work and study sessions.',
          },
          {
            id: 'node.tech.scripting',
            label: 'Scripting & Problem Solving',
            summary: 'Write tiny utilities to automate repetitive tasks and test logic cleanly.',
            minutes: 30,
            energyCost: 6,
            xpGain: 3.8,
            bonusStatId: ATTRIBUTES.mind,
            bonusStatGain: 0.35,
            perkNote: 'Builds practical coding fluency for tech careers.',
          },
        ],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Interactive apps & calm debugging',
        nodes: [
          {
            id: 'node.tech.webapps',
            label: 'Web Apps & Interface Craft',
            summary: 'Design clean components, responsive layouts, and snappy client interactions.',
            minutes: 35,
            energyCost: 7,
            xpGain: 4.5,
            bonusStatId: ATTRIBUTES.creativity,
            bonusStatGain: 0.35,
            prereqNodeIds: ['node.tech.scripting'],
            perkNote: 'Boosts freelance & office tech performance.',
          },
        ],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Systems architecture & local AI tooling',
        nodes: [
          {
            id: 'node.tech.systems',
            label: 'Systems & Local AI Tooling',
            summary: 'Architect modular engines, deterministic tests, and lightweight local assistants.',
            minutes: 45,
            energyCost: 9,
            xpGain: 5.5,
            bonusStatId: ATTRIBUTES.mind,
            bonusStatGain: 0.55,
            prereqNodeIds: ['node.tech.webapps'],
            perkNote: 'Peak computing fluency and deep analytical focus.',
          },
        ],
      },
    ],
  },

  // 3. Charisma & Social Craft
  {
    id: 'tree.charisma',
    domain: 'charisma',
    skillStatId: 'skill.charisma',
    label: 'Charisma & Social Craft',
    shortLabel: 'Charisma',
    subtitle: 'Warm conversation, active listening, storytelling, and calm presence.',
    accent: '#f472b6',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Approachable warmth & attentive listening',
        nodes: [
          {
            id: 'node.social.listening',
            label: 'Active Listening & Warmth',
            summary: 'Practice remembering names, asking thoughtful follow-ups, and putting people at ease.',
            minutes: 20,
            energyCost: 4,
            xpGain: 3.2,
            bonusStatId: ATTRIBUTES.presence,
            bonusStatGain: 0.3,
            perkNote: 'Smoother first impressions around cafés and venues.',
          },
          {
            id: 'node.social.posture',
            label: 'Voice, Tone & Eye Contact',
            summary: 'Rehearse relaxed cadence and unhurried delivery in front of the mirror.',
            minutes: 15,
            energyCost: 3,
            xpGain: 2.8,
            bonusStatId: ATTRIBUTES.composure,
            bonusStatGain: 0.3,
            perkNote: 'Calmer poise under social pressure.',
          },
        ],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Memorable stories & clear boundaries',
        nodes: [
          {
            id: 'node.social.storytelling',
            label: 'Storytelling & Timing',
            summary: 'Turn ordinary days into funny, relatable stories people love hearing.',
            minutes: 25,
            energyCost: 5,
            xpGain: 4.0,
            bonusStatId: ATTRIBUTES.presence,
            bonusStatGain: 0.4,
            prereqNodeIds: ['node.social.listening'],
            perkNote: 'Deepens friendships and livens up group hangouts.',
          },
        ],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Negotiation & magnetic room presence',
        nodes: [
          {
            id: 'node.social.negotiation',
            label: 'Negotiation & Leadership',
            summary: 'Navigate tricky conversations, raises, and group plans with calm tact.',
            minutes: 30,
            energyCost: 6,
            xpGain: 5.0,
            bonusStatId: ATTRIBUTES.presence,
            bonusStatGain: 0.55,
            prereqNodeIds: ['node.social.storytelling'],
            perkNote: 'Stronger career reviews and natural leadership.',
          },
        ],
      },
    ],
  },

  // 4. Creative Arts
  {
    id: 'tree.creative',
    domain: 'creative',
    skillStatId: ATTRIBUTES.creativity,
    label: 'Creative Arts & Expression',
    shortLabel: 'Creative',
    subtitle: 'Sketching, music practice, photography framing, and original studio craft.',
    accent: '#a78bfa',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Playful daily studies & observation',
        nodes: [
          {
            id: 'node.art.studies',
            label: 'Quick Studies & Warm-Up Lines',
            summary: 'Fill a page with loose gesture sketches, chord progressions, or lyric fragments.',
            minutes: 20,
            energyCost: 3,
            xpGain: 1.6,
            bonusStatId: ATTRIBUTES.composure,
            bonusStatGain: 0.25,
            perkNote: 'Gentle stress relief while waking up creative flow.',
          },
        ],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Composition, light & original pieces',
        nodes: [
          {
            id: 'node.art.composition',
            label: 'Composition & Original Drafts',
            summary: 'Shape rough ideas into finished sketches, songs, or moody street photo sets.',
            minutes: 35,
            energyCost: 5,
            xpGain: 2.2,
            bonusStatId: ATTRIBUTES.mind,
            bonusStatGain: 0.25,
            prereqNodeIds: ['node.art.studies'],
            perkNote: 'Raises craft quality across creative hobbies.',
          },
        ],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Signature portfolio & exhibition poise',
        nodes: [
          {
            id: 'node.art.portfolio',
            label: 'Signature Portfolio Craft',
            summary: 'Refine a cohesive body of original work with unmistakable personal style.',
            minutes: 45,
            energyCost: 7,
            xpGain: 2.8,
            bonusStatId: ATTRIBUTES.presence,
            bonusStatGain: 0.35,
            prereqNodeIds: ['node.art.composition'],
            perkNote: 'Unlocks deep artistic mastery and lasting satisfaction.',
          },
        ],
      },
    ],
  },
];

export function registerSkillTree(api: ModApi, def: SkillTreeDef): void {
  api.registry<SkillTreeDef>(REGISTRY_ID).add(def);
}

export function skillTreesRegistry(game: Game): SkillTreeDef[] {
  const reg = game.content.customRegistry<SkillTreeDef>(REGISTRY_ID)?.all() ?? [];
  return reg.length ? reg : [...BUILTIN_SKILL_TREES];
}

export function skillPracticeCountsOf(game: Game, who: Id): Record<string, number> {
  const raw = game.char(who)?.flags.skillNodePractice as Record<string, number> | undefined;
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

function hasRequiredGear(game: Game, who: Id, ids?: Id[]): boolean {
  if (!ids || !ids.length) return true;
  const me = game.char(who);
  const stashId = me.homeId ? homeContainerId(me.homeId, 'general') : undefined;
  return ids.some((id) => (me.inventory[id] ?? 0) > 0 || (stashId ? containerItemCount(game, stashId, id) > 0 : false));
}

export function skillTreeReport(game: Game, who: Id, domain?: string): SkillTreeReport[] {
  const counts = skillPracticeCountsOf(game, who);
  const me = game.char(who);
  const place = game.world.places[me.location];
  const trees = skillTreesRegistry(game).filter((t) => !domain || t.domain === domain);

  return trees.map((tree) => {
    let totalNodes = 0;
    let practicedNodes = 0;
    let masteredNodes = 0;

    const tiers = tree.tiers.map((tier) => {
      const nodes: SkillNodeReport[] = tier.nodes.map((def) => {
        const count = counts[def.id] ?? 0;
        const masteryTarget = def.masteryTarget ?? 3;
        const missingPrereq = (def.prereqNodeIds ?? []).find((pid) => (counts[pid] ?? 0) <= 0);
        const missingPlace =
          def.requiredPlaceTagsAnyOf && def.requiredPlaceTagsAnyOf.length > 0
            ? !def.requiredPlaceTagsAnyOf.some((t) => place?.tags.includes(t))
            : false;
        const missingGear = !hasRequiredGear(game, who, def.requiredGearAnyOf);

        let reason: string | undefined;
        if (missingPrereq) reason = 'Practice the earlier tier node first.';
        else if (missingPlace) reason = `Requires ${def.requiredPlaceTagsAnyOf!.join(' or ')}.`;
        else if (missingGear) reason = 'Requires matching gear or tools.';

        const canPractice = !reason;
        const status: SkillNodeStatus = count >= masteryTarget ? 'mastered' : count > 0 ? 'practiced' : canPractice ? 'ready' : 'locked';

        totalNodes += 1;
        if (status === 'mastered') {
          masteredNodes += 1;
          practicedNodes += 1;
        } else if (status === 'practiced') {
          practicedNodes += 1;
        }

        return { def, count, masteryTarget, status, canPractice, reason };
      });
      return { key: tier.key, label: tier.label, tagline: tier.tagline, nodes };
    });

    const skillLevelValue = game.content.stats.has(tree.skillStatId) ? Math.round(game.stat(who, tree.skillStatId)) : 0;
    return { tree, skillLevelValue, tiers, totalNodes, practicedNodes, masteredNodes };
  });
}

export function practiceSkillNode(game: Game, who: Id, treeId: Id, nodeId: Id): { ok: boolean; mastered: boolean; message: string } {
  const rep = skillTreeReport(game, who).find((r) => r.tree.id === treeId);
  if (!rep) return { ok: false, mastered: false, message: 'Skill tree not found.' };
  const node = rep.tiers.flatMap((t) => t.nodes).find((n) => n.def.id === nodeId);
  if (!node) return { ok: false, mastered: false, message: 'Skill node not found.' };
  if (!node.canPractice) return { ok: false, mastered: false, message: node.reason ?? 'Cannot practice right now.' };
  if (game.stat(who, 'need.energy') < Math.max(8, node.def.energyCost)) {
    return { ok: false, mastered: false, message: 'Too tired to focus right now — rest or grab a bite first.' };
  }

  game.advance(node.def.minutes);
  const deltas: Record<string, number> = {
    'need.energy': -node.def.energyCost,
    'need.fun': 5,
  };
  if (game.content.stats.has(rep.tree.skillStatId)) {
    deltas[rep.tree.skillStatId] = node.def.xpGain;
  }
  if (node.def.bonusStatId && node.def.bonusStatGain && game.content.stats.has(node.def.bonusStatId)) {
    deltas[node.def.bonusStatId] = (deltas[node.def.bonusStatId] ?? 0) + node.def.bonusStatGain;
  }
  game.addStats(who, deltas);
  game.emit('skill.node.practice', { who, nodeId: node.def.id });

  const nextCount = node.count + 1;
  const justMastered = node.count < node.masteryTarget && nextCount >= node.masteryTarget;
  const msg = justMastered
    ? `Mastered ${node.def.label} (${rep.tree.label})! ${node.def.perkNote}`
    : `Practiced ${node.def.label} (${node.def.minutes}m · ${nextCount}/${node.masteryTarget} to Mastery).`;
  game.narrate(msg, justMastered ? 'good' : 'info');
  return { ok: true, mastered: justMastered, message: msg };
}

export function registerSkillTreeSystem(api: ModApi): void {
  api.defineRegistry<SkillTreeDef>(REGISTRY_ID);
  for (const def of BUILTIN_SKILL_TREES) {
    registerSkillTree(api, def);
  }
  api.event<{ who: Id; nodeId: Id }>({
    id: 'skill.node.practice',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (!c) return;
      const cur = { ...((c.flags.skillNodePractice as Record<string, number> | undefined) ?? {}) };
      cur[d.nodeId] = (cur[d.nodeId] ?? 0) + 1;
      c.flags.skillNodePractice = cur;
    },
    describe: () => null,
  });
}
