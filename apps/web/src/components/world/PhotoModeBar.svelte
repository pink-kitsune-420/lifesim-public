<script lang="ts">
  // Compact floating HUD-less Photo Mode toolbar shared by 3D and 2D world views.
  let {
    viewLabel,
    zoomLabel = 'Zoom',
    zoomValue = 1,
    zoomMin = 0.5,
    zoomMax = 2.5,
    zoomStep = 0.05,
    tiltLabel = 'Tilt',
    tiltValue = 0,
    tiltMin = -25,
    tiltMax = 25,
    tiltStep = 1,
    status = null,
    onZoom,
    onTilt,
    onCapture,
    onExit,
  }: {
    viewLabel: string;
    zoomLabel?: string;
    zoomValue?: number;
    zoomMin?: number;
    zoomMax?: number;
    zoomStep?: number;
    tiltLabel?: string;
    tiltValue?: number;
    tiltMin?: number;
    tiltMax?: number;
    tiltStep?: number;
    status?: string | null;
    onZoom: (v: number) => void;
    onTilt: (v: number) => void;
    onCapture: () => void;
    onExit: () => void;
  } = $props();
</script>

<div class="photo-bar" role="toolbar" aria-label="Photo Mode controls" data-testid="world-photo-bar">
  <div class="photo-bar-head">
    <strong>Photo Mode · {viewLabel}</strong>
    <button type="button" class="photo-btn" data-testid="world-photo-exit" onclick={onExit}>Exit</button>
  </div>
  <label class="photo-slider">
    <span>{zoomLabel}</span>
    <input type="range" min={zoomMin} max={zoomMax} step={zoomStep} value={zoomValue} oninput={(e) => onZoom(e.currentTarget.valueAsNumber)} />
  </label>
  <label class="photo-slider">
    <span>{tiltLabel}</span>
    <input type="range" min={tiltMin} max={tiltMax} step={tiltStep} value={tiltValue} oninput={(e) => onTilt(e.currentTarget.valueAsNumber)} />
  </label>
  <div class="photo-bar-actions">
    <button type="button" class="photo-btn primary" data-testid="world-photo-capture" onclick={onCapture}>Capture PNG</button>
    {#if status}<small class="photo-status">{status}</small>{/if}
  </div>
</div>

<style>
  .photo-bar {
    position: fixed;
    right: 14px;
    bottom: 14px;
    z-index: 90;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(260px, calc(100vw - 28px));
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(170, 210, 240, 0.35);
    background: rgba(14, 20, 32, 0.86);
    color: #f0f6fc;
    backdrop-filter: blur(8px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.38);
    font-size: 12px;
  }
  .photo-bar-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .photo-slider {
    display: grid;
    grid-template-columns: 52px 1fr;
    align-items: center;
    gap: 8px;
    color: #cde0f2;
  }
  .photo-slider input {
    width: 100%;
  }
  .photo-bar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .photo-btn {
    padding: 5px 10px;
    border-radius: 8px;
    border: 1px solid rgba(180, 210, 240, 0.3);
    background: rgba(32, 46, 68, 0.9);
    color: #f2f7fc;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .photo-btn.primary {
    background: #2f7cb8;
    border-color: #6ab9f2;
  }
  .photo-status {
    color: #9fe0c4;
    font-size: 11px;
  }
</style>
