<script lang="ts">
  import { observer } from '../lib/observer.svelte';
  import { visibleNeeds } from '../lib/needs';
  import { workspace } from '../lib/workspace.svelte';
  import { fmtClock, money, WEEKDAYS, dayOf, weekdayOf, minuteOfDay } from '@lifesim/engine';
  import { carrySummary, pocketDeviceReport } from '@lifesim/bundled';
  import { resolvePins } from '../lib/pins';
  import { LOOK_ICONS, pauseNotes } from '../lib/pause';
  import { session } from '../lib/session.svelte';
  import { skyAt } from '../lib/sky';
  import { WORLD_VIEW_MODES, isTurnFriendlyWorldMode, ui } from '../lib/ui.svelte';
  import { worldMultiplayer } from '../lib/world/multiplayer-client';
  import { DAY_LENGTH_PRESETS, TIME_RATE_PRESETS, formatDayLengthLabel } from '../lib/world/world-clock';
  import type { ActionView } from '../lib/shortcuts';

  let { view }: { view: ActionView } = $props();

  let mpTick = $state(0);
  $effect(() => {
    return worldMultiplayer.onChange(() => {
      mpTick++;
    });
  });

  const mpClock = $derived.by(() => {
    mpTick;
    return {
      connected: worldMultiplayer.connected,
      isHost: worldMultiplayer.isHost,
      paused: worldMultiplayer.paused,
      rateMultiplier: worldMultiplayer.rateMultiplier,
      dayLengthMinutes: worldMultiplayer.dayLengthMinutes,
      fastForwardActive: worldMultiplayer.fastForwardActive,
      skipStatus: worldMultiplayer.skipStatus,
    };
  });

  /** A need shows as a chip in the TopBar only when pressing (below 35%). */
  const CHIP_BELOW = 35;

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const t = g.world.time;
    const weather = g.world.flags.weather as { id: string; label: string; line: string } | undefined;
    const mood = g.content.derived
      .all()
      .filter((d) => d.describe)
      .map((d) => ({ id: d.id, label: d.label, value: g.derived(me.id, d.id), word: d.describe!(g.derived(me.id, d.id)) }))[0];
    const needs = visibleNeeds(g, session.needSamples).sort((a, b) => a.priority - b.priority);
    const chips = needs.filter((n) => n.priority < CHIP_BELOW / 100).map((n) => ({ ...n, worse: n.trend === 'getting worse' }));
    const carry = carrySummary(g, me.id);
    const bagCount = carry.items.reduce((s, it) => s + it.qty, 0);
    const device = pocketDeviceReport(g, me.id);
    return {
      clock: fmtClock(t),
      day: `${WEEKDAYS[weekdayOf(t)]}, day ${dayOf(t) + 1}`,
      weather,
      money: money(g.stat(me.id, 'money')),
      bagCount,
      overloaded: carry.loadLevel === 'overloaded' || carry.loadLevel === 'heavy',
      sky: skyAt(minuteOfDay(t), weather?.id),
      mood,
      chips,
      look: g.look().look,
      device,
      unseen: pauseNotes(g).filter((n) => n.opens !== 'goals' && !session.seen.includes(n.key)).length,
      pins: session.pinPlacement === 'topbar' && session.pins.length ? resolvePins(view.catalog, session.pins) : [],
    };
  });

  const statsOpenOnDesktop = $derived(!ui.narrow && !!workspace.data.panels.find((p) => p.id === 'life.stats')?.open);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<header class="top" style:--sky-top={v.sky.top} style:--sky-horizon={v.sky.horizon} style:--sky-ink={v.sky.ink}>
  <div class="when">
    <span class="clock" data-testid="topbar-clock">{v.clock}</span>
    <span class="day" data-testid="topbar-day">{v.day}</span>
    {#if v.weather}
      <span class="weather"><strong>{v.weather.label}</strong></span>
    {/if}
  </div>

  <div class="state">
    {#if v.mood}
      <span class="mood">
        {v.mood.label === 'Mood' ? 'Feeling' : v.mood.label}
        <strong>{v.mood.word}</strong>{#if session.showNumbers}<span class="num"> ({Math.round(v.mood.value)})</span>{/if}
      </span>
    {/if}
    {#if !statsOpenOnDesktop}
      <button
        class="status-control"
        aria-expanded={ui.narrow ? ui.pop?.kind === 'stats' : false}
        onclick={(e) => (ui.narrow ? ui.open('stats', e.currentTarget) : workspace.update('life.stats', { open: true }))}
      >
        Stats
      </button>
    {/if}
    {#each v.chips as c (c.id)}
      <button
        class="chip"
        class:crit={c.priority < 0.15}
        aria-expanded={ui.pop?.kind === 'need' && ui.pop.id === c.id}
        aria-label="{c.label}: {c.word}{c.worse ? ', getting worse' : ''}. Ways to fix it"
        onclick={(e) => ui.open('need', e.currentTarget, { id: c.id })}
      >
        {cap(c.word)}{#if session.showNumbers}&nbsp;{Math.round(c.value)}{/if}
      </button>
    {/each}
    {#each v.pins as p (p.id)}
      <button class="pin" title="Pinned shortcut" onclick={() => (ui.close(), void session.perform(p.option.key))}>
        <span aria-hidden="true">★</span>
        {p.label}
      </button>
    {/each}
    {#if session.multiplayerMirror}
      <span class="clock-pill active" title="Isolated Multiplayer session — local singleplayer save is preserved" data-testid="mp-mirror-badge">
        MP Sync
      </span>
      {#if mpClock.fastForwardActive}
        <span class="clock-pill ff" data-testid="mp-fast-forward-badge">Fast-Forward ~1h/s</span>
      {/if}
      <button
        type="button"
        class="clock-btn"
        class:active={session.readyToSkip}
        aria-pressed={session.readyToSkip}
        onclick={() => session.toggleReadyToSkip()}
        data-testid="mp-ready-skip-btn"
      >
        {session.readyToSkip ? 'Ready to Skip ✓' : 'Ready to Skip'}
      </button>
      {#if mpClock.isHost}
        <button
          type="button"
          class="clock-btn"
          class:active={mpClock.paused}
          onclick={() => worldMultiplayer.sendHostClockControl({ paused: !mpClock.paused })}
          data-testid="mp-host-pause-btn"
        >
          {mpClock.paused ? 'Resume' : 'Pause'}
        </button>
        {#each [1, 3, 10, 60] as rate (rate)}
          <button
            type="button"
            class="clock-btn"
            class:active={!mpClock.paused && mpClock.rateMultiplier === rate}
            onclick={() => worldMultiplayer.sendHostClockControl({ paused: false, rateMultiplier: rate })}
          >
            {rate}x
          </button>
        {/each}
      {/if}
    {:else}
      {#if isTurnFriendlyWorldMode(ui.worldViewMode)}
        <button
          type="button"
          class="clock-btn"
          class:active={session.clockConfig.realTimeInText}
          aria-pressed={session.clockConfig.realTimeInText}
          onclick={() => session.setClockConfig({ realTimeInText: !session.clockConfig.realTimeInText })}
          data-testid="sp-realtime-text-toggle"
        >
          Real-Time Clock
        </button>
      {/if}
      {#if session.isLiveClockActive()}
        <div class="clock-controls" role="group" aria-label="World time speed" data-testid="sp-clock-controls">
          {#each TIME_RATE_PRESETS as rate (rate)}
            {@const isPausedBtn = rate === 0}
            {@const activeBtn = isPausedBtn
              ? session.clockConfig.paused || session.clockConfig.rateMultiplier === 0
              : !session.clockConfig.paused && session.clockConfig.rateMultiplier === rate}
            <button
              type="button"
              class="clock-btn"
              class:active={activeBtn}
              aria-pressed={activeBtn}
              onclick={() => session.setClockConfig(isPausedBtn ? { paused: true } : { paused: false, rateMultiplier: rate })}
            >
              {isPausedBtn ? 'Pause' : `${rate}x`}
            </button>
          {/each}
          <select
            class="clock-select"
            aria-label="In-game day length"
            value={session.clockConfig.dayLengthMinutes}
            onchange={(e) => session.setClockConfig({ dayLengthMinutes: Number(e.currentTarget.value) || 120 })}
            data-testid="sp-day-length-select"
          >
            {#each DAY_LENGTH_PRESETS as mins (mins)}
              <option value={mins}>{formatDayLengthLabel(mins)}</option>
            {/each}
          </select>
          <button
            type="button"
            class="clock-btn"
            class:active={session.clockConfig.autoSkipWhenSleepingOrWorking}
            aria-pressed={session.clockConfig.autoSkipWhenSleepingOrWorking}
            title="Automatically fast-forward when sleeping or working"
            onclick={() =>
              session.setClockConfig({
                autoSkipWhenSleepingOrWorking: !session.clockConfig.autoSkipWhenSleepingOrWorking,
              })}
            data-testid="sp-autoskip-toggle"
          >
            Auto-Skip
          </button>
        </div>
      {/if}
    {/if}
    <div class="view-mode-switch" role="group" aria-label="World view mode" data-testid="view-mode-switcher">
      {#each WORLD_VIEW_MODES as m (m.id)}
        <button
          type="button"
          class="view-mode-btn"
          class:active={ui.worldViewMode === m.id}
          data-view-mode={m.id}
          aria-pressed={ui.worldViewMode === m.id}
          onclick={() => ui.setWorldViewMode(m.id)}
        >
          {m.label}
        </button>
      {/each}
    </div>
    <button type="button" class="status-control" onclick={() => ui.openMultiplayer()} data-testid="topbar-multiplayer-btn"> Multiplayer </button>
  </div>

  <div class="end">
    {#if observer.enabled}
      <button data-observer-private class="status-control" aria-label="Stop playtest recording" onclick={() => observer.setEnabled(false)}>
        Rec
      </button>
    {/if}
    <span class="wallet"><span class="visually-hidden">Money: </span>{v.money}</span>
    <button
      type="button"
      class="top-pill hub-btn"
      class:overloaded={v.overloaded}
      data-hub-btn="character"
      aria-label="Me (character sheet, stats, health, bag and life)"
      title="Me — Stats, Health, Bag, People & Life"
      onclick={(e) => ui.openHub('character', 'me', e.currentTarget)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
      <span class="pause-label">Me</span>
    </button>
    {#if v.device.activeDevice}
      {@const dev = v.device.activeDevice}
      {@const devLabel = dev.shortLabel ?? v.look.title}
      <button
        type="button"
        class="top-pill hub-btn device-btn"
        data-hub-btn="device"
        aria-label="{devLabel} (interactive in-world device){v.unseen ? `, ${v.unseen} new` : ''}"
        title="{dev.label} — Messages, Feed, Bank & Apps"
        onclick={(e) => ui.openDevice('home', e.currentTarget)}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d={dev.frame === 'ledger' || dev.frame === 'grimoire' ? LOOK_ICONS.bag : (LOOK_ICONS[v.look.icon] ?? LOOK_ICONS.phone)} />
        </svg>
        <span class="pause-label">{devLabel}</span>
        {#if v.unseen}<span class="badge" aria-hidden="true">{v.unseen}</span>{/if}
      </button>
    {/if}
    <button
      type="button"
      class="pause"
      data-hub-btn="settings"
      aria-label="Settings (pause screen)"
      title="Settings — Save/Load, Display, AI & Mods, Story Director & Pictures"
      onclick={(e) => ui.openHub('settings', 'settings', e.currentTarget)}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4" />
      </svg>
      <span class="pause-label">Settings</span>
    </button>
  </div>
</header>

<style>
  .top {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.4rem 0.9rem;
    padding: 0.45rem 1.25rem;
    color: var(--sky-ink);
    background: linear-gradient(180deg, var(--sky-top), var(--sky-horizon));
    transition: background 1.2s ease;
  }
  .when {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    min-width: 0;
  }
  .clock {
    font-family: var(--story);
    font-weight: 600;
    font-size: 1.75rem;
    line-height: 1;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .day {
    font-weight: 700;
    font-size: var(--t-sm);
    white-space: nowrap;
  }
  .weather {
    font-size: var(--t-sm);
    white-space: nowrap;
  }
  .state {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    min-width: 0;
  }
  .mood {
    font-size: var(--t-xs);
    white-space: nowrap;
  }
  .status-control {
    color: inherit;
    border: 1px solid color-mix(in srgb, var(--ink-on-accent) 35%, transparent);
    border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.25);
    font-size: var(--t-xs);
    font-weight: 700;
    min-height: 2rem;
    padding: 0 0.65rem;
  }
  .chip {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0 0.7rem;
    min-height: 2rem;
    border-radius: var(--r-pill);
    border: 0;
    background: var(--sunken);
    color: var(--sodium);
    white-space: nowrap;
  }
  .chip.crit {
    color: var(--bad);
  }
  .pin {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0 0.65rem;
    min-height: 2rem;
    border-radius: var(--r-pill);
    border: 1px solid color-mix(in srgb, var(--ink-on-accent) 35%, transparent);
    background: rgb(255 255 255 / 0.45);
    color: var(--ink-on-accent);
    white-space: nowrap;
  }
  .end {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }
  .wallet {
    font-weight: 700;
    font-size: 1.05rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .pause,
  .top-pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-weight: 700;
    font-size: var(--t-sm);
    color: var(--paper);
    background: var(--sunken);
    border: 1px solid color-mix(in srgb, var(--line) 65%, transparent);
    border-radius: var(--r-md);
    padding-inline: 0.72rem;
    min-height: 2.35rem;
  }
  .hub-btn.overloaded {
    outline: 2px solid var(--warn);
    outline-offset: -2px;
  }
  .badge {
    position: absolute;
    top: -3px;
    right: -3px;
    min-width: 18px;
    height: 18px;
    border-radius: 9px;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-size: 11px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.35);
  }
  .view-mode-switch {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    padding: 2px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .view-mode-btn {
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    font-size: 0.7rem;
    padding: 0.2rem 0.42rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .view-mode-btn:focus-visible {
    outline: 2px solid #f8fafc;
    outline-offset: 1px;
  }
  .view-mode-btn.active {
    background: #f8fafc;
    color: #0f172a;
    font-weight: 600;
  }
  .clock-controls {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.24);
    border: 1px solid rgba(255, 255, 255, 0.2);
  }
  .clock-btn,
  .clock-pill {
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.22);
    color: inherit;
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.16rem 0.45rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .clock-btn.active,
  .clock-pill.active {
    background: #f8fafc;
    color: #0f172a;
    border-color: #f8fafc;
  }
  .clock-pill.ff {
    background: #fbbf24;
    color: #0f172a;
    border-color: #fbbf24;
  }
  .clock-select {
    border: 0;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.45);
    color: inherit;
    font-size: 0.7rem;
    padding: 0.14rem 0.35rem;
    cursor: pointer;
  }
  @media (max-width: 860px) {
    .top {
      padding: 0.34rem 0.6rem;
      padding-top: calc(0.36rem + env(safe-area-inset-top));
      gap: 0.25rem 0.42rem;
      box-shadow: 0 2px 10px rgb(0 0 0 / 0.16);
    }
    .clock {
      font-size: 1.15rem;
    }
    .day {
      font-size: 0.74rem;
    }
    .end {
      order: 2;
      gap: 0.3rem;
      margin-left: auto;
      flex-wrap: nowrap;
      justify-content: flex-end;
    }
    .wallet {
      font-size: 0.88rem;
    }
    .state {
      order: 3;
      width: 100%;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 0.34rem;
      padding-inline: 0.1rem 0.85rem;
      -webkit-mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 1.25rem), transparent 100%);
      mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 1.25rem), transparent 100%);
    }
    .state::-webkit-scrollbar {
      display: none;
    }
    .status-control,
    .chip,
    .pin,
    .view-mode-switch,
    .clock-controls,
    .clock-btn,
    .clock-pill {
      flex: 0 0 auto;
    }
    .status-control,
    .chip,
    .pin {
      min-height: 2.3rem;
    }
    .pause,
    .top-pill {
      padding-inline: 0.55rem;
      gap: 0.24rem;
      min-height: 2.25rem;
      font-size: 0.78rem;
    }
  }
  @media (max-width: 520px) {
    .when {
      flex-direction: row;
      align-items: baseline;
      gap: 0.4rem;
    }
    .weather {
      display: none;
    }
    .pause,
    .top-pill {
      padding-inline: 0.5rem;
      min-width: 2.5rem;
      min-height: 2.5rem;
      justify-content: center;
      gap: 0;
    }
    .pause .pause-label,
    .top-pill .pause-label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .pause svg,
    .top-pill svg {
      width: 16px;
      height: 16px;
    }
  }
</style>
