<script lang="ts">
  import { inHandOf } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import type { HandsState } from '../../lib/world/hands.svelte';

  // What is in somebody's hands, and what can be done with it. Without `hands` there is nowhere to point at: then the
  // same things are done with words, and a spot is found for them.
  let { hands }: { hands?: HandsState } = $props();

  const now = $derived(hands?.now ?? null);
  const item = $derived.by(() => {
    session.version;
    const { game } = session;
    const id = !hands && game ? inHandOf(game) : null;
    return id && { id, label: game!.content.items.get(id)?.label ?? id };
  });
  const how = $derived(
    !now
      ? ''
      : now.phase === 'setting'
        ? 'Setting it down.'
        : now.heavy
          ? 'Too heavy to lift. Drag it.'
          : now.phase === 'by-hand'
            ? 'Let go to put it there, or flick to throw.'
            : now.aiming
              ? 'Point to where it should land, or hold on to throw further. Let go to throw.'
              : now.two
                ? 'You carry it in both arms.'
                : '',
  );
  const press = (key: string) => (e: KeyboardEvent, on: () => void) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat || key === 'again') on();
  };
  const turn = (way: 1 | -1) => ({
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      hands?.turn(way);
    },
    onpointerup: () => hands?.turn(0),
    onpointercancel: () => hands?.turn(0),
    onkeydown: (e: KeyboardEvent) => press('once')(e, () => hands?.turn(way)),
    onkeyup: () => hands?.turn(0),
    onblur: () => hands?.turn(0),
  });
  let wound = false;
  const wind = () => {
    wound = true;
    hands?.windUp();
  };
  const loose = () => {
    if (wound) hands?.throwIt();
    wound = false;
  };
  const calm = () => {
    if (wound) hands?.calmDown();
    wound = false;
  };
  const say = (key: string) => void session.perform(key);
</script>

{#if now && hands}
  <div class="prompt hands" class:aiming={now.aiming} data-testid="hands-hud" role="group" aria-label="In your hands">
    <span>
      <strong>{now.label}</strong>
      <small>{now.kg} kg{how ? `. ${how}` : ''}</small>
    </span>
    {#if now.phase === 'carried'}
      <div class="does">
        <button type="button" class="primary" onclick={() => hands.setDown()}><span class="kbd" aria-hidden="true">[F]</span> Set down</button>
        <button
          type="button"
          title="Hold, pull to where it should land, and let go"
          onpointerdown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            wind();
          }}
          onpointerup={loose}
          onpointercancel={calm}
          onkeydown={(e) => press('once')(e, wind)}
          onkeyup={(e) => (e.key === 'Enter' || e.key === ' ') && loose()}
          onblur={calm}
          onclick={(e) => {
            // Pressed by a screen reader, which never holds anything down.
            if (e.detail !== 0 || wound || !hands.now) return;
            wind();
            loose();
          }}
        >
          <span class="kbd" aria-hidden="true">[Z]</span> Throw
        </button>
        <button type="button" onclick={() => hands.stow()}>
          <span class="kbd" aria-hidden="true">[V]</span> <span class="long">Put in bag</span><span class="short">Bag</span>
        </button>
        <button type="button" aria-label="Turn left (hold)" title="Hold to turn" {...turn(1)}>
          <span class="kbd" aria-hidden="true">[Q]</span> ↺
        </button>
        <button type="button" aria-label="Turn right (hold)" title="Hold to turn" {...turn(-1)}>
          <span class="kbd" aria-hidden="true">[R]</span> ↻
        </button>
        <button type="button" aria-label="Hold it higher" title="Higher (Page Up)" onclick={() => hands.raise(0.12)}>▲</button>
        <button type="button" aria-label="Hold it lower" title="Lower (Page Down)" onclick={() => hands.raise(-0.12)}>▼</button>
      </div>
    {/if}
  </div>
{:else if item}
  <div class="prompt hands words" data-testid="hands-hud" role="group" aria-label="In your hands">
    <span><small>In your hands</small><strong>{item.label}</strong></span>
    <div class="does">
      <button type="button" class="primary" onclick={() => say(`core-life.put-down||${item.id}`)}>Set down</button>
      <button type="button" onclick={() => say('core-life.throw||')}>Throw</button>
      <button type="button" onclick={() => say('core-life.stow||')}>Put in bag</button>
    </div>
  </div>
{/if}

<style>
  .hands {
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.45rem 0.9rem;
    max-width: 100%;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--glass-border-accent);
    border-radius: var(--r-md);
    background: var(--glass-bg-live);
    color: var(--paper);
    font-size: 0.82rem;
    box-shadow: var(--glass-live-shadow);
  }
  small {
    display: block;
    color: var(--muted);
  }
  .does {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.35rem;
  }
  button {
    min-height: 36px;
    padding: 0.28rem 0.68rem;
    border: 1px solid var(--glass-border);
    border-radius: var(--r-pill);
    background: var(--glass-bg-strong);
    color: var(--paper);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    touch-action: none;
    user-select: none;
  }
  button:hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  .kbd {
    font-size: 0.7rem;
    font-weight: 800;
    opacity: 0.75;
  }
  @media (pointer: coarse) {
    .kbd {
      display: none;
    }
    button {
      min-height: 44px;
      min-width: 44px;
    }
  }
  .short {
    display: none;
  }
  /* While they aim, the line matters more than the panel. */
  .aiming {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }
  .aiming small {
    color: #fff;
  }
  .aiming > span {
    padding: 0.1rem 0.5rem;
    border-radius: 0.5rem;
    background: rgb(20 16 20 / 0.72);
  }
  .aiming .does > :not(:nth-child(2)) {
    visibility: hidden;
  }
  /* On a phone it goes from edge to edge, above the day's hints, with everything in one row. */
  @media (max-width: 640px) {
    .hands {
      align-self: flex-end;
      gap: 0.3rem;
      width: max-content;
      max-width: calc(100% + 5.6rem);
      margin-bottom: 3.1rem;
      padding: 0.35rem 0.4rem;
      font-size: 0.76rem;
    }
    .hands > span {
      display: flex;
      gap: 0.5rem;
      align-items: baseline;
    }
    .does {
      flex-wrap: nowrap;
      gap: 0.25rem;
    }
    .does button {
      min-width: 2.35rem;
      padding: 0.28rem 0.5rem;
      font-size: 0.72rem;
    }
    .words {
      align-self: center;
      margin-bottom: 0;
    }
    .words .does button {
      min-width: 2.75rem;
    }
    .long {
      display: none;
    }
    .short {
      display: inline;
    }
  }
</style>
