<script lang="ts">
  import { previewAvatar } from '../lib/hosted-art';
  import { SLOTS } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { initials } from '../lib/view';
  import SlotPanel from './SlotPanel.svelte';

  // Their side of the relationship: every visible relation axis a mod defines, read as how they see you.
  let query = $state('');
  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player.id;
    const axes = g.content.stats.all().filter((s) => s.kind === 'relation' && !s.hidden);
    return Object.entries(g.world.relations[me] ?? {})
      .filter(([id, rel]) => rel.flags.knowsName && g.world.characters[id])
      .map(([id, rel]) => {
        const c = g.char(id);
        const last = rel.flags.lastTalk as number | undefined;
        return {
          id,
          name: c.name,
          pic: previewAvatar(g, id),
          bio: c.bio,
          age: c.age,
          lastTalk: last === undefined ? null : g.world.time - last,
          here: c.location === g.player.location,
          axes: axes.map((a) => ({
            id: a.id,
            label: a.label,
            min: a.min ?? 0,
            bad: !!a.negative,
            value: Math.round(g.axis(id, me, a.id)),
            word: a.describe?.(g.axis(id, me, a.id)) ?? '',
          })),
          panels: g.panels(SLOTS.person, { viewer: me, subject: id }),
        };
      })
      .sort((a, b) => (a.lastTalk ?? 1e9) - (b.lastTalk ?? 1e9));
  });
  const rumors = $derived.by(() => {
    session.version;
    const g = session.game!;
    const facts = (g.world.flags.facts as { text?: string; juicy?: number }[] | undefined) ?? [];
    return facts
      .filter((f) => (f?.juicy ?? 0) >= 3 && typeof f.text === 'string')
      .slice(-3)
      .reverse();
  });
</script>

<div class="people scroll">
  <h3 id="phone-people" tabindex="-1">People you know</h3>
  {#if rumors.length}
    <div class="rumor-digest" aria-label="Town rumor digest">
      <strong>Around town</strong>
      {#each rumors as r, idx (idx)}<p class="bio">• {r.text}</p>{/each}
    </div>
  {/if}
  {#if v.length}<label>Find a resident <input type="search" bind:value={query} /></label>{/if}
  {#if v.length === 0}
    <p class="empty">You don't know anyone yet. Introduce yourself to someone; people turn up in different places at different hours.</p>
  {:else}
    <ul>
      {#each v.filter((p) => p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) as p (p.id)}
        <li class="card">
          <div class="head">
            {#if p.pic}<img class="avatar pic" src={p.pic} alt="" />{:else}<span class="avatar" aria-hidden="true">{initials(p.name)}</span>{/if}
            <div>
              <h2>{p.name} <span class="age">{p.age}</span></h2>
              {#if p.bio}<p class="bio">{p.bio}</p>{/if}
            </div>
            {#if p.here}<span class="here">Here now</span>{/if}
          </div>
          {#each p.panels as panel (panel.id)}<SlotPanel {panel} />{/each}
          <dl class="axes">
            {#each p.axes as a (a.id)}
              <div class:tension={a.bad}>
                <dt>{a.label}</dt>
                <dd>
                  <span class="track" class:signed={a.min < 0}>
                    {#if a.min < 0}
                      <span
                        class="fill"
                        style:left={a.value >= 0 ? '50%' : `${50 + a.value / 2}%`}
                        style:width="{Math.abs(a.value) / 2}%"
                        class:neg={a.value < 0}
                      ></span>
                    {:else}
                      <span class="fill" style:left="0" style:width="{a.value}%"></span>
                    {/if}
                  </span>
                  {#if session.showNumbers}<span class="n">{a.value}</span>{:else if a.word}<span class="w">{a.word}</span>{:else}<span class="n">
                      {a.value}
                    </span>{/if}
                </dd>
              </div>
            {/each}
          </dl>
        </li>
      {:else}<li>No resident matches “{query}”.</li>{/each}
    </ul>
  {/if}
</div>

<style>
  .w {
    font-size: var(--t-xs);
    color: var(--muted);
    white-space: nowrap;
  }
  .people {
    flex: 1;
    min-height: 0;
    padding: 1.25rem 1.5rem 2rem;
  }
  .empty {
    color: var(--muted);
    max-width: 34rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .card {
    padding: 1rem 0 1.25rem;
    border-bottom: 1px solid var(--line);
    max-width: 44rem;
  }
  .head {
    display: flex;
    gap: 0.75rem;
    align-items: center;
  }
  img.avatar {
    object-fit: cover;
    background: var(--line);
  }
  .avatar {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--paper);
    color: var(--asphalt);
    font-weight: 700;
    font-size: var(--t-sm);
    flex: none;
  }
  h2 {
    font-size: var(--t-md);
  }
  .age {
    color: var(--faint);
    font-weight: 400;
    font-size: var(--t-sm);
  }
  .bio {
    margin: 0;
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .here {
    margin-left: auto;
    font-size: var(--t-xs);
    color: var(--sodium);
  }
  .axes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.35rem 1.5rem;
    margin: 0;
  }
  .axes div {
    display: grid;
    grid-template-columns: 5.5rem 1fr;
    align-items: center;
    font-size: var(--t-xs);
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .track {
    position: relative;
    flex: 1;
    height: 0.4rem;
    border-radius: 99px;
    background: var(--line);
    overflow: hidden;
  }
  .track.signed::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--faint);
  }
  .fill {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--good);
  }
  .fill.neg,
  .tension .fill {
    background: var(--bad);
  }
  .n {
    width: 2rem;
    text-align: right;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 600px) {
    .axes {
      grid-template-columns: 1fr;
    }
    .axes div {
      grid-template-columns: 4.5rem 1fr;
    }
  }
  @media (max-height: 460px) {
    .axes {
      gap: 0.35rem;
    }
  }
  @media (pointer: coarse) {
    .axes div {
      min-height: var(--touch-min, 32px);
    }
  }
</style>
