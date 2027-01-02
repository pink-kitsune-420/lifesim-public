<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    MINIGAME_CATEGORIES,
    editionAddonsOf,
    isEditionAddonEnabled,
    onEditionChange,
    setEditionAddonEnabled,
    type EditionAddon,
  } from '@lifesim/bundled';
  import { foley } from '../lib/foley';
  import {
    perfPresets,
    type GroundCoverDensity,
    type MeshDetailLevel,
    type NpcLodMode,
    type PerfOverrides,
    type PerformancePreset,
    type ShadowCadence,
    type ShadowQuality,
    type SurfaceTextureMode,
  } from '../lib/perf-presets';
  import { perfProfiler } from '../lib/perf-profiler';
  import { session } from '../lib/session.svelte';
  import {
    vrSettings,
    type VRHudHand,
    type VRLocomotionMode,
    type VRPerfMode,
    type VRPlayStyle,
    type VRSettings,
    type VRSnapAngleDeg,
    type VRTurnMode,
    type VRVignetteLevel,
  } from '../lib/vr/vr-settings';
  import { VR_EXPERIMENTAL_NOTICE } from '../lib/vr/xr-types';
  import { workspace } from '../lib/workspace.svelte';
  import { applyDisplay, loadDisplay, saveDisplay, type Display } from '../lib/display';
  import MinigameCustomizer from './MinigameCustomizer.svelte';
  import ArtStylePicker from './ArtStylePicker.svelte';
  import EditionControlDrawer from './EditionControlDrawer.svelte';

  // T-1802: text size, contrast and motion, for every game in this browser; a change shows at once.
  let d = $state<Display>(loadDisplay());
  let mgOpen = $state(false);
  let addonTick = $state(0);
  let pendingConfirmId = $state<string | null>(null);
  const offEdition = onEditionChange(() => addonTick++);
  const addons = $derived.by(() => {
    addonTick;
    return editionAddonsOf().map((addon: EditionAddon) => ({ addon, enabled: isEditionAddonEnabled(addon.id) }));
  });
  let soundMuted = $state(foley.muted);
  const offFoley = foley.subscribe(() => (soundMuted = foley.muted));
  let perfPreset = $state<PerformancePreset>(perfPresets.preset);
  let perfOverrides = $state<PerfOverrides>({ ...perfPresets.overrides });
  const offPerfPreset = perfPresets.subscribe(() => {
    perfPreset = perfPresets.preset;
    perfOverrides = { ...perfPresets.overrides };
  });
  function setPerfOverride<K extends keyof PerfOverrides>(k: K, raw: string, parse: (v: string) => PerfOverrides[K]) {
    perfPresets.setOverride(k, raw === 'preset' ? undefined : parse(raw));
  }
  let perfHudOn = $state(perfProfiler.enabled);
  const offPerfProfiler = perfProfiler.subscribe(() => (perfHudOn = perfProfiler.enabled));
  let vr = $state<VRSettings>({ ...vrSettings.current });
  const offVr = vrSettings.subscribe((s) => (vr = { ...s }));
  onDestroy(() => {
    offFoley();
    offPerfPreset();
    offPerfProfiler();
    offVr();
    offEdition();
  });
  const currencies = $derived.by(() => {
    session.version;
    return session.availableCurrencies();
  });
  function set<K extends keyof Display>(k: K, v: Display[K]) {
    d = { ...d, [k]: v };
    saveDisplay(d);
    applyDisplay(d);
  }
  function setAdvanced(k: keyof Display['anatomyDetailAdvanced'], raw: string) {
    const next = { ...d.anatomyDetailAdvanced };
    if (raw === 'preset') delete next[k];
    else (next as Record<string, number>)[k] = Number(raw);
    set('anatomyDetailAdvanced', next);
  }
</script>

<div class="display">
  <label>
    <span>Currency</span>
    <select value={session.currencyOverride} onchange={(e) => session.setCurrencyOverride(e.currentTarget.value)}>
      <option value="world">World default</option>
      {#each currencies as c (c.id)}
        <option value={c.id}>{c.name} ({c.symbol})</option>
      {/each}
    </select>
  </label>
  <label>
    <span>Artwork</span><select
      value={session.hidePictures ? 'hidden' : 'show'}
      onchange={(e) => session.setPicturesHidden(e.currentTarget.value === 'hidden')}
    >
      <option value="show">Show available pictures</option><option value="hidden">Hide pictures</option>
    </select>
  </label>
  <div class="art-style-cell">
    <ArtStylePicker />
  </div>
  <label>
    <span>Text size</span>
    <select value={d.text} onchange={(e) => set('text', e.currentTarget.value as Display['text'])}>
      <option value="normal">Normal</option>
      <option value="large">Large</option>
      <option value="larger">Larger</option>
    </select>
  </label>
  <label>
    <span>Contrast</span>
    <select value={d.contrast} onchange={(e) => set('contrast', e.currentTarget.value as Display['contrast'])}>
      <option value="normal">Normal</option>
      <option value="high">High</option>
    </select>
  </label>
  <label>
    <span>Sound effects</span>
    <select value={soundMuted ? 'muted' : 'on'} onchange={(e) => foley.setMuted(e.currentTarget.value === 'muted')}>
      <option value="on">On (cooking, sink &amp; workout foley)</option>
      <option value="muted">Muted</option>
    </select>
  </label>
  <label>
    <span>Motion</span>
    <select value={d.motion} onchange={(e) => set('motion', e.currentTarget.value as Display['motion'])}>
      <option value="system">As the device says</option>
      <option value="reduce">Reduced: no sliding or fading</option>
    </select>
  </label>
  <label>
    <span>Anatomy detail (3D)</span>
    <select
      value={d.anatomyDetail}
      onchange={(e) => set('anatomyDetail', e.currentTarget.value as Display['anatomyDetail'])}
      data-testid="anatomy-detail"
    >
      <option value="auto">Auto (matches this device; eases off if slow)</option>
      <option value="low">Low: fastest</option>
      <option value="medium">Medium: phones and laptops</option>
      <option value="high">High: desktop</option>
      <option value="ultra">Ultra: finest close-ups</option>
    </select>
  </label>
  <label>
    <span>Secondary motion (3D)</span>
    <select
      value={d.secondaryMotion}
      onchange={(e) => set('secondaryMotion', e.currentTarget.value as Display['secondaryMotion'])}
      data-testid="secondary-motion"
    >
      <option value="on">On: soft tissue moves with the body (off when motion is reduced)</option>
      <option value="off">Off</option>
    </select>
  </label>
  <label>
    <span>Building interiors</span>
    <select
      value={d.interiorDetail}
      onchange={(e) => set('interiorDetail', e.currentTarget.value as Display['interiorDetail'])}
      data-testid="interior-detail"
    >
      <option value="high">High: see-through windows &amp; walk straight in</option>
      <option value="medium">Medium: load interior when door opens</option>
      <option value="low">Low: separate room on enter (fastest)</option>
    </select>
  </label>
  <label>
    <span>Privacy mosaic (base mode)</span>
    <select
      value={d.privacyMosaic}
      onchange={(e) => set('privacyMosaic', e.currentTarget.value as Display['privacyMosaic'])}
      data-testid="privacy-mosaic-toggle"
    >
      <option value="on">On: blur shower, bath &amp; toilet in base mode</option>
      <option value="off">Off: show swimsuit/basewear without blur</option>
    </select>
  </label>
  <label>
    <span>Performance preset</span>
    <select value={perfPreset} onchange={(e) => perfPresets.setPreset(e.currentTarget.value as PerformancePreset)} data-testid="perf-preset">
      <option value="auto">Auto (matches this device)</option>
      <option value="high">High (22 m interiors, full DPR)</option>
      <option value="balanced">Balanced (14 m interiors, capped DPR)</option>
      <option value="low">Low (10 m interiors, fastest)</option>
    </select>
  </label>
  <label>
    <span>Live performance HUD (F3)</span>
    <select value={perfHudOn ? 'on' : 'off'} onchange={(e) => perfProfiler.setEnabled(e.currentTarget.value === 'on')} data-testid="perf-hud-toggle">
      <option value="off">Off</option>
      <option value="on">On (cycle profiler &amp; sparkline)</option>
    </select>
  </label>
  <details class="anatomy-advanced" data-testid="perf-advanced">
    <summary>Rendering &amp; performance: advanced</summary>
    <label>
      <span>Render scale (max DPR)</span>
      <select
        value={String(perfOverrides.maxDpr ?? 'preset')}
        onchange={(e) => setPerfOverride('maxDpr', e.currentTarget.value, Number)}
        data-testid="perf-override-dpr"
      >
        <option value="preset">From preset</option>
        <option value="1">1.0× fastest</option>
        <option value="1.25">1.25× balanced</option>
        <option value="1.5">1.5× crisp</option>
        <option value="2">2.0× sharpest</option>
      </select>
    </label>
    <label>
      <span>Draw distance (2D &amp; 3D)</span>
      <select
        value={String(perfOverrides.drawRangeM ?? 'preset')}
        onchange={(e) => setPerfOverride('drawRangeM', e.currentTarget.value, Number)}
        data-testid="perf-override-drawrange"
      >
        <option value="preset">From preset</option>
        <option value="48">Near (48 m)</option>
        <option value="66">Balanced (66 m)</option>
        <option value="84">Far (84 m)</option>
      </select>
    </label>
    <label>
      <span>See-through interiors (3D)</span>
      <select
        value={String(perfOverrides.lodNearM ?? 'preset')}
        onchange={(e) => setPerfOverride('lodNearM', e.currentTarget.value, Number)}
        data-testid="perf-override-lodnear"
      >
        <option value="preset">From preset</option>
        <option value="10">Close (10 m)</option>
        <option value="14">Balanced (14 m)</option>
        <option value="22">Wide (22 m)</option>
        <option value="30">Max (30 m)</option>
      </select>
    </label>
    <label>
      <span>Geometry &amp; foliage (3D)</span>
      <select
        value={perfOverrides.meshDetail ?? 'preset'}
        onchange={(e) => setPerfOverride('meshDetail', e.currentTarget.value, (v) => v as MeshDetailLevel)}
        data-testid="perf-override-mesh"
      >
        <option value="preset">From preset</option>
        <option value="low">Low (fewest triangles)</option>
        <option value="balanced">Balanced</option>
        <option value="high">High (full detail)</option>
      </select>
    </label>
    <label>
      <span>Shadows (3D)</span>
      <select
        value={perfOverrides.shadowQuality ?? 'preset'}
        onchange={(e) => setPerfOverride('shadowQuality', e.currentTarget.value, (v) => v as ShadowQuality)}
        data-testid="perf-override-shadow"
      >
        <option value="preset">From preset</option>
        <option value="off">Off (fastest, 0 shadow pass)</option>
        <option value="low">Low (512 px)</option>
        <option value="medium">Medium (1024 px)</option>
        <option value="high">High (2048 px + close shade)</option>
      </select>
    </label>
    <label>
      <span>Shadow refresh rate</span>
      <select
        value={perfOverrides.shadowCadence ?? 'preset'}
        onchange={(e) => setPerfOverride('shadowCadence', e.currentTarget.value, (v) => v as ShadowCadence)}
        data-testid="perf-override-shadowcadence"
      >
        <option value="preset">From preset</option>
        <option value="60">60 Hz (every moving frame)</option>
        <option value="30">30 Hz (Balanced)</option>
        <option value="15">15 Hz (Low)</option>
        <option value="idle">On change only</option>
      </select>
    </label>
    <label>
      <span>Ground grass &amp; clutter</span>
      <select
        value={perfOverrides.groundCover ?? 'preset'}
        onchange={(e) => setPerfOverride('groundCover', e.currentTarget.value, (v) => v as GroundCoverDensity)}
        data-testid="perf-override-cover"
      >
        <option value="preset">From preset</option>
        <option value="off">Off</option>
        <option value="reduced">Reduced</option>
        <option value="full">Full</option>
      </select>
    </label>
    <label>
      <span>2D surface textures</span>
      <select
        value={perfOverrides.surfaceTextures2D ?? 'preset'}
        onchange={(e) => setPerfOverride('surfaceTextures2D', e.currentTarget.value, (v) => v as SurfaceTextureMode)}
        data-testid="perf-override-surface2d"
      >
        <option value="preset">From preset</option>
        <option value="off">Off (fastest 2D)</option>
        <option value="near">Close-up only</option>
        <option value="full">Full</option>
      </select>
    </label>
    <label>
      <span>2D building sprite cache</span>
      <select
        value={perfOverrides.cache2DBuildings === undefined ? 'preset' : perfOverrides.cache2DBuildings ? 'on' : 'off'}
        onchange={(e) => setPerfOverride('cache2DBuildings', e.currentTarget.value, (v) => v === 'on')}
        data-testid="perf-override-bldgcache"
      >
        <option value="preset">From preset</option>
        <option value="on">On (recommended)</option>
        <option value="off">Off</option>
      </select>
    </label>
    <label>
      <span>Max visible NPCs (3D)</span>
      <select
        value={String(perfOverrides.maxPeople ?? 'preset')}
        onchange={(e) => setPerfOverride('maxPeople', e.currentTarget.value, Number)}
        data-testid="perf-override-npcs"
      >
        <option value="preset">From preset</option>
        <option value="4">4</option>
        <option value="8">8</option>
        <option value="12">12</option>
        <option value="18">18</option>
      </select>
    </label>
    <label>
      <span>NPC distance LOD (3D)</span>
      <select
        value={perfOverrides.npcLod ?? 'preset'}
        onchange={(e) => setPerfOverride('npcLod', e.currentTarget.value, (v) => v as NpcLodMode)}
        data-testid="perf-override-npclod"
      >
        <option value="preset">From preset</option>
        <option value="off">Off (always full rigs)</option>
        <option value="balanced">Balanced (LOD + distant proxies)</option>
        <option value="aggressive">Aggressive (fastest crowds)</option>
      </select>
    </label>
    <label>
      <span>Weather particles</span>
      <select
        value={String(perfOverrides.weatherScale ?? 'preset')}
        onchange={(e) => setPerfOverride('weatherScale', e.currentTarget.value, Number)}
        data-testid="perf-override-weather"
      >
        <option value="preset">From preset</option>
        <option value="0">Off</option>
        <option value="0.35">Light</option>
        <option value="0.7">Balanced</option>
        <option value="1">Full</option>
      </select>
    </label>
    {#if Object.keys(perfOverrides).length > 0}
      <button type="button" class="ed-btn" onclick={() => perfPresets.resetOverrides()} data-testid="perf-override-reset"> Reset to preset </button>
    {/if}
  </details>
  <details class="anatomy-advanced">
    <summary>Anatomy detail: advanced</summary>
    <label>
      <span>Skin refinement</span>
      <select
        value={String(d.anatomyDetailAdvanced.regionSubdivision ?? 'preset')}
        onchange={(e) => setAdvanced('regionSubdivision', e.currentTarget.value)}
      >
        <option value="preset">From preset</option>
        <option value="0">Off (about 20 mm)</option>
        <option value="1">1 level (about 10 mm)</option>
        <option value="2">2 levels (about 5 mm)</option>
        <option value="3">3 levels (about 2.5 mm)</option>
      </select>
    </label>
    <label>
      <span>Soft-tissue rate</span>
      <select value={String(d.anatomyDetailAdvanced.softTissueHz ?? 'preset')} onchange={(e) => setAdvanced('softTissueHz', e.currentTarget.value)}>
        <option value="preset">From preset</option>
        <option value="30">30 Hz</option>
        <option value="60">60 Hz</option>
        <option value="120">120 Hz</option>
      </select>
    </label>
    <label>
      <span>Skin contacts</span>
      <select
        value={String(d.anatomyDetailAdvanced.maxSkinContacts ?? 'preset')}
        onchange={(e) => setAdvanced('maxSkinContacts', e.currentTarget.value)}
      >
        <option value="preset">From preset</option>
        <option value="0">Off</option>
        <option value="2">2</option>
        <option value="6">6</option>
        <option value="10">10</option>
      </select>
    </label>
  </details>
  <details class="anatomy-advanced" data-testid="vr-settings">
    <summary>VR ({VR_EXPERIMENTAL_NOTICE})</summary>
    <label>
      <span>Locomotion</span>
      <select
        value={vr.locomotion}
        onchange={(e) => vrSettings.set('locomotion', e.currentTarget.value as VRLocomotionMode)}
        data-testid="vr-setting-locomotion"
      >
        <option value="both">Teleport + Smooth Walk</option>
        <option value="teleport">Teleport Arc only</option>
        <option value="smooth">Smooth Thumbstick Walk only</option>
      </select>
    </label>
    <label>
      <span>Turning</span>
      <select value={vr.turnMode} onchange={(e) => vrSettings.set('turnMode', e.currentTarget.value as VRTurnMode)} data-testid="vr-setting-turn">
        <option value="snap">Snap Turn (comfort)</option>
        <option value="smooth">Smooth Turn</option>
      </select>
    </label>
    <label>
      <span>Snap angle</span>
      <select
        value={String(vr.snapAngleDeg)}
        onchange={(e) => vrSettings.set('snapAngleDeg', Number(e.currentTarget.value) as VRSnapAngleDeg)}
        data-testid="vr-setting-snap-angle"
      >
        <option value="15">15°</option>
        <option value="30">30°</option>
        <option value="45">45°</option>
        <option value="60">60°</option>
      </select>
    </label>
    <label>
      <span>Comfort vignette</span>
      <select
        value={vr.vignette}
        onchange={(e) => vrSettings.set('vignette', e.currentTarget.value as VRVignetteLevel)}
        data-testid="vr-setting-vignette"
      >
        <option value="light">Light</option>
        <option value="strong">Strong</option>
        <option value="off">Off</option>
      </select>
    </label>
    <label>
      <span>Play style</span>
      <select
        value={vr.playStyle}
        onchange={(e) => vrSettings.set('playStyle', e.currentTarget.value as VRPlayStyle)}
        data-testid="vr-setting-play-style"
      >
        <option value="standing">Standing</option>
        <option value="seated">Seated (+0.38 m height)</option>
      </select>
    </label>
    <label>
      <span>Height offset</span>
      <select
        value={String(vr.heightOffsetM)}
        onchange={(e) => vrSettings.set('heightOffsetM', Number(e.currentTarget.value))}
        data-testid="vr-setting-height-offset"
      >
        <option value="-0.4">−0.40 m</option>
        <option value="-0.2">−0.20 m</option>
        <option value="0">0.00 m (default)</option>
        <option value="0.2">+0.20 m</option>
        <option value="0.4">+0.40 m</option>
      </select>
    </label>
    <label>
      <span>Stereo performance</span>
      <select
        value={vr.perfMode}
        onchange={(e) => vrSettings.set('perfMode', e.currentTarget.value as VRPerfMode)}
        data-testid="vr-setting-perf-mode"
      >
        <option value="auto-72hz">Auto 72+ Hz (foveated, tuned LOD)</option>
        <option value="balanced">Balanced</option>
        <option value="match-desktop">Match desktop quality</option>
      </select>
    </label>
    <label>
      <span>Wrist / floating HUD</span>
      <select value={vr.hudHand} onchange={(e) => vrSettings.set('hudHand', e.currentTarget.value as VRHudHand)} data-testid="vr-setting-hud-hand">
        <option value="left">Left wrist</option>
        <option value="right">Right wrist</option>
        <option value="floating">Floating chest-level</option>
      </select>
    </label>
  </details>
  <label>
    <span>Activity mode</span>
    <select value={session.activityMode} onchange={(e) => session.setActivityMode(e.currentTarget.value as 'interactive' | 'auto' | 'ask')}>
      <option value="interactive">Play Interactive Minigames (+Bonus)</option>
      <option value="auto">Auto-Complete at Character Skill (1.0×)</option>
      <option value="ask">Always Ask Before Starting</option>
    </select>
  </label>
  <label>
    <span>Dashboard detail</span>
    <select value={session.detailView} onchange={(e) => session.setDetailView(e.currentTarget.value as 'simple' | 'detailed')}>
      <option value="simple">Simple Overview (expandable anytime)</option>
      <option value="detailed">Full Clinical &amp; Deep Sim View</option>
    </select>
  </label>
  <label>
    <span>Button density</span>
    <select value={session.uiDensity} onchange={(e) => session.setUiDensity(e.currentTarget.value as 'compact' | 'comfortable')}>
      <option value="compact">Compact (more controls visible)</option>
      <option value="comfortable">Comfortable (larger targets)</option>
    </select>
  </label>
  <label>
    <span>Pinned shortcuts</span>
    <select value={session.pinPlacement} onchange={(e) => session.setPinPlacement(e.currentTarget.value as 'dock' | 'topbar')}>
      <option value="dock">Action dock (default)</option>
      <option value="topbar">Top status bar (on wide screens)</option>
    </select>
  </label>
  <label>
    <span>Desktop rail mode</span>
    <select value={workspace.railMode} onchange={(e) => workspace.setRailMode(e.currentTarget.value)}>
      <option value="adaptive">Adaptive (Tabbed / 3-column wide)</option>
      <option value="tabbed">Tabbed deck</option>
      <option value="stacked">Stacked column</option>
      <option value="wide">Wide 3-column</option>
    </select>
  </label>
</div>

<details class="mg-prefs" bind:open={mgOpen}>
  <summary>Minigame Rules &amp; Accessibility Assist</summary>
  {#if mgOpen}
    <div class="mg-assist">
      <label class="mg-check">
        <input type="checkbox" checked={session.minigameRelaxed} onchange={(e) => session.setMinigameRelaxed(e.currentTarget.checked)} />
        <span><strong>Relaxed timing</strong> — 1.5× wider sweet spots &amp; gentler pace</span>
      </label>
      <label class="mg-check">
        <input type="checkbox" checked={session.minigameCozy} onchange={(e) => session.setMinigameCozy(e.currentTarget.checked)} />
        <span><strong>Cozy no-fail mode</strong> — misses never break streaks or reduce rewards</span>
      </label>
    </div>
    <div class="mg-cat-grid">
      {#each MINIGAME_CATEGORIES as cat (cat.id)}
        <label class="mg-cat-row">
          <span class="mg-cat-copy">
            <strong>{cat.label}</strong>
            <small>{cat.description}</small>
          </span>
          <select
            value={session.minigameCategoryModes[cat.id] ?? 'default'}
            onchange={(e) => session.setMinigameCategoryMode(cat.id, e.currentTarget.value as 'default' | 'cutscene' | 'interactive' | 'auto')}
          >
            <option value="default">{cat.id === 'selfcare' || cat.id === 'chores' ? 'Use default (Cutscene)' : 'Use default'}</option>
            <option value="cutscene">Play as Cutscene</option>
            <option value="interactive">Play Interactive</option>
            <option value="auto">Auto-Complete</option>
          </select>
        </label>
      {/each}
    </div>
    <MinigameCustomizer />
  {/if}
</details>

<section class="edition-card" aria-label="Extensions and Alternate Editions">
  <div class="edition-head">
    <div>
      <strong>Add-ons &amp; Alternate Editions</strong>
      <small>
        {#if addons.length === 0}
          Base Edition active. Optional community extensions and alternate editions can be loaded via external add-on packages (see Modding
          documentation).
        {:else}
          {addons.filter((a) => a.enabled).length} of {addons.length} installed edition add-on(s) active in this browser profile.
        {/if}
      </small>
    </div>
  </div>
  {#each addons as item (item.addon.id)}
    <div class="ed-confirm">
      <div class="edition-head">
        <div>
          <strong>{item.addon.label}</strong>
          <small>{item.addon.description}</small>
        </div>
        {#if item.enabled}
          <button
            type="button"
            class="ed-btn"
            onclick={() => {
              setEditionAddonEnabled(item.addon.id, false);
              pendingConfirmId = null;
            }}
          >
            Disable Add-on
          </button>
        {:else if !item.addon.ageGate}
          <button type="button" class="ed-btn accent" onclick={() => setEditionAddonEnabled(item.addon.id, true)}> Enable Add-on </button>
        {:else if pendingConfirmId !== item.addon.id}
          <button type="button" class="ed-btn accent" onclick={() => (pendingConfirmId = item.addon.id)}>
            Enable ({item.addon.ageGate}+)…
          </button>
        {/if}
      </div>
      {#if !item.enabled && item.addon.ageGate && pendingConfirmId === item.addon.id}
        <p>
          <strong>Confirmation ({item.addon.ageGate}+):</strong> This external add-on requires confirmation that you are {item.addon.ageGate}+.
        </p>
        <div class="ed-confirm-btns">
          <button
            type="button"
            class="ed-btn accent"
            onclick={() => {
              setEditionAddonEnabled(item.addon.id, true);
              pendingConfirmId = null;
            }}
          >
            I confirm I am {item.addon.ageGate}+ — Enable {item.addon.label}
          </button>
          <button type="button" class="ed-btn" onclick={() => (pendingConfirmId = null)}>Cancel</button>
        </div>
      {/if}
    </div>
  {/each}
  <EditionControlDrawer />
</section>

<style>
  .display {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
    gap: 0.75rem 1.25rem;
    margin: 0.5rem 0 0.75rem;
    min-width: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: var(--t-sm);
    color: var(--muted);
    min-width: 0;
    max-width: 100%;
  }
  select {
    min-height: 2.25rem;
    max-width: 100%;
    min-width: 0;
    padding: 0 0.5rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
  }
  .anatomy-advanced {
    display: grid;
    gap: 0.5rem;
    font-size: var(--t-sm);
    color: var(--muted);
    min-width: 0;
  }
  .anatomy-advanced summary {
    cursor: pointer;
    min-height: 2.25rem;
    display: flex;
    align-items: center;
  }
  .mg-prefs {
    margin: 0.4rem 0 0.85rem;
    padding: 0.55rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    min-width: 0;
    max-width: 100%;
  }
  .mg-prefs summary {
    cursor: pointer;
    font-size: var(--t-sm);
    font-weight: 700;
    color: var(--paper);
  }
  .mg-assist {
    display: grid;
    gap: 0.45rem;
    margin: 0.65rem 0;
    padding-bottom: 0.55rem;
    border-bottom: 1px solid var(--line);
  }
  .mg-check {
    flex-direction: row;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mg-check input {
    flex: none;
    min-width: 1.5rem;
    min-height: 1.5rem;
  }
  .mg-cat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .mg-cat-row {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem 0.65rem;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--raised);
    min-width: 0;
  }
  .mg-cat-copy {
    display: flex;
    flex-direction: column;
    flex: 1 1 9.5rem;
    min-width: 0;
  }
  .mg-cat-copy strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mg-cat-copy small {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .mg-cat-row select {
    flex: 0 1 auto;
    max-width: 100%;
    min-width: 0;
    min-height: 2.15rem;
    font-size: var(--t-xs);
  }
  .edition-card {
    margin-top: 0.75rem;
    padding: 0.7rem 0.85rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--sunken);
    display: grid;
    gap: 0.6rem;
  }
  .edition-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
  }
  .edition-head strong {
    display: block;
    font-size: var(--t-sm);
  }
  .edition-head small {
    display: block;
    color: var(--muted);
    font-size: var(--t-xs);
    max-width: 38rem;
  }
  .ed-btn {
    min-height: 2.15rem;
    padding: 0.3rem 0.75rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .ed-btn.accent {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .ed-confirm {
    padding: 0.6rem 0.75rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--sodium);
    background: var(--raised);
    display: grid;
    gap: 0.5rem;
  }
  .ed-confirm p {
    margin: 0;
    font-size: var(--t-xs);
    line-height: 1.4;
  }
  .ed-confirm-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  .art-style-cell {
    grid-column: 1 / -1;
    min-width: 0;
  }
</style>
