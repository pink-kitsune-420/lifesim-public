<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    activeEditionAddon,
    isAdultHooksAllowed,
    onEditionChange,
    dosePlasmaLevel,
    digestionOf,
    medicalConfigOf,
    portionMass,
    type SubstanceDef,
  } from '@lifesim/bundled';
  import { ADULT_AGE } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  let epoch = $state(0);
  let opted = $state(false);
  let choice = $state('');
  let minute = $state(60);
  onDestroy(
    onEditionChange(() => {
      epoch++;
      opted = false;
      choice = '';
    }),
  );
  const study = $derived.by(() => {
    epoch;
    session.version;
    const game = session.game;
    if (!game || !Number.isFinite(game.player.age) || game.player.age < ADULT_AGE || !isAdultHooksAllowed(game.player.age)) return;
    const provider = activeEditionAddon(game.player.age);
    if (
      !provider ||
      !provider.ageGate ||
      provider.ageGate < ADULT_AGE ||
      !provider.healthStudy?.adultOnly ||
      !medicalConfigOf(game).substancesAndMeds
    )
      return;
    const s = digestionOf(game, game.player.id);
    if (!s?.enabled) return;
    const load = portionMass(s.stomach) + portionMass(s.esophagus) + portionMass(s.mouth);
    const delay = Math.round(20 * Math.min(1, load / 550));
    return { ...provider.healthStudy, delay };
  });
  const selected = $derived(study?.profiles.find((p) => p.id === choice) ?? study?.profiles[0]);
  function sample(def: SubstanceDef, m: number, d: number) {
    return dosePlasmaLevel(
      def,
      { id: def.id, takenAt: 0, dose: def.standardDose, absorption: { onset: def.onsetMinutes + d, peak: def.peakMinutes + d } },
      m,
    );
  }
</script>

{#if study && selected}
  <div class="study" data-study>
    <label><input type="checkbox" aria-label="Enable optional experience preview" bind:checked={opted} /> {study.title}</label>
    {#if opted}
      {@const level = sample(selected, minute, study.delay)}
      <p>Fictional profiles · isolated preview. No inventory, health or save changes. These curves cannot predict real effects.</p>
      <select aria-label="Experience profile" value={selected.id} onchange={(e) => (choice = e.currentTarget.value)}>
        {#each study.profiles as profile}<option value={profile.id}>{profile.label}</option>{/each}
      </select>
      <p>{selected.summary}</p>
      <svg viewBox="0 0 360 80" role="img" aria-label="Relative activity over eight simulated hours">
        <path d="M0 74H360M0 42H360M0 10H360" stroke="#516070" fill="none" />
        <polyline
          stroke="#72cfbf"
          stroke-width="2"
          fill="none"
          points={Array.from({ length: 121 }, (_, i) => [3 * i, 74 - sample(selected!, i * 4, study!.delay) * 64].join(',')).join(' ')}
        />
        <circle cx={minute * 0.75} cy={74 - level * 64} r="4" fill="#ffd28e" />
      </svg>
      <label>Elapsed · {minute} min<input type="range" aria-label="Experience elapsed minutes" min="0" max="480" bind:value={minute} /></label>
      <output>
        Relative activity {Math.round(level * 100)}% · Focus {Math.round((selected.effects.focusBoost ?? 0) * level)} · Energy {Math.round(
          (selected.effects.energyBoost ?? 0) * level,
        )}
      </output>
    {/if}
  </div>
{/if}

<style>
  .study {
    margin-top: 1rem;
    padding: 1rem;
    background: #202734;
    border: 1px solid #4e596c;
    border-radius: 0.7rem;
    font-size: 0.9rem;
  }
  select {
    padding: 0.4rem;
    color: inherit;
    background: #313949;
    max-width: 100%;
  }
  svg,
  input[type='range'],
  output {
    display: block;
    width: 100%;
    margin: 0.6rem 0;
  }
  p {
    color: #c3cbd7;
  }
</style>
