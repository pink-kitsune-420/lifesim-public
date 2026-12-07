<script lang="ts">
  import { visibleNeeds } from '../lib/needs';
  import { fmtDuration, skillLevel, SLOTS } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import PageJumps from './PageJumps.svelte';
  import SlotPanel from './SlotPanel.svelte';

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const stats = g.content.stats.all();
    const needs = visibleNeeds(g, session.needSamples);
    const skills = stats
      .filter((s) => s.kind === 'skill' && !s.hidden)
      .map((s) => {
        const value = g.stat(me.id, s.id);
        const parent = s.skill?.parent && g.content.stats.get(s.skill.parent)?.label;
        return {
          id: s.id,
          label: s.label,
          value,
          category: s.skill?.category?.trim() || 'General',
          shared: s.skill?.shared,
          parent,
          ...skillLevel(s, value),
        };
      })
      .filter((s) => s.value > 0)
      .sort((a, b) => b.level - a.level || b.fraction - a.fraction || a.label.localeCompare(b.label));
    const categories = new Map<string, { main: typeof skills; shared: typeof skills }>();
    for (const skill of skills) {
      let group = categories.get(skill.category);
      if (!group) {
        group = { main: [], shared: [] };
        categories.set(skill.category, group);
      }
      (skill.shared ? group.shared : group.main).push(skill);
    }
    const skillGroups = [...categories].sort(([a], [b]) => a.localeCompare(b));
    const conditions = Object.entries(me.conditions)
      .filter(([, until]) => until > g.world.time)
      .map(([id, until]) => ({ def: g.content.conditions.get(id), left: until - g.world.time, id }));
    const items = Object.entries(me.inventory).map(([id, n]) => ({ label: g.content.items.get(id)?.label ?? id, n }));
    // Derived stats with a word for their value (mood: "good").
    const moods = g.content.derived
      .all()
      .filter((d) => d.describe)
      .map((d) => {
        const value = g.derived(me.id, d.id);
        return { id: d.id, label: d.label, value, word: d.describe!(value) };
      });
    const panels = g.panels(SLOTS.you, { viewer: me.id });
    return { name: me.name, needs, skillGroups, conditions, items, moods, panels };
  });

  const level = (n: number) => (n < 15 ? 'crit' : n < 35 ? 'low' : 'ok');
</script>

<h2 class="name">{v.name}</h2>
{#each v.moods as m (m.id)}
  <p class="mood">
    {m.label === 'Mood' ? 'Feeling' : m.label}
    <strong>{m.word}</strong>
    {#if session.showNumbers}<span class="num">({Math.round(m.value)})</span>{/if}
  </p>
{/each}

<PageJumps
  label="Me sections"
  items={[{ id: 'me-inventory', label: 'Inventory' }, ...(v.skillGroups.length ? [{ id: 'me-skills', label: 'Skills' }] : [])]}
/>
<section aria-label="Needs">
  <ul class="needs">
    {#each v.needs as n (n.id)}
      <li class={level(n.value)}>
        <span class="label">{n.label}</span>
        <span class="bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={n.value} aria-label={n.label}>
          <span style:width="{n.value}%"></span>
        </span>
        {#if session.showNumbers}<span class="num">{n.value}</span>{/if}
        {#if n.word}<span class="word">
            {n.word}{#if n.trend}<span class="trend {n.trend === 'getting worse' ? 'worse' : 'better'}">, {n.trend}</span>{/if}
          </span>{/if}
      </li>
    {/each}
  </ul>
</section>

{#if v.conditions.length}
  <section>
    <h3 class="col-heading">Right now</h3>
    <ul class="tags">
      {#each v.conditions as c (c.id)}
        <li class={c.def?.tone ?? 'neutral'} title={c.def?.description}>{c.def?.label ?? c.id} <span>{fmtDuration(c.left)}</span></li>
      {/each}
    </ul>
  </section>
{/if}

{#each v.panels as p (p.id)}
  <SlotPanel panel={p} />
{/each}

<section>
  <h3 class="col-heading" id="me-inventory" tabindex="-1">You have</h3>
  <ul class="plain">
    {#each v.items as it (it.label)}<li>{it.label} <span class="muted">×{it.n}</span></li>{:else}<li>Your inventory is empty.</li>{/each}
  </ul>
</section>

{#if v.skillGroups.length}
  <section class="skills" aria-label="Skills">
    <h3 class="col-heading" id="me-skills" tabindex="-1">Skills</h3>
    {#each v.skillGroups as [category, group] (category)}
      <div class="skill-group">
        <h4>{category}</h4>
        {#snippet skillList(rows: typeof group.main, label: string)}
          <ul class="plain" aria-label={label}>
            {#each rows as s (s.id)}
              <li>
                <details>
                  <summary>{s.label} <span class="lvl" title={s.value + ' / 100'}>Level {s.level} · {s.rank}</span></summary>
                  <p>
                    {s.parent ? 'Builds ' + s.parent + '. ' : ''}{s.next === undefined
                      ? 'Highest level reached.'
                      : s.value + ' / ' + s.next + ' practice points toward level ' + (s.level + 1) + '.'}
                  </p>
                </details>
              </li>
            {/each}
          </ul>
        {/snippet}
        {#if group.main.length}{@render skillList(group.main, category)}{/if}
        {#if group.shared.length}
          <details class="shared-skills">
            <summary aria-label={'Shared skills in ' + category}>Shared skills</summary>
            {@render skillList(group.shared, 'Shared skills in ' + category)}
          </details>
        {/if}
      </div>
    {/each}
  </section>
{/if}

<style>
  .skill-group + .skill-group {
    margin-top: 0.85rem;
  }
  .skill-group h4 {
    margin: 0 0 0.25rem;
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .shared-skills > summary {
    color: var(--muted);
  }
  .shared-skills > ul {
    margin-inline-start: 0.4rem;
    border-inline-start: 1px solid var(--line);
    padding-inline-start: 0.8rem;
  }
  .skills summary {
    cursor: pointer;
    padding-block: 0.25rem;
  }
  @media (pointer: coarse) {
    .skills summary {
      min-height: 2.75rem;
      padding-block: 0.65rem;
    }
  }
  .skills details p {
    font-size: var(--t-sm);
    margin: 0.25rem 0 0.5rem;
  }
  .word {
    grid-column: 2 / -1;
    font-size: var(--t-xs);
    color: var(--muted);
    margin-top: -0.15rem;
  }
  .trend.worse {
    color: var(--warn);
  }
  .name {
    font-size: var(--t-xl);
  }
  .mood {
    margin: 0.1rem 0 1.1rem;
    color: var(--muted);
  }
  .mood strong {
    color: var(--paper);
  }
  section {
    margin-bottom: 1.4rem;
  }
  .needs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
  }
  .needs li {
    display: grid;
    grid-template-columns: 4.6rem 1fr 2rem;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-sm);
  }
  .bar {
    height: 0.5rem;
    background: var(--line);
    border-radius: 99px;
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--good);
    border-radius: 99px;
    transition: width 0.4s ease;
  }
  .low .bar span {
    background: var(--warn);
  }
  .crit .bar span {
    background: var(--bad);
  }
  .crit .label {
    color: var(--bad);
  }
  .num {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .tags {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .tags li {
    font-size: var(--t-xs);
    padding: 0.2rem 0.55rem;
    border-radius: 99px;
    border: 1px solid var(--line);
  }
  .tags li span {
    color: var(--muted);
  }
  .tags .good {
    border-color: color-mix(in srgb, var(--good) 50%, transparent);
  }
  .tags .bad {
    border-color: color-mix(in srgb, var(--bad) 50%, transparent);
  }
  .muted {
    color: var(--muted);
  }
  .plain {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .lvl {
    color: var(--muted);
  }
</style>
