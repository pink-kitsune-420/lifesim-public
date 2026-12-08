<script lang="ts">
  import { SLOTS, fmtDuration, type ActionOption, type LocalCategory, type PanelBlock, type SharedActivity } from '@lifesim/engine';
  import type { ActionView } from '../lib/shortcuts';
  import { previewAvatar } from '../lib/hosted-art';
  import { initials } from '../lib/view';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import Pop from './Pop.svelte';

  let { view }: { view: ActionView } = $props();

  interface GameEntry {
    id: string;
    name: string;
    subtitle: string;
    solo?: ActionOption;
    activity?: SharedActivity;
    multiSeat: boolean;
    hasQuick: boolean;
  }

  const placeName = $derived.by(() => {
    session.version;
    return session.game!.place(session.game!.player.location).name;
  });

  const gamesCat = $derived<LocalCategory | undefined>(view.localCategories.find((c) => c.label === 'Games'));

  const titleCase = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

  const entries = $derived.by((): GameEntry[] => {
    if (!gamesCat) return [];
    const out: GameEntry[] = [];
    const addActivity = (act: SharedActivity, solo?: ActionOption) => {
      const hasQuick = act.minutes > 0 && !!act.boardShortcut;
      const multiSeat = !hasQuick && !!act.boardShortcut;
      const name = titleCase(act.boardShortcut?.label ?? act.label.replace(/^Play\s+/i, '').replace(/\s+with…$|…$/i, ''));
      const subtitle = multiSeat
        ? '2–4 players · 1 min/round'
        : hasQuick
          ? (solo ? 'Solo or resident · ' : 'With a resident · ') + (act.boardShortcut ? 'live board or quick' : fmtDuration(act.minutes))
          : act.timeLabel || fmtDuration(act.minutes) || 'Play together';
      out.push({ id: 'act:' + act.id, name, subtitle, solo, activity: act, multiSeat, hasQuick });
    };

    for (const g of gamesCat.groups) {
      const soloOpt = g.items.find((it) => it.kind === 'option');
      const acts = g.items.filter((it) => it.kind === 'activity');
      if (acts.length === 1 && soloOpt && soloOpt.kind === 'option') {
        addActivity(acts[0]!.activity, soloOpt.option);
      } else {
        for (const it of g.items) {
          if (it.kind === 'activity') addActivity(it.activity);
          else {
            out.push({
              id: 'opt:' + it.option.key,
              name: titleCase(it.label.replace(/^Play\s+/i, '')),
              subtitle: it.option.timeNote || fmtDuration(it.option.minutes) || 'Solo',
              solo: it.option,
              multiSeat: false,
              hasQuick: false,
            });
          }
        }
      }
    }
    for (const it of gamesCat.items) {
      if (it.kind === 'activity') addActivity(it.activity);
      else {
        out.push({
          id: 'opt:' + it.option.key,
          name: titleCase(it.label.replace(/^Play\s+/i, '')),
          subtitle: it.option.timeNote || fmtDuration(it.option.minutes) || 'Solo',
          solo: it.option,
          multiSeat: false,
          hasQuick: false,
        });
      }
    }
    return out;
  });

  let selectedId = $state('');
  const selected = $derived(entries.find((e) => e.id === selectedId) ?? entries[0]);

  let opponentWho = $state<string>('__auto__');
  let pokerSeats = $state<string[]>([]);
  let pokerFriends = $state(0);
  let pokerCash = $state(false);
  let boardMode = $state<'live' | 'quick'>('live');
  let launching = $state(false);
  let error = $state('');

  const availableCompanions = $derived(selected?.activity?.companions.filter((c) => c.enabled) ?? []);

  $effect(() => {
    const cur = selected;
    if (!cur) return;
    error = '';
    const comps = cur.activity?.companions.filter((c) => c.enabled) ?? [];
    if (cur.multiSeat) {
      pokerSeats = comps.length ? [comps[0]!.who] : [];
      pokerFriends = 0;
      pokerCash = false;
    } else {
      opponentWho = comps[0]?.who ?? (cur.solo ? '__solo__' : '');
      boardMode = session.activityMode === 'auto' ? 'quick' : 'live';
    }
  });

  function togglePokerResident(who: string) {
    if (pokerSeats.includes(who)) {
      pokerSeats = pokerSeats.filter((id) => id !== who);
    } else if (pokerSeats.length + pokerFriends < 3) {
      pokerSeats = [...pokerSeats, who];
    }
  }

  function findPokerBlock(): Extract<PanelBlock, { type: 'pokerTable' }> | undefined {
    const g = session.game;
    if (!g) return;
    for (const p of g.panels(SLOTS.dialog, { viewer: g.world.playerId })) {
      for (const b of p.blocks) if (b.type === 'pokerTable') return b;
    }
  }

  async function launch() {
    if (!selected || launching) return;
    launching = true;
    error = '';
    try {
      // 1. Solo-only or solo practice chosen
      if (!selected.activity || (!selected.multiSeat && opponentWho === '__solo__')) {
        if (!selected.solo) {
          error = 'No solo option is available here.';
          return;
        }
        const r = await session.perform(selected.solo.key);
        if (r.ok) ui.close();
        else error = r.reason ?? 'Could not start this game.';
        return;
      }

      // 2. Multi-seat card table (e.g., Poker): open table with first resident, add extra seats & stakes, then deal!
      if (selected.multiSeat) {
        const firstWho = pokerSeats[0];
        if (!firstWho) {
          error = 'Choose at least one resident to sit with.';
          return;
        }
        const shortcut = selected.activity.boardShortcut;
        const startOpt = shortcut ? view.options.find((o) => o.actionId === shortcut.action && o.target === firstWho && o.enabled) : undefined;
        const compKey = selected.activity.companions.find((c) => c.who === firstWho && c.enabled)?.key;
        const firstKey = startOpt?.key ?? compKey;
        if (!firstKey) {
          error = 'That player is no longer available.';
          return;
        }
        const opened = await session.perform(firstKey);
        if (!opened.ok) {
          error = opened.reason ?? 'Could not open the table.';
          return;
        }
        // Add extra residents, pass-and-play friends, cash stakes, and deal straight into the hand.
        for (const extraWho of pokerSeats.slice(1)) {
          const tbl = findPokerBlock();
          const name = session.game!.displayName(session.game!.player.id, extraWho);
          const inv = tbl?.invites.find((x) => x.label === name);
          if (inv) await session.perform(inv.key);
        }
        for (let f = 0; f < pokerFriends; f++) {
          const tbl = findPokerBlock();
          const inv = tbl?.invites.find((x) => /friend/i.test(x.label));
          if (inv) await session.perform(inv.key);
        }
        if (pokerCash) {
          const tbl = findPokerBlock();
          const cashAct = tbl?.actions.find((a) => a.command === 'cash' && a.enabled);
          if (cashAct) await session.perform(cashAct.key);
        }
        const tbl = findPokerBlock();
        const dealAct = tbl?.actions.find((a) => a.command === 'deal' && a.enabled);
        if (dealAct) {
          const dealt = await session.perform(dealAct.key);
          if (!dealt.ok) error = dealt.reason ?? '';
        }
        ui.close();
        return;
      }

      // 3. Board game with resident: live board shortcut OR quick outing
      const who = opponentWho;
      if (boardMode === 'live' && selected.activity.boardShortcut) {
        const direct = view.options.find((o) => o.actionId === selected.activity!.boardShortcut!.action && o.target === who && o.enabled);
        if (direct) {
          const r = await session.perform(direct.key);
          if (r.ok) ui.close();
          else error = r.reason ?? 'Could not start the board.';
          return;
        }
      }
      const comp = selected.activity.companions.find((c) => c.who === who && c.enabled);
      if (!comp) {
        error = 'Choose someone to play with.';
        return;
      }
      const r = await session.perform(comp.key);
      if (r.ok) ui.close();
      else error = r.reason ?? 'Could not start this game.';
    } finally {
      launching = false;
    }
  }

  const ctaLabel = $derived.by(() => {
    if (!selected) return 'Play';
    if (selected.multiSeat) {
      const total = 1 + pokerSeats.length + pokerFriends;
      return `Deal ${selected.name} (${total} seats${pokerCash ? ' · Cash' : ''})`;
    }
    if (!selected.activity || opponentWho === '__solo__') return `Start ${selected.name}`;
    return boardMode === 'quick' ? `Quick ${selected.name} (5 min)` : `Play ${selected.name}`;
  });

  const canLaunch = $derived.by(() => {
    if (!selected || launching) return false;
    if (selected.multiSeat) return pokerSeats.length >= 1;
    if (!selected.activity || opponentWho === '__solo__') return !!selected.solo?.enabled;
    return availableCompanions.some((c) => c.who === opponentWho);
  });
</script>

<Pop title="Play a game" sub={placeName} wide>
  {#if entries.length}
    <div class="launcher">
      <section class="step" aria-label="Choose a game">
        <h3>1. Choose a game</h3>
        <div class="game-grid">
          {#each entries as entry (entry.id)}
            <button
              type="button"
              class="game-card"
              class:selected={selected?.id === entry.id}
              aria-pressed={selected?.id === entry.id}
              onclick={() => (selectedId = entry.id)}
            >
              <strong>{entry.name}</strong>
              <small>{entry.subtitle}</small>
            </button>
          {/each}
        </div>
      </section>

      {#if selected && (selected.activity || selected.solo)}
        {#if selected.multiSeat}
          <section class="step" aria-label="Choose seats">
            <div class="step-head">
              <h3>2. Choose seats</h3>
              <span class="seat-count">{1 + pokerSeats.length + pokerFriends} / 4 seats</span>
            </div>
            {#if availableCompanions.length}
              <div class="opp-list">
                {#each availableCompanions as person (person.who)}
                  {@const pic = previewAvatar(session.game!, person.who)}
                  {@const picked = pokerSeats.includes(person.who)}
                  <button
                    type="button"
                    class="opp-card"
                    class:selected={picked}
                    aria-pressed={picked}
                    disabled={!picked && pokerSeats.length + pokerFriends >= 3}
                    onclick={() => togglePokerResident(person.who)}
                  >
                    {#if pic}<img class="avatar" src={pic} alt="" />{:else}<span class="avatar fallback">
                        {initials(person.heading ?? person.name)}
                      </span>{/if}
                    <span class="opp-meta">
                      <strong>{person.heading ?? person.name}</strong>
                      {#if person.detail}<small>{person.detail}</small>{/if}
                    </span>
                    <span class="check" aria-hidden="true">{picked ? '✓' : '+'}</span>
                  </button>
                {/each}
              </div>
            {:else}
              <p class="empty-note">Nobody here is free to join a table right now.</p>
            {/if}

            <div class="friend-row">
              <span>Pass-and-play friends</span>
              <div class="stepper">
                <button
                  type="button"
                  disabled={pokerFriends <= 0}
                  aria-label="Remove local friend"
                  onclick={() => (pokerFriends = Math.max(0, pokerFriends - 1))}
                >
                  −
                </button>
                <span>{pokerFriends}</span>
                <button
                  type="button"
                  disabled={pokerSeats.length + pokerFriends >= 3}
                  aria-label="Add local friend"
                  onclick={() => (pokerFriends = Math.min(3 - pokerSeats.length, pokerFriends + 1))}
                >
                  +
                </button>
              </div>
            </div>
          </section>

          <section class="step" aria-label="Stakes">
            <h3>3. Stakes</h3>
            <div class="mode-row">
              <button type="button" class="mode-btn" class:selected={!pokerCash} aria-pressed={!pokerCash} onclick={() => (pokerCash = false)}>
                <strong>For fun</strong>
                <small>50 free chips per seat</small>
              </button>
              <button type="button" class="mode-btn" class:selected={pokerCash} aria-pressed={pokerCash} onclick={() => (pokerCash = true)}>
                <strong>Cash table</strong>
                <small>Buy in from your wallet</small>
              </button>
            </div>
          </section>
        {:else if selected.activity}
          <section class="step" aria-label="Choose opponent">
            <h3>2. Choose opponent</h3>
            <div class="opp-list">
              {#each availableCompanions as person (person.who)}
                {@const pic = previewAvatar(session.game!, person.who)}
                {@const picked = opponentWho === person.who}
                <button type="button" class="opp-card" class:selected={picked} aria-pressed={picked} onclick={() => (opponentWho = person.who)}>
                  {#if pic}<img class="avatar" src={pic} alt="" />{:else}<span class="avatar fallback">
                      {initials(person.heading ?? person.name)}
                    </span>{/if}
                  <span class="opp-meta">
                    <strong>{person.heading ?? person.name}</strong>
                    {#if person.detail}<small>{person.detail}</small>{/if}
                  </span>
                  <span class="check" aria-hidden="true">{picked ? '✓' : ''}</span>
                </button>
              {/each}
              {#if selected.solo}
                {@const picked = opponentWho === '__solo__'}
                <button type="button" class="opp-card" class:selected={picked} aria-pressed={picked} onclick={() => (opponentWho = '__solo__')}>
                  <span class="avatar fallback" aria-hidden="true">AI</span>
                  <span class="opp-meta">
                    <strong>Solo practice</strong>
                    <small>Play against the computer · free</small>
                  </span>
                  <span class="check" aria-hidden="true">{picked ? '✓' : ''}</span>
                </button>
              {/if}
            </div>
          </section>

          {#if selected.hasQuick && opponentWho !== '__solo__'}
            <section class="step" aria-label="Game mode">
              <h3>3. Mode</h3>
              <div class="mode-row">
                <button
                  type="button"
                  class="mode-btn"
                  class:selected={boardMode === 'live'}
                  aria-pressed={boardMode === 'live'}
                  onclick={() => (boardMode = 'live')}
                >
                  <strong>Play live board</strong>
                  <small>Move pieces directly · 1–2 min/round</small>
                </button>
                <button
                  type="button"
                  class="mode-btn"
                  class:selected={boardMode === 'quick'}
                  aria-pressed={boardMode === 'quick'}
                  onclick={() => (boardMode = 'quick')}
                >
                  <strong>Quick game</strong>
                  <small>Short café break · {fmtDuration(selected.activity.minutes)}</small>
                </button>
              </div>
            </section>
          {/if}
        {/if}
      {/if}

      {#if error}<p class="error" role="alert">{error}</p>{/if}

      <div class="launch-footer">
        <button type="button" class="launch-btn" disabled={!canLaunch} onclick={launch}>
          {launching ? 'Starting…' : ctaLabel}
        </button>
      </div>
    </div>
  {:else}
    <p class="empty-note">There are no games available to start here right now.</p>
  {/if}
</Pop>

<style>
  .launcher {
    display: grid;
    gap: 0.65rem;
  }
  .step {
    display: grid;
    gap: 0.32rem;
  }
  .step-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h3 {
    margin: 0;
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .seat-count {
    font-size: var(--t-xs);
    color: var(--sodium);
    font-weight: 600;
  }
  .game-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: 0.35rem;
  }
  .game-card,
  .opp-card,
  .mode-btn {
    text-align: left;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 0.4rem 0.56rem;
    font: inherit;
    cursor: pointer;
    transition:
      border-color 0.12s ease,
      background 0.12s ease;
  }
  .game-card:hover:enabled,
  .opp-card:hover:enabled,
  .mode-btn:hover:enabled {
    border-color: var(--sodium);
  }
  .game-card.selected,
  .opp-card.selected,
  .mode-btn.selected {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .game-card strong,
  .mode-btn strong {
    display: block;
    font-size: var(--t-sm);
  }
  .game-card small,
  .mode-btn small {
    display: block;
    margin-top: 0.15rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .opp-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
    gap: 0.35rem;
  }
  .opp-card {
    display: flex;
    align-items: center;
    gap: 0.48rem;
    width: 100%;
    min-height: var(--btn-min-h, 2.2rem);
  }
  .opp-card:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .avatar {
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
  }
  .avatar.fallback {
    display: grid;
    place-items: center;
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
  }
  .opp-meta {
    flex: 1;
    min-width: 0;
  }
  .opp-meta strong {
    display: block;
    font-size: var(--t-sm);
  }
  .opp-meta small {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .check {
    color: var(--sodium);
    font-weight: 800;
    width: 1.2rem;
    text-align: center;
  }
  .friend-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.4rem 0.65rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    font-size: var(--t-sm);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .stepper button {
    width: 2rem;
    height: 2rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .stepper button:disabled {
    opacity: 0.4;
  }
  .mode-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 0.35rem;
  }
  .launch-footer {
    display: flex;
    justify-content: flex-end;
    padding-top: 0.15rem;
  }
  .launch-btn {
    width: auto;
    min-width: 9.5rem;
    min-height: var(--btn-min-h, 2.2rem);
    padding: 0.36rem 1.05rem;
    border-radius: 9px;
    border: 0;
    background: var(--sodium);
    color: #1c2029;
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 750;
    cursor: pointer;
  }
  .launch-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .empty-note {
    margin: 0.2rem 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .error {
    margin: 0;
    font-size: var(--t-xs);
    color: #f3a4a0;
  }
</style>
