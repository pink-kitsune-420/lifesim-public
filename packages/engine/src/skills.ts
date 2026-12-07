import type { StatDef } from './defs';

// The standard scale preserves existing career, licence and aspiration requirements.
const thresholds = {
  standard: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
  foundation: [0, 1, 5, 15, 35, 65, 100],
  specialist: [0, 1, 4, 10, 20, 35, 55, 75, 100],
  advanced: [0, 2, 5, 10, 17, 26, 38, 52, 68, 84, 100],
};
export type SkillProfile = { category: string; scale?: keyof typeof thresholds; parent?: string; shared?: boolean };

export function skillLevel(def: StatDef | undefined, points: number) {
  const steps = thresholds[def?.skill?.scale ?? 'standard'];
  const max = steps.length - 1;
  const level = Math.max(0, steps.filter((step) => points >= step).length - 1);
  const next = steps[level + 1];
  const fraction = next === undefined ? 1 : Math.max(0, (points - steps[level]!) / (next - steps[level]!));
  const ranks = ['Novice', 'Apprentice', 'Practiced', 'Skilled', 'Expert', 'Master'];
  const rank = ranks[Math.floor((level / max) * (ranks.length - 1))]!;
  return { level, max, next, fraction, rank };
}
