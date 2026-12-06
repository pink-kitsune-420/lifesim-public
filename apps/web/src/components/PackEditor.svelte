<script lang="ts">
  import { boardFromPack, renderBoard, packToMod } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import GameBoard from './GameBoard.svelte';
  let { source }: { source: unknown } = $props();
  let draft = $state(''),
    active = $state(false),
    preview = $state(false),
    notice = $state('');
  const parsed = $derived.by(() => {
    try {
      return packToMod(JSON.parse(draft));
    } catch {
      return null;
    }
  });
  let boardId = $state('');
  const definitions = $derived(parsed?.ok ? parsed.pack.boards : []);
  const definition = $derived(definitions.find((d) => d.id === boardId) ?? definitions[0]);
  const rules = $derived(definition ? boardFromPack(definition) : undefined);
  let position = $state<ReturnType<ReturnType<typeof boardFromPack>['initial']>>();
  function edit() {
    draft = JSON.stringify(source, null, 2);
    active = true;
    preview = false;
    notice = '';
  }
  function restart() {
    position = rules?.initial();
    preview = true;
  }
  function apply(key: string) {
    if (!position || !rules) return;
    const move = rules.moves(position).find((m) => m.from + ':' + m.to === key);
    if (move) position = rules.play(position, move);
  }
  const board = $derived(
    rules && position
      ? renderBoard(
          rules,
          position,
          rules.moves(position).map((m) => ({ ...m, key: m.from + ':' + m.to })),
          position.result
            ? rules.endings[position.result].replaceAll('{name}', 'Seat two')
            : position.turn === 'red'
              ? 'Seat one to play.'
              : 'Seat two to play.',
        )
      : null,
  );
  function download() {
    if (!parsed?.ok) return;
    const url = URL.createObjectURL(new Blob([draft], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = parsed.mod.id + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function install() {
    notice = (await session.importPack(new Blob([draft], { type: 'application/json' })))
      ? 'Installed the edited pack.'
      : 'Could not install this pack.';
  }
</script>

{#if !active}<button type="button" onclick={edit}>Edit, preview or export pack</button>
{:else}
  <label>
    Pack JSON<textarea
      bind:value={draft}
      oninput={() => {
        preview = false;
        notice = '';
      }}
      rows="12"
      spellcheck="false"></textarea>
  </label>
  {#if !parsed}<p role="alert">Enter valid JSON.</p>{:else if !parsed.ok}<p role="alert">{parsed.errors.join(' · ')}</p>{/if}
  {#if definitions.length > 1}<label>
      Activity<select bind:value={boardId} onchange={() => (preview = false)}>
        {#each definitions as d}<option value={d.id}>{d.title}</option>{/each}
      </select>
    </label>{/if}
  {#if rules}<button type="button" onclick={restart}>{preview ? 'Restart preview' : 'Preview two local seats'}</button>{/if}
  {#if preview && board}<GameBoard {board} previewMove={apply} />{/if}
  <button type="button" disabled={!parsed?.ok} onclick={install}>Install edited pack</button>
  <button type="button" disabled={!parsed?.ok} onclick={download}>Export pack</button>
  <button type="button" onclick={() => (active = false)}>Close editor</button>
  {#if notice}<p role="status">{notice}</p>{/if}
{/if}

<style>
  textarea {
    display: block;
    width: 100%;
    max-width: 100%;
    font-family: monospace;
    font-size: 1rem;
  }
  button {
    margin: 0.25rem;
  }
</style>
