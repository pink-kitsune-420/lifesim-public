<script lang="ts">
  import type { AnatomyModExtension } from '@lifesim/bundled';
  import type { Fields } from '../../lib/body-shape';
  import type {
    FluidQualityMode,
    PortFluidReservoirState,
    Rig3DCameraPreset,
    Rig3DColliderShapeKind,
    Rig3DInspectionSettings,
    Rig3DOrificeDefinition,
    Rig3DOrificeInput,
    Rig3DOrificeMetrics,
    Rig3DPortSceneHand,
    Rig3DPortSceneObject,
    Rig3DPortSceneSpec,
    Rig3DSkinContactMode,
    Rig3DSoftRegionGroup,
    Rig3DSoftTissueSettings,
    RigDebugOverlayOptions,
  } from '../../lib/rig3d';
  import { defaultSoftTissueSettings } from '../../lib/rig3d';
  import AnatomyExtensionsPanel from '../AnatomyExtensionsPanel.svelte';
  import FluidTouchControls, { type FluidProfileOption, type FluidTouchToolId } from '../FluidTouchControls.svelte';
  import MultiOrificeControls, { type OrificeChoreographyPresetId } from '../MultiOrificeControls.svelte';

  type ContactObjectKind = Rig3DColliderShapeKind | 'none';
  interface ContactObjectDraft {
    kind: ContactObjectKind;
    site: string;
    sizeMm: number;
    pushMm: number;
  }

  let {
    viewportInspect = false,
    drawers = $bindable(),
    orificeDefinitions,
    orificeInputs,
    orificeMetrics,
    selectedOrificeId = $bindable(''),
    inspectionIds,
    cameraMode = $bindable<Rig3DCameraPreset>('full'),
    trackingShots,
    focusCamera,
    simultaneousOrifices = $bindable(false),
    phaseOffsetChoreography = $bindable(false),
    extendedControls,
    mouthOwnerNotice,
    updateOrifice,
    syncAllOrifices,
    resetAllOrifices,
    applyOrificePreset,
    focusOrifice,
    adultExtensions,
    customAnatomy,
    fluidMode,
    fluidTool,
    touchToolMode,
    fluidTypeId,
    fluidBrushRadiusMm,
    fluidEmissionIntensity,
    fluidViscosityOverride,
    baseFluidProfiles,
    fluidReservoirs,
    portLabels,
    fluidActiveTexels,
    setFluidMode,
    onToolChange,
    onToggleViewportTool,
    onFluidTypeChange,
    onBrushRadiusChange,
    onEmissionIntensityChange,
    onViscosityOverrideChange,
    fillFluidPort,
    drainFluidPort,
    toggleFluidPortLeak,
    pulseFluidRelease,
    cleanAllFluids,
    applyDefaultFluidRegion,
    inspectionSettings = $bindable<Rig3DInspectionSettings>(),
    debugOverlay = $bindable<RigDebugOverlayOptions>(),
    interiorScopeActive = $bindable(false),
    beforeScope = $bindable<Rig3DCameraPreset>('full'),
    digestiveRoute = $bindable(false),
    extendRoute = $bindable(false),
    outletAvailable,
    interiorDepthMm = $bindable(0),
    inspectionDepth,
    interiorLookYawDeg = $bindable(0),
    interiorLookPitchDeg = $bindable(0),
    interiorFovDeg = $bindable(80),
    interiorLightLumens = $bindable(25),
    sceneData,
    addObject,
    adjustObject,
    softTissue,
    setSoftTissue,
    softRegions,
    skinTryouts,
    tryoutSkinContact,
    clearSkinTryouts,
    skinContactStatus,
    contactObject = $bindable<ContactObjectDraft>(),
    pinnedSolids = $bindable<ContactObjectDraft[]>([]),
    contactObjectKinds,
    contactObjectSites,
    sidePressMm,
    setSidePress,
    objectKind = $bindable(''),
    objectProfiles,
    clearScene,
    adultAddon,
    age,
    isAdultHooksAllowed,
    limbSide = $bindable<'self-left' | 'self-right'>('self-left'),
    limbMode = $bindable<'fingers' | 'fist' | 'forearm'>('fingers'),
    addHand,
    handReports,
    editHand,
    removeHand,
    removeObject,
    sceneText = $bindable(''),
    loadScene,
    sceneMessage,
  }: {
    drawers: Record<'cutaway' | 'tissue' | 'objects', boolean>;
    orificeDefinitions: Rig3DOrificeDefinition[];
    orificeInputs: Record<string, Rig3DOrificeInput>;
    orificeMetrics: Record<string, Rig3DOrificeMetrics>;
    selectedOrificeId: string;
    inspectionIds: string[];
    cameraMode: Rig3DCameraPreset;
    trackingShots: { id: Rig3DCameraPreset; label: string }[];
    focusCamera: (mode: Rig3DCameraPreset) => void;
    simultaneousOrifices: boolean;
    phaseOffsetChoreography: boolean;
    extendedControls: boolean;
    mouthOwnerNotice: string;
    updateOrifice: (id: string, next: Partial<Rig3DOrificeInput>) => void;
    syncAllOrifices: () => void;
    resetAllOrifices: () => void;
    applyOrificePreset: (preset: OrificeChoreographyPresetId) => void;
    focusOrifice: (def: Rig3DOrificeDefinition) => void;
    adultExtensions: AnatomyModExtension[];
    customAnatomy: Fields;
    fluidMode: FluidQualityMode;
    fluidTool: FluidTouchToolId;
    touchToolMode: boolean;
    fluidTypeId: string;
    fluidBrushRadiusMm: number;
    fluidEmissionIntensity: number;
    fluidViscosityOverride: string;
    baseFluidProfiles: FluidProfileOption[];
    fluidReservoirs: PortFluidReservoirState[];
    portLabels: Record<string, string>;
    fluidActiveTexels: number;
    setFluidMode: (mode: FluidQualityMode) => void;
    onToolChange: (tool: FluidTouchToolId) => void;
    onToggleViewportTool: (active: boolean) => void;
    onFluidTypeChange: (id: string) => void;
    onBrushRadiusChange: (mm: number) => void;
    onEmissionIntensityChange: (pct: number) => void;
    onViscosityOverrideChange: (val: string) => void;
    fillFluidPort: (portId: string) => void;
    drainFluidPort: (portId: string) => void;
    toggleFluidPortLeak: (portId: string, enabled: boolean) => void;
    pulseFluidRelease: () => void;
    cleanAllFluids: () => void;
    applyDefaultFluidRegion: (regionId: string) => void;
    inspectionSettings: Rig3DInspectionSettings;
    debugOverlay: RigDebugOverlayOptions;
    interiorScopeActive: boolean;
    beforeScope: Rig3DCameraPreset;
    digestiveRoute: boolean;
    extendRoute: boolean;
    outletAvailable: boolean;
    interiorDepthMm: number;
    inspectionDepth: number;
    interiorLookYawDeg: number;
    interiorLookPitchDeg: number;
    interiorFovDeg: number;
    interiorLightLumens: number;
    sceneData: Rig3DPortSceneSpec;
    addObject: () => void;
    adjustObject: (portId: string, index: number, obj: Rig3DPortSceneObject, patch: Partial<Rig3DPortSceneObject>) => void;
    softTissue: Rig3DSoftTissueSettings;
    setSoftTissue: (next: Rig3DSoftTissueSettings) => void;
    softRegions: { id: Rig3DSoftRegionGroup; label: string }[];
    skinTryouts: { id: string; label: string; site: string; mode: Rig3DSkinContactMode; radiusMm: number; pull?: number }[];
    tryoutSkinContact: (t: { id: string; label: string; site: string; mode: Rig3DSkinContactMode; radiusMm: number; pull?: number }) => void;
    clearSkinTryouts: () => void;
    skinContactStatus: string;
    contactObject: ContactObjectDraft;
    pinnedSolids: ContactObjectDraft[];
    contactObjectKinds: { id: ContactObjectKind; label: string }[];
    contactObjectSites: { id: string; label: string; bone: string }[];
    sidePressMm: number;
    setSidePress: (mm: number) => void;
    objectKind: string;
    objectProfiles: readonly { id: string; label: string }[];
    clearScene: () => void;
    adultAddon: unknown;
    age: number;
    isAdultHooksAllowed: (age: number) => boolean;
    limbSide: 'self-left' | 'self-right';
    limbMode: 'fingers' | 'fist' | 'forearm';
    addHand: () => void;
    handReports: { source: string; portId: string; contacts: number; reachable: boolean; depthMm: number }[];
    editHand: (portId: string, hand: Rig3DPortSceneHand, patch: Partial<Rig3DPortSceneHand>) => void;
    removeHand: (portId: string, index: number) => void;
    removeObject: (portId: string, index: number) => void;
    sceneText: string;
    loadScene: () => void;
    sceneMessage: string;
    /** The viewport's Inspect buttons already toggle X-ray and cutaway; this panel then holds only their settings. */
    viewportInspect?: boolean;
  } = $props();

  const uniqueOrificeDefinitions = $derived.by(() => {
    const seen = new Set<string>();
    return orificeDefinitions.filter((def) => {
      if (seen.has(def.id)) return false;
      seen.add(def.id);
      return true;
    });
  });
  const uniqueScenePorts = $derived.by(() => {
    const seen = new Set<string>();
    return sceneData.ports.filter((port) => {
      if (seen.has(port.portId)) return false;
      seen.add(port.portId);
      return true;
    });
  });
</script>

<div class="panel-stack">
  <div class="workspace-intro">
    <h3>Openings &amp; tracking camera</h3>
    <p>Choose a target and camera to follow the surface during playback. All active orifices appear below automatically.</p>
    <div class="btn-strip" role="group" aria-label="Tracking preview">
      <select aria-label="Preview target" bind:value={selectedOrificeId} disabled={!orificeDefinitions.length}>
        {#each uniqueOrificeDefinitions as def (def.id)}<option value={def.id}>{def.label}</option>{/each}
      </select>
      {#each trackingShots as shot (shot.id)}
        <button
          type="button"
          class="pill-btn"
          disabled={!inspectionIds.includes(selectedOrificeId)}
          aria-pressed={cameraMode === shot.id}
          onclick={() => focusCamera(shot.id)}
        >
          {shot.label}
        </button>
      {/each}
    </div>
    {#if !inspectionIds.includes(selectedOrificeId)}<p>This controller has no live camera anchor.</p>{/if}
    <p>Whole-body framing and the viewing angle are above the viewport; body poses are in Poses &amp; Motion.</p>
  </div>

  <MultiOrificeControls
    definitions={orificeDefinitions}
    inputs={orificeInputs}
    metrics={orificeMetrics}
    selectedId={selectedOrificeId}
    simultaneous={simultaneousOrifices}
    phaseOffsets={phaseOffsetChoreography}
    {extendedControls}
    {mouthOwnerNotice}
    onSelect={(id) => (selectedOrificeId = id)}
    onChange={updateOrifice}
    onSyncAll={syncAllOrifices}
    onResetAll={resetAllOrifices}
    onApplyPreset={applyOrificePreset}
    onModeChange={(enabled) => (simultaneousOrifices = enabled)}
    onPhaseOffsetsChange={(enabled) => (phaseOffsetChoreography = enabled)}
    onFocus={focusOrifice}
  />

  {#if adultExtensions.length > 0}
    <details class="panel-box" open>
      <summary>Port setup</summary>
      <AnatomyExtensionsPanel extensions={adultExtensions} values={customAnatomy} quickPortOnly={true} />
    </details>
  {/if}

  <div class="panel-box">
    <FluidTouchControls
      mode={fluidMode}
      activeTool={fluidTool}
      touchToolActive={touchToolMode}
      fluidType={fluidTypeId}
      brushRadiusMm={fluidBrushRadiusMm}
      emissionIntensity={fluidEmissionIntensity}
      viscosityOverride={fluidViscosityOverride}
      fluidOptions={baseFluidProfiles}
      reservoirs={fluidReservoirs}
      {portLabels}
      activeTexels={fluidActiveTexels}
      onModeChange={setFluidMode}
      {onToolChange}
      {onToggleViewportTool}
      {onFluidTypeChange}
      {onBrushRadiusChange}
      {onEmissionIntensityChange}
      {onViscosityOverrideChange}
      onFillPort={fillFluidPort}
      onDrainPort={drainFluidPort}
      onToggleLeak={toggleFluidPortLeak}
      onPulseRelease={pulseFluidRelease}
      onCleanAll={cleanAllFluids}
      onApplyDefaultRegion={applyDefaultFluidRegion}
    />
  </div>

  <details class="panel-box lab-adv" bind:open={drawers.cutaway} data-testid="interior-cutaway-controls">
    <summary>Interior &amp; cutaway view</summary>
    <div class="panel-stack lab-adv-body">
      {#if viewportInspect}<p>Turn X-Ray and Cutaway on with the buttons on the viewport; their settings are here.</p>{/if}
      <div class="btn-strip" role="group" aria-label="Interior inspection modes">
        {#if !viewportInspect}
          <button
            type="button"
            class="pill-btn"
            aria-pressed={!!inspectionSettings.cutaway}
            onclick={() => (inspectionSettings = { ...inspectionSettings, cutaway: !inspectionSettings.cutaway })}
          >
            Sagittal cutaway
          </button>
          <button
            type="button"
            class="pill-btn"
            aria-pressed={!!inspectionSettings.xray}
            onclick={() => (inspectionSettings = { ...inspectionSettings, xray: !inspectionSettings.xray })}
          >
            X-Ray
          </button>
        {/if}
        <button
          type="button"
          class="pill-btn"
          aria-pressed={!!inspectionSettings.measurementOverlay}
          onclick={() =>
            (inspectionSettings = {
              ...inspectionSettings,
              measurementOverlay: !inspectionSettings.measurementOverlay,
            })}
        >
          Measurement overlay
        </button>
        <button
          type="button"
          class="pill-btn"
          disabled={!inspectionIds.includes(selectedOrificeId)}
          aria-pressed={interiorScopeActive}
          onclick={() => {
            if (!interiorScopeActive) beforeScope = cameraMode;
            interiorScopeActive = !interiorScopeActive;
            cameraMode = interiorScopeActive ? 'interior' : beforeScope;
          }}
        >
          Interior scope
        </button>
        <button
          type="button"
          class="pill-btn"
          aria-pressed={!!inspectionSettings.probeLight}
          onclick={() =>
            (inspectionSettings = {
              ...inspectionSettings,
              probeLight: !inspectionSettings.probeLight,
            })}
        >
          Probe light
        </button>
        <button
          type="button"
          class="pill-btn"
          onclick={() => {
            const portId = selectedOrificeId || 'mouth';
            const existing = sceneData.ports.find((p) => p.portId === portId)?.objects?.length ?? 0;
            if (!existing) addObject();
            const port = sceneData.ports.find((p) => p.portId === portId);
            const firstObj = port?.objects?.[0];
            if (firstObj) {
              adjustObject(portId, 0, firstObj, {
                depthMm: Math.max(firstObj.depthMm ?? 0, 42),
                motion: { kind: 'stroke', hz: 0.45, amplitudeMm: 18, amplitudeDeg: 0 },
              });
            }
            inspectionSettings = { ...inspectionSettings, xray: true, xrayOpacity: inspectionSettings.xrayOpacity ?? 0.28 };
            if (cameraMode === 'full') focusCamera('lower');
          }}
        >
          Test object + X-Ray
        </button>
      </div>
      {#if inspectionSettings.cutaway}
        <div class="btn-strip" role="group" aria-label="Cutaway orientation">
          <button
            type="button"
            class="pill-btn"
            onclick={() => {
              const next = (((inspectionSettings.cutawayAngleDeg ?? 0) + 180 + 180) % 360) - 180;
              inspectionSettings = { ...inspectionSettings, cutawayAngleDeg: next };
            }}
          >
            Flip cutaway side
          </button>
        </div>
        <label>
          <span>Cutaway angle · {Math.round(inspectionSettings.cutawayAngleDeg ?? 0)} deg</span>
          <input
            type="range"
            min="-180"
            max="180"
            step="1"
            value={Math.round(inspectionSettings.cutawayAngleDeg ?? 0)}
            oninput={(e) => (inspectionSettings = { ...inspectionSettings, cutawayAngleDeg: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Slice offset · {Math.round((inspectionSettings.cutawayConstant ?? 0) * 1000)} mm</span>
          <input
            type="range"
            min="-60"
            max="60"
            step="1"
            value={Math.round((inspectionSettings.cutawayConstant ?? 0) * 1000)}
            oninput={(e) =>
              (inspectionSettings = {
                ...inspectionSettings,
                cutawayConstant: e.currentTarget.valueAsNumber / 1000,
              })}
          />
        </label>
      {/if}
      {#if inspectionSettings.xray}
        <label>
          <span>X-Ray layer</span>
          <select
            aria-label="X-Ray layer"
            value={debugOverlay.anatomyLayer ?? 'organs'}
            onchange={(e) => (debugOverlay = { ...debugOverlay, anatomyLayer: e.currentTarget.value as RigDebugOverlayOptions['anatomyLayer'] })}
          >
            <option value="organs">Internal organs</option>
            <option value="skeleton">Skeleton</option>
            <option value="musculature">Muscle groups</option>
            <option value="circulation">Major vessels</option>
          </select>
        </label>
        <p>Stylized study models. Use skin opacity to compare joint positions. Red shows arteries and blue shows veins.</p>
        <label>
          <span>Skin opacity · {Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}%</span>
          <input
            type="range"
            min="5"
            max="70"
            step="1"
            value={Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}
            oninput={(e) =>
              (inspectionSettings = {
                ...inspectionSettings,
                xrayOpacity: e.currentTarget.valueAsNumber / 100,
              })}
          />
        </label>
      {/if}
      {#if interiorScopeActive}
        {#if selectedOrificeId === 'mouth'}
          <label>
            <input type="checkbox" aria-label="Digestive route" bind:checked={digestiveRoute} />
            Continue into the digestive tract
          </label>
          {#if digestiveRoute}
            {#if outletAvailable}
              <label><input type="checkbox" aria-label="Include integrated outlet" bind:checked={extendRoute} />Include integrated outlet</label>
            {/if}
            <p>
              Stylized inspection model through the lower bowel. {extendRoute
                ? 'Continue through the outer rim.'
                : 'The route ends inside the pelvis.'}
            </p>
          {/if}
        {/if}
        <p>Probe POV follows the selected opening. Change depth or look around, then switch off Interior scope to return.</p>
        <label>
          <span>Scope depth · {Math.min(interiorDepthMm, inspectionDepth)} mm</span>
          <input
            type="range"
            min="0"
            max={inspectionDepth}
            step="1"
            value={Math.min(interiorDepthMm, inspectionDepth)}
            oninput={(e) => (interiorDepthMm = e.currentTarget.valueAsNumber)}
          />
        </label>
        <label>
          <span>Look yaw · {interiorLookYawDeg} deg</span>
          <input type="range" min="-90" max="90" step="1" bind:value={interiorLookYawDeg} />
        </label>
        <label>
          <span>Look pitch · {interiorLookPitchDeg} deg</span>
          <input type="range" min="-60" max="60" step="1" bind:value={interiorLookPitchDeg} />
        </label>
        <label>
          <span>FOV · {interiorFovDeg} deg</span>
          <input type="range" min="60" max="110" step="1" bind:value={interiorFovDeg} />
        </label>
        <label>
          <span>Scope light · {interiorLightLumens} lm</span>
          <input type="range" min="0" max="60" step="1" bind:value={interiorLightLumens} />
        </label>
      {/if}
    </div>
  </details>

  <details class="soft-tissue-lab lab-adv" bind:open={drawers.tissue} data-testid="soft-tissue-lab">
    <summary>Soft tissue &amp; skin contacts</summary>
    <div class="panel-stack lab-adv-body">
      <label class="inline-check">
        <input
          type="checkbox"
          aria-label="Secondary motion"
          checked={softTissue.secondaryMotion}
          onchange={(e) => setSoftTissue({ ...softTissue, secondaryMotion: e.currentTarget.checked })}
        />
        <span>Secondary motion (off when Display motion is reduced)</span>
      </label>
      <div class="two-col">
        {#each softRegions as region (region.id)}
          <label>
            <span>{region.label} jiggle <output>{softTissue.jigglePct[region.id]}%</output></span>
            <input
              type="range"
              aria-label={`${region.label} jiggle`}
              min="0"
              max="150"
              value={softTissue.jigglePct[region.id]}
              oninput={(e) => setSoftTissue({ ...softTissue, jigglePct: { ...softTissue.jigglePct, [region.id]: e.currentTarget.valueAsNumber } })}
            />
          </label>
          <label>
            <span>{region.label} firmness <output>{softTissue.firmness[region.id].toFixed(2)}×</output></span>
            <input
              type="range"
              aria-label={`${region.label} firmness`}
              min="25"
              max="400"
              value={Math.round(softTissue.firmness[region.id] * 100)}
              oninput={(e) =>
                setSoftTissue({ ...softTissue, firmness: { ...softTissue.firmness, [region.id]: e.currentTarget.valueAsNumber / 100 } })}
            />
          </label>
        {/each}
      </div>
      <button type="button" class="pill-btn" onclick={() => setSoftTissue(defaultSoftTissueSettings())}>Natural</button>
      <h3>Skin contacts</h3>
      <div class="btn-strip" role="group" aria-label="Skin contacts">
        {#each skinTryouts as t (t.id)}
          <button type="button" class="pill-btn" onclick={() => tryoutSkinContact(t)}>{t.label}</button>
        {/each}
        <button type="button" class="pill-btn" onclick={clearSkinTryouts}>Release all</button>
      </div>
      {#if skinContactStatus}<p class="hint" role="status">{skinContactStatus}</p>{/if}
      <h3>Contact objects</h3>
      <button
        class="pill-btn"
        type="button"
        disabled={contactObject.kind === 'none' || pinnedSolids.length >= 8}
        onclick={() => {
          pinnedSolids.push({ ...contactObject });
          contactObject = { ...contactObject, kind: 'none' };
        }}
      >
        Keep solid and add another
      </button>
      {#each pinnedSolids as obj, i}
        <button type="button" class="pill-btn" onclick={() => pinnedSolids.splice(i, 1)}>Remove {i + 1} · {obj.kind} · {obj.site}</button>
      {/each}
      <p class="hint">A solid pressed into the skin: the skin takes its shape and the soft tissue gives way.</p>
      <div class="btn-strip" role="group" aria-label="Contact object shape">
        {#each contactObjectKinds as k (k.id)}
          <button
            type="button"
            class="pill-btn"
            aria-pressed={contactObject.kind === k.id}
            onclick={() => (contactObject = { ...contactObject, kind: k.id })}
          >
            {k.label}
          </button>
        {/each}
      </div>
      <div class="two-col">
        <label>
          <span>Where</span>
          <select
            aria-label="Contact object site"
            value={contactObject.site}
            onchange={(e) => (contactObject = { ...contactObject, site: e.currentTarget.value })}
          >
            {#each contactObjectSites as site (site.id)}
              <option value={site.id}>{site.label}</option>
            {/each}
          </select>
        </label>
        <label>
          <span>Size <output>{contactObject.sizeMm} mm</output></span>
          <input
            type="range"
            aria-label="Contact object size"
            min="8"
            max="80"
            value={contactObject.sizeMm}
            oninput={(e) => (contactObject = { ...contactObject, sizeMm: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Press <output>{contactObject.pushMm} mm</output></span>
          <input
            type="range"
            aria-label="Contact object press depth"
            min="0"
            max="25"
            value={contactObject.pushMm}
            oninput={(e) => (contactObject = { ...contactObject, pushMm: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Squeeze chest from the sides <output>{sidePressMm} mm</output></span>
          <input
            type="range"
            aria-label="Side squeeze"
            min="0"
            max="60"
            value={sidePressMm}
            oninput={(e) => setSidePress(e.currentTarget.valueAsNumber)}
          />
        </label>
      </div>
    </div>
  </details>

  <details class="panel-box lab-adv" bind:open={drawers.objects} data-testid="scene-objects-controls">
    <summary>Scene objects and grip</summary>
    <div class="panel-stack lab-adv-body">
      <p>
        Choose an opening below, then add up to four objects. Hold keeps the last solved depth. Remove releases the object. A blocked object stays
        out.
      </p>
      <div class="btn-strip">
        <select aria-label="Scene object profile" bind:value={objectKind}>
          {#each objectProfiles as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
        </select>
        {#if inspectionIds.includes(selectedOrificeId)}
          <button type="button" class="pill-btn" onclick={addObject}>Add to {selectedOrificeId}</button>
        {:else}
          <span>No opening selected for this body.</span>
        {/if}
        <button type="button" class="pill-btn" onclick={clearScene}>Release scene</button>
      </div>
      {#if adultAddon && isAdultHooksAllowed(age) && inspectionIds.includes(selectedOrificeId)}
        <div class="btn-strip">
          <select aria-label="Actor hand" bind:value={limbSide}>
            <option value="self-left">Left hand</option>
            <option value="self-right">Right hand</option>
          </select>
          <select aria-label="Contact surface" bind:value={limbMode}>
            <option value="fingers">Fingers</option>
            <option value="fist">Closed hand</option>
            <option value="forearm">Hand and forearm</option>
          </select>
          <button type="button" class="pill-btn" onclick={addHand}>Reach toward {selectedOrificeId}</button>
        </div>
      {/if}
      {#each uniqueScenePorts as port (port.portId)}
        {#each port.hands ?? [] as hand, i}
          {#if adultAddon && isAdultHooksAllowed(age) && hand.source.startsWith('self-')}
            {@const report = handReports.find((s) => s.source === hand.source && s.portId === port.portId)}
            <p>
              {hand.source === 'self-left' ? 'Left' : 'Right'} · {hand.limb ?? 'fingers'} · {port.portId} · {report?.contacts
                ? (report.reachable ? 'Reached' : 'Limited') + ' · ' + Math.round(report.depthMm) + ' mm'
                : 'No contact'}
            </p>
            <div class="btn-strip">
              {#if !hand.limb || hand.limb === 'fingers'}
                <label>
                  Fingers
                  <select
                    aria-label={hand.source + ' finger count'}
                    value={hand.fingerCount}
                    onchange={(e) => editHand(port.portId, hand, { fingerCount: Number(e.currentTarget.value) as 1 | 2 | 3 | 4 })}
                  >
                    {#each [1, 2, 3, 4] as count}<option value={count}>{count}</option>{/each}
                  </select>
                </label>
              {/if}
              <label>
                Depth · {hand.depthMm} mm
                <input
                  aria-label={hand.source + ' depth'}
                  type="range"
                  min="-5"
                  max={hand.limb === 'forearm' ? 500 : 200}
                  step="1"
                  value={hand.depthMm}
                  oninput={(e) => editHand(port.portId, hand, { depthMm: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                Roll · {hand.rollDeg ?? 0}°
                <input
                  aria-label={hand.source + ' roll'}
                  type="range"
                  min="-180"
                  max="180"
                  value={hand.rollDeg ?? 0}
                  oninput={(e) => editHand(port.portId, hand, { rollDeg: e.currentTarget.valueAsNumber })}
                />
              </label>
              <select
                aria-label={hand.source + ' motion'}
                value={hand.motion?.kind ?? 'hold'}
                onchange={(e) =>
                  editHand(port.portId, hand, {
                    motion: { ...hand.motion, kind: e.currentTarget.value as NonNullable<Rig3DPortSceneHand['motion']>['kind'] },
                  })}
              >
                <option value="hold">Hold</option>
                <option value="stroke">Stroke</option>
                <option value="twist">Twist</option>
                {#if hand.motion?.kind === 'pulse' || hand.motion?.kind === 'circle'}<option value={hand.motion.kind}>{hand.motion.kind}</option>{/if}
              </select>
              {#if hand.motion && hand.motion.kind !== 'hold'}
                {@const motion = hand.motion}
                <label>
                  Speed · {motion.hz ?? 0.5} Hz
                  <input
                    aria-label={hand.source + ' speed'}
                    type="range"
                    min="0"
                    max="4"
                    step="0.05"
                    value={motion.hz ?? 0.5}
                    oninput={(e) => editHand(port.portId, hand, { motion: { ...motion, hz: e.currentTarget.valueAsNumber } })}
                  />
                </label>
              {/if}
              <button type="button" class="pill-btn" onclick={() => removeHand(port.portId, i)}>Release hand</button>
            </div>
          {/if}
        {/each}
        {#each port.objects ?? [] as obj, i}
          {@const solved = orificeMetrics[port.portId]?.contacts?.find((c) => c.id === (obj.id ?? 'object-' + (i + 1)))}
          <p>
            {port.portId} · {obj.shape?.label ?? obj.shape?.id ?? obj.profileId} · {solved?.blocked
              ? 'Blocked · outside'
              : (solved?.depthMm ?? 0).toFixed(1) + ' mm' + (solved?.stopped ? ' · stopped at ' + solved.stopReason : '')}
          </p>
          <div class="btn-strip">
            <input
              type="range"
              aria-label={port.portId + ' object ' + (i + 1) + ' depth'}
              min="0"
              max="200"
              value={obj.depthMm}
              disabled={obj.grip === 'locked'}
              oninput={(e) => adjustObject(port.portId, i, obj, { depthMm: e.currentTarget.valueAsNumber })}
            />
            <select
              aria-label={port.portId + ' object ' + (i + 1) + ' grip'}
              value={obj.grip ?? 'free'}
              onchange={(e) => {
                adjustObject(port.portId, i, obj, {
                  depthMm: solved?.depthMm ?? obj.depthMm,
                  grip: e.currentTarget.value as Rig3DPortSceneObject['grip'],
                });
              }}
            >
              <option value="free">Free</option><option value="friction">Grip</option><option value="locked">Hold</option>
            </select>
            <button type="button" class="pill-btn" onclick={() => removeObject(port.portId, i)}>Remove {i + 1}</button>
          </div>
          <details>
            <summary>Motion and angle · {i + 1}</summary>
            <label>
              Motion
              <select
                aria-label={port.portId + ' object ' + (i + 1) + ' motion'}
                value={obj.motion?.kind ?? 'hold'}
                onchange={(e) =>
                  adjustObject(port.portId, i, obj, {
                    motion: {
                      kind: e.currentTarget.value === 'stroke' ? 'stroke' : e.currentTarget.value === 'twist' ? 'twist' : 'hold',
                      hz: obj.motion?.hz ?? 0.5,
                      amplitudeMm: obj.motion?.amplitudeMm ?? 10,
                      amplitudeDeg: obj.motion?.amplitudeDeg ?? 35,
                    },
                  })}
              >
                <option value="hold">Still</option><option value="stroke">In and out</option><option value="twist">Twist</option>
              </select>
            </label>
            {#if obj.motion?.kind === 'stroke' || obj.motion?.kind === 'twist'}
              {@const motion = obj.motion}
              {@const twist = motion.kind === 'twist'}
              <label>
                Speed · {motion.hz ?? 0.5} Hz
                <input
                  type="range"
                  aria-label={port.portId + ' object ' + (i + 1) + ' speed'}
                  min="0"
                  max="4"
                  step="0.05"
                  value={motion.hz ?? 0.5}
                  oninput={(e) => adjustObject(port.portId, i, obj, { motion: { ...motion, hz: e.currentTarget.valueAsNumber } })}
                />
              </label>
              <label>
                Travel · {twist ? (motion.amplitudeDeg ?? 30) + '°' : (motion.amplitudeMm ?? 20) + ' mm'}
                <input
                  type="range"
                  aria-label={port.portId + ' object ' + (i + 1) + ' travel'}
                  min="0"
                  max={twist ? 180 : 100}
                  value={twist ? (motion.amplitudeDeg ?? 30) : (motion.amplitudeMm ?? 20)}
                  oninput={(e) =>
                    adjustObject(port.portId, i, obj, {
                      motion: { ...motion, [twist ? 'amplitudeDeg' : 'amplitudeMm']: e.currentTarget.valueAsNumber },
                    })}
                />
              </label>
              {#if obj.grip === 'locked' && !twist}<p>Hold fixes the depth. Choose Free or Grip to resume movement.</p>{/if}
            {/if}
            {#each ['rollDeg', 'pitchDeg', 'yawDeg'] as axis (axis)}
              {@const key = axis as 'rollDeg' | 'pitchDeg' | 'yawDeg'}
              {@const limit = key === 'rollDeg' ? 180 : 60}
              <label>
                {axis.charAt(0).toUpperCase() + axis.slice(1, -3)} · {obj[key] ?? 0}°
                <input
                  type="range"
                  aria-label={port.portId + ' object ' + (i + 1) + ' ' + axis.slice(0, -3)}
                  min={-limit}
                  max={limit}
                  value={obj[key] ?? 0}
                  oninput={(e) => adjustObject(port.portId, i, obj, { [key]: e.currentTarget.valueAsNumber })}
                />
              </label>
            {/each}
          </details>
        {/each}
      {/each}
      <textarea aria-label="Contact scene JSON" rows="4" style="width:100%" bind:value={sceneText}></textarea>
      <button class="pill-btn" type="button" onclick={() => (sceneText = JSON.stringify($state.snapshot(sceneData), null, 2))}>
        Export scene JSON
      </button>
      <button class="pill-btn" type="button" onclick={loadScene}>Apply scene JSON</button>
      <p aria-live="polite">{sceneMessage}</p>
    </div>
  </details>
</div>
