<script lang="ts">
  import type { Snippet } from 'svelte';
  import { CHARACTER_VISUAL_OPTIONS, type MakeupConfig, type PoseId } from '@lifesim/bundled';
  import {
    BODY_ANIMATION_CATALOG,
    FURNITURE_PRESETS,
    type AnimationCatalogEntry,
    type BodyPartRotationOffsets,
    type FullAnimationInput,
    type FurnitureId,
    type GazeMode,
    type HandPoseId,
    type OralAnimationInput,
    type SceneAnimationTrack,
  } from '../../lib/rig3d';
  import type { SalivaReading } from '../../lib/rig3d/saliva';
  import { maxSteps, validDuration } from '../../lib/rig3d/scene-file';
  import AnimationLibrary from '../AnimationLibrary.svelte';
  import MakeupControls from '../MakeupControls.svelte';
  import OralAnimationControls from '../OralAnimationControls.svelte';
  import StudioHistory from '../StudioHistory.svelte';

  type OralPropState = NonNullable<OralAnimationInput['prop']>;

  let {
    drawers = $bindable(),
    poseStrip,
    animationCatalog,
    activeAnimationIds,
    selectAnimation,
    onHoverPreview,
    autoFrameOnPoseSelect = $bindable(true),
    motionRhythmUi = $bindable(0.45),
    motionIntensityUi = $bindable(0.65),
    motionPhaseDegUi = $bindable(0),
    animState = $bindable<FullAnimationInput>(),
    poseId = $bindable<PoseId>(),
    furnitureId = $bindable<FurnitureId>(),
    expressionOverride = $bindable<string>(),
    poseEntries,
    addonBodyEntries,
    addonOralEntries,
    bodyPartSliders,
    updateBodyPart,
    handPoses,
    propKinds,
    updateProp,
    oralState,
    onOralStateChange,
    oralFluid,
    spitOnce,
    paused,
    mouthOwnerNotice,
    showExtendedOral,
    makeupConfig,
    onMakeupChange,
    seqTrack,
    seqTotal,
    seqTime,
    seqPlaying,
    seqPreview,
    seqActiveIndex,
    seqNote,
    seqJsonDraft = $bindable(''),
    seqStepDuration = $bindable(1.5),
    syncLooks = $bindable(false),
    trackAvailable,
    trackPointsCount,
    onStopSequence,
    onEditSequence,
    onAddCurrentKeyframe,
    onToggleSeqPlay,
    onSeekSequence,
    onModifyStep,
    onExportSequence,
    onLoadSequence,
  }: {
    drawers: Record<'body' | 'hands' | 'face' | 'makeup' | 'sequence', boolean>;
    poseStrip: Snippet;
    animationCatalog: AnimationCatalogEntry[];
    activeAnimationIds: string[];
    selectAnimation: (entry: AnimationCatalogEntry) => void;
    onHoverPreview: (id: string | null) => void;
    autoFrameOnPoseSelect: boolean;
    motionRhythmUi: number;
    motionIntensityUi: number;
    motionPhaseDegUi: number;
    animState: FullAnimationInput;
    poseId: PoseId;
    furnitureId: FurnitureId;
    expressionOverride: string;
    poseEntries: [PoseId, unknown][];
    addonBodyEntries: AnimationCatalogEntry[];
    addonOralEntries: AnimationCatalogEntry[];
    bodyPartSliders: readonly [keyof BodyPartRotationOffsets, string, number, number][];
    updateBodyPart: (part: keyof BodyPartRotationOffsets, deg: number) => void;
    handPoses: { id: HandPoseId; label: string }[];
    propKinds: readonly { id: NonNullable<OralPropState['kind']>; label: string }[];
    updateProp: (patch: Partial<OralPropState>) => void;
    oralState: OralAnimationInput;
    onOralStateChange: (next: OralAnimationInput) => void;
    oralFluid?: SalivaReading;
    spitOnce?: () => void;
    paused?: boolean;
    mouthOwnerNotice: string;
    showExtendedOral: boolean;
    makeupConfig: MakeupConfig;
    onMakeupChange: (next: MakeupConfig) => void;
    seqTrack: SceneAnimationTrack;
    seqTotal: number;
    seqTime: number;
    seqPlaying: boolean;
    seqPreview: boolean;
    seqActiveIndex: number;
    seqNote: string;
    seqJsonDraft: string;
    seqStepDuration: number;
    syncLooks: boolean;
    trackAvailable: boolean;
    trackPointsCount: number;
    onStopSequence: (keepLook?: boolean) => void;
    onEditSequence: (label: string, keyframes: SceneAnimationTrack['keyframes'], loop?: boolean) => void;
    onAddCurrentKeyframe: () => void;
    onToggleSeqPlay: () => void;
    onSeekSequence: (t: number) => void;
    onModifyStep: (index: number, action: 'earlier' | 'later' | 'remove' | number) => void;
    onExportSequence: (withLooks?: boolean) => void;
    onLoadSequence: () => void;
  } = $props();
</script>

<div class="panel-stack">
  <label class="inline-check">
    <input type="checkbox" bind:checked={autoFrameOnPoseSelect} />
    <span>Frame camera on pose select</span>
  </label>

  <AnimationLibrary
    entries={animationCatalog}
    activeIds={activeAnimationIds}
    onSelect={selectAnimation}
    onHover={(entry) => onHoverPreview(entry?.id ?? null)}
    bind:motionRhythm={motionRhythmUi}
    bind:motionIntensity={motionIntensityUi}
    bind:motionPhaseDeg={motionPhaseDegUi}
  />

  {@render poseStrip()}

  <details class="lab-adv" bind:open={drawers.body} data-testid="lab-adv-body">
    <summary>Body, Posture &amp; Furniture</summary>
    <div class="panel-stack lab-adv-body">
      <h3>Body Activity Loops</h3>
      <div class="btn-strip" role="group" aria-label="Body loop">
        {#each BODY_ANIMATION_CATALOG as entry (entry.id)}
          <button type="button" class="pill-btn" aria-pressed={activeAnimationIds.includes(entry.id)} onclick={() => selectAnimation(entry)}>
            {entry.label}
          </button>
        {/each}
      </div>
      {#if addonBodyEntries.length > 0}
        <h3>Add-on Poses &amp; Loops</h3>
        <div class="btn-strip" role="group" aria-label="Add-on body loops">
          {#each addonBodyEntries as entry (entry.id)}
            <button type="button" class="pill-btn" aria-pressed={activeAnimationIds.includes(entry.id)} onclick={() => selectAnimation(entry)}>
              {entry.label}
            </button>
          {/each}
        </div>
      {/if}

      <div class="two-col">
        <label>
          <span>Base static pose</span>
          <select
            aria-label="Static pose preset"
            value={poseId}
            onchange={(e) => {
              poseId = e.currentTarget.value as PoseId;
              animState = { ...animState, bodyLoop: 'pose-static' };
            }}
          >
            {#each poseEntries as [id] (id)}
              <option value={id}>
                {id
                  .split('-')
                  .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
                  .join(' ')}
              </option>
            {/each}
          </select>
        </label>
        <label>
          <span>Furniture / surface</span>
          <select
            aria-label="Furniture scene align"
            value={furnitureId}
            onchange={(e) => {
              const f = e.currentTarget.value as FurnitureId;
              furnitureId = f;
              animState = { ...animState, bodyLoop: FURNITURE_PRESETS[f].bodyLoop };
            }}
          >
            {#each Object.values(FURNITURE_PRESETS) as furn (furn.id)}
              <option value={furn.id}>{furn.label}</option>
            {/each}
          </select>
        </label>
      </div>

      <h3>Breathing &amp; Exertion</h3>
      <div class="two-col">
        <label>
          <span>Breath rate <output>{animState.breathing?.rateBpm ?? 14} /min</output></span>
          <input
            type="range"
            aria-label="Breath rate"
            min="6"
            max="40"
            value={animState.breathing?.rateBpm ?? 14}
            oninput={(e) => (animState = { ...animState, breathing: { ...animState.breathing, rateBpm: e.currentTarget.valueAsNumber } })}
          />
        </label>
        <label>
          <span>Breath depth <output>{Math.round((animState.breathing?.depth ?? 1) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Breath depth"
            min="20"
            max="200"
            value={Math.round((animState.breathing?.depth ?? 1) * 100)}
            oninput={(e) => (animState = { ...animState, breathing: { ...animState.breathing, depth: e.currentTarget.valueAsNumber / 100 } })}
          />
        </label>
        <label>
          <span>Exertion <output>{animState.breathing?.exertionPct ?? 15}%</output></span>
          <input
            type="range"
            aria-label="Exertion level"
            min="0"
            max="100"
            value={animState.breathing?.exertionPct ?? 15}
            oninput={(e) => (animState = { ...animState, breathing: { ...animState.breathing, exertionPct: e.currentTarget.valueAsNumber } })}
          />
        </label>
        <div class="align-end">
          <button
            type="button"
            class="pill-btn"
            onclick={() =>
              (animState = {
                ...animState,
                breathing: { ...animState.breathing, sighTrigger: (animState.breathing?.sighTrigger ?? 0) + 1 },
              })}
          >
            Trigger Deep Sigh
          </button>
        </div>
      </div>

      <details>
        <summary>Per-Body-Part Joint Offsets (Hips, Spine, Chest, Neck, Head, Limbs, Toes)</summary>
        <div class="two-col parts-grid">
          {#each bodyPartSliders as [key, label, min, max] (key)}
            <label>
              <span>{label} <output>{animState.bodyParts?.[key] ?? 0}°</output></span>
              <input
                type="range"
                aria-label={label}
                {min}
                {max}
                value={animState.bodyParts?.[key] ?? 0}
                oninput={(e) => updateBodyPart(key, e.currentTarget.valueAsNumber)}
              />
            </label>
          {/each}
        </div>
        <button type="button" class="pill-btn" onclick={() => (animState = { ...animState, bodyParts: {} })}> Reset Joint Offsets </button>
      </details>
    </div>
  </details>

  <details class="lab-adv" bind:open={drawers.hands} data-testid="lab-adv-hands">
    <summary>Hands, Fingers &amp; Props</summary>
    <div class="panel-stack lab-adv-body">
      <h3>Parametric Contact Prop (Cylinder / Oval / Food)</h3>
      <div class="btn-strip" role="group" aria-label="Oral prop kind">
        {#each propKinds as pk (pk.id)}
          <button
            type="button"
            class="pill-btn"
            aria-pressed={(oralState.prop?.kind ?? 'none') === pk.id}
            onclick={() =>
              updateProp({
                kind: pk.id,
                aspectRatio: pk.id === 'oval' || pk.id === 'popsicle' ? 0.55 : 1,
                diameterMm: pk.id === 'straw' ? 6 : pk.id === 'cup' ? 28 : 16,
              })}
          >
            {pk.label}
          </button>
        {/each}
      </div>

      <div class="btn-strip" role="group" aria-label="Prop hold mode">
        <button type="button" class="pill-btn" aria-pressed={oralState.prop?.handHeld !== false} onclick={() => updateProp({ handHeld: true })}>
          Hand-held (Arm IK)
        </button>
        <button type="button" class="pill-btn" aria-pressed={oralState.prop?.handHeld === false} onclick={() => updateProp({ handHeld: false })}>
          Unobstructed Close-up
        </button>
        <label class="inline-check">
          <input
            type="checkbox"
            checked={!!oralState.prop?.animateMotion}
            onchange={(e) => updateProp({ animateMotion: e.currentTarget.checked })}
          />
          <span>Animate insertion stroke</span>
        </label>
      </div>

      <div class="two-col">
        <label>
          <span>Diameter <output>{oralState.prop?.diameterMm ?? 14} mm</output></span>
          <input
            type="range"
            aria-label="Prop diameter"
            min="4"
            max="34"
            value={oralState.prop?.diameterMm ?? 14}
            oninput={(e) => updateProp({ diameterMm: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Oval aspect <output>{(oralState.prop?.aspectRatio ?? 1).toFixed(2)}</output></span>
          <input
            type="range"
            aria-label="Prop oval aspect ratio"
            min="35"
            max="120"
            value={Math.round((oralState.prop?.aspectRatio ?? 1) * 100)}
            oninput={(e) => updateProp({ aspectRatio: e.currentTarget.valueAsNumber / 100 })}
          />
        </label>
        <label>
          <span>Length <output>{oralState.prop?.lengthMm ?? 110} mm</output></span>
          <input
            type="range"
            aria-label="Prop length"
            min="45"
            max="200"
            value={oralState.prop?.lengthMm ?? 110}
            oninput={(e) => updateProp({ lengthMm: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Insertion depth <output>{oralState.prop?.insertionDepthMm ?? 16} mm</output></span>
          <input
            type="range"
            aria-label="Prop insertion depth"
            min="0"
            max="50"
            value={oralState.prop?.insertionDepthMm ?? 16}
            oninput={(e) => updateProp({ insertionDepthMm: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Prop pitch <output>{oralState.prop?.pitchDeg ?? 0}°</output></span>
          <input
            type="range"
            aria-label="Prop pitch angle"
            min="-30"
            max="30"
            value={oralState.prop?.pitchDeg ?? 0}
            oninput={(e) => updateProp({ pitchDeg: e.currentTarget.valueAsNumber })}
          />
        </label>
        <label>
          <span>Prop yaw <output>{oralState.prop?.yawDeg ?? 0}°</output></span>
          <input
            type="range"
            aria-label="Prop yaw angle"
            min="-30"
            max="30"
            value={oralState.prop?.yawDeg ?? 0}
            oninput={(e) => updateProp({ yawDeg: e.currentTarget.valueAsNumber })}
          />
        </label>
      </div>

      <h3>Articulated 5-Finger Hand Grips (20 Finger Bones)</h3>
      <div class="two-col">
        <div class="panel-box">
          <label>
            <span>Left hand grip</span>
            <select
              aria-label="Left hand pose"
              value={animState.leftHandPose ?? 'relaxed'}
              onchange={(e) => (animState = { ...animState, leftHandPose: e.currentTarget.value as HandPoseId })}
            >
              {#each handPoses as hp (hp.id)}
                <option value={hp.id}>{hp.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>L curl offset <output>{Math.round((animState.leftFingerCurl ?? 0) * 100)}%</output></span>
            <input
              type="range"
              aria-label="Left finger curl"
              min="-50"
              max="80"
              value={Math.round((animState.leftFingerCurl ?? 0) * 100)}
              oninput={(e) => (animState = { ...animState, leftFingerCurl: e.currentTarget.valueAsNumber / 100 })}
            />
          </label>
          <label>
            <span>L spread <output>{Math.round((animState.leftFingerSpread ?? 0) * 100)}%</output></span>
            <input
              type="range"
              aria-label="Left finger spread"
              min="-50"
              max="80"
              value={Math.round((animState.leftFingerSpread ?? 0) * 100)}
              oninput={(e) => (animState = { ...animState, leftFingerSpread: e.currentTarget.valueAsNumber / 100 })}
            />
          </label>
        </div>
        <div class="panel-box">
          <label>
            <span>Right hand grip</span>
            <select
              aria-label="Right hand pose"
              value={animState.rightHandPose ?? 'relaxed'}
              onchange={(e) => (animState = { ...animState, rightHandPose: e.currentTarget.value as HandPoseId })}
            >
              {#each handPoses as hp (hp.id)}
                <option value={hp.id}>{hp.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>R curl offset <output>{Math.round((animState.rightFingerCurl ?? 0) * 100)}%</output></span>
            <input
              type="range"
              aria-label="Right finger curl"
              min="-50"
              max="80"
              value={Math.round((animState.rightFingerCurl ?? 0) * 100)}
              oninput={(e) => (animState = { ...animState, rightFingerCurl: e.currentTarget.valueAsNumber / 100 })}
            />
          </label>
          <label>
            <span>R spread <output>{Math.round((animState.rightFingerSpread ?? 0) * 100)}%</output></span>
            <input
              type="range"
              aria-label="Right finger spread"
              min="-50"
              max="80"
              value={Math.round((animState.rightFingerSpread ?? 0) * 100)}
              oninput={(e) => (animState = { ...animState, rightFingerSpread: e.currentTarget.valueAsNumber / 100 })}
            />
          </label>
        </div>
      </div>
    </div>
  </details>

  <details class="lab-adv" bind:open={drawers.face} data-testid="lab-adv-face-oral">
    <summary>Eyes, Face &amp; Oral</summary>
    <div class="panel-stack lab-adv-body">
      <h3>Facial Expression &amp; Eye Animation</h3>
      <div class="btn-strip" role="group" aria-label="Expression preset">
        {#each CHARACTER_VISUAL_OPTIONS.expression as exp (exp.id)}
          <button type="button" class="pill-btn" aria-pressed={expressionOverride === exp.id} onclick={() => (expressionOverride = exp.id)}>
            {exp.label}
          </button>
        {/each}
      </div>

      <div class="btn-strip">
        <label class="inline-check">
          <input
            type="checkbox"
            aria-label="Reactive face & eyes"
            checked={animState.reactiveExpressions !== false}
            onchange={(e) => (animState = { ...animState, reactiveExpressions: e.currentTarget.checked })}
          />
          <span>Reactive gaze, brows &amp; eyelids</span>
        </label>
        <label class="inline-check">
          <input
            type="checkbox"
            aria-label="Natural body rhythm"
            checked={!!animState.naturalRhythm}
            onchange={(e) => (animState = { ...animState, naturalRhythm: e.currentTarget.checked })}
          />
          <span>Natural tempo drift</span>
        </label>
      </div>

      <div class="btn-strip" role="group" aria-label="Eye gaze mode">
        {#each [['auto', 'Auto Gaze'], ['prop', 'Look at Prop'], ['camera', 'Camera'], ['wander', 'Wander'], ['manual', 'Manual Gaze']] as [gid, glabel] (gid)}
          <button
            type="button"
            class="pill-btn"
            aria-pressed={(animState.eyes?.gazeMode ?? 'auto') === gid}
            onclick={() => (animState = { ...animState, eyes: { ...animState.eyes, gazeMode: gid as GazeMode } })}
          >
            {glabel}
          </button>
        {/each}
      </div>

      <div class="two-col">
        <label>
          <span>Gaze yaw <output>{Math.round(((animState.eyes?.gazeYaw ?? 0) * 180) / Math.PI)}°</output></span>
          <input
            type="range"
            aria-label="Eye gaze yaw"
            min="-25"
            max="25"
            value={Math.round(((animState.eyes?.gazeYaw ?? 0) * 180) / Math.PI)}
            oninput={(e) =>
              (animState = {
                ...animState,
                eyes: { ...animState.eyes, gazeMode: 'manual', gazeYaw: (e.currentTarget.valueAsNumber * Math.PI) / 180 },
              })}
          />
        </label>
        <label>
          <span>Gaze pitch <output>{Math.round(((animState.eyes?.gazePitch ?? 0) * 180) / Math.PI)}°</output></span>
          <input
            type="range"
            aria-label="Eye gaze pitch"
            min="-20"
            max="20"
            value={Math.round(((animState.eyes?.gazePitch ?? 0) * 180) / Math.PI)}
            oninput={(e) =>
              (animState = {
                ...animState,
                eyes: { ...animState.eyes, gazeMode: 'manual', gazePitch: (e.currentTarget.valueAsNumber * Math.PI) / 180 },
              })}
          />
        </label>
        <label>
          <span>
            Left blink / wink <output>{(animState.eyes?.blinkL ?? -1) < 0 ? 'Auto' : Math.round(animState.eyes!.blinkL! * 100) + '%'}</output>
          </span>
          <input
            type="range"
            aria-label="Left eye blink"
            min="-5"
            max="100"
            value={(animState.eyes?.blinkL ?? -1) < 0 ? -5 : Math.round(animState.eyes!.blinkL! * 100)}
            oninput={(e) =>
              (animState = {
                ...animState,
                eyes: { ...animState.eyes, blinkL: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100 },
              })}
          />
        </label>
        <label>
          <span>
            Right blink / wink <output>{(animState.eyes?.blinkR ?? -1) < 0 ? 'Auto' : Math.round(animState.eyes!.blinkR! * 100) + '%'}</output>
          </span>
          <input
            type="range"
            aria-label="Right eye blink"
            min="-5"
            max="100"
            value={(animState.eyes?.blinkR ?? -1) < 0 ? -5 : Math.round(animState.eyes!.blinkR! * 100)}
            oninput={(e) =>
              (animState = {
                ...animState,
                eyes: { ...animState.eyes, blinkR: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100 },
              })}
          />
        </label>
        <label>
          <span>Wide eyes <output>{Math.round((animState.eyes?.wideEyes ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Wide eyes"
            min="0"
            max="100"
            value={Math.round((animState.eyes?.wideEyes ?? 0) * 100)}
            oninput={(e) => (animState = { ...animState, eyes: { ...animState.eyes, wideEyes: e.currentTarget.valueAsNumber / 100 } })}
          />
        </label>
        <label>
          <span>Eye squint <output>{Math.round((animState.eyes?.eyeSquint ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Eye squint"
            min="0"
            max="100"
            value={Math.round((animState.eyes?.eyeSquint ?? 0) * 100)}
            oninput={(e) => (animState = { ...animState, eyes: { ...animState.eyes, eyeSquint: e.currentTarget.valueAsNumber / 100 } })}
          />
        </label>
        <label>
          <span>
            Pupil dilation <output>
              {(animState.eyes?.pupilDilation ?? -1) < 0 ? 'Auto' : Math.round(animState.eyes!.pupilDilation! * 100) + '%'}
            </output>
          </span>
          <input
            type="range"
            aria-label="Pupil dilation"
            min="-5"
            max="100"
            value={(animState.eyes?.pupilDilation ?? -1) < 0 ? -5 : Math.round(animState.eyes!.pupilDilation! * 100)}
            oninput={(e) =>
              (animState = {
                ...animState,
                eyes: { ...animState.eyes, pupilDilation: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100 },
              })}
          />
        </label>
        <label>
          <span>Nostril flare <output>{Math.round((animState.face?.nostrilFlare ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Nostril flare"
            min="0"
            max="100"
            value={Math.round((animState.face?.nostrilFlare ?? 0) * 100)}
            oninput={(e) => (animState = { ...animState, face: { ...animState.face, nostrilFlare: e.currentTarget.valueAsNumber / 100 } })}
          />
        </label>
        <label>
          <span>Smile <output>{Math.round((animState.face?.smile ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Smile intensity"
            min="0"
            max="100"
            value={Math.round((animState.face?.smile ?? 0) * 100)}
            oninput={(e) => (animState = { ...animState, face: { ...animState.face, smile: e.currentTarget.valueAsNumber / 100 } })}
          />
        </label>
        <label>
          <span>Brows raise <output>{Math.round((animState.face?.browsUp ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Brows raise"
            min="0"
            max="100"
            value={Math.round((animState.face?.browsUp ?? 0) * 100)}
            oninput={(e) => (animState = { ...animState, face: { ...animState.face, browsUp: e.currentTarget.valueAsNumber / 100 } })}
          />
        </label>
        <label>
          <span>
            Heart rate BPM <output>{(animState.physiology?.heartRateBpm ?? -1) < 0 ? 'Auto' : animState.physiology!.heartRateBpm}</output>
          </span>
          <input
            type="range"
            aria-label="Heart rate BPM"
            min="40"
            max="180"
            value={(animState.physiology?.heartRateBpm ?? -1) < 0 ? 68 : animState.physiology!.heartRateBpm!}
            oninput={(e) => (animState = { ...animState, physiology: { ...animState.physiology, heartRateBpm: e.currentTarget.valueAsNumber } })}
          />
        </label>
        <label>
          <span>
            Blood flush <output>
              {(animState.physiology?.flushOverride ?? -1) < 0 ? 'Auto' : Math.round(animState.physiology!.flushOverride! * 100) + '%'}
            </output>
          </span>
          <input
            type="range"
            aria-label="Blood flush override"
            min="-5"
            max="100"
            value={(animState.physiology?.flushOverride ?? -1) < 0 ? -5 : Math.round(animState.physiology!.flushOverride! * 100)}
            oninput={(e) =>
              (animState = {
                ...animState,
                physiology: {
                  ...animState.physiology,
                  flushOverride: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100,
                },
              })}
          />
        </label>
      </div>

      <h3>Oral performance</h3>
      <p>Choose an action, then open manual overrides only when you need precise control.</p>
      <OralAnimationControls
        {oralState}
        {onOralStateChange}
        {oralFluid}
        {spitOnce}
        {paused}
        {addonOralEntries}
        activeIds={activeAnimationIds}
        onSelectAddon={selectAnimation}
        {mouthOwnerNotice}
        {showExtendedOral}
      />
    </div>
  </details>

  <details class="lab-adv" bind:open={drawers.makeup} data-testid="lab-adv-makeup">
    <summary>Makeup</summary>
    <div class="panel-stack lab-adv-body">
      <MakeupControls makeup={makeupConfig} onChange={onMakeupChange} />
    </div>
  </details>

  <details class="lab-adv" bind:open={drawers.sequence} data-testid="lab-adv-sequence">
    <summary>Animation Sequence</summary>
    <div class="panel-stack lab-adv-body" data-observer-private>
      <StudioHistory />
      <div class="workspace-intro">
        <h3>Scene animation sequence</h3>
        <label class="inline-check">
          <input
            type="checkbox"
            checked={syncLooks}
            onchange={(e) => {
              onStopSequence();
              syncLooks = e.currentTarget.checked;
            }}
            disabled={!trackAvailable || trackPointsCount < 2}
          /> Follow appearance timeline
        </label>
        <p>Save two looks in Character to fit their transitions to the total pose time. Stop returns to your starting view.</p>
        <label class="inline-check">
          <input
            type="checkbox"
            checked={seqTrack.loop}
            onchange={(e) => onEditSequence('Loop sequence', $state.snapshot(seqTrack.keyframes), e.currentTarget.checked)}
          /> Loop sequence
        </label>
      </div>
      <div class="btn-strip">
        <label class="inline-num">Step sec <input type="number" min="0.2" max="60" step="0.1" bind:value={seqStepDuration} /></label>
        <button
          type="button"
          class="pill-btn"
          disabled={!validDuration(seqStepDuration) || seqTrack.keyframes.length >= maxSteps}
          onclick={onAddCurrentKeyframe}
        >
          + Add Current Pose Step
        </button>
        <button type="button" class="pill-btn" aria-pressed={seqPlaying} disabled={!seqTotal} onclick={onToggleSeqPlay}>
          {seqPlaying ? 'Pause Sequence' : 'Play Sequence'}
        </button>
        <button type="button" class="pill-btn" disabled={!seqPreview && !seqPlaying} onclick={() => onStopSequence()}>Stop sequence</button>
        {#if syncLooks && trackPointsCount > 0}
          <button type="button" class="pill-btn" onclick={() => onStopSequence(true)}>Keep appearance frame</button>
        {/if}
      </div>
      {#if seqTotal}
        <label class="seq-time">
          Sequence position · {seqTime.toFixed(2)} / {seqTotal.toFixed(2)} s
          <input
            type="range"
            min="0"
            max={seqTotal}
            step="0.01"
            value={seqTime}
            aria-label="Sequence position"
            oninput={(e) => onSeekSequence(e.currentTarget.valueAsNumber)}
          />
        </label>
        <ol class="seq-list">
          {#each seqTrack.keyframes as kf, idx (kf.id)}
            <li class:active={seqPreview && idx === seqActiveIndex}>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={seqPreview && idx === seqActiveIndex}
                onclick={() => onSeekSequence(seqTrack.keyframes.slice(0, idx).reduce((t, k) => t + k.durationSec, 0))}
              >
                {idx + 1}. {kf.label}
              </button>
              <label class="inline-num">
                <input
                  type="number"
                  min="0.2"
                  max="60"
                  step="0.1"
                  value={kf.durationSec}
                  aria-label={'Pose ' + (idx + 1) + ' seconds'}
                  onchange={(e) => {
                    onModifyStep(idx, e.currentTarget.valueAsNumber);
                    e.currentTarget.value = String(seqTrack.keyframes[idx]!.durationSec);
                  }}
                /> s
              </label>
              <button
                type="button"
                class="pill-btn"
                aria-label={'Move pose ' + (idx + 1) + ' earlier'}
                disabled={!idx}
                onclick={() => onModifyStep(idx, 'earlier')}
              >
                ↑
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-label={'Move pose ' + (idx + 1) + ' later'}
                disabled={idx === seqTrack.keyframes.length - 1}
                onclick={() => onModifyStep(idx, 'later')}
              >
                ↓
              </button>
              <button type="button" class="pill-btn" onclick={() => onModifyStep(idx, 'remove')}>Remove</button>
            </li>
          {/each}
        </ol>
      {/if}
      <div class="btn-strip">
        <button type="button" class="pill-btn" onclick={() => onExportSequence()}>Export JSON</button>
        <button
          type="button"
          class="pill-btn"
          disabled={!trackPointsCount || !trackAvailable}
          onclick={() => onExportSequence(true)}
        >
          Export with looks
        </button>
      </div>
      <small>
        Pose files replace steps. Combined files also replace looks. Exports include pose settings, speech and labels. Private appearance tracks
        stay local.
      </small>
      <textarea rows="5" aria-label="Sequence JSON" placeholder="Paste a pose or combined file here" bind:value={seqJsonDraft}></textarea>
      <button type="button" class="pill-btn" disabled={!seqJsonDraft.trim()} onclick={onLoadSequence}>Load JSON</button>
      {#if seqNote}<p role="status">{seqNote}</p>{/if}
    </div>
  </details>
</div>
