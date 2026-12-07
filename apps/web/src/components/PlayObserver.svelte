<script lang="ts">
  import { observer, timingLabels } from '../lib/observer.svelte';
</script>

<details data-observer-private>
  <summary>Playtest recorder{observer.enabled ? ' · Recording' : ''}</summary>
  <p>
    Keep an audit in this tab of game controls, typed gameplay text, world changes and AI replies. Download the JSON to review it. Clearing stops the
    recorder and erases the log in this tab.
  </p>
  <label>
    <input type="checkbox" checked={observer.enabled} onchange={(e) => observer.setEnabled(e.currentTarget.checked)} /> Record this playtest
  </label>
  <p>{observer.count} records</p>
  <button type="button" disabled={!observer.count} onclick={() => observer.download()}>Download playtest log</button>
  <button type="button" disabled={!observer.count && !observer.enabled} onclick={() => observer.clear()}>Clear log and stop</button>
  {#if Object.keys(observer.latestTimings).length}
    <details>
      <summary>Latest timings</summary>
      <dl>
        {#each Object.entries(timingLabels) as [key, label]}
          {@const ms = observer.latestTimings[key as keyof typeof timingLabels]}
          {#if ms !== undefined}<dt>{label}</dt>
            <dd>{ms} ms</dd>{/if}
        {/each}
      </dl>
    </details>
  {/if}
  {#if observer.count}
    <details>
      <summary>Recent dialogue</summary>
      <ol>
        {#each observer.dialogue as line}<li><strong>{line.by}</strong> ({line.source}) · {line.text}</li>{:else}<li>
            No dialogue recorded yet.
          </li>{/each}
      </ol>
    </details>
  {/if}
  {#if observer.notice}<p role="status">{observer.notice}</p>{/if}
</details>

<style>
  details {
    margin: 0.65rem 0;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  button {
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.4rem;
    margin: 0.25rem 0.4rem 0.25rem 0;
  }
</style>
