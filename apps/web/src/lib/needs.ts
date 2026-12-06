import { trendOf, type Game, type Sample } from '@lifesim/engine';

export function visibleNeeds(game: Game, samples: Record<string, Sample[]>) {
  return game.content.stats
    .all()
    .filter((s) => s.kind === 'need' && !s.hidden)
    .map((s) => {
      const value = game.stat(game.player.id, s.id),
        min = s.min ?? 0,
        max = s.max ?? 100;
      const fraction = Math.min(1, Math.max(0, (value - min) / (max - min || 1)));
      const trend = trendOf(samples[s.id] ?? [], { t: game.world.time, v: value });
      return {
        id: s.id,
        label: s.label,
        description: s.description ?? '',
        min,
        max,
        value: Math.round(value),
        fraction,
        priority: s.negative ? 1 - fraction : fraction,
        word: s.describe?.(value) ?? '',
        trend: trend ? ((trend === 'down') !== !!s.negative ? 'getting worse' : 'getting better') : '',
      };
    });
}
