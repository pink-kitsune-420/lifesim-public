<script lang="ts">
  import { onMount } from 'svelte';
  import {
    AI_PROVIDER_PRESETS,
    IMAGE_BACKEND_PRESETS,
    ASKS,
    SAFE_IMAGE_MODELS,
    fetchAvailableModels,
    loadCutsceneMode,
    loadVideoConfig,
    probeLocalServices,
    saveCutsceneMode,
    saveVideoConfig,
    testImageBackend,
    type AIProviderPreset,
    type CutsceneMode,
    type DiscoveredService,
    type ImageBackendKind,
    type ImageBackendPreset,
    type SafeImageModel,
    type VideoBackendKind,
    type VramTier,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let { onClose }: { onClose: () => void } = $props();

  const content = $derived(session.game?.content ?? session.preview.content);
  const initAi = () => content.settings('ai');
  const initDrawing = () => content.settings('drawing');
  const initScenes = () => content.settings('scenes');

  let step = $state<1 | 2 | 3 | 4>(1);
  let mode = $state<'local' | 'cloud' | 'offline'>('local');

  // Step 1: Auto-scan results
  let scanning = $state(false);
  let scanDone = $state(false);
  let discovered = $state<DiscoveredService[]>([]);

  // Step 2: Text AI state
  let aiEnabled = $state(Boolean(initAi().enabled ?? true));
  let aiEndpoint = $state(String(initAi().endpoint ?? 'http://127.0.0.1:11434/v1'));
  let aiModel = $state(String(initAi().model ?? ''));
  let aiApiKey = $state(String(initAi().apiKey ?? ''));
  let aiSize = $state(String(initAi().size ?? 'medium'));
  let aiStructured = $state(String(initAi().structured ?? 'schema'));
  let aiModels = $state<string[]>([]);
  let aiTesting = $state(false);
  let aiStatus = $state('');
  let aiOk = $state<boolean | null>(null);

  // Step 3: Image AI state
  let imgKind = $state<ImageBackendKind>(
    (() => {
      const s = String(initScenes().source ?? 'painted');
      return s === 'comfyui' || s === 'sdapi' || s === 'openai' ? s : 'none';
    })(),
  );
  let imgEndpoint = $state(String(initScenes().endpoint ?? 'http://127.0.0.1:8188'));
  let imgCheckpoint = $state(String(initScenes().checkpoint ?? ''));
  let poseModel = $state(String(initScenes().controlNetPoseModel ?? ''));
  let mapModel = $state(String(initScenes().controlNetMapModel ?? ''));
  let loras = $state(String(initScenes().loras ?? ''));
  let imgApiKey = $state(String(initScenes().apiKey ?? ''));
  let imgQuality = $state<'turbo' | 'standard'>(String(initScenes().quality ?? 'turbo') === 'standard' ? 'standard' : 'turbo');
  let drawIdeas = $state(!!initDrawing()[ASKS]);
  let vramFilter = $state<'all' | VramTier>('all');
  let imgModels = $state<string[]>([]);
  let imgTesting = $state(false);
  let imgStatus = $state('');
  let imgOk = $state<boolean | null>(null);
  let appliedNote = $state('');

  const initVid = loadVideoConfig();
  let vidBackend = $state<VideoBackendKind>(initVid.backend);
  let vidEndpoint = $state(initVid.endpoint);
  let vidModel = $state(initVid.model ?? 'wan2.1_i2v_480p_14B_fp8_e4m3fn.safetensors');
  let vidApiKey = $state(initVid.apiKey ?? '');
  let cutsceneMode = $state<CutsceneMode>(loadCutsceneMode());

  const filteredSafeModels = $derived(vramFilter === 'all' ? SAFE_IMAGE_MODELS : SAFE_IMAGE_MODELS.filter((m) => m.vramTier === vramFilter));
  const shownAiPresets = $derived(
    mode === 'cloud' ? AI_PROVIDER_PRESETS.filter((p) => p.kind === 'cloud') : AI_PROVIDER_PRESETS.filter((p) => p.kind === 'local'),
  );

  async function runScan() {
    if (scanning) return;
    scanning = true;
    try {
      discovered = await probeLocalServices();
      scanDone = true;
      const firstText = discovered.find((d) => d.category === 'text' && d.reachable);
      if (firstText) {
        aiEnabled = true;
        aiEndpoint = firstText.endpoint;
        aiModels = firstText.models;
        if (!aiModel && firstText.models[0]) aiModel = firstText.models[0];
      }
      const firstImg = discovered.find((d) => d.category === 'image' && d.reachable);
      if (firstImg) {
        imgKind = firstImg.backend as ImageBackendKind;
        imgEndpoint = firstImg.endpoint;
        imgModels = firstImg.models;
        if (!imgCheckpoint && firstImg.models[0]) imgCheckpoint = firstImg.models[0];
      }
    } finally {
      scanning = false;
    }
  }

  onMount(() => {
    void runScan();
  });

  function pickDiscovered(svc: DiscoveredService) {
    if (svc.category === 'text') {
      aiEnabled = true;
      aiEndpoint = svc.endpoint;
      aiModels = svc.models;
      if (svc.models[0]) aiModel = svc.models[0];
      step = 2;
    } else {
      imgKind = svc.backend as ImageBackendKind;
      imgEndpoint = svc.endpoint;
      imgModels = svc.models;
      if (svc.models[0]) imgCheckpoint = svc.models[0];
      step = 3;
    }
  }

  function applyTextPreset(p: AIProviderPreset) {
    aiEnabled = true;
    aiEndpoint = p.endpoint;
    aiSize = p.size;
    aiStructured = p.structured;
    if (p.defaultModel) aiModel = p.defaultModel;
    else if (p.kind === 'local') aiModel = '';
    aiStatus = p.note;
    aiOk = null;
  }

  async function testTextAI() {
    if (aiTesting) return;
    aiTesting = true;
    aiStatus = 'Checking /models…';
    try {
      const res = await fetchAvailableModels(aiEndpoint, aiApiKey);
      aiOk = res.ok;
      aiModels = res.models;
      aiStatus = res.message;
      if (res.ok && !aiModel && res.models[0]) aiModel = res.models[0];
    } finally {
      aiTesting = false;
    }
  }

  function applyImagePreset(p: ImageBackendPreset) {
    imgKind = p.kind;
    if (p.endpoint) imgEndpoint = p.endpoint;
    imgStatus = p.note;
    imgOk = null;
    imgModels = [];
  }

  function applySafeModel(m: SafeImageModel) {
    imgQuality = m.quality;
    if (imgKind === 'none') {
      imgKind = m.backends[0] ?? 'comfyui';
      if (!imgEndpoint) imgEndpoint = imgKind === 'comfyui' ? 'http://127.0.0.1:8188' : 'http://127.0.0.1:7860';
    }
    imgStatus = `${m.name} (${m.license}) selected: ${m.installHint}`;
  }

  async function runImageTest() {
    if (imgTesting) return;
    imgTesting = true;
    imgStatus = 'Testing image server…';
    try {
      const res = await testImageBackend({ kind: imgKind, endpoint: imgEndpoint, apiKey: imgApiKey });
      imgOk = res.ok;
      imgModels = res.models;
      imgStatus = res.message;
      if (res.ok && !imgCheckpoint && res.models[0]) imgCheckpoint = res.models[0];
    } finally {
      imgTesting = false;
    }
  }

  function applyAll() {
    session.setSetting('drawing', ASKS, mode !== 'offline' && imgKind !== 'none' && drawIdeas);
    if (mode === 'offline') {
      session.setSetting('ai', 'enabled', false);
      session.setSetting('scenes', 'source', 'painted');
      session.setSetting('portraits', 'source', 'placeholder');
    } else {
      session.setSetting('ai', 'enabled', aiEnabled);
      if (aiEndpoint.trim()) session.setSetting('ai', 'endpoint', aiEndpoint.trim());
      session.setSetting('ai', 'model', aiModel.trim());
      session.setSetting('ai', 'apiKey', aiApiKey.trim());
      session.setSetting('ai', 'size', aiSize);
      session.setSetting('ai', 'structured', aiStructured);

      if (imgKind === 'none') {
        session.setSetting('scenes', 'source', 'painted');
        session.setSetting('portraits', 'source', 'placeholder');
      } else {
        session.setSetting('scenes', 'source', imgKind);
        session.setSetting('scenes', 'endpoint', imgEndpoint.trim());
        session.setSetting('scenes', 'checkpoint', imgCheckpoint.trim());
        session.setSetting('scenes', 'apiKey', imgApiKey.trim());
        session.setSetting('scenes', 'quality', imgQuality);
        session.setSetting('scenes', 'controlNetPoseModel', poseModel.trim());
        session.setSetting('scenes', 'controlNetMapModel', mapModel.trim());
        session.setSetting('scenes', 'loras', loras.trim());

        session.setSetting('portraits', 'source', imgKind);
        session.setSetting('portraits', 'endpoint', imgEndpoint.trim());
        session.setSetting('portraits', 'checkpoint', imgCheckpoint.trim());
        session.setSetting('portraits', 'apiKey', imgApiKey.trim());
        session.setSetting('portraits', 'steps', imgQuality === 'standard' ? 24 : 8);

        // Make sure scenes & portraits mods are enabled for new games if not already
        const nextMods = new Set(session.enabled);
        nextMods.add('scenes');
        nextMods.add('portraits');
        if (nextMods.size !== session.enabled.length) session.setEnabled([...nextMods]);
      }
    }
    saveVideoConfig({
      backend: mode === 'offline' ? 'none' : vidBackend,
      endpoint: vidEndpoint.trim() || 'http://127.0.0.1:8188',
      model: vidModel.trim(),
      apiKey: vidApiKey.trim(),
    });
    saveCutsceneMode(cutsceneMode);
    appliedNote = 'AI, Image & Video settings saved!';
    onClose();
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') onClose();
  }}
/>

<div class="backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="modal" role="dialog" aria-modal="true" aria-label="AI & Art Setup Wizard">
    <header class="head">
      <div>
        <span class="eyebrow">Guided Setup · MIT / Apache-2.0 Safe</span>
        <h2>AI &amp; Art Setup Wizard</h2>
      </div>
      <button type="button" class="close" aria-label="Close" onclick={onClose}>×</button>
    </header>

    <nav class="steps" aria-label="Setup steps">
      <button type="button" class:on={step === 1} onclick={() => (step = 1)}>1. Scan &amp; Mode</button>
      <button type="button" class:on={step === 2} onclick={() => (step = 2)}>2. Text AI</button>
      <button type="button" class:on={step === 3} onclick={() => (step = 3)}>3. Image Models</button>
      <button type="button" class:on={step === 4} onclick={() => (step = 4)}>4. Apply</button>
    </nav>

    <div class="body">
      {#if step === 1}
        <p class="lead">
          Connect your own local models (private &amp; free) or optional cloud APIs — or stay 100% offline with built-in procedural art.
        </p>

        <div class="mode-grid" role="radiogroup" aria-label="Setup mode">
          <button type="button" class="mode-card" class:on={mode === 'local'} onclick={() => ((mode = 'local'), (aiEnabled = true))}>
            <strong>Local Private (Recommended)</strong>
            <small>Run Ollama, LM Studio, llama.cpp, ComfyUI, Forge, or KoboldCpp on your own PC.</small>
          </button>
          <button type="button" class="mode-card" class:on={mode === 'cloud'} onclick={() => ((mode = 'cloud'), (aiEnabled = true))}>
            <strong>Cloud API (BYO Key)</strong>
            <small>Connect OpenRouter, OpenAI, Groq, Together, or any OpenAI-compatible provider.</small>
          </button>
          <button
            type="button"
            class="mode-card"
            class:on={mode === 'offline'}
            onclick={() => ((mode = 'offline'), (aiEnabled = false), (imgKind = 'none'))}
          >
            <strong>Offline / Procedural Only</strong>
            <small>0 GB VRAM required. Crisp vector art + procedural websites &amp; worlds.</small>
          </button>
        </div>

        <section class="scan-box">
          <div class="row-between">
            <div>
              <h3>Auto-detect local servers</h3>
              <small>Checks default localhost ports for Ollama, LM Studio, llama.cpp, ComfyUI, Forge, and KoboldCpp.</small>
            </div>
            <button type="button" class="primary" disabled={scanning} onclick={() => void runScan()}>
              {scanning ? 'Scanning…' : 'Scan this PC'}
            </button>
          </div>
          {#if scanDone}
            <ul class="svc-list">
              {#each discovered as svc (svc.id)}
                <li class:up={svc.reachable}>
                  <div>
                    <strong>{svc.label}</strong>
                    <span class="tag">{svc.category === 'text' ? 'Text AI' : 'Image AI'}</span>
                    <small>{svc.endpoint} — {svc.note}</small>
                  </div>
                  {#if svc.reachable}
                    <button type="button" class="mini" onclick={() => pickDiscovered(svc)}>Use this</button>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
          <p class="cors-tip">
            Tip: If a local browser blocks localhost requests (CORS), start Ollama with <code>OLLAMA_ORIGINS="*"</code>, enable CORS in LM Studio, or
            launch ComfyUI with <code>--enable-cors-header</code>. See <code>docs/AI-SETUP.md</code>.
          </p>
        </section>
      {:else if step === 2}
        <p class="lead">Text AI powers dynamic conversations, procedural local websites, and World Forge drafts.</p>
        <label class="check">
          <input type="checkbox" bind:checked={aiEnabled} />
          <span>Enable Text / Chat AI</span>
        </label>

        {#if aiEnabled}
          <div class="chip-row">
            {#each shownAiPresets as p (p.id)}
              <button type="button" class="chip" class:on={aiEndpoint.replace(/\/+$/, '') === p.endpoint} onclick={() => applyTextPreset(p)}>
                {p.label}
              </button>
            {/each}
          </div>

          <div class="form-grid">
            <label>
              <span>API Base URL</span>
              <input type="url" bind:value={aiEndpoint} placeholder="http://127.0.0.1:11434/v1" />
            </label>
            <label>
              <span>Model ID</span>
              <input type="text" bind:value={aiModel} placeholder="Leave blank for server default or pick below" />
            </label>
            <label>
              <span>API Key (optional — stays in this browser)</span>
              <input type="password" bind:value={aiApiKey} placeholder="Optional Bearer key" />
            </label>
          </div>

          <div class="btn-row">
            <button type="button" class="primary" disabled={aiTesting} onclick={() => void testTextAI()}>
              {aiTesting ? 'Testing…' : 'Test connection & list models'}
            </button>
            {#if aiModels.length}
              <select aria-label="Discovered text models" bind:value={aiModel}>
                <option value="">Choose a model ({aiModels.length})…</option>
                {#each aiModels as m (m)}<option value={m}>{m}</option>{/each}
              </select>
            {/if}
          </div>
          {#if aiStatus}
            <p class="status" class:ok={aiOk === true} class:err={aiOk === false} role="status">{aiStatus}</p>
            {#if aiOk === false}
              <p class="cors-tip" role="note">
                Local launch tip: start Ollama with <code>OLLAMA_ORIGINS=* ollama serve</code> or run
                <code>llama-server --host 127.0.0.1 --port 8080</code> (especially when playing from standalone <code>file://</code> HTML).
              </p>
            {/if}
          {/if}
        {/if}
      {:else if step === 3}
        <p class="lead">
          Connect a local image server (or OpenAI-compatible Images API) to generate custom raster scenes, portraits, item icons, and website banners
          — or keep the built-in vector art.
        </p>

        <div class="chip-row">
          {#each IMAGE_BACKEND_PRESETS as p (p.id)}
            <button
              type="button"
              class="chip"
              class:on={imgKind === p.kind && (!p.endpoint || imgEndpoint.replace(/\/+$/, '') === p.endpoint)}
              onclick={() => applyImagePreset(p)}
            >
              {p.label}
            </button>
          {/each}
        </div>

        {#if imgKind !== 'none'}
          <div class="form-grid">
            <label>
              <span>Image Server URL</span>
              <input type="url" bind:value={imgEndpoint} placeholder="http://127.0.0.1:8188" />
            </label>
            <label>
              <span>{imgKind === 'comfyui' ? 'Checkpoint file' : 'Model ID (optional)'}</span>
              <input type="text" bind:value={imgCheckpoint} placeholder="e.g. flux1-schnell-fp8.safetensors" />
            </label>
            {#if imgKind === 'comfyui'}
              <label><span>Pose ControlNet model (optional)</span><input bind:value={poseModel} /></label>
              <label><span>Map ControlNet model (optional)</span><input bind:value={mapModel} /></label>
            {/if}
            {#if imgKind === 'comfyui' || imgKind === 'sdapi'}
              <label><span>LoRA filenames (one per line)</span><textarea bind:value={loras}></textarea></label>
            {/if}
            <label>
              <span>Speed / Quality</span>
              <select bind:value={imgQuality}>
                <option value="turbo">Fast / Turbo (4–8 steps — FLUX.1-schnell, Sana, Z-Image)</option>
                <option value="standard">Standard (20–28 steps — AuraFlow)</option>
              </select>
            </label>
            {#if imgKind === 'openai'}
              <label>
                <span>API Key (optional)</span>
                <input type="password" bind:value={imgApiKey} placeholder="Optional Bearer key" />
              </label>
            {/if}
          </div>

          <div class="btn-row">
            <button type="button" class="primary" disabled={imgTesting} onclick={() => void runImageTest()}>
              {imgTesting ? 'Checking…' : 'Test Image Server & Discover Checkpoints'}
            </button>
            {#if imgModels.length}
              <select aria-label="Discovered image checkpoints" bind:value={imgCheckpoint}>
                <option value="">Choose checkpoint ({imgModels.length})…</option>
                {#each imgModels as m (m)}<option value={m}>{m}</option>{/each}
              </select>
            {/if}
          </div>
          {#if imgStatus}
            <p class="status" class:ok={imgOk === true} class:err={imgOk === false} role="status">{imgStatus}</p>
            {#if imgOk === false}
              <p class="cors-tip" role="note">
                Local image tip: launch ComfyUI with <code>python main.py --enable-cors-header "*"</code> or A1111/Forge with
                <code>--api --cors-allow-origins=*</code>.
              </p>
            {/if}
          {/if}
          <label class="tick">
            <input type="checkbox" bind:checked={drawIdeas} />
            <span>Think up drawings for walls and signs: you say what it should be, it becomes strokes, and you draw it</span>
          </label>
        {:else}
          <p class="status ok">Built-in Procedural Vector Art active — zero GPU needed, works offline everywhere!</p>
        {/if}

        <section class="safe-models" aria-label="Video AI and Cutscene settings" style="margin-top: 0.75rem;">
          <h3>Video AI &amp; Cutscenes (Tier 3)</h3>
          <p class="tiny">
            Cutscenes always run instant Tier 1 (2D animated rig + Ken-Burns). Connect Wan 2.1, LTX-Video, AnimateDiff, or an OpenAI-compatible Video
            API for motion clips.
          </p>
          <div class="grid-2">
            <label>
              <span>Video Backend</span>
              <select bind:value={vidBackend}>
                <option value="none">Offline Tier 1/2 Only (No Video GPU)</option>
                <option value="comfy-wan">ComfyUI · Wan 2.1 (I2V / T2V)</option>
                <option value="comfy-ltx">ComfyUI · LTX-Video</option>
                <option value="comfy-animatediff">ComfyUI · AnimateDiff</option>
                <option value="openai-video">OpenAI-Compatible Video API</option>
              </select>
            </label>
            <label>
              <span>Cutscene Trigger Mode</span>
              <select bind:value={cutsceneMode}>
                <option value="milestones">Milestones (manual &amp; major chapters)</option>
                <option value="adaptive">Adaptive Live Prompts</option>
                <option value="off">Manual Only</option>
              </select>
            </label>
            {#if vidBackend !== 'none'}
              <label>
                <span>Video Server URL</span>
                <input type="text" bind:value={vidEndpoint} placeholder="http://127.0.0.1:8188" />
              </label>
              <label>
                <span>Video Model / Checkpoint</span>
                <input type="text" bind:value={vidModel} placeholder="wan2.1_i2v_480p_14B_fp8_e4m3fn.safetensors" />
              </label>
              {#if vidBackend === 'openai-video'}
                <label>
                  <span>API Key (optional)</span>
                  <input type="password" bind:value={vidApiKey} placeholder="Optional Bearer token" />
                </label>
              {/if}
            {/if}
          </div>
        </section>

        <section class="safe-models" aria-label="MIT and Apache-2.0 safe image models">
          <div class="row-between">
            <h3>Recommended MIT / Apache-2.0 Safe Models</h3>
            <div class="vram-pills" role="group" aria-label="Filter by GPU VRAM">
              {#each [['all', 'All GPUs'], ['4-6gb', '4–6 GB'], ['6-8gb', '6–8 GB'], ['10gb+', '10–16 GB+']] as [val, lbl] (val)}
                <button type="button" class="mini" class:on={vramFilter === val} onclick={() => (vramFilter = val as typeof vramFilter)}>
                  {lbl}
                </button>
              {/each}
            </div>
          </div>
          <p class="tiny">
            Every model listed below is strictly <strong>Apache-2.0 or MIT licensed</strong> (commercially safe; non-commercial weights like SDXL-Turbo
            &amp; FLUX.1-dev are excluded).
          </p>
          <ul class="model-grid">
            {#each filteredSafeModels as m (m.id)}
              <li class="model-card">
                <div class="row-between">
                  <strong>{m.name}</strong>
                  <span class="lic">{m.license}</span>
                </div>
                <small class="vram">{m.vramLabel} · {m.steps} steps · CFG {m.cfg}</small>
                <p>{m.summary}</p>
                <div class="row-between">
                  <small class="hint">{m.installHint}</small>
                  <button type="button" class="mini" onclick={() => applySafeModel(m)}>Use preset</button>
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {:else}
        <section class="summary">
          <h3>Ready to save your configuration</h3>
          <dl>
            <dt>Setup Mode</dt>
            <dd>{mode === 'offline' ? 'Offline / Built-in Procedural Art' : mode === 'cloud' ? 'Cloud API' : 'Local Private'}</dd>
            <dt>Text / Chat AI</dt>
            <dd>{mode !== 'offline' && aiEnabled ? `${aiEndpoint}${aiModel ? ` (${aiModel})` : ''}` : 'Disabled (offline templates)'}</dd>
            <dt>Image / Asset Engine</dt>
            <dd>
              {mode !== 'offline' && imgKind !== 'none'
                ? `${imgKind.toUpperCase()} at ${imgEndpoint}${imgCheckpoint ? ` · ${imgCheckpoint}` : ''} (${imgQuality})`
                : 'Built-in Procedural Vector Art (0 GB VRAM)'}
            </dd>
            <dt>Video AI &amp; Cutscenes</dt>
            <dd>
              {mode !== 'offline' && vidBackend !== 'none' ? `${vidBackend} (${vidEndpoint})` : 'Tier 1/2 2D Rig & Storyboards'} · mode: {cutsceneMode}
            </dd>
          </dl>
          <p class="tiny">
            Settings stay in your browser profile. Once saved, open <strong>Settings → Pictures &amp; Game Assets</strong> anytime to generate or
            export an <code>.art-pack.json</code> for your items, websites, scenes, and portraits!
          </p>
          {#if appliedNote}<p class="status ok">{appliedNote}</p>{/if}
        </section>
      {/if}
    </div>

    <footer class="foot">
      <button type="button" onclick={() => (step > 1 ? (step = (step - 1) as typeof step) : onClose())}>
        {step > 1 ? '← Back' : 'Cancel'}
      </button>
      {#if step < 4}
        <button type="button" class="primary" onclick={() => (step = (step + 1) as typeof step)}>Next →</button>
      {:else}
        <button type="button" class="primary" onclick={applyAll}>Save &amp; Apply Settings</button>
      {/if}
    </footer>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-wizard);
    background: rgba(10, 12, 18, 0.78);
    display: grid;
    place-items: center;
    padding: 0.75rem;
  }
  .modal {
    width: min(100%, 48rem);
    max-height: 90vh;
    display: flex;
    flex-direction: column;
    background: var(--asphalt, #171b24);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-lg, 14px);
    overflow: hidden;
    box-shadow: 0 22px 60px rgba(0, 0, 0, 0.55);
  }
  .head,
  .foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.85rem 1.1rem;
    border-bottom: 1px solid var(--line);
    background: var(--raised);
  }
  .foot {
    border-bottom: 0;
    border-top: 1px solid var(--line);
  }
  .eyebrow {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--sodium);
    font-weight: 700;
  }
  .head h2 {
    margin: 0.1rem 0 0;
    font-size: var(--t-lg);
  }
  .close {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font-size: 1.25rem;
    cursor: pointer;
  }
  .steps {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    padding: 0.55rem 1.1rem;
    border-bottom: 1px solid var(--line);
    background: var(--sunken);
  }
  .steps button,
  .chip,
  .mini {
    padding: 0.28rem 0.65rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .steps button.on,
  .chip.on,
  .mini.on {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
    font-weight: 700;
  }
  .body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.1rem;
    display: grid;
    gap: 0.85rem;
    align-content: start;
  }
  .lead,
  .tiny {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--muted);
    line-height: 1.45;
  }
  .tiny {
    font-size: var(--t-xs);
  }
  .mode-grid,
  .model-grid,
  .form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: 0.55rem;
  }
  .mode-card {
    text-align: left;
    padding: 0.75rem 0.85rem;
    border-radius: var(--r-md);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    display: grid;
    gap: 0.25rem;
    cursor: pointer;
  }
  .mode-card.on {
    border-color: var(--sodium);
    box-shadow: 0 0 0 1px var(--sodium);
  }
  .mode-card small {
    color: var(--muted);
    font-size: var(--t-xs);
    line-height: 1.35;
  }
  .scan-box,
  .safe-models,
  .summary {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.8rem 0.9rem;
    display: grid;
    gap: 0.6rem;
  }
  .scan-box h3,
  .safe-models h3,
  .summary h3 {
    margin: 0;
    font-size: var(--t-sm);
  }
  .row-between {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  .svc-list,
  .model-grid {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .svc-list {
    display: grid;
    gap: 0.4rem;
  }
  .svc-list li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .svc-list li.up {
    border-color: var(--good);
  }
  .svc-list small {
    display: block;
    color: var(--muted);
  }
  .tag,
  .lic {
    font-size: 0.68rem;
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--sodium);
    font-weight: 700;
  }
  .lic {
    color: var(--good);
    border-color: var(--good);
  }
  .model-card {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.65rem 0.75rem;
    display: grid;
    gap: 0.3rem;
    font-size: var(--t-xs);
  }
  .model-card p {
    margin: 0;
    line-height: 1.38;
  }
  .vram {
    color: var(--sodium);
    font-weight: 650;
  }
  .hint {
    color: var(--muted);
    flex: 1;
  }
  .chip-row,
  .btn-row,
  .vram-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }
  .form-grid label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .form-grid input,
  .form-grid select,
  .btn-row select {
    min-height: 2.2rem;
    padding: 0.25rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
    min-width: 0;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-sm);
  }
  button.primary,
  .foot button {
    min-height: 2.3rem;
    padding: 0.35rem 0.85rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  button.primary {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
  }
  button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .status {
    margin: 0;
    padding: 0.45rem 0.7rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: var(--t-xs);
  }
  .status.ok {
    border-color: var(--good);
    color: var(--good);
  }
  .status.err {
    border-color: var(--bad);
    color: var(--bad);
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.4rem 0.85rem;
    font-size: var(--t-xs);
  }
  dt {
    color: var(--muted);
    font-weight: 700;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .cors-tip {
    margin: 0.45rem 0 0;
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.45;
  }
  .cors-tip code {
    padding: 0.08rem 0.3rem;
    border-radius: 4px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  @media (max-width: 640px) {
    .form-grid {
      grid-template-columns: 1fr;
    }
    .status.err {
      grid-template-columns: 1fr;
    }
    .cors-tip code {
      overflow-wrap: anywhere;
    }
  }
  @media (max-height: 460px) {
    .form-grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button,
    input,
    select {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
