<script lang="ts">
  import { dayOf, fmtClock, money, SLOTS, WEEKDAYS } from '@lifesim/engine';
  import {
    addPlayerDiaryNote,
    attendCalendarEvent,
    playCustomStoryletNow,
    playerDiaryNotesOf,
    pocketDeviceReport,
    todayCalendarEvents,
    upcomingCalendarEvents,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import SlotPanel from './SlotPanel.svelte';

  let { mode = 'unified' }: { mode?: 'unified' | 'memories' | 'journal' } = $props();

  let calNote = $state('');
  let query = $state('');
  let noteDraft = $state('');
  let noteStatus = $state('');

  const info = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const device = pocketDeviceReport(g, me.id);
    const playerNotes = playerDiaryNotesOf(g).slice().reverse();
    const today = todayCalendarEvents(g);
    const upcoming = upcomingCalendarEvents(g, 7)
      .filter((o) => o.daysFromNow > 0)
      .slice(0, 4);
    const diary = g.panels(SLOTS.journal, { viewer: me.id, query });
    const q = query.trim().toLowerCase();
    const dayFilter = q.match(/^(?:day\s*)?(\d+)$/i);
    const mine = g.memoriesOf(me.id).slice().reverse();
    const days: { day: number; items: { t: number; text: string; salience: number }[] }[] = [];
    for (const m of mine) {
      const d = dayOf(m.t);
      if (dayFilter ? Number(dayFilter[1]) !== d + 1 : q && !m.text.toLowerCase().includes(q)) continue;
      if (days.at(-1)?.day !== d) days.push({ day: d, items: [] });
      days.at(-1)!.items.push({ t: m.t, text: m.text, salience: m.salience });
    }
    const filteredNotes = playerNotes.filter((n) => {
      if (!q) return true;
      if (dayFilter) return n.day + 1 === Number(dayFilter[1]);
      return n.text.toLowerCase().includes(q);
    });
    return {
      device,
      today,
      upcoming,
      diary,
      days,
      filteredNotes,
    };
  });

  function attend(eventId: string) {
    session.mutate((g) => {
      const r = attendCalendarEvent(g, eventId);
      calNote = r.message;
      if (r.ok && r.linkedStoryletId) {
        playCustomStoryletNow(g, r.linkedStoryletId);
        ui.closePause();
      }
    });
  }

  function saveNote(e: SubmitEvent) {
    e.preventDefault();
    const text = noteDraft;
    if (!text.trim()) return;
    noteDraft = '';
    session.mutate((g) => {
      const r = addPlayerDiaryNote(g, text);
      noteStatus = r.message;
    });
  }
</script>

<div class="journal scroll">
  {#if mode === 'unified' || mode === 'memories'}
    {#if mode === 'unified'}
      {#if info.device.hasCapability('journal')}
        <form class="note-composer" onsubmit={saveNote}>
          <label class="note-field">
            <span>Write a personal note or reminder</span>
            <div class="note-input-row">
              <input type="text" maxlength="400" placeholder="Jot down a thought, lead, or plan…" bind:value={noteDraft} />
              <button type="submit" class="dir-btn">Save note</button>
            </div>
          </label>
          {#if noteStatus}<p class="cal-note" role="status">{noteStatus}</p>{/if}
        </form>
        {#if info.filteredNotes.length}
          <section aria-label="Personal notes">
            <h2>Your Notes</h2>
            <ul>
              {#each info.filteredNotes as n (n.t + n.text)}
                <li><time>{WEEKDAYS[n.day % 7]} {fmtClock(n.t)}</time>{n.text}</li>
              {/each}
            </ul>
          </section>
        {/if}
        {#each info.diary as p (p.id)}
          <div class="diary"><SlotPanel panel={p} heading="h2" /></div>
        {/each}
      {:else}
        <div class="access-banner">
          <div>
            <strong>No Physical Journal or Device Carried</strong>
            <small>
              Mental memories and AI story tracking always work here automatically. Buy a <strong>
                Pocket Diary ({money(8, { compact: true })})
              </strong> or carry a Smartphone/Ledger to read and write structured journal entries.
            </small>
          </div>
        </div>
      {/if}
    {:else}
      <div class="access-banner">
        {#if info.device.hasCapability('journal')}
          {@const dev = info.device.activeDevice}
          <div>
            <strong>Written Diary &amp; Notes</strong>
            <small>Active in your {dev?.label ?? 'device'}. Mental memories and AI story tracking stay recorded here automatically.</small>
          </div>
          <button type="button" class="dir-btn" onclick={() => ui.openHub('character', 'journal')}> Open Journal &amp; Memories </button>
        {:else}
          <div>
            <strong>No Physical Journal or Device Carried</strong>
            <small>
              Mental memories and AI story tracking always work here automatically. Buy a <strong>
                Pocket Diary ({money(8, { compact: true })})
              </strong> or carry a Smartphone/Ledger to read and write structured journal entries.
            </small>
          </div>
        {/if}
      </div>
    {/if}

    {#if calNote}<p class="cal-note" role="status">{calNote}</p>{/if}

    {#if info.today.length || info.upcoming.length}
      <section class="cal-box" aria-label="Town calendar">
        <h2>Town Calendar</h2>
        {#each info.today as occ (occ.event.id)}
          <div class="cal-row today">
            <span>
              <strong>Today · {occ.event.title}</strong>
              <small>{occ.venueName} — {occ.event.summary}</small>
            </span>
            <button type="button" class="dir-btn" disabled={occ.attendedToday} onclick={() => attend(occ.event.id)}>
              {occ.attendedToday ? 'Attended' : `Attend (${occ.event.durationMinutes}m)`}
            </button>
          </div>
        {/each}
        {#if info.upcoming.length}
          <p class="cal-up">
            Coming up:
            {#each info.upcoming as u, i (u.event.id + u.day)}
              {i > 0 ? ' · ' : ''}{WEEKDAYS[u.day % 7]} ({u.event.title})
            {/each}
          </p>
        {/if}
      </section>
    {/if}

    <p class="intro">What you'll remember. The people you meet keep their own memories of you.</p>
    <label>Find a day or person <input type="search" bind:value={query} placeholder="Day 3 or a name" /></label>
    {#if query && !info.days.length}<p class="muted">No matching memories.</p>{/if}
    {#if !query && !info.days.length}
      <p class="empty-hint">No memories recorded yet — visit Bean &amp; Bloom or talk with a neighbor to begin your first chapter.</p>
    {/if}
    {#each info.days as d (d.day)}
      <section>
        <h2>{WEEKDAYS[d.day % 7]}, day {d.day + 1}</h2>
        <ul>
          {#each d.items as m (m.t + m.text)}
            <li class:big={m.salience >= 6}><time>{fmtClock(m.t)}</time>{m.text}</li>
          {/each}
        </ul>
      </section>
    {/each}
  {:else}
    <form class="note-composer" onsubmit={saveNote}>
      <label class="note-field">
        <span>Write a personal note or reminder</span>
        <div class="note-input-row">
          <input type="text" maxlength="400" placeholder="Jot down a thought, lead, or plan…" bind:value={noteDraft} />
          <button type="submit" class="dir-btn">Save note</button>
        </div>
      </label>
      {#if noteStatus}<p class="cal-note" role="status">{noteStatus}</p>{/if}
    </form>

    {#if info.filteredNotes.length}
      <section aria-label="Personal notes">
        <h2>Your Notes</h2>
        <ul>
          {#each info.filteredNotes as n (n.t + n.text)}
            <li><time>{WEEKDAYS[n.day % 7]} {fmtClock(n.t)}</time>{n.text}</li>
          {/each}
        </ul>
      </section>
    {/if}

    <label>Search written diary <input type="search" bind:value={query} placeholder="Day 3 or a name" /></label>
    {#if query && !info.diary.length && !info.days.length}<p class="muted">No matching journal entries.</p>{/if}
    {#if !query && !info.filteredNotes.length && !info.diary.length && !info.days.length}
      <p class="empty-hint">No journal entries yet. Write a quick note above or spend time around town to log your day.</p>
    {/if}
    {#each info.diary as p (p.id)}
      <div class="diary"><SlotPanel panel={p} heading="h2" /></div>
    {/each}
    {#if !info.diary.length}
      {#each info.days as d (d.day)}
        <section>
          <h2>{WEEKDAYS[d.day % 7]}, day {d.day + 1}</h2>
          <ul>
            {#each d.items as m (m.t + m.text)}
              <li class:big={m.salience >= 6}><time>{fmtClock(m.t)}</time>{m.text}</li>
            {/each}
          </ul>
        </section>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .journal {
    flex: 1;
    min-height: 0;
    padding: 1.25rem 1.5rem 2rem;
  }
  .diary {
    max-width: 40rem;
    font-family: var(--story);
    line-height: 1.6;
  }
  .intro,
  .muted {
    color: var(--muted);
    font-size: var(--t-sm);
    margin: 0 0 1rem;
  }
  .empty-hint {
    margin: 0.5rem 0 1rem;
    padding: 0.75rem 0.9rem;
    border-radius: var(--r-md);
    border: 1px dashed var(--line);
    color: var(--muted);
    font-size: var(--t-sm);
    line-height: 1.45;
  }
  section {
    margin-bottom: 1.35rem;
    max-width: 40rem;
  }
  h2 {
    font-size: var(--t-sm);
    color: var(--faint);
    margin-bottom: 0.5rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    font-family: var(--story);
    line-height: 1.6;
    margin-bottom: 0.4rem;
    display: grid;
    grid-template-columns: 4.5rem 1fr;
    gap: 0.4rem;
  }
  li.big {
    font-weight: 600;
  }
  time {
    font-family: var(--ui);
    font-size: var(--t-xs);
    color: var(--faint);
    padding-top: 0.25rem;
    font-variant-numeric: tabular-nums;
  }
  .access-banner {
    max-width: 40rem;
    margin-bottom: 1rem;
    padding: 0.7rem 0.85rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--raised);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
  }
  .access-banner strong {
    display: block;
    font-size: var(--t-sm);
  }
  .access-banner small {
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.4;
  }
  .note-composer {
    max-width: 40rem;
    margin-bottom: 1rem;
    display: grid;
    gap: 0.45rem;
  }
  .note-field {
    display: grid;
    gap: 0.3rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .note-input-row {
    display: flex;
    gap: 0.4rem;
  }
  .note-input-row input {
    flex: 1;
    min-width: 0;
  }
  .dir-btn {
    min-height: 2.2rem;
    padding: 0.35rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--sodium);
    background: var(--sodium);
    color: var(--asphalt);
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .dir-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .cal-note {
    max-width: 40rem;
    font-size: var(--t-xs);
    color: var(--paper);
    background: color-mix(in srgb, var(--sodium) 14%, var(--raised));
    border: 1px solid color-mix(in srgb, var(--sodium) 40%, var(--line));
    border-radius: 8px;
    padding: 0.45rem 0.65rem;
    margin: 0 0 0.85rem;
  }
  .cal-box {
    padding: 0.7rem 0.85rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .cal-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.45rem;
  }
  .cal-row strong {
    display: block;
    font-size: var(--t-xs);
  }
  .cal-row small,
  .cal-up {
    font-size: var(--t-xs);
    color: var(--muted);
    margin: 0;
  }
  @media (max-width: 640px) {
    .empty-hint {
      grid-template-columns: 1fr;
    }
  }
  @media (max-height: 460px) {
    .cal-row {
      padding-block: 0.3rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
