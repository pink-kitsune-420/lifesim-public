<script lang="ts">
  import ActionButton from './ActionButton.svelte';
  import { fmtDuration, type SharedActivity } from '@lifesim/engine';
  import { activityPicture } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  import { activityPin, pinnedActivity } from '../lib/shortcuts';
  import { MAX_PINS } from '../lib/pins';
  let {
    choices,
    place,
    companion,
    shortcut,
    pinning = false,
    showArt = true,
    compact = false,
  }: {
    compact?: boolean;
    showArt?: boolean;
    shortcut?: number;
    pinning?: boolean;
    choices: SharedActivity[];
    place: string;
    companion?: string;
  } = $props();
  let starting = $state(false);
  let message = $state('');
  const busy = $derived.by(() => {
    session.version;
    return !!session.game?.pending;
  });

  async function select(a: SharedActivity, from: HTMLButtonElement) {
    if (!companion) {
      ui.open('activity', from, { id: a.id });
      return;
    }
    const option = a.companions[0];
    if (!option?.enabled || busy || starting) return;
    starting = true;
    try {
      const result = await session.perform(option.key);
      message = result.ok ? '' : (result.reason ?? 'This activity is no longer available.');
    } finally {
      starting = false;
    }
  }
</script>

<div class="activities" class:compact role="group" aria-label={companion ? `With ${companion} at ${place}` : `Activities at ${place}`}>
  {#if companion && !compact}<p class="with">With {companion} at {place}</p>{/if}
  <div class="choices">
    {#each choices as a (a.id)}
      {@const option = a.companions[0]}
      {@const picture = a.illustration && activityPicture(session.game!, a.illustration)}
      <div class="choice">
        <ActionButton
          label={a.label + (companion ? '' : a.soloAction ? ' with…' : '…')}
          detail={a.price + ' · ' + (a.timeLabel ?? fmtDuration(a.minutes))}
          note={companion && !option?.enabled ? option?.reason : undefined}
          picture={showArt && !session.hidePictures ? picture : undefined}
          icon={showArt && !session.hidePictures ? a.icon : undefined}
          {shortcut}
          picker={!companion}
          disabled={!!companion && (!option?.enabled || busy || starting)}
          select={(from) => select(a, from)}
        />
        {#if pinning}
          {@const pin = session.pins.find((p) => pinnedActivity(p)?.id === a.id)}
          <button
            class="star"
            aria-pressed={!!pin}
            aria-label={(pin ? 'Unpin ' : 'Pin ') + a.label}
            disabled={!pin && session.pins.length >= MAX_PINS}
            onclick={() => session.togglePin(pin ?? activityPin(a))}
          >
            {pin ? '★' : '☆'}
          </button>
        {/if}
      </div>
    {/each}
  </div>
  {#if message}<p role="alert">{message}</p>{/if}
</div>

<style>
  .activities {
    width: 100%;
    min-width: 0;
  }
  .choices {
    display: grid;
    gap: 0.4rem;
  }
  .choice {
    display: flex;
    gap: 0.4rem;
    min-width: 0;
  }
  .star {
    width: 2.75rem;
    min-height: 2.75rem;
    flex: none;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: transparent;
    color: var(--muted);
    font-size: 1.25rem;
  }
  .star[aria-pressed='true'] {
    color: var(--sodium);
  }
  .activities.compact .choices {
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
    padding-block: 0.25rem;
  }
  .with {
    font-size: var(--t-xs);
    color: var(--muted);
    margin: 0.25rem 0;
  }
  :global(.dialog) .choices,
  :global(.activity-strip) .choices {
    grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
  }
</style>
