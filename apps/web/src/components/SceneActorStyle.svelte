<script lang="ts">
  import { styleLibrary, type StylePack } from '@lifesim/images';
  import { isPixelShaderStyle } from '../lib/rig3d/flat-anime-uniforms';
  import { actorStyle, pixelFinish, shaders, vectorMode, type Layer } from '../lib/scene2d/project';
  import { ensembles, partKeys, partNames, partOptions } from '../lib/rig2d/vector-parts';
  let { layer, scene, edit, update }: { scene?: StylePack; update: (patch: Partial<Layer>) => void; layer: Layer; edit: () => void } = $props();
  const library = styleLibrary();
  const pack = $derived(actorStyle(layer));
  const model = $derived(layer.mode === 'model');
  const selected = $derived(!pack ? '' : (library.find((item) => JSON.stringify(item) === JSON.stringify(pack))?.label ?? 'custom'));
  const kit = $derived(Object.entries(ensembles).find(([, parts]) => partKeys.every((k) => parts[k] === layer.parts[k]))?.[0] ?? '');
  let expanded = $state(false);
  function choose(value: string) {
    const item = library.find((s) => s.label === value);
    const key = model ? 'style3D' : 'style2D';
    update({ [key]: item ? structuredClone(item) : undefined });
  }
</script>

<div class="local" role="group" aria-label="Actor style">
  <span class="local-head">Actor style <small>overrides the scene art direction</small></span>
  {#if model}
    <label>
      Actor 3D shader<select
        aria-label="Actor 3D shader"
        value={layer.shader}
        onchange={(e) => update({ shader: e.currentTarget.value as Layer['shader'] })}
      >
        {#each shaders as shader}<option value={shader.id}>{shader.label}</option>{/each}
      </select>
    </label>
  {/if}
  {#if layer.mode === 'pixel' || (model && layer.shader !== 'standard' && isPixelShaderStyle(layer.shader))}
    {#if pixelFinish(layer, scene)}
      {#if scene?.finish.technique === 'pixel' && scene.finish.strength > 0}
        <small>Scene grid · {scene.finish.pixelSize} px. Change Finish pixel size in Edit scene style.</small>
      {/if}
      {#if pack?.finish.technique === 'pixel' && pack.finish.strength > 0}
        <small>Actor grid · {pack.finish.pixelSize} px. Change Finish pixel size in Edit actor style.</small>
      {/if}
    {:else}
      <label>
        Pixel size<select
          aria-label="Pixel size"
          value={layer.pixelSize}
          onchange={(e) => update({ pixelSize: Number(e.currentTarget.value) as Layer['pixelSize'] })}
        >
          <option value={0}>Auto</option>
          <option value={2}>Fine · 2 px</option>
          <option value={3}>Classic · 3 px</option>
          <option value={4}>Chunky · 4 px</option>
        </select>
      </label>
    {/if}
  {/if}
  <label>
    {model ? 'Actor 3D style' : 'Actor 2D style'}<select
      aria-label={model ? 'Actor 3D style' : 'Actor 2D style'}
      value={selected}
      onchange={(e) => choose(e.currentTarget.value)}
    >
      <option value="">Follow scene art direction</option>
      {#if selected === 'custom'}<option value="custom" disabled>{pack?.label} · edited</option>{/if}
      {#each library as item}<option value={item.label}>{item.label}</option>{/each}
    </select>
  </label>
  <button class="actorEdit" onclick={edit}>Edit actor style</button>
  {#if pack}<small>Applies to {layer.name} in {model ? '3D' : '2D'}. The scene finish runs last.</small>{/if}
  {#if vectorMode(layer.mode)}
    <label>
      2D parts<select
        aria-label="2D parts"
        value={kit}
        onchange={(e) => {
          const next = ensembles[e.currentTarget.value as keyof typeof ensembles];
          if (next) update({ parts: { ...next } });
        }}
      >
        <option disabled value="">Custom mix</option>
        {#each Object.keys(ensembles) as k}<option>{k}</option>{/each}
      </select>
    </label>
    <button class="actorEdit" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>{expanded ? 'Close parts' : 'Mix parts'}</button>
    {#if expanded}
      {#each partKeys as k}
        <label>
          {partNames[k]}<select
            aria-label={partNames[k]}
            value={layer.parts[k]}
            onchange={(e) => update({ parts: { ...layer.parts, [k]: e.currentTarget.value } })}
          >
            {#each partOptions[k] as variant}<option>{variant}</option>{/each}
          </select>
        </label>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .local {
    border-left: 2px solid #527a78;
    padding: 0 0 0 10px;
    margin: 12px 0 14px;
  }
  .local-head {
    display: block;
    font-weight: 650;
    margin-bottom: 6px;
  }
  .local-head small {
    font-weight: 400;
    opacity: 0.75;
  }
  .local .actorEdit {
    width: 100%;
    padding: 6px 8px;
    background: #203638;
    color: #a6e5d6;
    font-size: 13px;
    margin: -4px 0 9px;
  }
</style>
