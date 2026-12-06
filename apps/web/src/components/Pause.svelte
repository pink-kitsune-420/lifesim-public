<script lang="ts">
  import { fmtClock, money, SLOTS, WEEKDAYS, weekdayOf } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { ICONS, pauseNotes } from '../lib/pause';
  import GameMenu from './GameMenu.svelte';
  import Pictures from './Pictures.svelte';
  import Journal from './Journal.svelte';
  import People from './People.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import You from './You.svelte';

  // The pause screen (T-1406): everything that isn't the scene, in seven sections filled by mods through slots. Its
  // look and the sections' names come from the setting (a phone in Linden City, a satchel in a period setting).
  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player.id;
    const { look, sections } = g.look();
    const slot = (s: string) => g.panels(s, { viewer: me });
    return {
      look,
      sections,
      notes: pauseNotes(g),
      clock: `${fmtClock(g.world.time)} · ${WEEKDAYS[weekdayOf(g.world.time)]}`,
      money: money(g.stat(me, 'money')),
      goals: slot(SLOTS.goals),
      moneyPanels: slot(SLOTS.money),
      jobs: slot(SLOTS.jobs),
      messages: slot(SLOTS.phone),
    };
  });

  const at = $derived(ui.pause ?? 'home');
  /** Pictures is a page of Settings (T-1504): back goes to Settings. */
  const here = $derived(at === 'pictures' ? { id: 'pictures', label: 'Pictures' } : v.sections.find((s) => s.id === at));
  const up = $derived(at === 'pictures' ? 'settings' : 'home');
  const style = $derived(
    v.look.colors
      ? `--k-bg:${v.look.colors.bg};--k-ink:${v.look.colors.ink};--k-muted:${v.look.colors.muted};--k-tile:${v.look.colors.tile};--k-line:${v.look.colors.line};--k-accent:${v.look.colors.accent}`
      : '',
  );

  let screen: HTMLElement;
  $effect(() => {
    at;
    screen?.scrollTo(0, 0);
  });

  // Opening the first page counts its notes as seen (the badge on the button).
  $effect(() => {
    if (at === 'home') session.seeNotes(v.notes.map((n) => n.key));
  });
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !ui.pause || ui.pop) return;
    e.preventDefault();
    ui.back();
  }}
/>

<div
  class="pause {v.look.frame ?? 'plain'}"
  class:serif={v.look.font === 'serif'}
  class:settings={at === 'settings' || at === 'pictures'}
  {style}
  role="dialog"
  aria-modal="true"
  aria-label="{v.look.title}, paused"
>
  <div class="device">
    <div class="screen" bind:this={screen}>
      <div class="head">
        {#if at !== 'home'}
          <button
            class="back"
            aria-label="Back to {up === 'home' ? v.look.title : (v.sections.find((s) => s.id === up)?.label ?? up)}"
            onclick={() => ui.back()}
          >
            ‹
          </button>
        {/if}
        <h2>{at === 'home' ? (v.look.frame === 'phone' ? v.clock : v.look.title) : (here?.label ?? '')}</h2>
        <button class="world" onclick={() => ui.closePause()}>Back to the world</button>
      </div>

      {#if at === 'home'}
        {#if v.notes.length}
          <ul class="notes" aria-label="What's new">
            {#each v.notes as n (n.key)}
              <li>
                {#if n.opens}
                  <button class="note" onclick={() => ui.openPause(n.opens!)}>
                    <strong>{n.title}</strong>{#if n.text}<span>{n.text}</span>{/if}
                  </button>
                {:else}
                  <div class="note">
                    <strong>{n.title}</strong>{#if n.text}<span>{n.text}</span>{/if}
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        <nav class="apps" aria-label="{v.look.title} sections">
          {#each v.sections as s (s.id)}
            <button class="app" data-section={s.id} onclick={() => ui.openPause(s.id)}>
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d={ICONS[s.id]} />
              </svg>
              <span>{s.label}</span>
            </button>
          {/each}
        </nav>
      {:else if at === 'me'}
        <section class="you" aria-label="You"><You /></section>
      {:else if at === 'goals'}
        {#each v.goals as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {#if !v.goals.length}<p class="empty">No goals to set in this world.</p>{/if}
      {:else if at === 'people'}
        {#each v.messages as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        <People />
      {:else if at === 'journal'}
        <Journal />
      {:else if at === 'money'}
        <div class="block total"><span>Money</span><strong>{v.money}</strong></div>
        {#each v.moneyPanels as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
      {:else if at === 'jobs'}
        {#each v.jobs as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {#if !v.jobs.length}<p class="empty">No work in this world.</p>{/if}
      {:else if at === 'pictures'}
        <Pictures />
      {:else}
        <GameMenu />
      {/if}
    </div>
  </div>
</div>

<style>
  .pause {
    --k-bg: var(--asphalt);
    --k-ink: var(--paper);
    --k-muted: var(--muted);
    --k-tile: var(--raised);
    --k-line: var(--line);
    --k-accent: var(--sodium);
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(12 14 18 / 0.72);
  }
  .device {
    width: 26rem;
    height: min(46rem, calc(100vh - 2rem));
  }
  @media (min-width: 861px) {
    .settings .device {
      width: min(66rem, 92vw);
    }
  }
  .plain .device {
    width: min(44rem, calc(100vw - 2rem));
  }
  .phone .device {
    background: #0d0f13;
    border-radius: 40px;
    padding: 14px;
    box-shadow:
      0 20px 60px rgb(0 0 0 / 0.55),
      inset 0 0 0 2px #2a2e37;
  }
  .satchel .device {
    background: #5a3b26;
    border-radius: 18px;
    padding: 14px;
    box-shadow:
      0 20px 60px rgb(0 0 0 / 0.5),
      inset 0 0 0 3px #7a5236;
  }
  .screen {
    height: 100%;
    overflow-y: auto;
    padding: 1.1rem 1rem 1.5rem;
    background: var(--k-bg);
    color: var(--k-ink);
    border-radius: 14px;
  }
  .phone .screen {
    border-radius: 28px;
  }
  .serif .head h2,
  .serif .app span {
    font-family: var(--story);
  }
  .head {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--k-bg);
    padding-block: 0.4rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  h2 {
    flex: 1;
    min-width: 0;
    font-size: 1.2rem;
  }
  .back,
  .world {
    flex: none;
    font-weight: 700;
    color: var(--k-ink);
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-radius: 10px;
    min-height: 2.5rem;
    min-width: 2.5rem;
    padding: 0 0.75rem;
  }
  .back {
    font-size: 1.4rem;
    padding: 0;
  }
  .notes {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  .note {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    text-align: left;
    padding: 0.6rem 0.75rem;
    border-radius: 12px;
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    color: var(--k-ink);
  }
  button.note:hover {
    border-color: var(--k-accent);
  }
  .note span {
    font-size: var(--t-sm);
    color: var(--k-muted);
  }
  .apps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.75rem;
  }
  .app {
    aspect-ratio: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    color: var(--k-ink);
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-radius: 18px;
    font-size: var(--t-sm);
  }
  .satchel .app {
    border-radius: 6px;
  }
  .app:hover {
    border-color: var(--k-accent);
  }
  .block {
    margin-bottom: 1rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--k-line);
  }
  .total {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: var(--t-lg);
  }
  .empty {
    color: var(--k-muted);
  }
  /* The old views keep their own padding; inside the device they sit flush. */
  .screen :global(.people),
  .screen :global(.journal),
  .screen :global(.menu) {
    padding: 0;
    overflow: visible;
  }
  @media (max-width: 860px) {
    .pause {
      background: var(--k-bg);
    }
    .device,
    .plain .device,
    .phone .device,
    .satchel .device {
      width: 100%;
      height: 100%;
      padding: 0;
      border-radius: 0;
      box-shadow: none;
      background: none;
    }
    .screen,
    .phone .screen {
      border-radius: 0;
      padding-top: calc(1rem + env(safe-area-inset-top));
      padding-bottom: calc(1.5rem + env(safe-area-inset-bottom));
    }
  }
</style>
