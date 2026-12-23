<script lang="ts">
  import { hudOverlayHooksOf, subscribeHudOverlayHooks, type HudOverlayWidget } from '../lib/rig3d/mod-hooks';

  let {
    surface,
    actorId = undefined,
    age = 24,
  }: {
    surface: 'studio' | 'world';
    actorId?: string;
    age?: number;
  } = $props();

  let hookRev = $state(0);
  let widgets = $state<HudOverlayWidget[]>([]);
  let manualExpand = $state<boolean | null>(null);

  let isCompactViewport = $state(false);

  $effect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 640px), (max-height: 450px)');
    const sync = () => {
      isCompactViewport = mq.matches;
    };
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  });

  const studioCollapsed = $derived(
    surface === 'studio' && manualExpand === null && (isCompactViewport || widgets.every((w) => !w.valuePct || w.valuePct <= 0)),
  );
  const isCollapsed = $derived(surface === 'studio' && (manualExpand === false || studioCollapsed));

  function toggleCollapse() {
    manualExpand = isCollapsed;
  }

  function refreshWidgets() {
    const hooks = hudOverlayHooksOf({ surface, actorAge: age });
    const next: HudOverlayWidget[] = [];
    for (const hook of hooks) {
      try {
        const w = hook.sample({ actorId, mode: surface, age });
        if (w) next.push(w);
      } catch {
        // Isolate external widget sampling errors
      }
    }
    widgets = next;
  }

  $effect(() => {
    void hookRev;
    void surface;
    void actorId;
    void age;
    refreshWidgets();
    const unsub = subscribeHudOverlayHooks(() => {
      hookRev += 1;
    });
    const timer = setInterval(refreshWidgets, 90);
    return () => {
      unsub();
      clearInterval(timer);
    };
  });
</script>

{#if widgets.length > 0}
  <div class="mod-hud-stack" class:collapsed={isCollapsed} data-surface={surface} role="status" aria-live="polite" data-testid="mod-hud-overlay">
    {#each widgets as widget (widget.id)}
      {#if isCollapsed}
        <button type="button" class="mod-hud-pill" data-tone={widget.tone ?? 'accent'} onclick={toggleCollapse} title="Expand overlay">
          <span>{widget.label.split('&')[0]?.trim() || widget.label}</span>
          <strong>{widget.valueText ?? `${Math.round(widget.valuePct ?? 0)}%`}</strong>
          <span class="mod-hud-chevron">▾</span>
        </button>
      {:else}
        <div class="mod-hud-card" data-tone={widget.tone ?? 'accent'}>
          <div class="mod-hud-head">
            <span class="mod-hud-label">{widget.label}</span>
            <div class="mod-hud-head-right">
              {#if widget.valueText}
                <strong class="mod-hud-value">{widget.valueText}</strong>
              {:else if typeof widget.valuePct === 'number'}
                <strong class="mod-hud-value">{Math.round(widget.valuePct)}%</strong>
              {/if}
              {#if surface === 'studio'}
                <button type="button" class="mod-hud-toggle" onclick={toggleCollapse} aria-label="Collapse overlay">▴</button>
              {/if}
            </div>
          </div>
          {#if typeof widget.valuePct === 'number'}
            <div class="mod-hud-bar-track">
              <div class="mod-hud-bar-fill" style:width={`${Math.max(0, Math.min(100, widget.valuePct))}%`}></div>
            </div>
          {/if}
          {#if widget.subtitle}
            <div class="mod-hud-sub">{widget.subtitle}</div>
          {/if}
          {#if widget.badges && widget.badges.length > 0}
            <div class="mod-hud-badges">
              {#each widget.badges as badge, idx (idx)}
                <span class="mod-hud-badge">{badge}</span>
              {/each}
            </div>
          {/if}
          {#if widget.actions && widget.actions.length > 0}
            <div class="mod-hud-actions">
              {#each widget.actions as act (act.id)}
                <button type="button" class="mod-hud-btn" onclick={act.onClick}>{act.label}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .mod-hud-stack {
    position: absolute;
    right: 0.75rem;
    bottom: 0.75rem;
    z-index: 12;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    width: min(252px, calc(100% - 1.5rem));
    pointer-events: none;
  }
  .mod-hud-stack[data-surface='studio'] {
    top: 4.85rem;
    left: 0.6rem;
    right: auto;
    bottom: auto;
    width: min(232px, calc(100% - 1.2rem));
  }
  .mod-hud-stack[data-surface='studio'].collapsed {
    width: auto;
  }
  .mod-hud-pill {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.28rem 0.58rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(15, 20, 32, 0.78);
    backdrop-filter: blur(8px);
    color: #e2e8f0;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
  }
  .mod-hud-pill:hover {
    border-color: rgba(244, 114, 182, 0.55);
  }
  .mod-hud-chevron {
    opacity: 0.75;
  }
  .mod-hud-head-right {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
  }
  .mod-hud-toggle {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 5px;
    color: #cbd5e1;
    font-size: 0.64rem;
    line-height: 1;
    padding: 0.14rem 0.28rem;
    cursor: pointer;
  }
  .mod-hud-card {
    pointer-events: auto;
    background: rgba(15, 20, 32, 0.84);
    backdrop-filter: blur(8px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 10px;
    padding: 0.5rem 0.65rem;
    color: #eef2ff;
    font-size: 0.75rem;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  }
  .mod-hud-card[data-tone='peak'] {
    border-color: rgba(244, 114, 182, 0.72);
    box-shadow: 0 6px 22px rgba(244, 114, 182, 0.25);
  }
  .mod-hud-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.28rem;
  }
  .mod-hud-label {
    font-weight: 600;
    letter-spacing: 0.01em;
    color: #e2e8f0;
  }
  .mod-hud-value {
    font-variant-numeric: tabular-nums;
    color: #f8fafc;
  }
  .mod-hud-bar-track {
    width: 100%;
    height: 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
    margin-bottom: 0.28rem;
  }
  .mod-hud-bar-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #38bdf8, #a78bfa, #f472b6);
    transition: width 80ms linear;
  }
  .mod-hud-card[data-tone='warm'] .mod-hud-bar-fill {
    background: linear-gradient(90deg, #fb923c, #f43f5e);
  }
  .mod-hud-card[data-tone='cool'] .mod-hud-bar-fill {
    background: linear-gradient(90deg, #2dd4bf, #60a5fa);
  }
  .mod-hud-card[data-tone='peak'] .mod-hud-bar-fill {
    background: linear-gradient(90deg, #f472b6, #fb7185, #fde047);
  }
  .mod-hud-sub {
    color: #cbd5e1;
    font-size: 0.7rem;
    line-height: 1.25;
  }
  .mod-hud-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.3rem;
  }
  .mod-hud-badge {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 999px;
    padding: 0.1rem 0.42rem;
    font-size: 0.66rem;
    color: #f1f5f9;
  }
  .mod-hud-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-top: 0.35rem;
  }
  .mod-hud-btn {
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.09);
    color: #f8fafc;
    border-radius: 6px;
    padding: 0.16rem 0.45rem;
    font-size: 0.68rem;
    cursor: pointer;
  }
  .mod-hud-btn:hover {
    background: rgba(255, 255, 255, 0.18);
  }
  @media (max-width: 640px), (max-height: 450px) {
    .mod-hud-stack[data-surface='studio'] {
      top: auto;
      bottom: 0.45rem;
      left: 0.45rem;
      width: min(210px, calc(100% - 0.9rem));
    }
    .mod-hud-stack[data-surface='studio'].collapsed {
      width: auto;
    }
    .mod-hud-pill {
      min-height: 36px;
      padding: 0.35rem 0.72rem;
    }
    .mod-hud-toggle,
    .mod-hud-btn {
      min-height: 36px;
      padding: 0.3rem 0.6rem;
    }
  }
</style>
