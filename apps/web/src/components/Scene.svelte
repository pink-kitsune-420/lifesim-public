<script lang="ts">
  import { eventPicture, previewAvatar, previewBackdrop } from '../lib/hosted-art';
  import { fmtClock, fmtHours, inWindow, minuteOfDay, WEEKDAYS } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { feed, initials } from '../lib/view';
  import { pictureFile } from '../lib/pictures';
  import { skyAt } from '../lib/sky';
  import { ui } from '../lib/ui.svelte';
  import { SLOTS, type SharedActivity, type RenderedPanel, type BackdropMenuItem } from '@lifesim/engine';
  import ResidentRow from './ResidentRow.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import Workspace from './Workspace.svelte';
  import SlotPanel from './SlotPanel.svelte';

  // The scene (M14): the place's picture with its name as a button, the faces of who is here, then the story so far.

  let { activities, categoryPanels }: { activities: SharedActivity[]; categoryPanels: RenderedPanel[] } = $props();
  let feedEl: HTMLElement | undefined = $state();

  /** A portrait from an avatar mod, if one is ready (T-703); re-read when pictures arrive. */
  const pics = $derived.by(() => {
    session.version;
    const g = session.game!;
    return new Map(g.presentAt(g.player.location, g.player.id).map((c) => [c.id, previewAvatar(g, c.id)]));
  });
  const pic = (id: string) => pics.get(id);

  /** Just loaded a save: where things stand (T-1104), until the player carries on or does anything. */
  const previously = $derived.by(() => {
    session.version;
    if (!session.welcomeBack) return [];
    const g = session.game!;
    const who = { viewer: g.world.playerId };
    const cards = g.panels(SLOTS.previously, who);
    const next = g
      .panels(SLOTS.commitments, who)
      .filter((p) => p.dueAt !== undefined)
      .sort((a, b) => a.dueAt! - b.dueAt!)[0];
    const reminders = g.panels(SLOTS.notes, who).filter((p) => p.opens !== 'goals');
    return [...cards, ...(next ? [next] : []), ...reminders];
  });

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const place = g.place(me.location);
    const mod = minuteOfDay(g.world.time);
    const weather = g.world.flags.weather as { id: string } | undefined;
    const talks = new Map(
      g
        .options(me.id, { action: 'talk.start' })
        .filter((o) => o.listed)
        .map((o) => [o.target, o]),
    );
    const people = g.presentAt(place.id, me.id).map((c) => {
      const name = g.displayName(me.id, c.id);
      const known = !!g.rel(me.id, c.id).flags.knowsName;
      return { id: c.id, name, known, talk: talks.get(c.id), short: known ? name.split(' ')[0]! : shortStranger(name) };
    });
    return {
      place,
      sceneActions: g.panels(SLOTS.sceneActions, { viewer: me.id }),
      // A picture of the place (T-806), if a mod draws them, and what you can do with it.
      event: eventPicture(g),
      backdrop: previewBackdrop(g, place.id),
      pictureMenu: session.hidePictures ? [] : g.backdropMenu(place.id),
      district: g.world.districts[place.district]?.name,
      open: g.isOpen(place),
      ambience: place.ambience?.find((a) => inWindow(mod, a.from, a.to))?.text,
      sky: skyAt(mod, weather?.id),
      people,
      entries: feed(g),
    };
  });

  /** "a barista with paint on her fingers" -> "barista": the noun, for a face's short tag. */
  function shortStranger(desc: string): string {
    const words = desc.replace(/^(a|an|the|someone)\s+/i, '').split(/\s+(?:with|in|who|from|carrying|holding|reading|wearing)\s+/i)[0]!;
    return words.split(/\s+/).slice(-2).join(' ');
  }

  // Newest line in view.
  $effect(() => {
    v.entries.length;
    session.version;
    feedEl?.scrollTo({ top: feedEl.scrollHeight });
  });

  // The picture's menu (T-806).
  let menuOpen = $state(false);
  let picMsg = $state<string | null>(null);
  let fileEl: HTMLInputElement | undefined = $state();
  let fileFor: (BackdropMenuItem & { by: string }) | null = null;

  async function pick(m: BackdropMenuItem & { by: string }) {
    menuOpen = false;
    picMsg = null;
    if (m.confirm && !confirm(m.confirm)) return;
    if (m.file) {
      fileFor = m;
      fileEl?.click();
      return;
    }
    picMsg = await session.chooseBackdrop(v.place.id, m.by, m.id);
  }
  async function picked() {
    const f = fileEl?.files?.[0];
    if (fileEl) fileEl.value = '';
    if (!f || !fileFor) return;
    try {
      picMsg = await session.chooseBackdrop(v.place.id, fileFor.by, fileFor.id, await pictureFile(f));
    } catch (err) {
      picMsg = (err as Error).message;
    }
  }

  const dayName = (d: number) => `${WEEKDAYS[d % 7]}, day ${d + 1}`;
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && menuOpen) {
      e.preventDefault();
      menuOpen = false;
    }
  }}
/>

<Workspace>
  {#snippet people()}
    <section class="people" aria-label="People here">
      {#if v.people.length === 0}
        <p class="nobody">Nobody else is here.</p>
      {:else}
        <ul>
          {#each v.people as p (p.id)}
            <li>
              <ResidentRow
                name={p.known ? p.name : p.name.charAt(0).toUpperCase() + p.name.slice(1)}
                label={p.short}
                sceneId={p.id}
                talk={p.talk}
                expanded={ui.pop?.kind === 'person' && ui.pop.id === p.id}
                inspect={(from) => ui.open('person', from, { id: p.id })}
              >
                {#snippet portrait()}
                  {#if pic(p.id)}<img class="avatar pic" src={pic(p.id)} alt="" />{:else}<span
                      class="avatar"
                      class:known={p.known}
                      aria-hidden="true"
                    >
                      {p.known ? initials(p.name) : ''}
                    </span>{/if}
                {/snippet}
              </ResidentRow>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/snippet}
  {#snippet scene()}
    <div class="scene">
      <figure class="backdrop" class:hasActivities={activities.length > 0} style:--sky-top={v.sky.top} style:--sky-horizon={v.sky.horizon}>
        {#if v.event?.activity === 'leak' && v.event.asset && !v.backdrop?.supplied}
          <img src={v.event.asset} alt={v.event.label} />
        {:else if v.backdrop}
          <img class:dim={v.backdrop.dim} src={v.backdrop.url} alt={v.backdrop.alt ?? `Picture of ${v.place.name}`} />
          {#if v.backdrop.note}<figcaption>{v.backdrop.note}</figcaption>{/if}
        {:else if !session.hidePictures}
          <!-- No picture (M15 draws them): the sky at this hour over a plain street. -->
          <svg class="placeholder" viewBox="0 0 800 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <rect width="800" height="220" fill="var(--sky-top)" />
            <rect y="90" width="800" height="130" fill="var(--sky-horizon)" opacity="0.55" />
            <path d="M0 220V120h70V96h60v24h40V80h90v40h50V104h80v116zM470 220V110h60V86h80v34h40V98h70v122z" fill="#1d212a" opacity="0.55" />
          </svg>
        {/if}
        {#if v.event}{#key v.event.key}
            <div class="moment-art" role="img" aria-label={v.event.label}>
              {#if v.event.portrait}<img class="cast" src={v.event.portrait} alt="" />{:else if v.event.who}<span class="cast-word">
                  {v.event.who}
                </span>{/if}
              {#if v.event.asset && v.event.activity !== 'leak'}<img class="prop" src={v.event.asset} alt="" />
              {/if}
            </div>
          {/key}{/if}
        <div class="overlay">
          <h1>
            <button class="place-name" aria-expanded={ui.pop?.kind === 'place'} onclick={(e) => ui.open('place', e.currentTarget)}>
              {v.place.name}
            </button>
          </h1>
          <p class="where">
            {v.district}{#if v.place.hours}<span class:closed={!v.open}>
                {v.open ? ` · open ${fmtHours(v.place.hours)}` : ` · closed now (${fmtHours(v.place.hours)})`}
              </span>{/if}
            {#each categoryPanels as panel (panel.id)}
              {#if panel.title && panel.sceneLink}<button class="scene-link" onclick={(e) => ui.openCategory(panel.title!, e.currentTarget)}>
                  {panel.sceneLink} ›
                </button>{/if}
            {/each}
          </p>
        </div>
        {#if v.pictureMenu.length}
          <button class="pic-button" aria-haspopup="menu" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}>Picture ⋯</button>
          {#if menuOpen}
            <ul class="pic-menu" role="menu" aria-label="Picture">
              {#each v.pictureMenu as m (m.by + m.id)}
                <li role="none"><button role="menuitem" onclick={() => pick(m)}>{m.label}</button></li>
              {/each}
            </ul>
          {/if}
        {/if}
        <input
          class="visually-hidden"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          tabindex="-1"
          aria-hidden="true"
          bind:this={fileEl}
          onchange={picked}
        />
      </figure>
      {#if picMsg}<p class="pic-msg" role="alert">{picMsg}</p>{/if}

      {#each v.sceneActions as panel (panel.id)}<details class="local-games">
          <summary>{panel.title}</summary><SlotPanel {panel} showTitle={false} />
        </details>{/each}
      {#if activities.length}
        <div class="activity-strip"><ActivityChoices choices={activities} place={v.place.name} /></div>
      {/if}
      <div class="story" bind:this={feedEl}>
        {#if v.ambience}<p class="ambience">{v.ambience}</p>{/if}
        {#if previously.length}
          <section class="previously" aria-label="Previously">
            {#each previously as p (p.id)}
              <SlotPanel panel={p} heading="h2" />
            {/each}
            <button class="carry-on" onclick={() => (session.welcomeBack = false)}>Carry on</button>
          </section>
        {/if}
        <ol class="feed" aria-live="polite" aria-label="What happened">
          {#each v.entries as e, i (e.seq)}
            {#if i === 0 || v.entries[i - 1]!.day !== e.day}
              <li class="daybreak" aria-hidden={i === 0 ? 'true' : undefined}>{dayName(e.day)}</li>
            {/if}
            <li class="entry {e.kind}">
              {#if e.kind === 'choice'}
                <time>{fmtClock(e.t)}</time> <span>{e.text}</span>
              {:else}
                {e.text}
              {/if}
            </li>
          {/each}
        </ol>
      </div>
    </div>
  {/snippet}
</Workspace>

<style>
  .scene {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  @media (min-width: 861px) {
    .scene .backdrop {
      height: clamp(12rem, 35vh, 25rem);
    }
    .story {
      width: 100%;
      max-width: 54rem;
    }
  }
  /* ---- the place's picture (T-806), with its name on it ---- */
  .backdrop {
    position: relative;
    margin: 0;
    height: 13rem;
    flex: none;
    overflow: hidden;
    background: linear-gradient(180deg, var(--sky-top), var(--sky-horizon));
  }
  .backdrop img,
  .placeholder {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .backdrop img.dim {
    filter: brightness(0.58) saturate(0.78);
  }
  .moment-art {
    position: absolute;
    inset: 0.4rem 10% 24% 30%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    pointer-events: none;
  }
  .moment-art .cast,
  .moment-art .prop {
    position: static;
    width: auto;
    max-width: 50%;
    height: 100%;
    object-fit: contain;
  }
  .moment-art .cast {
    aspect-ratio: 1;
    object-fit: cover;
    border-radius: 50%;
    border: 3px solid #efd9af;
    box-shadow: 0 3px 10px #28242099;
  }
  .cast-word {
    background: var(--asphalt);
    color: var(--paper);
    padding: 0.45rem;
    border-radius: 0.5rem;
  }

  .overlay {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 2.5rem 1.5rem 0.75rem;
    background: linear-gradient(180deg, transparent, rgb(15 17 22 / 0.8));
  }
  h1 {
    margin: 0;
    line-height: 1.1;
  }
  .place-name {
    font-family: var(--story);
    font-weight: 600;
    font-size: 1.9rem;
    line-height: 1.1;
    letter-spacing: -0.01em;
    color: #fff;
    background: none;
    border: 0;
    padding: 0;
    text-align: left;
    text-decoration: underline;
    text-decoration-color: rgb(255 255 255 / 0.35);
    text-underline-offset: 6px;
    text-decoration-thickness: 2px;
  }
  .scene-link {
    border: 0;
    background: transparent;
    color: white;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    padding: 0.25rem 0.4rem;
  }
  .place-name:hover,
  .place-name[aria-expanded='true'] {
    text-decoration-color: var(--sodium);
  }
  .where {
    margin: 0.2rem 0 0;
    color: #d8d3c8;
    font-size: var(--t-sm);
  }
  .closed {
    color: var(--warn);
  }
  .backdrop figcaption {
    position: absolute;
    right: 0.75rem;
    bottom: 0.6rem;
    padding: 0.2rem 0.55rem;
    border-radius: var(--r-sm);
    background: rgb(15 17 22 / 0.7);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .pic-button {
    position: absolute;
    top: 0.6rem;
    right: 0.6rem;
    padding: 0.3rem 0.65rem;
    border: 1px solid rgb(255 255 255 / 0.25);
    border-radius: var(--r-sm);
    background: rgb(15 17 22 / 0.7);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .pic-menu {
    position: absolute;
    top: 2.6rem;
    right: 0.6rem;
    z-index: 5;
    min-width: 15rem;
    max-width: calc(100% - 1.2rem);
    margin: 0;
    padding: 0.3rem;
    list-style: none;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
  }
  .pic-menu button {
    width: 100%;
    text-align: left;
    background: none;
    border: 0;
    border-radius: var(--r-sm);
    padding: 0.5rem 0.65rem;
    font-size: var(--t-sm);
  }
  .pic-menu button:hover,
  .pic-menu button:focus-visible {
    background: var(--sodium-dim);
  }
  .pic-msg {
    margin: 0;
    padding: 0.4rem 1.5rem;
    color: var(--bad);
    font-size: var(--t-sm);
  }
  /* ---- faces ---- */
  .people {
    flex: none;
    padding: 0.75rem 1.5rem;
    border-bottom: 1px solid var(--line);
  }
  .people ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .nobody {
    margin: 0;
    color: var(--faint);
    font-size: var(--t-sm);
    line-height: 2.75rem;
  }
  .avatar {
    flex: none;
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: var(--t-xs);
    font-weight: 700;
    background-color: #4a5263;
    background-image:
      radial-gradient(circle at 50% 38%, #9aa3b2 0 22%, transparent 23%), radial-gradient(ellipse at 50% 100%, #9aa3b2 0 42%, transparent 43%);
    color: var(--asphalt);
  }
  img.avatar {
    object-fit: cover;
  }
  .avatar.known {
    background: var(--paper);
  }
  .local-games {
    margin: 0.25rem 0.6rem;
    max-height: 42dvh;
    overflow: auto;
    flex-shrink: 0;
  }
  .local-games summary {
    cursor: pointer;
    min-height: 2.5rem;
    align-content: center;
    font-weight: 650;
  }
  .activity-strip {
    flex: none;
    order: 1;
    padding: 0.35rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  .scene > .story {
    order: 2;
  }
  @media (max-width: 860px) and (orientation: portrait) {
    figure.backdrop.hasActivities {
      height: 7rem;
    }
  }
  /* ---- the story ---- */
  .story {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 1rem 1.5rem 1.5rem;
  }
  .ambience {
    max-width: 44rem;
    margin: 0 0 0.75rem;
    font-family: var(--story);
    font-style: italic;
    color: var(--muted);
    line-height: 1.55;
  }
  .previously {
    max-width: 44rem;
    border: 1px solid var(--line);
    border-left: 3px solid var(--sodium);
    border-radius: var(--r-md);
    background: var(--raised);
    padding: 0.8rem 1rem 0.7rem;
    margin: 0 0 1rem;
    font-family: var(--story);
    line-height: 1.55;
  }
  .carry-on {
    background: none;
    border: 1px solid var(--sodium);
    color: var(--sodium);
    border-radius: var(--r-sm);
    padding: 0.35rem 0.9rem;
    font-size: var(--t-sm);
    font-family: var(--ui);
  }
  .feed {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .daybreak {
    margin: 1.25rem 0 0.75rem;
    color: var(--faint);
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .daybreak:first-child {
    margin-top: 0;
  }
  .entry {
    max-width: 44rem;
    margin: 0 0 0.6rem;
    font-family: var(--story);
    font-size: var(--t-md);
    line-height: 1.6;
    color: #c8c2b6;
  }
  .entry.choice {
    font-family: var(--ui);
    font-size: var(--t-sm);
    color: var(--sodium);
    margin-top: 1rem;
  }
  .entry.choice time {
    color: var(--faint);
    font-variant-numeric: tabular-nums;
    margin-right: 0.35rem;
  }
  .entry.info {
    font-family: var(--ui);
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .entry.good,
  .entry.warn,
  .entry.bad {
    padding-left: 0.8rem;
    border-left: 3px solid var(--good);
  }
  .entry.warn {
    border-left-color: var(--warn);
  }
  .entry.bad {
    border-left-color: var(--bad);
  }
  .entry:last-child:not(.choice) {
    color: var(--paper);
  }
  @media (max-width: 860px) {
    .scene {
      overflow-y: auto;
    }
    .story {
      min-height: 6rem;
    }
    .backdrop {
      height: 9.5rem;
    }
    .overlay {
      padding: 2rem 1rem 0.6rem;
    }
    .place-name {
      font-size: 1.5rem;
    }
    .people {
      padding: 0.6rem 1rem;
    }
    .people li {
      flex: none;
    }
    .people ul {
      flex-wrap: nowrap;
      overflow-x: auto;
    }
    .story {
      padding: 0.75rem 1rem 1rem;
    }
  }
  @media (max-width: 420px) {
    .people {
      padding-inline: 0.5rem;
    }
    .people ul {
      gap: 0.25rem;
    }
  }
  @media (max-height: 500px) and (orientation: landscape) {
    .scene {
      overflow-y: auto;
    }
    .backdrop {
      height: 5.5rem;
    }
    .people {
      padding-block: 0.25rem;
    }
    .story {
      min-height: 7rem;
    }
  }
</style>
