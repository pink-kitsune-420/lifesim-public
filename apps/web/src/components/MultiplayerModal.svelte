<script lang="ts">
  import {
    BUNDLED_MODS,
    DEFAULT_MP_TABLETOP_POLICY,
    isAdultHooksAllowed,
    mpTabletopPolicyOf,
    setMpTabletopPolicy,
    settingsByGenre,
    type CardCensorStyle,
    type TabletopTimeoutPolicy,
  } from '@lifesim/bundled';
  import { ADULT_AGE } from '@lifesim/engine';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { session } from '../lib/session.svelte';
  import {
    fetchWorldInfo,
    hasLifeIn,
    hostedHere,
    normalizeServerHttpUrl,
    worldMultiplayer,
    type PortableCharacterCard,
    type WorldInfoManifest,
  } from '../lib/world/multiplayer-client';

  let { onclose }: { onclose: () => void } = $props();

  let tab = $state<'join' | 'host'>('join');
  let serverUrl = $state(hostedHere()?.url ?? 'http://127.0.0.1:4182');
  let inviteCode = $state('');
  let inspecting = $state(false);
  let inspectError = $state<string | null>(null);
  let manifest = $state<WorldInfoManifest | null>(null);

  // Mandatory pre-connect confirmations (both must be explicitly checked before connecting)
  let confirmedAdult18 = $state(false);
  let confirmedHostTrust = $state(false);

  // Local portable character card (never sends local saves, FileKv, or LLM keys)
  let cardName = $state(session.game?.player.name || 'Traveler');
  let cardPronouns = $state<'she' | 'he' | 'they'>((session.game?.player.pronouns as 'she' | 'he' | 'they') || 'they');
  let cardWearMode = $state<'clothed' | 'basewear' | 'uncensored'>('clothed');

  // Host configuration builder state
  let hostWorldName = $state('Shared Neighborhood');
  /** Which world to run, or none for a shared room. */
  let hostWorld = $state('city');
  const genres = settingsByGenre(BUNDLED_MODS);
  let hostInviteCode = $state('');
  let hostMaxPlayers = $state(12);
  let hostBindMode = $state<'local' | 'lan' | 'dedicated'>('lan');
  let hostEditionPolicy = $state<'adult-opt-in-clothed-fallback' | 'base-only'>('adult-opt-in-clothed-fallback');
  let hostEditPolicy = $state<'law-plot' | 'coop-shared' | 'free-edit'>('law-plot');
  const initialTtPolicy = session.game ? mpTabletopPolicyOf(session.game.world) : DEFAULT_MP_TABLETOP_POLICY;
  let hostDisablePvpAutoplay = $state(initialTtPolicy.disablePvpAutoplay);
  let hostDisablePvpHints = $state(initialTtPolicy.disablePvpHints);
  let hostAllowPveAssist = $state(initialTtPolicy.allowPveAssist);
  let hostTurnClockSec = $state<0 | 30 | 60 | 120>(initialTtPolicy.turnClockSec);
  let hostTimeoutPolicy = $state<TabletopTimeoutPolicy>(initialTtPolicy.timeoutPolicy);
  let hostAllowCashStakes = $state(initialTtPolicy.allowCashStakes);
  let hostSpectatorsSeeHoleCards = $state(initialTtPolicy.spectatorsSeeHoleCards);
  let hostCardCensorStyle = $state<CardCensorStyle>(initialTtPolicy.defaultCardCensorStyle);

  function syncTabletopPolicy() {
    if (!session.game) return;
    session.mutate((g) => {
      setMpTabletopPolicy(g, {
        disablePvpAutoplay: hostDisablePvpAutoplay,
        disablePvpHints: hostDisablePvpHints,
        allowPveAssist: hostAllowPveAssist,
        turnClockSec: hostTurnClockSec,
        timeoutPolicy: hostTimeoutPolicy,
        allowCashStakes: hostAllowCashStakes,
        spectatorsSeeHoleCards: hostSpectatorsSeeHoleCards,
        defaultCardCensorStyle: hostCardCensorStyle,
      });
    });
  }
  let hostAiCompanions = $state(2);
  let hostTimeSpeed = $state(1);
  let hostDayLengthMinutes = $state(120);
  let hostSkipVotePolicy = $state<'all' | 'majority'>('all');
  let hostAfkTimeoutSec = $state(120);
  let hostNotice = $state('Respect room boundaries, mutual consent, and host guidelines.');
  let hostSaveEnabled = $state(false);
  let copiedMsg = $state<string | null>(null);

  let mpTick = $state(0);
  $effect(() => {
    return worldMultiplayer.onChange(() => {
      mpTick++;
    });
  });

  // The page came from the world itself: no need to ask where it is.
  if (hostedHere()) void inspectServer();
  $effect(() => {
    if (session.shared) onclose();
  });

  const mp = $derived.by(() => {
    mpTick;
    return {
      connected: worldMultiplayer.connected,
      connecting: worldMultiplayer.connecting,
      errorMessage: worldMultiplayer.errorMessage,
      worldName: worldMultiplayer.worldName,
      selfId: worldMultiplayer.selfId,
      peerCount: worldMultiplayer.peers.size,
      clothedFallbackActive: worldMultiplayer.clothedFallbackActive,
    };
  });

  const localAdultAllowed = $derived.by(() => {
    mpTick;
    return isAdultHooksAllowed(ADULT_AGE);
  });

  const canConnect = $derived(!!manifest && confirmedAdult18 && confirmedHostTrust && !mp.connecting && cardName.trim().length > 0);

  async function inspectServer() {
    inspecting = true;
    inspectError = null;
    try {
      manifest = await fetchWorldInfo(serverUrl);
    } catch (err) {
      manifest = null;
      inspectError = err instanceof Error ? err.message : 'Unable to reach server.';
    } finally {
      inspecting = false;
    }
  }

  function connectNow() {
    if (!canConnect) return;
    const g = session.game;
    const appearance = (g?.player as { appearance?: Record<string, string> } | undefined)?.appearance;
    const card: PortableCharacterCard = {
      name: cardName.trim() || 'Traveler',
      pronouns: cardPronouns,
      wearMode: localAdultAllowed ? cardWearMode : 'clothed',
      skin: appearance?.skin || '#e8c1a0',
      hair: appearance?.hair || '#3d2820',
      hairStyle: appearance?.hairStyle || 'long',
    };
    worldMultiplayer.connect({
      serverUrl,
      inviteCode: inviteCode.trim(),
      confirmedAdult18,
      confirmedHostTrust,
      card,
      life: manifest?.life,
    });
  }

  const hostConfigJson = $derived(
    JSON.stringify(
      {
        worldName: hostWorldName.trim() || 'Shared Neighborhood',
        inviteCode: hostInviteCode.trim(),
        maxPlayers: hostMaxPlayers,
        bindMode: hostBindMode,
        port: 4182,
        editionPolicy: hostEditionPolicy,
        editPolicy: hostEditPolicy,
        tabletopPolicy: {
          disablePvpAutoplay: hostDisablePvpAutoplay,
          disablePvpHints: hostDisablePvpHints,
          allowPveAssist: hostAllowPveAssist,
          turnClockSec: hostTurnClockSec,
          timeoutPolicy: hostTimeoutPolicy,
          allowCashStakes: hostAllowCashStakes,
          spectatorsSeeHoleCards: hostSpectatorsSeeHoleCards,
          defaultCardCensorStyle: hostCardCensorStyle,
        },
        adultEnabled: hostEditionPolicy === 'adult-opt-in-clothed-fallback',
        enabledRooms: ['living', 'kitchen', 'bedroom', 'bathroom'],
        enabledMinigames: ['chess', 'checkers', 'poker', 'solitaire', 'cooking', 'dishwash', 'workout', 'minigames'],
        aiCompanionCount: hostAiCompanions,
        timeSpeed: hostTimeSpeed,
        dayLengthMinutes: hostDayLengthMinutes,
        skipVotePolicy: hostSkipVotePolicy,
        afkTimeoutSec: hostAfkTimeoutSec,
        serverNotice: hostNotice.trim(),
        savePath: hostSaveEnabled ? './world-state.json' : '',
      },
      null,
      2,
    ),
  );

  const quoted = (s: string) => `"${s.replace(/["$`\\]/g, '')}"`;
  const hostArgs = $derived(
    `--bind ${hostBindMode} --port 4182 --edit-policy ${hostEditPolicy} --name ${quoted(hostWorldName.trim() || 'Shared Neighborhood')}${hostInviteCode.trim() ? ` --invite ${quoted(hostInviteCode.trim())}` : ''}`,
  );
  const hostCliCommand = $derived(
    hostWorld ? `npm run world:play -- --world ${hostWorld} --serve-web apps/web/dist ${hostArgs}` : `npm run world:server -- ${hostArgs}`,
  );

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard?.writeText(text);
      copiedMsg = `${label} copied!`;
      setTimeout(() => (copiedMsg = null), 2000);
    } catch {
      copiedMsg = 'Copy from the box below.';
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      onclose();
    }
  }}
/>

<div class="mp-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div
    class="mp-dialog"
    use:cycleDialogTab
    role="dialog"
    aria-modal="true"
    aria-label="Multiplayer World & Safety Gate"
    data-testid="multiplayer-modal"
  >
    <header class="mp-head">
      <div>
        <h2>Multiplayer World</h2>
        <p class="mp-sub">
          Singleplayer is 100% local. Join a world that runs on a server, with everyone's lives in it, or meet others in a shared room as the
          character you play here. Your own saves never leave this device.
        </p>
      </div>
      <button type="button" class="mp-close" aria-label="Close multiplayer dialog" onclick={onclose}>✕</button>
    </header>

    <div class="mp-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'join'} class:active={tab === 'join'} onclick={() => (tab = 'join')}>
        Join World
      </button>
      <button type="button" role="tab" aria-selected={tab === 'host'} class:active={tab === 'host'} onclick={() => (tab = 'host')}>
        Host Server Config
      </button>
    </div>

    {#if tab === 'join'}
      <div class="mp-body">
        {#if mp.connected}
          <div class="mp-status-card" data-testid="mp-connected-card">
            <div class="mp-status-row">
              <strong>Connected to {mp.worldName}</strong>
              <span class="mp-badge">
                {mp.clothedFallbackActive ? 'Clothed Fallback Active' : '18+ Opt-In Active'}
              </span>
            </div>
            <p class="mp-meta">Peer ID: <code>{mp.selfId}</code> · Peers in room: {mp.peerCount}</p>
            <div class="mp-actions">
              <button type="button" class="danger" onclick={() => worldMultiplayer.disconnect()}>Leave World</button>
              <button type="button" class="primary" onclick={onclose}>Return to World</button>
            </div>
          </div>
        {:else}
          <div class="mp-grid">
            <label>
              <span>Server Address</span>
              <input type="text" bind:value={serverUrl} placeholder="http://127.0.0.1:4182" data-testid="mp-server-url" />
            </label>
            <label>
              <span>Invite Code (if required)</span>
              <input type="password" bind:value={inviteCode} placeholder="Optional passkey" data-testid="mp-invite-code" />
            </label>
          </div>

          <div class="mp-actions">
            <button type="button" class="secondary" disabled={inspecting} onclick={inspectServer} data-testid="mp-inspect-btn">
              {inspecting ? 'Inspecting…' : 'Inspect Server'}
            </button>
            {#if !localAdultAllowed}
              <span class="mp-badge">Local 18+ Opt-In Off · Clothed Fallback</span>
            {/if}
          </div>

          {#if inspectError}
            <p class="mp-error" role="alert">{inspectError}</p>
          {/if}

          {#if manifest}
            <div class="mp-manifest" data-testid="mp-manifest-box">
              <div class="mp-status-row">
                <strong>{manifest.worldName}</strong>
                <span class="mp-badge">
                  {manifest.editionPolicy === 'base-only' ? 'Clothed-Only World' : '18+ Opt-In (Clothed Fallback Supported)'}
                </span>
              </div>
              <p class="mp-meta">
                Host: <code>{normalizeServerHttpUrl(serverUrl)}</code> · Players: {manifest.playerCount}/{manifest.maxPlayers} · AI Companions: {manifest.aiCompanionCount}
              </p>
              <p class="mp-notice">{manifest.serverNotice}</p>

              {#if manifest.life}
                <p class="mp-notice" data-testid="mp-life">
                  <strong>{manifest.life.label}.</strong>
                  A whole world, run and saved by this server. {manifest.life.players === 0
                    ? 'Nobody lives there yet.'
                    : manifest.life.players === 1
                      ? 'One person has a life there.'
                      : `${manifest.life.players} people have a life there.`}
                  {hasLifeIn(manifest.life.id)
                    ? 'Yours is waiting where you left it.'
                    : 'You make a new character for it. Your own saved lives stay on this device, untouched.'}
                  Whoever runs it, and anyone in it who looks for it, can know everything your character does there, private messages included.
                </p>
              {:else}
                <div class="mp-card-row">
                  <label>
                    <span>Character Name</span>
                    <input type="text" bind:value={cardName} maxlength="32" />
                  </label>
                  <label>
                    <span>Pronouns</span>
                    <select bind:value={cardPronouns}>
                      <option value="they">they/them</option>
                      <option value="she">she/her</option>
                      <option value="he">he/him</option>
                    </select>
                  </label>
                  <label>
                    <span>Presentation</span>
                    <select bind:value={cardWearMode} disabled={!localAdultAllowed || !manifest.adultEnabled}>
                      <option value="clothed">Clothed</option>
                      <option value="basewear">Loungewear</option>
                      {#if localAdultAllowed && manifest.adultEnabled}
                        <option value="uncensored">Uncensored (18+)</option>
                      {/if}
                    </select>
                  </label>
                </div>
              {/if}

              <div class="mp-warning-gate" data-testid="mp-safety-gate">
                <h3>Mandatory Pre-Connect Safety &amp; Host-Trust Gate</h3>
                <p class="mp-warning-copy">{manifest.hostTrustWarning}</p>
                <label class="mp-check">
                  <input type="checkbox" bind:checked={confirmedAdult18} data-testid="mp-confirm-18" />
                  <span>I confirm I am {manifest.ageGate}+ years old.</span>
                </label>
                <label class="mp-check">
                  <input type="checkbox" bind:checked={confirmedHostTrust} data-testid="mp-confirm-trust" />
                  <span>I trust this host ({normalizeServerHttpUrl(serverUrl)}) and understand my IP address is shared with the host.</span>
                </label>
              </div>

              {#if mp.errorMessage}
                <p class="mp-error" role="alert">{mp.errorMessage}</p>
              {/if}

              <div class="mp-actions">
                <button type="button" class="primary" disabled={!canConnect} onclick={connectNow} data-testid="mp-connect-btn">
                  {mp.connecting ? 'Connecting…' : manifest.life ? 'Enter the World' : 'Connect to World'}
                </button>
              </div>
            </div>
          {/if}
        {/if}
      </div>
    {:else}
      <div class="mp-body">
        <div class="mp-grid">
          <label>
            <span>What to Run</span>
            <select bind:value={hostWorld} data-testid="mp-host-world">
              {#each genres as { genre, settings } (genre.id)}
                <optgroup label={genre.label}>
                  {#each settings as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
                </optgroup>
              {/each}
              <option value="">Only a shared room</option>
            </select>
          </label>
          <label>
            <span>World Name</span>
            <input type="text" bind:value={hostWorldName} />
          </label>
          <label>
            <span>Invite Code</span>
            <input type="text" bind:value={hostInviteCode} placeholder="Optional passkey" />
          </label>
          <label>
            <span>Bind Mode</span>
            <select bind:value={hostBindMode}>
              <option value="local">Local Only (127.0.0.1)</option>
              <option value="lan">LAN / Wi-Fi / Tailscale (0.0.0.0)</option>
              <option value="dedicated">Dedicated Server (0.0.0.0)</option>
            </select>
          </label>
          <label>
            <span>Edition Policy</span>
            <select bind:value={hostEditionPolicy}>
              <option value="adult-opt-in-clothed-fallback">18+ Opt-In + Clothed Fallback</option>
              <option value="base-only">Clothed-Only (Base Edition)</option>
            </select>
          </label>
          <label>
            <span>World Edit Policy</span>
            <select bind:value={hostEditPolicy} data-testid="mp-host-edit-policy">
              <option value="law-plot">Law &amp; Plot Default</option>
              <option value="coop-shared">Co-op Shared Plots</option>
              <option value="free-edit">Free Edit</option>
            </select>
          </label>
          <label>
            <span>Max Players ({hostMaxPlayers})</span>
            <input type="range" min="2" max="32" bind:value={hostMaxPlayers} />
          </label>
          <label>
            <span>AI Companions ({hostAiCompanions})</span>
            <input type="range" min="0" max="6" bind:value={hostAiCompanions} />
          </label>
          <label>
            <span>24h Day Length</span>
            <select bind:value={hostDayLengthMinutes}>
              <option value={24}>24 min / day</option>
              <option value={60}>60 min / day</option>
              <option value={120}>120 min / day (Default)</option>
              <option value={240}>240 min / day</option>
              <option value={1440}>1440 min (1:1 Real-Time)</option>
            </select>
          </label>
          <label>
            <span>Consensus Auto-Skip Policy</span>
            <select bind:value={hostSkipVotePolicy}>
              <option value="all">All Active Players (100%)</option>
              <option value="majority">Active Majority (&gt;50%)</option>
            </select>
          </label>
          <label>
            <span>AFK Threshold ({hostAfkTimeoutSec}s)</span>
            <input type="range" min="30" max="600" step="30" bind:value={hostAfkTimeoutSec} />
          </label>
        </div>
        <label class="mp-full">
          <span>Server Notice</span>
          <input type="text" bind:value={hostNotice} />
        </label>
        <label class="mp-check">
          <input type="checkbox" bind:checked={hostSaveEnabled} />
          <span>Persist world clock &amp; weather to host disk (`world-state.json`, isolated from player saves &amp; LLM keys)</span>
        </label>

        <fieldset class="mp-code-block" data-testid="mp-tabletop-policy-panel" style="padding:0.75rem;display:grid;gap:0.5rem;">
          <legend style="font-size:0.8rem;font-weight:700;padding:0 0.35rem;">Tabletop PvP &amp; Card Privacy Rules</legend>
          <div style="display:flex;flex-wrap:wrap;gap:0.65rem 1rem;">
            <label class="mp-check">
              <input type="checkbox" bind:checked={hostDisablePvpAutoplay} onchange={syncTabletopPolicy} data-testid="mp-disable-pvp-autoplay" />
              <span>Disable PvP Autoplay &amp; Skip-Rounds</span>
            </label>
            <label class="mp-check">
              <input type="checkbox" bind:checked={hostDisablePvpHints} onchange={syncTabletopPolicy} data-testid="mp-disable-pvp-hints" />
              <span>Disable PvP Hints &amp; Coach Lessons</span>
            </label>
            <label class="mp-check">
              <input type="checkbox" bind:checked={hostAllowPveAssist} onchange={syncTabletopPolicy} />
              <span>Allow Assist vs NPC/AI (PvE)</span>
            </label>
            <label class="mp-check">
              <input type="checkbox" bind:checked={hostAllowCashStakes} onchange={syncTabletopPolicy} />
              <span>Allow Cash Stakes</span>
            </label>
            <label class="mp-check">
              <input type="checkbox" bind:checked={hostSpectatorsSeeHoleCards} onchange={syncTabletopPolicy} />
              <span>Spectators See Hole Cards (Broadcast)</span>
            </label>
          </div>
          <div class="mp-grid">
            <label>
              <span>PvP Shot Clock</span>
              <select bind:value={hostTurnClockSec} onchange={syncTabletopPolicy} data-testid="mp-turn-clock-select">
                <option value={0}>Off</option>
                <option value={30}>30 seconds</option>
                <option value={60}>60 seconds</option>
                <option value={120}>120 seconds</option>
              </select>
            </label>
            <label>
              <span>Clock Timeout Rule</span>
              <select bind:value={hostTimeoutPolicy} onchange={syncTabletopPolicy}>
                <option value="auto-play">Auto-check/fold or legal move</option>
                <option value="forfeit">Strict Forfeit</option>
              </select>
            </label>
            <label>
              <span>Card Censor / Back Style</span>
              <select bind:value={hostCardCensorStyle} onchange={syncTabletopPolicy} data-testid="mp-censor-style-select">
                <option value="classic-back">Classic Patterned Back</option>
                <option value="pixel-blur">Pixel Blur</option>
                <option value="frosted-bar">Frosted Privacy Bar</option>
                <option value="custom-pack">Custom Pack Texture</option>
              </select>
            </label>
          </div>
        </fieldset>

        <div class="mp-code-block">
          <div class="mp-code-head">
            <strong>CLI Launch Command</strong>
            <button type="button" class="secondary" onclick={() => copyText(hostCliCommand, 'CLI command')}>Copy</button>
          </div>
          <pre>{hostCliCommand}</pre>
        </div>
        <div class="mp-code-block">
          <div class="mp-code-head">
            <strong>world-config.json</strong>
            <button type="button" class="secondary" onclick={() => copyText(hostConfigJson, 'Host Config JSON')}>Copy JSON</button>
          </div>
          <pre>{hostConfigJson}</pre>
        </div>
        {#if copiedMsg}<p class="mp-meta">{copiedMsg}</p>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .mp-backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-cutscene);
    background: var(--modal-backdrop);
    display: grid;
    place-items: center;
    padding: 1rem;
  }
  .mp-dialog {
    width: min(680px, 100%);
    max-height: 90vh;
    overflow-y: auto;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: 1.1rem 1.25rem;
    box-shadow: var(--modal-shadow);
  }
  .mp-head {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: flex-start;
  }
  .mp-head h2 {
    margin: 0;
    font-size: 1.15rem;
  }
  .mp-sub {
    margin: 0.2rem 0 0;
    font-size: 0.84rem;
    opacity: 0.82;
  }
  .mp-close {
    background: transparent;
    color: inherit;
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 8px;
    padding: 0.25rem 0.55rem;
    cursor: pointer;
  }
  .mp-tabs {
    display: flex;
    gap: 0.5rem;
    margin: 0.85rem 0;
  }
  .mp-tabs button {
    padding: 0.42rem 0.85rem;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.05);
    color: inherit;
    cursor: pointer;
  }
  .mp-tabs button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: var(--sodium);
    font-weight: 600;
  }
  .mp-body {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }
  .mp-grid,
  .mp-card-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 0.65rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    font-size: 0.83rem;
  }
  input[type='text'],
  input[type='password'],
  select {
    padding: 0.45rem 0.6rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
  }
  .mp-manifest,
  .mp-status-card {
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 10px;
    padding: 0.85rem;
    background: rgba(255, 255, 255, 0.03);
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }
  .mp-status-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .mp-badge {
    font-size: 0.76rem;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    background: var(--sodium-dim);
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, transparent);
    color: var(--paper);
  }
  .mp-meta,
  .mp-notice {
    margin: 0;
    font-size: 0.82rem;
    opacity: 0.88;
  }
  .mp-warning-gate {
    border: 1px solid rgba(251, 191, 36, 0.55);
    background: rgba(251, 191, 36, 0.09);
    border-radius: 10px;
    padding: 0.75rem 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .mp-warning-gate h3 {
    margin: 0;
    font-size: 0.92rem;
    color: var(--warn);
  }
  .mp-warning-copy {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.4;
  }
  .mp-check {
    flex-direction: row;
    align-items: flex-start;
    gap: 0.5rem;
    cursor: pointer;
    font-size: 0.84rem;
  }
  .mp-actions {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .mp-actions button,
  .mp-code-head button {
    padding: 0.48rem 0.9rem;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    cursor: pointer;
    font-weight: 600;
  }
  button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: var(--sodium);
  }
  button.primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  button.secondary {
    background: var(--panel-elevated);
    color: var(--paper);
  }
  button.danger {
    background: var(--bad);
    color: var(--ink-on-accent);
    border-color: var(--bad);
  }
  .mp-error {
    margin: 0;
    color: var(--bad);
    font-size: 0.84rem;
  }
  .mp-code-block {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0.6rem 0.75rem;
    background: var(--sunken);
  }
  .mp-code-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.4rem;
    font-size: 0.82rem;
  }
  pre {
    margin: 0;
    font-size: 0.76rem;
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }
  @media (max-width: 640px) {
    .mp-backdrop {
      padding: 0.45rem;
    }
    .mp-dialog {
      width: 100%;
      max-height: 94dvh;
      padding: 0.85rem;
      border-radius: var(--r-md);
    }
    .mp-grid,
    .mp-card-row {
      grid-template-columns: 1fr;
    }
    .mp-tabs {
      flex-wrap: wrap;
    }
    .mp-tabs button {
      flex: 1 1 auto;
    }
    .mp-dialog :is(input, select, code) {
      min-width: 0;
      max-width: 100%;
    }
  }
  @media (max-height: 460px) {
    .mp-backdrop {
      padding: 0.35rem;
    }
    .mp-dialog {
      max-height: 94dvh;
      padding: 0.65rem 0.85rem;
    }
    .mp-sub {
      display: none;
    }
    .mp-tabs {
      margin: 0.5rem 0;
    }
  }
  @media (pointer: coarse) {
    .mp-close,
    .mp-tabs button,
    .mp-actions button,
    .mp-code-head button {
      min-height: var(--touch-min, 44px);
    }
    .mp-check {
      min-height: var(--touch-min, 44px);
      align-items: center;
    }
  }
</style>
