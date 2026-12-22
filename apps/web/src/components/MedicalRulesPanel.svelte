<script lang="ts">
  import HealthStudy from './HealthStudy.svelte';
  import DigestionPanel from './DigestionPanel.svelte';
  import {
    MEDICAL_PRESETS,
    addCustomMedicalDef,
    customMedicalDefsOf,
    draftMedicalRuleWithAiOrOffline,
    exportMedicalRulesPack,
    importMedicalRulesPack,
    medicalConfigOf,
    removeCustomMedicalDef,
    setMedicalConfig,
    type DraftedMedicalRule,
    type MedicalPresetId,
    type MedicalSimConfig,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let note = $state('');
  let draftKind = $state<'substance' | 'injury' | 'ailment' | 'condition'>('condition');
  let draftPrompt = $state('');
  let drafting = $state(false);
  let draftPreview = $state<DraftedMedicalRule | null>(null);
  let customFlareDrains = $state<string[]>(['need.energy']);

  const FLARE_NEED_OPTIONS: { id: string; label: string }[] = [
    { id: 'need.energy', label: 'Energy -15%' },
    { id: 'need.fun', label: 'Fun -15%' },
    { id: 'need.social', label: 'Social -15%' },
    { id: 'need.food', label: 'Food -15%' },
    { id: 'need.hygiene', label: 'Hygiene -15%' },
  ];

  function toggleFlareDrain(needId: string) {
    customFlareDrains = customFlareDrains.includes(needId) ? customFlareDrains.filter((id) => id !== needId) : [...customFlareDrains, needId];
  }

  const view = $derived.by(() => {
    session.version;
    const g = session.game!;
    return {
      cfg: medicalConfigOf(g),
      custom: customMedicalDefsOf(g),
    };
  });

  function applyPreset(preset: Exclude<MedicalPresetId, 'custom'>) {
    session.mutate((g) => {
      setMedicalConfig(g, { ...MEDICAL_PRESETS[preset], preset });
    });
    note = `Switched medical simulation preset to ${preset === 'cozy' ? 'Cozy' : preset === 'clinical' ? 'Deep Clinical' : 'Balanced Realistic'}.`;
  }

  function patchConfig(patch: Partial<MedicalSimConfig>) {
    session.mutate((g) => {
      setMedicalConfig(g, patch);
    });
  }

  async function generateRule() {
    const g = session.game;
    if (!g || !draftPrompt.trim()) return;
    drafting = true;
    note = '';
    try {
      draftPreview = await draftMedicalRuleWithAiOrOffline(g, draftPrompt.trim(), draftKind);
      note = draftPreview.note;
    } finally {
      drafting = false;
    }
  }

  function installDraft() {
    if (!draftPreview) return;
    const d = draftPreview;
    session.mutate((g) => {
      const flareDrains = Object.fromEntries(customFlareDrains.map((id) => [id, 1.15]));
      const res =
        d.kind === 'substance'
          ? addCustomMedicalDef(g, { kind: 'substance', def: d.def })
          : d.kind === 'injury'
            ? addCustomMedicalDef(g, { kind: 'injury', def: d.def })
            : d.kind === 'condition'
              ? addCustomMedicalDef(g, {
                  kind: 'condition',
                  def: { ...d.def, ...(Object.keys(flareDrains).length ? { flareDrains } : {}) },
                })
              : addCustomMedicalDef(g, { kind: 'ailment', def: d.def });
      note = res.message;
      if (res.ok) {
        draftPreview = null;
        draftPrompt = '';
      }
    });
  }

  function removeRule(kind: 'substance' | 'injury' | 'ailment' | 'condition', id: string) {
    session.mutate((g) => {
      removeCustomMedicalDef(g, kind, id);
      note = 'Removed custom medical rule.';
    });
  }

  function exportPack() {
    const g = session.game;
    if (!g) return;
    const pack = exportMedicalRulesPack(g);
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lifesim-medical-rules.json';
    a.click();
    URL.revokeObjectURL(url);
    note = 'Exported medical rules & custom definitions as lifesim-medical-rules.json.';
  }

  async function importPack(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      session.mutate((g) => {
        const res = importMedicalRulesPack(g, raw);
        note = res.message;
      });
    } catch {
      note = 'Could not read that JSON file — check that it is a valid LifeSim medical rules pack (v1 or v2).';
    }
  }

  const TOGGLES: { key: keyof MedicalSimConfig; label: string; desc: string }[] = [
    {
      key: 'mentalHealthAndNeuro',
      label: 'Mental Health & Neurodivergence',
      desc: 'Autism, ADHD, Anxiety, Depression, OCD, PTSD, Bipolar & custom mental conditions',
    },
    {
      key: 'sensoryAndExecutiveLoad',
      label: 'Sensory Load, Social Battery & Spoons',
      desc: 'Sensory decompression, stimming, executive spoons & Special-Interest / Hyperfocus flow',
    },
    {
      key: 'menstrualCycle',
      label: 'Menstrual & Hormonal Cycle',
      desc: '28-day cycle phases, cramps & reproductive condition interactions when enabled',
    },
    {
      key: 'hrtAndEndocrine',
      label: 'HRT & Endocrine Care',
      desc: 'Estrogen/Testosterone routes, anti-androgens, lab panels & affirming milestones',
    },
    {
      key: 'genderDysphoria',
      label: 'Gender Dysphoria Triggers (Comfort Toggle)',
      desc: 'Optional dysphoria discomfort — Gender Euphoria stays active even when toggled off',
    },
    {
      key: 'npcNeuroAndIdentityDiversity',
      label: 'NPC Neurodivergence & Identity Diversity',
      desc: 'Town residents can organically have Autism, ADHD, Anxiety, Depression & diverse identities',
    },
    {
      key: 'localizedInjuries',
      label: 'Localized Injuries & Rehab',
      desc: 'Anatomical strains/sprains bound to BodyMap zones with ice, wrap & physio',
    },
    {
      key: 'substancesAndMeds',
      label: 'Pharmacokinetics & Meds',
      desc: 'Plasma onset/peak/half-life curves for caffeine, NSAIDs, meds & electrolytes',
    },
    {
      key: 'sleepAndWeather',
      label: 'Sleep Debt & Weather Temp',
      desc: 'Circadian quality, caffeine sleep penalty, core temp & electrolyte balance',
    },
    { key: 'acuteIllnesses', label: 'Acute Illnesses & Rx', desc: 'Colds, strep, stomach bugs, allergies, GP prescriptions & flu vaccines' },
    { key: 'npcPhysiology', label: 'NPC Body & Medical Sim', desc: '3-tier LOD health, conditioning, felt clues & caregiving for town residents' },
    {
      key: 'npcVitalsInspector',
      label: 'Full NPC Vitals Inspector (Sandbox)',
      desc: 'Expose complete NPC vitals, active meds & body stats on every Person card',
    },
  ];
</script>

<div class="mr-wrap">
  <DigestionPanel />
  <HealthStudy />
  {#if note}
    <p class="mr-note" role="status">{note}</p>
  {/if}

  <section class="mr-sec">
    <h3 class="mr-h">Simulation Preset</h3>
    <div class="mr-presets" role="group" aria-label="Medical simulation presets">
      <button type="button" class="mr-preset" class:active={view.cfg.preset === 'cozy'} onclick={() => applyPreset('cozy')}>
        <strong>Cozy</strong>
        <small>Low injury/illness risk, fast recovery</small>
      </button>
      <button type="button" class="mr-preset" class:active={view.cfg.preset === 'balanced'} onclick={() => applyPreset('balanced')}>
        <strong>Balanced Realistic</strong>
        <small>Authentic everyday human physiology</small>
      </button>
      <button type="button" class="mr-preset" class:active={view.cfg.preset === 'clinical'} onclick={() => applyPreset('clinical')}>
        <strong>Deep Clinical</strong>
        <small>Higher risk, stronger med &amp; sleep effects</small>
      </button>
    </div>
  </section>

  <section class="mr-sec">
    <h3 class="mr-h">Modular Subsystems</h3>
    <div class="mr-toggles">
      {#each TOGGLES as t (t.key)}
        {@const checked = Boolean(view.cfg[t.key])}
        <label class="mr-toggle">
          <input type="checkbox" {checked} onchange={(e) => patchConfig({ [t.key]: (e.currentTarget as HTMLInputElement).checked })} />
          <span>
            <strong>{t.label}</strong>
            <small>{t.desc}</small>
          </span>
        </label>
      {/each}
    </div>
  </section>

  <section class="mr-sec">
    <h3 class="mr-h">Fine-Tuning Multipliers</h3>
    <div class="mr-sliders">
      <label class="mr-slider">
        <span>Injury Risk: <strong>{view.cfg.injuryRiskMult.toFixed(2)}×</strong></span>
        <input
          type="range"
          min="0.25"
          max="2.5"
          step="0.05"
          value={view.cfg.injuryRiskMult}
          onchange={(e) => patchConfig({ injuryRiskMult: Number((e.currentTarget as HTMLInputElement).value) })}
        />
      </label>
      <label class="mr-slider">
        <span>Illness Risk: <strong>{view.cfg.illnessRiskMult.toFixed(2)}×</strong></span>
        <input
          type="range"
          min="0.25"
          max="2.5"
          step="0.05"
          value={view.cfg.illnessRiskMult}
          onchange={(e) => patchConfig({ illnessRiskMult: Number((e.currentTarget as HTMLInputElement).value) })}
        />
      </label>
      <label class="mr-slider">
        <span>Recovery Speed: <strong>{view.cfg.recoverySpeedMult.toFixed(2)}×</strong></span>
        <input
          type="range"
          min="0.35"
          max="2.5"
          step="0.05"
          value={view.cfg.recoverySpeedMult}
          onchange={(e) => patchConfig({ recoverySpeedMult: Number((e.currentTarget as HTMLInputElement).value) })}
        />
      </label>
      <label class="mr-slider">
        <span>Substance Potency: <strong>{view.cfg.substancePotencyMult.toFixed(2)}×</strong></span>
        <input
          type="range"
          min="0.25"
          max="2.5"
          step="0.05"
          value={view.cfg.substancePotencyMult}
          onchange={(e) => patchConfig({ substancePotencyMult: Number((e.currentTarget as HTMLInputElement).value) })}
        />
      </label>
      <label class="mr-slider">
        <span>Mental Flare Sensitivity: <strong>{view.cfg.mentalSensitivityMult.toFixed(2)}×</strong></span>
        <input
          type="range"
          min="0.25"
          max="2.5"
          step="0.05"
          value={view.cfg.mentalSensitivityMult}
          onchange={(e) => patchConfig({ mentalSensitivityMult: Number((e.currentTarget as HTMLInputElement).value) })}
        />
      </label>
      <label class="mr-slider">
        <span>Sensory Load Sensitivity: <strong>{view.cfg.sensoryLoadMult.toFixed(2)}×</strong></span>
        <input
          type="range"
          min="0.25"
          max="2.5"
          step="0.05"
          value={view.cfg.sensoryLoadMult}
          onchange={(e) => patchConfig({ sensoryLoadMult: Number((e.currentTarget as HTMLInputElement).value) })}
        />
      </label>
    </div>
  </section>

  <section class="mr-sec">
    <h3 class="mr-h">AI &amp; Custom Rule Designer</h3>
    <p class="mr-desc">
      Describe any new chronic/mental condition, substance, remedy, localized injury, or acute ailment — uses your connected AI (or deterministic
      offline schema) to author a live JSON rule.
    </p>
    <div class="mr-author-row">
      <select class="mr-select" bind:value={draftKind} aria-label="Custom rule type">
        <option value="condition">Chronic / Mental Condition</option>
        <option value="substance">Substance / Med</option>
        <option value="injury">Localized Injury</option>
        <option value="ailment">Acute Ailment</option>
      </select>
      <input
        type="text"
        class="mr-input"
        bind:value={draftPrompt}
        placeholder="e.g. AuDHD Sensory Sensitivity, PMDD, Matcha tonic, Runner's knee…"
        aria-label="Describe custom medical rule"
      />
      <button type="button" class="mr-btn primary" disabled={drafting || !draftPrompt.trim()} onclick={() => void generateRule()}>
        {drafting ? 'Drafting…' : 'Draft Rule'}
      </button>
    </div>

    {#if draftPreview}
      <div class="mr-preview">
        <div class="mr-prev-head">
          <strong>{draftPreview.def.label}</strong>
          <span class="mr-badge">{draftPreview.source === 'ai' ? 'AI Draft' : 'Offline Schema'} · {draftPreview.kind}</span>
        </div>
        <p>{draftPreview.def.summary}</p>
        {#if draftPreview.kind === 'condition'}
          <div class="mr-drain-row" role="group" aria-label="Needs drained during flare">
            <span class="mr-drain-label">Needs drained during flare:</span>
            {#each FLARE_NEED_OPTIONS as opt (opt.id)}
              <button
                type="button"
                class="mr-drain-pill"
                class:active={customFlareDrains.includes(opt.id)}
                aria-pressed={customFlareDrains.includes(opt.id)}
                onclick={() => toggleFlareDrain(opt.id)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        {/if}
        <div class="mr-btn-row">
          <button type="button" class="mr-btn primary" onclick={installDraft}>Install Rule Live</button>
          <button type="button" class="mr-btn" onclick={() => (draftPreview = null)}>Discard</button>
        </div>
      </div>
    {/if}

    {#if view.custom.conditions.length || view.custom.substances.length || view.custom.injuries.length || view.custom.ailments.length}
      <ul class="mr-custom-list">
        {#each view.custom.conditions as c (c.id)}
          <li>
            <span><strong>{c.label}</strong> <small>Condition · {c.category}</small></span>
            <button type="button" class="mr-rm" onclick={() => removeRule('condition', c.id)}>Remove</button>
          </li>
        {/each}
        {#each view.custom.substances as s (s.id)}
          <li>
            <span><strong>{s.label}</strong> <small>Substance · half-life {s.halfLifeMinutes}m</small></span>
            <button type="button" class="mr-rm" onclick={() => removeRule('substance', s.id)}>Remove</button>
          </li>
        {/each}
        {#each view.custom.injuries as i (i.id)}
          <li>
            <span><strong>{i.label}</strong> <small>Injury · {i.zoneId}</small></span>
            <button type="button" class="mr-rm" onclick={() => removeRule('injury', i.id)}>Remove</button>
          </li>
        {/each}
        {#each view.custom.ailments as a (a.id)}
          <li>
            <span><strong>{a.label}</strong> <small>Ailment · {a.baseDurationHours}h</small></span>
            <button type="button" class="mr-rm" onclick={() => removeRule('ailment', a.id)}>Remove</button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="mr-sec">
    <h3 class="mr-h">Portable JSON Rules Pack</h3>
    <div class="mr-btn-row">
      <button type="button" class="mr-btn" onclick={exportPack}>Export Rules JSON</button>
      <label class="mr-btn mr-file">
        Import Rules JSON…
        <input type="file" accept=".json,application/json" onchange={(e) => void importPack(e)} />
      </label>
    </div>
  </section>
</div>

<style>
  .mr-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .mr-note {
    margin: 0;
    padding: 0.45rem 0.65rem;
    border-radius: 8px;
    background: color-mix(in srgb, var(--sodium) 14%, var(--raised));
    border: 1px solid color-mix(in srgb, var(--sodium) 40%, var(--line));
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mr-sec {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .mr-h {
    margin: 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .mr-desc {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .mr-presets {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 0.45rem;
  }
  .mr-preset {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.55rem 0.7rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
  }
  .mr-preset.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 16%, var(--raised));
  }
  .mr-preset strong {
    font-size: var(--t-sm);
  }
  .mr-preset small {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .mr-toggles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.4rem;
  }
  .mr-toggle {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.48rem 0.62rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--sunken);
    cursor: pointer;
  }
  .mr-toggle input {
    margin-top: 0.18rem;
  }
  .mr-toggle span {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .mr-toggle strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mr-toggle small {
    font-size: 0.68rem;
    color: var(--muted);
  }
  .mr-sliders {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 0.45rem;
  }
  .mr-slider {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.45rem 0.6rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: var(--t-xs);
  }
  .mr-author-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .mr-select,
  .mr-input {
    min-height: 2.3rem;
    padding: 0.3rem 0.6rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .mr-input {
    flex: 1 1 200px;
  }
  .mr-preview {
    padding: 0.6rem 0.72rem;
    border-radius: 10px;
    border: 1px solid var(--sodium);
    background: var(--raised);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .mr-preview p {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .mr-prev-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .mr-badge {
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--sodium) 18%, transparent);
    color: var(--sodium);
  }
  .mr-btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .mr-btn {
    min-height: 2.2rem;
    padding: 0.32rem 0.72rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
  }
  .mr-btn.primary {
    border: 0;
    background: var(--sodium);
    color: #171b24;
  }
  .mr-file input {
    display: none;
  }
  .mr-custom-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.3rem;
  }
  .mr-custom-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.38rem 0.6rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: var(--t-xs);
  }
  .mr-custom-list small {
    color: var(--muted);
    margin-left: 0.35rem;
  }
  .mr-rm {
    min-height: 26px;
    padding: 0.12rem 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    font-size: 0.7rem;
    cursor: pointer;
  }
  .mr-rm:hover {
    color: var(--paper);
    border-color: var(--bad);
  }
  .mr-drain-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .mr-drain-label {
    font-size: 0.7rem;
    color: var(--muted);
    font-weight: 700;
  }
  .mr-drain-pill {
    padding: 0.14rem 0.48rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
  }
  .mr-drain-pill.active {
    border-color: var(--sodium);
    color: var(--sodium);
    background: var(--sodium-dim);
  }
</style>
