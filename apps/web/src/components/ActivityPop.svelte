<script lang="ts">
  import { untrack } from 'svelte';
  import { fmtDuration, type SharedActivity } from '@lifesim/engine';
  import { previewAvatar } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import Pop from './Pop.svelte';

  let { activity: current }: { activity?: SharedActivity } = $props();
  const originalPlace = untrack(() => session.game!.player.location);
  const activity = $derived.by(() => {
    session.version;
    return session.game!.player.location === originalPlace ? current : undefined;
  });
  // Keep a visible explanation if a companion leaves while the picker is open.
  const originallyHere = untrack(() => activity?.companions ?? []);
  const departed = $derived(originallyHere.filter((p) => !activity?.companions.some((current) => current.who === p.who)));
  let starting = $state(false);
  let error = $state('');
  const place = $derived(session.game!.place(session.game!.player.location).name);

  async function choose(key: string) {
    if (starting) return;
    starting = true;
    try {
      const result = await session.perform(key);
      if (result.ok) ui.close();
      else {
        error = result.reason ?? 'This activity is no longer available.';
        starting = false;
      }
    } catch (e) {
      starting = false;
      throw e;
    }
  }
</script>

<Pop
  title={activity ? (activity.pickerTitle ?? activity.label + ' with whom?') : 'Activity unavailable'}
  sub={activity
    ? [place, activity.price, activity.pickerTime ?? activity.timeLabel ?? fmtDuration(activity.minutes)].filter(Boolean).join(' · ')
    : undefined}
>
  {#if activity}
    <ul>
      {#each activity.companions as person (person.key)}
        {@const pic = previewAvatar(session.game!, person.who)}
        <li>
          <button disabled={starting || !person.enabled} onclick={() => choose(person.key)}>
            {#if pic}<img src={pic} alt="" />{/if}
            <span>
              <strong>{person.heading ?? person.name}</strong>
              {#if person.detail}<small>{person.detail}</small>{/if}
              {#if person.history}<small>{person.history}</small>{/if}
              {#if !person.enabled}<small>{person.reason}</small>{/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {:else}<p>There’s nobody here to do that with right now.</p>{/if}
  {#if activity && departed.length}
    <p role="status">{departed.map((p) => p.name).join(', ')} — no longer available here.</p>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
</Pop>

<style>
  ul {
    display: grid;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    min-height: 2.75rem;
    text-align: left;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.6rem 0.8rem;
  }
  button:hover:enabled {
    border-color: var(--sodium);
  }
  button:disabled,
  small {
    color: var(--muted);
  }
  img {
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    object-fit: cover;
  }
  small {
    margin-top: 0.15rem;
    display: block;
  }
</style>
