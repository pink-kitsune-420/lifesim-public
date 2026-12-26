<script lang="ts">
  import {
    ELECTROLYSIS_COST_PER_ZONE,
    LASER_COST_PER_ZONE,
    applyElectrolysisSession,
    applyLaserHairReduction,
    bodyHairOf,
    hairVisualStage,
    hairZoneLabel,
    shaveHairZones,
    trimHairZones,
    waxHairZones,
  } from '@lifesim/bundled';
  import { money } from '@lifesim/engine';
  import { cycleDialogTab } from '../../lib/dialog-tab';
  import { session } from '../../lib/session.svelte';
  import { launchAnim } from '../../lib/world/launch-anim.svelte';
  import { worldMultiplayer, type RemotePeerState } from '../../lib/world/multiplayer-client';

  interface PendingPrompt {
    id: string;
    fromName: string;
    actionLabel: string;
  }

  let {
    hairStationModal = null,
    pendingPrompt = null,
    mpConnected = false,
    clothedFallbackActive = false,
    peersInRoom = [],
    onCloseHair,
    onNotice,
  }: {
    hairStationModal?: 'grooming' | 'clinic-hair' | null;
    pendingPrompt?: PendingPrompt | null;
    mpConnected?: boolean;
    clothedFallbackActive?: boolean;
    peersInRoom?: readonly RemotePeerState[];
    onCloseHair: () => void;
    onNotice: (msg: string) => void;
  } = $props();

  /** Living in the same world, people are around all day: their list waits until it is wanted. */
  let peersOpen = $state(!session.shared);
  let launchTick = $state(0);
  $effect(() => {
    const unsub = launchAnim.subscribe(() => {
      launchTick++;
    });
    const id = setInterval(() => {
      if (launchAnim.active && launchAnim.active.previewProgress === undefined) launchTick++;
    }, 80);
    return () => {
      unsub();
      clearInterval(id);
    };
  });
  const launchFrame = $derived.by(() => {
    void launchTick;
    return launchAnim.current();
  });
</script>

{#if launchFrame}
  <div class="launch-banner" role="status" aria-live="polite" data-testid="launch-telemetry-banner">
    <span class="lb-dot"></span>
    <strong>{launchFrame.vehicleId === 'aether-vessel' ? 'Aether-Barque' : launchFrame.vehicleId.replace(/-/g, ' ')}</strong>
    <span>T+{launchFrame.elapsedSec.toFixed(1)}s</span>
    <span>ALT {Math.round(launchFrame.altitudeM)} m</span>
    <span class="lb-stage">{launchFrame.stageText}</span>
    <button type="button" class="lb-skip" onclick={() => launchAnim.skip()}>Skip</button>
  </div>
{/if}

{#if hairStationModal && session.game}
  {@const gHair = bodyHairOf(session.game, session.game.player.id)}
  <div
    class="consent-modal"
    role="dialog"
    aria-modal="true"
    aria-label="Grooming &amp; Clinic Care"
    data-testid="world-hair-modal"
    tabindex="-1"
    use:cycleDialogTab
    style="max-width:440px;"
  >
    <div class="side-head">
      <strong>{hairStationModal === 'clinic-hair' ? 'Clinic Laser & Electrolysis' : 'Bathroom Grooming'}</strong>
      <button type="button" onclick={onCloseHair}>Close</button>
    </div>
    {#if hairStationModal === 'grooming'}
      <button
        type="button"
        onclick={() => {
          session.mutate((g) => {
            shaveHairZones(g, g.player.id);
            g.advance(15);
          });
          onNotice('Shaved all body zones smoothly.');
        }}
      >
        Quick Shave All Zones
      </button>
    {/if}
    <div class="hair-list">
      {#each Object.entries(gHair.zones) as [zId, zState] (zId)}
        <div class="hair-row">
          <span>
            <strong>{hairZoneLabel(zId)}</strong>: {hairVisualStage(zState)} ({zState.lengthMm.toFixed(1)}mm)
            {#if zState.permanentReduction > 0}
              · {Math.round(zState.permanentReduction * 100)}% perm{/if}
          </span>
          <span class="hair-actions">
            {#if hairStationModal === 'grooming'}
              <button
                type="button"
                onclick={() =>
                  session.mutate((g) => {
                    shaveHairZones(g, g.player.id, [zId]);
                    g.advance(8);
                  })}
              >
                Shave
              </button>
              <button
                type="button"
                onclick={() =>
                  session.mutate((g) => {
                    trimHairZones(g, g.player.id, [zId], 3);
                    g.advance(8);
                  })}
              >
                Trim
              </button>
              <button
                type="button"
                onclick={() =>
                  session.mutate((g) => {
                    waxHairZones(g, g.player.id, [zId], 11);
                    g.advance(20);
                  })}
              >
                Wax
              </button>
            {:else}
              <button
                type="button"
                onclick={() =>
                  session.mutate((g) => {
                    if (g.stat(g.player.id, 'stat.money') < LASER_COST_PER_ZONE) return;
                    g.addStats(g.player.id, { 'stat.money': -LASER_COST_PER_ZONE });
                    applyLaserHairReduction(g, g.player.id, zId);
                    g.advance(40);
                  })}
              >
                Laser ({money(LASER_COST_PER_ZONE, { compact: true })})
              </button>
              <button
                type="button"
                onclick={() =>
                  session.mutate((g) => {
                    if (g.stat(g.player.id, 'stat.money') < ELECTROLYSIS_COST_PER_ZONE) return;
                    g.addStats(g.player.id, { 'stat.money': -ELECTROLYSIS_COST_PER_ZONE });
                    applyElectrolysisSession(g, g.player.id, zId);
                    g.advance(45);
                  })}
              >
                Electrolysis ({money(ELECTROLYSIS_COST_PER_ZONE, { compact: true })})
              </button>
            {/if}
          </span>
        </div>
      {/each}
    </div>
  </div>
{/if}

{#if pendingPrompt}
  {@const promptReq = pendingPrompt}
  <div
    class="consent-modal"
    role="dialog"
    aria-modal="true"
    aria-label="Interaction Consent Prompt"
    data-testid="mp-consent-prompt"
    tabindex="-1"
    use:cycleDialogTab
  >
    <strong>{promptReq.fromName} requests: {promptReq.actionLabel}</strong>
    <div class="consent-actions">
      <button type="button" class="primary" onclick={() => worldMultiplayer.respondInteraction(promptReq.id, true)}> Accept </button>
      <button type="button" onclick={() => worldMultiplayer.respondInteraction(promptReq.id, false)}>Decline</button>
    </div>
  </div>
{/if}

{#if mpConnected && !(session.shared && !peersInRoom.length)}
  <div class="mp-peers-float side-block" class:folded={!peersOpen} data-testid="world-mp-peers">
    <div class="side-head">
      <strong>{session.shared ? 'Players here' : 'Peers in Room'} ({peersInRoom.length})</strong>
      {#if peersOpen}<span class="mp-pill">{clothedFallbackActive ? 'Clothed Fallback' : '18+ Opt-In'}</span>{/if}
      <button type="button" aria-expanded={peersOpen} onclick={() => (peersOpen = !peersOpen)}>{peersOpen ? 'Fold' : 'Show'}</button>
    </div>
    {#if peersOpen}
      {#each peersInRoom as peer (peer.id)}
        <div class="peer-row">
          <span>{peer.name} ({peer.wearMode})</span>
          <div class="peer-btns">
            <button type="button" onclick={() => worldMultiplayer.clothePeer(peer.id, !peer.clothedOverride)}>
              {peer.clothedOverride ? 'Uncover' : 'Clothe'}
            </button>
            <button type="button" onclick={() => worldMultiplayer.hidePeer(peer.id, !peer.hidden)}>
              {peer.hidden ? 'Show' : 'Hide'}
            </button>
            <button type="button" onclick={() => worldMultiplayer.mutePeer(peer.id, !peer.muted)}>
              {peer.muted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" onclick={() => worldMultiplayer.blockPeer(peer.id, !peer.blocked)}>
              {peer.blocked ? 'Unblock' : 'Block'}
            </button>
            <button type="button" onclick={() => worldMultiplayer.requestInteraction(peer.id, 'Wave / Chat', 'social')}> Interact </button>
          </div>
        </div>
      {/each}
      <button type="button" class="leave-btn" onclick={() => worldMultiplayer.disconnect()}>Leave World</button>
    {/if}
  </div>
{/if}

<style>
  .consent-modal {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: var(--z-modal);
    width: min(440px, calc(100% - 1.5rem));
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.85rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    box-shadow: var(--modal-shadow);
  }
  .side-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .hair-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    max-height: 240px;
    overflow-y: auto;
  }
  .hair-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.78rem;
  }
  .hair-actions {
    display: flex;
    gap: 0.25rem;
    flex-wrap: wrap;
  }
  .consent-actions {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
  }
  .mp-peers-float.folded {
    width: auto;
    padding: 0.35rem 0.6rem;
  }
  .mp-peers-float {
    position: absolute;
    right: 0.75rem;
    bottom: 0.75rem;
    z-index: var(--z-pop);
    width: min(290px, calc(100% - 1.5rem));
    padding: 0.65rem 0.75rem;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .mp-pill {
    font-size: 0.68rem;
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    background: var(--sodium-dim);
    color: var(--paper);
  }
  .peer-row {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.75rem;
  }
  .peer-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  button {
    border: 1px solid var(--line);
    background: var(--asphalt);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
    cursor: pointer;
  }
  button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: var(--sodium);
    font-weight: 700;
  }
  .leave-btn {
    background: var(--bad);
    color: var(--ink-on-accent);
    border-color: var(--bad);
    font-weight: 600;
  }
  @media (max-width: 640px) {
    .hair-row {
      flex-direction: column;
      align-items: flex-start;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
  .lb-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #ff9c42;
    box-shadow: 0 0 8px #ff9c42;
  }
  .launch-banner {
    position: absolute;
    top: 6.2rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 35;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.35rem 0.7rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 196, 120, 0.55);
    background: rgba(14, 18, 28, 0.88);
    color: #f4eee0;
    font-size: 0.76rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    pointer-events: auto;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
  }
  .lb-stage {
    color: #9cecff;
    font-weight: 600;
  }
  .lb-skip {
    padding: 0.14rem 0.48rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.32);
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
    font-size: 0.68rem;
    cursor: pointer;
  }
</style>
