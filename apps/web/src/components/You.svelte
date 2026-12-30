<script lang="ts">
  import { fmtDuration, skillLevel, SLOTS } from '@lifesim/engine';
  import {
    BODY_HAIR_PRESET_OPTIONS,
    bodyConditioningPerks,
    forceOf,
    strengthOf,
    bodyHairOf,
    chronicHealthReport,
    clinicalVisibility,
    feltSymptomsOf,
    fitnessRoutineStateOf,
    genderIdentityLabel,
    hairVisualStage,
    hairZoneLabel,
    identityAnatomyOf,
    PLAYER_VOICE_STYLES,
    physiqueDescriptorsOf,
    playerVoiceProfileOf,
    setBodyHairEnabled,
    setBodyHairPreset,
    setPlayerVoiceProfile,
    skillTreeReport,
    todaysScheduledRoutines,
    trainingReport,
    vitalsReport,
    BIOLOGY_PRESET_LIST,
    PERCEPTION_CHANNEL_LIST,
    TACTILE_CURVE_LIST,
    divergentNeedSummaryOf,
    sensoryProfileOf,
    setBiologyProfile,
    setSensoryProfile,
    generatePerceptionObservations,
    type BiologyPresetId,
    type BodyHairPreset,
    type PerceptionChannelId,
    type TactileFeelCurveId,
  } from '@lifesim/bundled';
  import { attributeEffects, conditionEffects, traitEffects } from '../lib/character-effects';
  import { previewAvatar } from '../lib/hosted-art';
  import { passports } from '../lib/passports.svelte';
  import { snapshotCharacterCard } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import type { Component } from 'svelte';
  import BodyMap from './BodyMap.svelte';
  import OwnershipHub from './OwnershipHub.svelte';
  import SkillTreeExplorer from './SkillTreeExplorer.svelte';
  import PageJumps from './PageJumps.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import Stats from './Stats.svelte';

  let lookStudioOpen = $state(false);
  let passportSavedNote = $state('');
  let LookStudioComp = $state<Component<{ onClose: () => void; who?: string }> | null>(null);
  function savePlayerPassport() {
    const g = session.game;
    if (!g) return;
    const res = passports.save(snapshotCharacterCard(g, g.player.id, { includeWriting: true }));
    passportSavedNote = res.note ?? `Saved “${res.entry.card.player.name}” to OC Passports.`;
  }
  $effect(() => {
    if (lookStudioOpen && !LookStudioComp) {
      import('./LookStudioModal.svelte').then((m) => (LookStudioComp = m.default));
    }
  });
  let sandboxTraitsOpen = $state(false);
  let skillTreesExpanded = $state(false);

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const stats = g.content.stats.all();
    const attributes = stats
      .filter((s) => s.kind === 'attribute' && !s.hidden)
      .map((s) => {
        const value = g.stat(me.id, s.id);
        return {
          id: s.id,
          label: s.label,
          description: s.description ?? '',
          value,
          min: s.min ?? 0,
          max: s.max ?? 100,
          word: s.describe?.(value) ?? '',
          effects: attributeEffects(g.content, s),
        };
      });
    const allTraits = g.content.traits.all();
    const myTraits = me.traits
      .map((id) => g.content.traits.get(id))
      .filter((d): d is NonNullable<typeof d> => !!d)
      .map((d) => ({ def: d, effects: traitEffects(g.content, d) }));
    const personalityTraits = myTraits.filter((t) => t.def.kind !== 'habit');
    const lifestyleHabits = myTraits.filter((t) => t.def.kind === 'habit');
    const skills = stats
      .filter((s) => s.kind === 'skill' && !s.hidden)
      .map((s) => {
        const value = g.stat(me.id, s.id);
        const parent = s.skill?.parent && g.content.stats.get(s.skill.parent)?.label;
        return {
          id: s.id,
          label: s.label,
          value,
          category: s.skill?.category?.trim() || 'General',
          shared: s.skill?.shared,
          parent,
          ...skillLevel(s, value),
        };
      })
      .filter((s) => s.value > 0)
      .sort((a, b) => b.level - a.level || b.fraction - a.fraction || a.label.localeCompare(b.label));
    const categories = new Map<string, { main: typeof skills; shared: typeof skills }>();
    for (const skill of skills) {
      let group = categories.get(skill.category);
      if (!group) {
        group = { main: [], shared: [] };
        categories.set(skill.category, group);
      }
      (skill.shared ? group.shared : group.main).push(skill);
    }
    const skillGroups = [...categories].sort(([a], [b]) => a.localeCompare(b));
    const conditions = Object.entries(me.conditions)
      .filter(([, until]) => until > g.world.time)
      .map(([id, until]) => {
        const def = g.content.conditions.get(id);
        return { def, left: until - g.world.time, id, effects: def ? conditionEffects(g.content, def) : [] };
      });
    const items = Object.entries(me.inventory).map(([id, n]) => ({ label: g.content.items.get(id)?.label ?? id, n }));
    // Derived stats with a word for their value (mood: "good").
    const moods = g.content.derived
      .all()
      .filter((d) => d.describe)
      .map((d) => {
        const value = g.derived(me.id, d.id);
        return { id: d.id, label: d.label, value, word: d.describe!(value) };
      });
    const panels = g.panels(SLOTS.you, { viewer: me.id });
    const quirks = Array.isArray(me.flags.quirks) ? (me.flags.quirks as string[]) : [];
    const portrait = previewAvatar(g, me.id);

    // Compact live summary metrics for Health & Fitness cards
    const vitals = vitalsReport(g, me.id);
    const vis = clinicalVisibility(g, me.id);
    const activeChronic = chronicHealthReport(g, me.id).filter((c) => c.active);
    const flaring = activeChronic.find((c) => c.status === 'flaring');
    const symptoms = feltSymptomsOf(g, me.id).filter((s) => s.severity !== 'positive');
    const healthChips: string[] = [];
    if (vitals.diabetes.mode !== 'none' && vis.glucoseLive) {
      healthChips.push(`Glucose ${vitals.diabetes.formatted} ${vitals.diabetes.trend.arrow}`);
    }
    if (vitals.cycle.mode === 'estrogen-hrt') healthChips.push(vitals.cycle.doseDue ? 'Estrogen HRT · Dose due' : 'Estrogen HRT');
    else if (vitals.cycle.mode === 'testosterone-hrt') healthChips.push(vitals.cycle.doseDue ? 'Testosterone HRT · Dose due' : 'Testosterone HRT');
    if (flaring) healthChips.push(`${flaring.def.label} flare`);
    else if (activeChronic.length) healthChips.push(`${activeChronic.length} condition${activeChronic.length === 1 ? '' : 's'}`);
    if (symptoms.length) healthChips.push(`${symptoms.length} symptom${symptoms.length === 1 ? '' : 's'}`);
    if (!healthChips.length) {
      healthChips.push('Feeling well');
    }

    const train = trainingReport(g, me.id);
    const routineState = fitnessRoutineStateOf(g, me.id);
    const todayRoutines = todaysScheduledRoutines(g, me.id);
    const trainChips: string[] = [];
    if (todayRoutines[0]) trainChips.push(`Today: ${todayRoutines[0].name}`);
    else trainChips.push(`${routineState.routines.length} routine${routineState.routines.length === 1 ? '' : 's'}`);
    const topMartial = train.disciplines.filter((d) => d.def.kind === 'martial-art' && d.xp > 0).sort((a, b) => b.xp - a.xp)[0];
    if (topMartial) trainChips.push(`${topMartial.def.label} · ${topMartial.rank.label}`);
    const activePasses = train.memberships.filter((m) => m.active);
    if (activePasses.length) {
      trainChips.push(activePasses.map((m) => m.label).join(' · '));
    }
    if (routineState.log.length) trainChips.push(`${routineState.log.length} logged workout${routineState.log.length === 1 ? '' : 's'}`);
    const bodyPerks = bodyConditioningPerks(g, me.id);
    const bodyDescriptors = physiqueDescriptorsOf(g, me.id, 3);
    const might = strengthOf(g, me.id);
    const strength = {
      line: `${might.word}, ${Math.abs(might.times - 1) < 0.05 ? 'about the same as' : `${might.times.toFixed(1)} times`} an ordinary grown human. Pushes with up to ${Math.round(forceOf(g, me.id) / 9.81)} kg.`,
      why: might.parts.map((p) => `${p.label} ×${p.times.toFixed(2)}`).join(' · '),
    };
    for (const h of bodyPerks.highlights.slice(0, 2)) trainChips.push(h);
    const skillTrees = skillTreeReport(g, me.id);
    const skillTreeChips = skillTrees.map((t) => `${t.tree.shortLabel} (${t.practicedNodes}/${t.totalNodes})`);

    const idProf = identityAnatomyOf(g, me.id);
    const identitySummary = `${genderIdentityLabel(idProf)} · ${idProf.pronounDisplay}`;
    const voiceProfile = playerVoiceProfileOf(g, me.id);
    const bodyHair = bodyHairOf(g, me.id);
    const bodyHairZones = Object.entries(bodyHair.zones).map(([id, z]) => ({
      id,
      label: hairZoneLabel(id),
      stage: hairVisualStage(z),
      lengthMm: z.lengthMm,
      reductionPct: Math.round(z.permanentReduction * 100),
      irritationPct: Math.round(z.irritation * 100),
    }));
    const profilePinned = !!me.flags.biologyProfile;
    const bioSummary = divergentNeedSummaryOf(g, me.id);
    const sensoryProfile = sensoryProfileOf(g, me.id);
    const sensoryCues = generatePerceptionObservations(sensoryProfile, { ambientTempC: 22, npcCount: 1 });

    return {
      name: me.name,
      identitySummary,
      voiceProfile,
      bodyHair,
      bodyHairZones,
      profilePinned,
      bioSummary,
      sensoryProfile,
      sensoryCues,
      bio: me.bio,
      quirks,
      sandbox: !!me.flags.sandbox,
      canEdit: !!me.flags.sandbox || session.debugMode,
      portrait,
      healthChips,
      trainChips,
      skillTreeChips,
      bodyDescriptors,
      strength,
      attributes,
      personalityTraits,
      lifestyleHabits,
      allTraits,
      ownedTraitIds: new Set(me.traits),
      skillGroups,
      conditions,
      items,
      moods,
      panels,
    };
  });

  function nudgeAttr(id: string, delta: number, min: number, max: number) {
    session.mutate((g) => {
      const cur = g.stat(g.player.id, id);
      const next = Math.min(max, Math.max(min, Math.round(cur + delta)));
      g.setStats(g.player.id, { [id]: next });
    });
  }

  function toggleSandboxTrait(id: string, has: boolean) {
    session.mutate((g) => {
      if (has) g.removeTrait(g.player.id, id);
      else g.addTrait(g.player.id, id);
    });
  }
</script>

<div class="me-head">
  {#if v.portrait}<img class="me-avatar" src={v.portrait} alt="" />{/if}
  <div>
    <h2 class="name">
      {v.name}{#if v.sandbox}<span class="sandbox-badge">Sandbox</span>{/if}
    </h2>
    {#each v.moods as m (m.id)}
      <p class="mood">
        {m.label === 'Mood' ? 'Feeling' : m.label}
        <strong>{m.word}</strong>
        {#if session.showNumbers}<span class="num">({Math.round(m.value)})</span>{/if}
      </p>
    {/each}
    <p class="mood"><small>{v.identitySummary} · Voice: {v.voiceProfile.label}</small></p>
    <div style="margin-top: 0.4rem; display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center;">
      <button type="button" class="hub-ghost-btn" onclick={() => (lookStudioOpen = true)}>Edit Body &amp; Outfit</button>
      <button type="button" class="hub-ghost-btn" data-testid="you-save-passport" onclick={savePlayerPassport}>Save OC Passport</button>
    </div>
    {#if passportSavedNote}<p class="mood" role="status"><small>{passportSavedNote}</small></p>{/if}
  </div>
</div>
{#if lookStudioOpen}
  {#if LookStudioComp}
    <LookStudioComp onClose={() => (lookStudioOpen = false)} />
  {:else}
    <p role="status">Loading Look Studio…</p>
  {/if}
{/if}
{#if v.bio}<p class="bio">{v.bio}</p>{/if}
{#if v.quirks.length}
  <ul class="quirks" aria-label="Personal quirks">
    {#each v.quirks as q (q)}<li>{q}</li>{/each}
  </ul>
{/if}

<section class="voice-card" aria-label="Speaking voice">
  <div class="voice-card-head">
    <strong>Speaking Voice</strong>
    <span class="voice-badge">{v.voiceProfile.label}</span>
  </div>
  <div class="voice-fields">
    <label>
      <span>Style</span>
      <select
        value={v.voiceProfile.selectedStyle}
        onchange={(e) => {
          const val = (e.currentTarget as HTMLSelectElement).value;
          session.mutate((g) => setPlayerVoiceProfile(g, { voiceStyle: val }));
        }}
      >
        {#each PLAYER_VOICE_STYLES as opt (opt.id)}
          <option value={opt.id}>{opt.label}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>Custom note</span>
      <input
        type="text"
        value={v.voiceProfile.customNote}
        maxlength="160"
        placeholder="e.g. dry humor, earnest, soft-spoken…"
        onchange={(e) => {
          const val = (e.currentTarget as HTMLInputElement).value;
          session.mutate((g) => setPlayerVoiceProfile(g, { voiceNote: val }));
        }}
      />
    </label>
  </div>
</section>

<PageJumps
  label="Me sections"
  items={[
    { id: 'me-health', label: 'Health' },
    { id: 'me-training', label: 'Fitness & Martial Arts' },
    ...(v.attributes.length ? [{ id: 'me-attributes', label: 'Attributes' }] : []),
    ...(v.personalityTraits.length || v.lifestyleHabits.length || v.canEdit ? [{ id: 'me-traits', label: 'Traits' }] : []),
    { id: 'me-inventory', label: 'Inventory' },
    ...(v.skillGroups.length ? [{ id: 'me-skills', label: 'Skills' }] : []),
  ]}
/>
<section aria-label="Needs">
  <Stats />
</section>

<section id="me-health" class="summary-hub-card" aria-label="Health overview">
  <div class="hub-card-head">
    <div>
      <h3 class="col-heading">Health</h3>
      <div class="hub-chips">
        {#each v.healthChips as chip (chip)}<span class="hub-chip">{chip}</span>{/each}
      </div>
    </div>
    <div class="hub-card-actions">
      <button type="button" class="hub-primary-btn" onclick={(e) => ui.openHub('character', 'health', e.currentTarget)}> Open Health → </button>
    </div>
  </div>
</section>

<section id="me-training" class="summary-hub-card" aria-label="Fitness, martial arts and classes">
  <div class="hub-card-head">
    <div>
      <h3 class="col-heading">Fitness, Martial Arts &amp; Classes</h3>
      <div class="hub-chips">
        {#each v.trainChips as chip (chip)}<span class="hub-chip">{chip}</span>{/each}
      </div>
    </div>
    <div class="hub-card-actions">
      <button type="button" class="hub-primary-btn" onclick={(e) => ui.openHub('character', 'train', e.currentTarget)}>
        Open Fitness &amp; Classes →
      </button>
    </div>
  </div>
  {#if v.bodyDescriptors.length > 0}
    <p class="body-flavor">Physique: {v.bodyDescriptors.join(' · ')}</p>
  {/if}
  <p class="body-flavor" data-testid="you-strength">
    Strength: {v.strength.line}
    {#if v.strength.why}<br /><small>{v.strength.why}</small>{/if}
  </p>
  <BodyMap compact allowSchemaSwitch />
</section>

<section id="me-biology" class="summary-hub-card" aria-label="Biology profile and sensory perception" data-testid="you-biology-card">
  <div class="hub-card-head">
    <div>
      <h3 class="col-heading">Biology Profile &amp; Sensory Perception</h3>
      <div class="hub-chips">
        <span class="hub-chip">
          Muscle Growth: <strong>{v.bioSummary.organicHypertrophyEnabled ? 'Organic / Myomer' : 'Servo Calibration Only'}</strong>
        </span>
        <span class="hub-chip">Fluid: <strong>{v.bioSummary.profile.circulatoryFluidId}</strong></span>
        {#each v.bioSummary.metrics as m (m.id)}
          <span class="hub-chip">{m.label}: <strong>{m.valueText}</strong></span>
        {/each}
      </div>
    </div>
    <div class="hub-card-actions" style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
      <select
        aria-label="Biology Preset"
        value={v.bioSummary.profile.presetId}
        onchange={(e) => {
          const presetId = e.currentTarget.value as BiologyPresetId;
          session.mutate((g) => {
            setBiologyProfile(g, g.player.id, { presetId, applyPresetDefaults: true });
          });
        }}
      >
        {#each BIOLOGY_PRESET_LIST as bp (bp.id)}
          <option value={bp.id}>{bp.label}</option>
        {/each}
      </select>
      <label style="font-size:0.78rem;display:inline-flex;align-items:center;gap:0.3rem;">
        <input
          type="checkbox"
          checked={v.bioSummary.profile.canSimulateMyomerHypertrophy}
          onchange={(e) => {
            const val = e.currentTarget.checked;
            session.mutate((g) => {
              setBiologyProfile(g, g.player.id, { canSimulateMyomerHypertrophy: val });
            });
          }}
        />
        <span>Myomer Hypertrophy</span>
      </label>
      {#if v.profilePinned}
        <button type="button" onclick={() => session.mutate((g) => g.setFlag(g.player.id, 'biologyProfile', null))}>Follow species biology</button>
      {/if}
      <select
        aria-label="Tactile Feel Curve"
        value={v.sensoryProfile.feelCurve}
        onchange={(e) => {
          const feelCurve = e.currentTarget.value as TactileFeelCurveId;
          session.mutate((g) => {
            setSensoryProfile(g, g.player.id, { feelCurve });
          });
        }}
      >
        {#each TACTILE_CURVE_LIST as tc (tc.id)}
          <option value={tc.id}>{tc.label}</option>
        {/each}
      </select>
    </div>
  </div>
  <div class="hub-chips" style="margin-top:0.45rem;">
    {#each PERCEPTION_CHANNEL_LIST as ch (ch.id)}
      {@const active = v.sensoryProfile.activeChannels.includes(ch.id)}
      <button
        type="button"
        class={active ? 'hub-primary-btn' : 'hub-ghost-btn'}
        style="padding:0.15rem 0.45rem;font-size:0.74rem;"
        onclick={() => {
          const cur = v.sensoryProfile.activeChannels;
          const next: PerceptionChannelId[] = active ? cur.filter((x) => x !== ch.id) : [...cur, ch.id];
          session.mutate((g) => {
            setSensoryProfile(g, g.player.id, { activeChannels: next });
          });
        }}
      >
        {active ? '✓ ' : '+ '}{ch.label}
      </button>
    {/each}
  </div>
  {#if v.sensoryCues.length > 0}
    <p class="body-flavor">{v.sensoryCues.map((c) => c.cue).join(' · ')}</p>
  {/if}
</section>

<section id="me-body-hair" class="summary-hub-card" aria-label="Body hair and grooming" data-testid="you-body-hair-card">
  <div class="hub-card-head">
    <div>
      <h3 class="col-heading">Body Hair &amp; Grooming</h3>
      <div class="hub-chips">
        {#each v.bodyHairZones as z (z.id)}
          <span class="hub-chip">
            {z.label}: <strong>{z.stage}</strong>
            {#if z.lengthMm > 0}
              ({z.lengthMm.toFixed(1)}mm){/if}
            {#if z.reductionPct > 0}
              · {z.reductionPct}% perm{/if}
          </span>
        {/each}
      </div>
    </div>
    <div class="hub-card-actions" style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
      <label style="font-size:0.78rem;display:inline-flex;align-items:center;gap:0.3rem;">
        <input
          type="checkbox"
          checked={!v.bodyHair.enabled}
          onchange={(e) => {
            const disableGrowth = e.currentTarget.checked;
            session.mutate((g) => {
              setBodyHairEnabled(g, g.player.id, !disableGrowth);
            });
          }}
        />
        <span>No Body Hair Growth</span>
      </label>
      <select
        aria-label="Body hair preset"
        value={v.bodyHair.preset}
        onchange={(e) => {
          const preset = e.currentTarget.value as BodyHairPreset;
          session.mutate((g) => {
            setBodyHairPreset(g, g.player.id, preset);
          });
        }}
      >
        {#each BODY_HAIR_PRESET_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </div>
  </div>
</section>

<section id="me-skill-trees" class="summary-hub-card" aria-label="Skill mastery trees">
  <div class="hub-card-head">
    <div>
      <h3 class="col-heading">Skill Trees &amp; Mastery</h3>
      <div class="hub-chips">
        {#each v.skillTreeChips as chip (chip)}<span class="hub-chip">{chip}</span>{/each}
      </div>
    </div>
    <div class="hub-card-actions">
      <button type="button" class="hub-ghost-btn" aria-expanded={skillTreesExpanded} onclick={() => (skillTreesExpanded = !skillTreesExpanded)}>
        {skillTreesExpanded ? 'Collapse' : 'Explore trees'}
      </button>
    </div>
  </div>
  {#if skillTreesExpanded}
    <div class="hub-inline-body"><SkillTreeExplorer /></div>
  {/if}
</section>

{#if v.conditions.length}
  <section aria-label="Active character states">
    <h3 class="col-heading">Right now</h3>
    <ul class="tags">
      {#each v.conditions as c (c.id)}
        <li>
          <button
            type="button"
            class="state-btn {c.def?.tone ?? 'neutral'}"
            title={c.def?.description}
            onclick={(e) => ui.open('state', e.currentTarget, { id: c.id })}
          >
            <strong>{c.def?.label ?? c.id}</strong>
            <span>{fmtDuration(c.left)}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if v.attributes.length}
  <section aria-label="Core attributes">
    <h3 class="col-heading" id="me-attributes" tabindex="-1">Core attributes</h3>
    <ul class="attr-grid">
      {#each v.attributes as attr (attr.id)}
        <li class="attr-card">
          <div class="attr-head">
            <strong>{attr.label}</strong>
            <span class="attr-val">
              {attr.word}{#if session.showNumbers || v.canEdit}
                <span class="num"> ({Math.round(attr.value)})</span>{/if}
            </span>
          </div>
          <progress max={attr.max} value={attr.value}></progress>
          {#if attr.description}<small class="attr-note">{attr.description}</small>{/if}
          {#if attr.effects.length}
            <div class="ef-row">
              {#each attr.effects as ef (ef.text)}<span class="ef {ef.tone}">{ef.text}</span>{/each}
            </div>
          {/if}
          {#if v.canEdit}
            <div class="sb-step">
              <button type="button" aria-label={`Lower ${attr.label}`} onclick={() => nudgeAttr(attr.id, -5, attr.min, attr.max)}>−5</button>
              <button type="button" aria-label={`Raise ${attr.label}`} onclick={() => nudgeAttr(attr.id, 5, attr.min, attr.max)}>+5</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if v.personalityTraits.length || v.lifestyleHabits.length || v.canEdit}
  <section aria-label="Traits and lifestyle habits">
    <div class="section-head">
      <h3 class="col-heading" id="me-traits" tabindex="-1">Traits &amp; habits</h3>
      {#if v.canEdit}
        <button type="button" class="sb-toggle" onclick={() => (sandboxTraitsOpen = !sandboxTraitsOpen)}>
          {sandboxTraitsOpen ? 'Done editing' : 'Edit traits'}
        </button>
      {/if}
    </div>
    {#if v.personalityTraits.length}
      <ul class="trait-list">
        {#each v.personalityTraits as t (t.def.id)}
          <li class="trait-item">
            <div class="trait-title">
              <strong>{t.def.label}</strong>
              <span class="kind-badge">Trait</span>
            </div>
            <small>{t.def.description}</small>
            {#if t.effects.length}
              <div class="ef-row">
                {#each t.effects as ef (ef.text)}<span class="ef {ef.tone}">{ef.text}</span>{/each}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if v.lifestyleHabits.length}
      <h4 class="sub-head">Earned lifestyle habits</h4>
      <ul class="trait-list">
        {#each v.lifestyleHabits as h (h.def.id)}
          <li class="trait-item habit">
            <div class="trait-title">
              <strong>{h.def.label}</strong>
              <span class="kind-badge habit">Habit</span>
            </div>
            <small>{h.def.description}</small>
            {#if h.effects.length}
              <div class="ef-row">
                {#each h.effects as ef (ef.text)}<span class="ef {ef.tone}">{ef.text}</span>{/each}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if v.canEdit && sandboxTraitsOpen}
      <div class="sb-traits" aria-label="Sandbox trait editor">
        {#each v.allTraits as t (t.id)}
          {@const has = v.ownedTraitIds.has(t.id)}
          <button type="button" class="sb-chip" class:on={has} onclick={() => toggleSandboxTrait(t.id, has)}>
            {has ? '✓ ' : '+ '}{t.label}
          </button>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<OwnershipHub />

{#each v.panels as p (p.id)}
  <SlotPanel panel={p} />
{/each}

<section>
  <div class="section-head">
    <h3 class="col-heading" id="me-inventory" tabindex="-1">You have</h3>
    <button type="button" class="hub-ghost-btn" onclick={(e) => ui.openHub('character', 'bag', e.currentTarget)}>Open Bag &amp; Wardrobe →</button>
  </div>
  <ul class="plain">
    {#each v.items as it (it.label)}<li>{it.label} <span class="muted">×{it.n}</span></li>{:else}<li>Your inventory is empty.</li>{/each}
  </ul>
</section>

{#if v.skillGroups.length}
  <section class="skills" aria-label="Skills">
    <h3 class="col-heading" id="me-skills" tabindex="-1">Skills</h3>
    {#each v.skillGroups as [category, group] (category)}
      <div class="skill-group">
        <h4>{category}</h4>
        {#snippet skillList(rows: typeof group.main, label: string)}
          <ul class="plain" aria-label={label}>
            {#each rows as s (s.id)}
              <li>
                <details>
                  <summary>{s.label} <span class="lvl" title={s.value + ' / 100'}>Level {s.level} · {s.rank}</span></summary>
                  <p>
                    {s.parent ? 'Builds ' + s.parent + '. ' : ''}{s.next === undefined
                      ? 'Highest level reached.'
                      : s.value + ' / ' + s.next + ' practice points toward level ' + (s.level + 1) + '.'}
                  </p>
                </details>
              </li>
            {/each}
          </ul>
        {/snippet}
        {#if group.main.length}{@render skillList(group.main, category)}{/if}
        {#if group.shared.length}
          <details class="shared-skills">
            <summary aria-label={'Shared skills in ' + category}>Shared skills</summary>
            {@render skillList(group.shared, 'Shared skills in ' + category)}
          </details>
        {/if}
      </div>
    {/each}
  </section>
{/if}

<style>
  .me-head {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .me-avatar {
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 50%;
    object-fit: cover;
    border: 2px solid var(--sodium);
    flex: none;
  }
  .sandbox-badge {
    margin-left: 0.5rem;
    font-family: var(--sans);
    font-size: var(--t-xs);
    font-weight: 700;
    vertical-align: middle;
    padding: 0.12rem 0.5rem;
    border-radius: 999px;
    background: var(--sodium-dim);
    color: var(--sodium);
  }
  .bio {
    margin: 0.5rem 0 0.35rem;
    font-size: var(--t-sm);
    color: var(--paper);
    line-height: 1.45;
  }
  .quirks {
    list-style: none;
    margin: 0 0 0.65rem;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .quirks li {
    font-size: var(--t-xs);
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .voice-card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.65rem 0.85rem;
    margin-bottom: 1rem;
  }
  .voice-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.45rem;
    font-size: var(--t-sm);
  }
  .voice-badge {
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--sodium);
  }
  .voice-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .voice-fields label {
    display: grid;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .voice-fields select,
  .voice-fields input {
    min-height: 2.25rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.3rem 0.55rem;
    color: var(--paper);
    font-size: var(--t-sm);
  }
  .skill-group + .skill-group {
    margin-top: 0.85rem;
  }
  .skill-group h4 {
    margin: 0 0 0.25rem;
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .shared-skills > summary {
    color: var(--muted);
  }
  .shared-skills > ul {
    margin-inline-start: 0.4rem;
    border-inline-start: 1px solid var(--line);
    padding-inline-start: 0.8rem;
  }
  .skills summary {
    cursor: pointer;
    padding-block: 0.25rem;
  }
  @media (pointer: coarse) {
    .skills summary {
      min-height: 2.75rem;
      padding-block: 0.65rem;
    }
  }
  .skills details p {
    font-size: var(--t-sm);
    margin: 0.25rem 0 0.5rem;
  }
  .name {
    font-size: var(--t-xl);
  }
  .mood {
    margin: 0.1rem 0 1.1rem;
    color: var(--muted);
  }
  .mood strong {
    color: var(--paper);
  }
  section {
    margin-bottom: 1.4rem;
  }
  .num {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .tags {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .state-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: var(--t-xs);
    padding: 0.25rem 0.65rem;
    border-radius: 99px;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    cursor: pointer;
  }
  .state-btn:hover {
    border-color: var(--sodium);
  }
  .state-btn span {
    color: var(--muted);
  }
  .state-btn.good {
    border-color: color-mix(in srgb, var(--good) 55%, var(--line));
  }
  .state-btn.good strong {
    color: var(--good);
  }
  .state-btn.bad {
    border-color: color-mix(in srgb, var(--bad) 65%, var(--line));
  }
  .state-btn.bad strong {
    color: var(--bad);
  }
  .attr-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(12.5rem, 100%), 1fr));
    gap: 0.55rem;
  }
  .attr-card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 0.7rem;
    display: grid;
    gap: 0.28rem;
  }
  .attr-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.4rem;
    font-size: var(--t-sm);
  }
  .attr-val {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .attr-card progress {
    width: 100%;
    height: 6px;
    accent-color: var(--sodium);
  }
  .attr-note {
    color: var(--muted);
    font-size: 0.72rem;
    line-height: 1.3;
  }
  .ef-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.1rem;
  }
  .ef {
    font-size: 0.68rem;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  .ef.good {
    color: var(--good);
  }
  .ef.bad {
    color: var(--bad);
  }
  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .sub-head {
    margin: 0.75rem 0 0.4rem;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .trait-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .trait-item {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 0.7rem;
    display: grid;
    gap: 0.25rem;
  }
  .trait-item.habit {
    border-color: color-mix(in srgb, var(--sodium) 45%, var(--line));
  }
  .trait-title {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    font-size: var(--t-sm);
  }
  .trait-item small {
    color: var(--muted);
    font-size: 0.75rem;
    line-height: 1.35;
  }
  .kind-badge {
    font-size: 0.68rem;
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: var(--sunken);
    color: var(--muted);
    border: 1px solid var(--line);
  }
  .kind-badge.habit {
    color: var(--sodium);
  }
  .sb-step {
    display: flex;
    gap: 0.35rem;
    margin-top: 0.2rem;
  }
  .sb-step button,
  .sb-toggle,
  .sb-chip {
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.18rem 0.5rem;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .sb-step button:hover,
  .sb-toggle:hover,
  .sb-chip:hover {
    border-color: var(--sodium);
  }
  .sb-traits {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.65rem;
  }
  .sb-chip.on {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .muted {
    color: var(--muted);
  }
  .plain {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .lvl {
    color: var(--muted);
  }
  .summary-hub-card {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.75rem 0.85rem;
    margin-top: 0.85rem;
  }
  .summary-hub-card .col-heading {
    margin: 0 0 0.35rem;
  }
  .hub-card-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
  }
  .hub-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }
  .hub-chip {
    display: inline-block;
    padding: 0.16rem 0.5rem;
    border-radius: 999px;
    font-size: var(--t-xs);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  .hub-card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .hub-primary-btn,
  .hub-ghost-btn {
    border-radius: 8px;
    padding: 0.34rem 0.68rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .hub-primary-btn {
    background: color-mix(in srgb, var(--sodium) 18%, var(--raised));
    color: var(--paper);
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, var(--line));
  }
  .hub-ghost-btn {
    background: transparent;
    color: var(--muted);
    border: 1px solid var(--line);
  }
  .hub-primary-btn:hover,
  .hub-ghost-btn:hover {
    border-color: var(--sodium);
    color: var(--paper);
  }
  .hub-inline-body {
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }
  .body-flavor {
    margin: 0.45rem 0 0.5rem;
    font-size: var(--t-xs);
    color: var(--muted);
    font-style: italic;
  }
</style>
