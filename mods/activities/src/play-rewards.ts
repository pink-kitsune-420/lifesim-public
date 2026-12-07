import { skillLevel, type Game } from '@lifesim/engine';

export const cardSkill = 'skill.cards';

// Fun and Intelligence belong to the optional core-life mod.
export function rewardPlay(
  g: Game,
  { fun, intelligence, practice }: { fun: number; intelligence: number; practice?: { skill: 'skill.solitaire' | 'skill.poker'; points: number } },
) {
  g.addStats(g.player.id, {
    'need.fun': g.content.stats.get('need.fun') ? fun : 0,
    'attribute.intelligence': g.content.stats.get('attribute.intelligence') ? intelligence : 0,
    ...(practice ? { [practice.skill]: practice.points } : {}),
  });
}

export function cardProgress(g: Game) {
  const points = g.stat(g.player.id, cardSkill),
    rank = skillLevel(g.content.stats.get(cardSkill), points);
  return 'Cards skill · level ' + rank.level + ' · ' + points + '/100.';
}
