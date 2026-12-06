<script lang="ts">
  import { previewAvatar } from '../lib/hosted-art';
  import { branchAt, buildTree, SLOTS, TREE } from '@lifesim/engine';
  import { MENU_ORDER } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { doing, initials, personLines } from '../lib/view';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';
  import SlotPanel from './SlotPanel.svelte';

  // A face clicked (M14): who they are (a stranger is a description until introduced) and what you can do with them.
  let { id }: { id: string } = $props();

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player.id;
    const c = g.world.characters[id];
    if (!c || c.location !== g.player.location) return null;
    const known = !!g.rel(me, id).flags.knowsName;
    const name = g.displayName(me, id);
    // Their branch of the Act tree: exactly what you can do with them, enabled first, Not yet with its reason.
    const people = branchAt(buildTree(g, g.options(), MENU_ORDER), [TREE.people]).node.children;
    const branch = people.find((b) => b.kind === 'branch' && b.who === id);
    const options = branch?.kind === 'branch' ? branch.children.flatMap((c) => (c.kind === 'leaf' ? [c] : [])) : [];
    return {
      known,
      title: known ? name : name.charAt(0).toUpperCase() + name.slice(1),
      pic: previewAvatar(g, id),
      initials: known ? initials(name) : '',
      sub: [doing(g, id), ...personLines(g, id), known ? '' : "You haven't met."].filter(Boolean).join(' · '),
      options,
      panels: known ? g.panels(SLOTS.person, { viewer: me, subject: id }) : [],
    };
  });

  // They left: nothing to show.
  $effect(() => {
    if (!v) ui.close();
  });
</script>

{#if v}
  <Pop title={v.title} sub={v.sub}>
    {#snippet head()}
      {#if v.pic}<img class="face" src={v.pic} alt="" />{:else}<span class="face" class:known={v.known} aria-hidden="true">{v.initials}</span>{/if}
    {/snippet}
    <ul class="rows">
      {#each v.options as o (o.option.key)}
        <li><OptionRow option={o.option} label={o.label} note={o.note ?? ''} /></li>
      {/each}
    </ul>
    {#if v.panels.length}
      <details class="more">
        <summary>More about {v.title.split(' ')[0]}</summary>
        {#each v.panels as p (p.id)}<SlotPanel panel={p} />{/each}
      </details>
    {/if}
  </Pop>
{/if}

<style>
  .face {
    flex: none;
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    object-fit: cover;
    display: grid;
    place-items: center;
    font-weight: 700;
    color: var(--asphalt);
    background-color: #4a5263;
    background-image:
      radial-gradient(circle at 50% 38%, #9aa3b2 0 22%, transparent 23%), radial-gradient(ellipse at 50% 100%, #9aa3b2 0 42%, transparent 43%);
  }
  .face.known {
    background: var(--paper);
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .more {
    margin-top: 0.9rem;
    font-size: var(--t-sm);
  }
  .more summary {
    cursor: pointer;
    color: var(--muted);
    margin-bottom: 0.5rem;
  }
</style>
