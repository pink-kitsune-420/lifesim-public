// Setting-free, mod-agnostic effect formatter for Attributes, Traits, Lifestyle Habits, and Character States.

import type { ConditionDef, Content, StatDef, TraitDef } from '@lifesim/engine';

export interface EffectChip {
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

function statLabel(content: Content, id: string): string {
  return content.stats.get(id)?.label ?? id.replace(/^(need|skill|attribute)\./, '');
}

function pct(mult: number): string {
  const diff = Math.round((mult - 1) * 100);
  return `${diff > 0 ? '+' : ''}${diff}%`;
}

function impPct(delta: number): string {
  const pts = Math.round(delta * 100);
  return `${pts > 0 ? '+' : ''}${pts}%`;
}

function formatGainsDrains(
  content: Content,
  gains?: Record<string, number>,
  drains?: Record<string, number>,
  impressions?: Record<string, number>,
): EffectChip[] {
  const out: EffectChip[] = [];
  for (const [id, m] of Object.entries(gains ?? {})) {
    if (m === 1) continue;
    out.push({ text: `${pct(m)} ${statLabel(content, id)} gain`, tone: m > 1 ? 'good' : 'bad' });
  }
  for (const [id, m] of Object.entries(drains ?? {})) {
    if (m === 1) continue;
    out.push({ text: `${pct(m)} ${statLabel(content, id)} drain`, tone: m < 1 ? 'good' : 'bad' });
  }
  for (const [ctx, delta] of Object.entries(impressions ?? {})) {
    if (!delta) continue;
    const label = ctx === 'general' ? 'first impressions' : `${ctx} impressions`;
    out.push({ text: `${impPct(delta)} ${label}`, tone: delta > 0 ? 'good' : 'bad' });
  }
  return out;
}

export function traitEffects(content: Content, def: TraitDef): EffectChip[] {
  const out = formatGainsDrains(content, def.gains, def.drains, def.impressions);
  for (const action of def.unlocks ?? []) out.push({ text: `Unlocks: ${action}`, tone: 'neutral' });
  return out;
}

export function conditionEffects(content: Content, def: ConditionDef): EffectChip[] {
  const out: EffectChip[] = [];
  if (def.mood) out.push({ text: `${def.mood > 0 ? '+' : ''}${def.mood} Mood`, tone: def.mood > 0 ? 'good' : 'bad' });
  out.push(...formatGainsDrains(content, def.gains, def.drains, def.impressions));
  return out;
}

export function attributeEffects(content: Content, def: StatDef): EffectChip[] {
  const out: EffectChip[] = [];
  const skills = def.attribute?.boostsSkills ?? [];
  if (skills.length) {
    const names = skills.includes('*') ? ['all skills'] : skills.map((id) => statLabel(content, id));
    out.push({ text: `Boosts ${names.join(', ')}`, tone: 'neutral' });
  }
  for (const [ctx, delta] of Object.entries(def.attribute?.impressions ?? {})) {
    if (!delta) continue;
    const label = ctx === 'general' ? 'impressions' : `${ctx}`;
    out.push({ text: `Scales ${label} (${delta > 0 ? '±' : ''}${Math.round(Math.abs(delta) * 100)}%)`, tone: 'neutral' });
  }
  return out;
}
