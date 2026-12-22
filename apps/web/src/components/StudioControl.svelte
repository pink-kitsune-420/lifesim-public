<script lang="ts">
  import StudioControlField from './StudioControlField.svelte';

  let { id, label, measurement, focus }: { id: string; label?: string; measurement?: string; focus?: () => void } = $props();
</script>

<StudioControlField {id} variant="inspector" {label} {measurement} {focus} showRendererHint={true} />
