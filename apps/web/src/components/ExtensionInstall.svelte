<script lang="ts">
  import { readExtension, type Extension } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  let draft = $state<Extension | null>(null),
    message = $state(''),
    error = $state('');
  async function review(e: Event) {
    draft = null;
    error = '';
    message = '';
    const input = e.currentTarget as HTMLInputElement,
      file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 65536) throw Error('Use an extension file of at most 64 KiB.');
      draft = readExtension(JSON.parse(await file.text()));
    } catch (err) {
      error = (err as Error).message;
    } finally {
      input.value = '';
    }
  }
  function install() {
    if (!draft) return;
    try {
      session.installExtension(draft);
      message = 'Installed ' + draft.name + '.';
      draft = null;
    } catch (err) {
      error = (err as Error).message;
    }
  }
</script>

<details>
  <summary>Install a code extension</summary>
  <label>Extension file <input type="file" accept=".json,application/json" onchange={review} /></label>
  {#if draft}
    <h3>{draft.name} · {draft.version}</h3>
    <p>{draft.author} · {draft.license}</p>
    <p>{draft.description}</p>
    <p>
      Permissions requested: read and update its own match registers, and return one declared outcome with up to five fun. Each input can execute up
      to 512 instructions. LifeSim also awards a little Intelligence for completing an activity after three or more inputs.
    </p>
    <button type="button" onclick={install}>Install and enable this extension</button>
    <button type="button" onclick={() => (draft = null)}>Cancel</button>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}{#if message}<p role="status">{message}</p>{/if}
</details>
