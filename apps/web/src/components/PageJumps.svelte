<script lang="ts">
  let { label, items }: { label: string; items: { id: string; label: string }[] } = $props();
  function jump(id: string) {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }
</script>

<nav aria-label={label}>
  {#each items as item (item.id)}<button onclick={() => jump(item.id)}>{item.label}</button>{/each}
</nav>

<style>
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-block: 0.5rem 1rem;
  }
  button {
    padding: 0.5rem 0.8rem;
    min-height: 2.75rem;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }
</style>
