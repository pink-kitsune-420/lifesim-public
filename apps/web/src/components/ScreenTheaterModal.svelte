<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import {
    MEDIA_ERA_LABELS,
    MEDIA_GEAR_TIERS,
    activeEditionAddon,
    activeLivestreamOf,
    allWatchableMoviesOf,
    attachWebmToMovie,
    collectMediaRoyalties,
    eligibleAdultTownGuests,
    endLivestream,
    externalMediaGenresOf,
    externalStreamSegmentsOf,
    filmProjectsOf,
    hostNpcWatchParty,
    inferMediaEra,
    isAdultHooksAllowed,
    mediaProfileOf,
    npcImmersionOf,
    releaseFilmProject,
    resolveWorldProfile,
    runStreamSegment,
    setMediaProfile,
    shootFilmScene,
    startFilmProject,
    startLivestream,
    upgradeMediaGear,
    type MediaGearTier,
    type MovieReel,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { worldMultiplayer, type ServerMediaItem } from '../lib/world/multiplayer-client';
  import { screenPlayer, type ScreenPlayerSnapshot } from '../lib/world/screen-player';
  import { atmosphereAudio } from '../lib/world/atmosphere-audio';

  let { onClose }: { onClose: () => void } = $props();

  let tab = $state<'watch' | 'studio'>('watch');
  let snap = $state<ScreenPlayerSnapshot>(screenPlayer.snapshot());
  let serverMedia = $state<ServerMediaItem[]>([]);
  let serverMediaEnabled = $state(false);
  let allowUpload = $state(false);
  let statusMsg = $state('');
  let streamTitle = $state('');
  let streamGenre = $state('gaming');
  let filmTitle = $state('');
  let filmGenre = $state('cinema-talk');
  let filmTier = $state<'amateur-indie' | 'studio-pro'>('amateur-indie');
  let sceneHeading = $state('Opening Beat');
  let sceneCaption = $state('Lights warm across the room as cameras roll.');
  let sceneAngle = $state<'wide' | 'medium' | 'close' | 'over-shoulder' | 'dolly'>('medium');
  let stageNameInput = $state('');
  let previewCanvasEl: HTMLCanvasElement | undefined = $state();
  let previewVideoEl: HTMLVideoElement | undefined = $state();
  let rafId = 0;

  const offPlayer = screenPlayer.subscribe(() => {
    snap = screenPlayer.snapshot();
  });

  const g = $derived.by(() => {
    session.version;
    return session.game;
  });
  const age = $derived(g?.player.age ?? 18);
  const adultOn = $derived(isAdultHooksAllowed(age));
  const era = $derived(g ? inferMediaEra(g) : 'modern');
  const worldProfile = $derived(g ? resolveWorldProfile(g) : null);
  const eraLabels = $derived(
    worldProfile
      ? { streamPlatform: worldProfile.vocabulary.streamPlatform, studioLabel: worldProfile.vocabulary.studioLabel }
      : MEDIA_ERA_LABELS[era],
  );
  const townGuests = $derived(g ? eligibleAdultTownGuests(g, g.player.id, 6) : []);
  const latestParty = $derived.by(() => {
    session.version;
    return session.game ? (npcImmersionOf(session.game).watchParties.at(-1) ?? null) : null;
  });
  let selectedGuests = $state<string[]>([]);
  let ambienceOn = $state(atmosphereAudio.isEnabled);
  function toggleAmbience() {
    if (worldProfile) atmosphereAudio.setSoundscape(worldProfile.atmosphere.soundscape);
    ambienceOn = !ambienceOn;
    atmosphereAudio.setEnabled(ambienceOn);
    statusMsg = ambienceOn ? `Ambience ON (${worldProfile?.atmosphere.soundscape ?? 'modern-city'}).` : 'Ambience muted.';
  }
  function inviteWatchParty() {
    if (!g) return;
    const ids = selectedGuests.length ? selectedGuests : townGuests.slice(0, 2).map((t) => t.id);
    let msg = '';
    session.mutate((game) => {
      const res = hostNpcWatchParty(game, game.player.id, ids, { title: snap.title, adultOnly: snap.adultOnly });
      msg = res.message;
    });
    statusMsg = msg;
  }
  const channels = $derived(screenPlayer.channels(age));
  const profile = $derived(g ? mediaProfileOf(g, g.player.id) : null);
  const activeStream = $derived(g ? activeLivestreamOf(g, g.player.id) : null);
  const genres = $derived(externalMediaGenresOf(age));
  const extSegments = $derived(externalStreamSegmentsOf(age));
  const projects = $derived(g ? filmProjectsOf(g, g.player.id).filter((p) => p.stage !== 'released') : []);
  const movies = $derived(g ? allWatchableMoviesOf(g, { includeAdult: adultOn, actorAge: age }) : []);
  const addonLabel = $derived(activeEditionAddon(age)?.label ?? null);

  async function refreshServerMedia() {
    if (!worldMultiplayer.connected) {
      serverMediaEnabled = false;
      serverMedia = [];
      return;
    }
    const res = await worldMultiplayer.fetchServerMediaList(adultOn);
    serverMediaEnabled = res.enabled;
    allowUpload = res.allowUpload;
    serverMedia = res.items;
  }

  function mirrorPreview() {
    if (previewCanvasEl && (snap.sourceKind === 'channel' || snap.sourceKind === 'reel')) {
      const src = screenPlayer.getCanvas();
      const ctx = previewCanvasEl.getContext('2d');
      if (src && ctx) ctx.drawImage(src, 0, 0, previewCanvasEl.width, previewCanvasEl.height);
    }
    if (previewVideoEl && (snap.sourceKind === 'video' || snap.sourceKind === 'local')) {
      if (previewVideoEl.src !== snap.url) {
        previewVideoEl.src = snap.url;
        if (snap.playing) void previewVideoEl.play().catch(() => {});
      }
      previewVideoEl.muted = snap.muted;
      previewVideoEl.volume = snap.volume;
    }
    rafId = requestAnimationFrame(mirrorPreview);
  }

  onMount(() => {
    stageNameInput = profile?.stageName ?? '';
    void refreshServerMedia();
    rafId = requestAnimationFrame(mirrorPreview);
  });

  onDestroy(() => {
    offPlayer();
    cancelAnimationFrame(rafId);
  });

  function onLocalFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    screenPlayer.playLocalFile(file);
    statusMsg = `Loaded local video: ${file.name}`;
  }

  async function exportMovieWebm(movie: MovieReel) {
    try {
      statusMsg = `Recording "${movie.title}" to WebM…`;
      const blob = await screenPlayer.recordReelToWebm(movie);
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `${movie.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
      statusMsg = `Exported "${movie.title}" (${Math.round(blob.size / 1024)} KB WebM).`;
    } catch (err) {
      statusMsg = String(err instanceof Error ? err.message : err);
    }
  }

  async function uploadMovieToServer(movie: MovieReel) {
    try {
      statusMsg = `Recording & uploading "${movie.title}"…`;
      const blob = await screenPlayer.recordReelToWebm(movie);
      const res = await worldMultiplayer.uploadServerMedia(`${movie.title}.webm`, blob, movie.adultOnly);
      if (res.ok && res.item && g) {
        const fullUrl = worldMultiplayer.resolveMediaUrl(res.item.url);
        session.mutate((game) => {
          attachWebmToMovie(game, movie.id, fullUrl);
        });
        await refreshServerMedia();
        screenPlayer.playVideoUrl(fullUrl, movie.title, res.item.id, res.item.adultOnly);
        statusMsg = `Uploaded "${movie.title}" to server library & synced TV.`;
      } else {
        statusMsg = res.error ?? 'Server upload failed.';
      }
    } catch (err) {
      statusMsg = String(err instanceof Error ? err.message : err);
    }
  }
</script>

<div
  class="tv-backdrop"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) onClose();
  }}
>
  <div
    class="tv-modal"
    role="dialog"
    aria-modal="true"
    aria-label="{worldProfile?.vocabulary.screenLabel ?? 'TV Theater'} and {eraLabels.studioLabel}"
    data-testid="screen-theater-modal"
  >
    <div class="tv-head">
      <div>
        <strong>{worldProfile?.vocabulary.screenLabel ?? 'TV Theater'} &amp; {eraLabels.studioLabel}</strong>
        <small>
          {snap.synced ? `Watch-party synced${snap.updatedBy ? ` · last control: ${snap.updatedBy}` : ''}` : 'Local playback'}
        </small>
      </div>
      <div class="tv-tabs">
        <button type="button" onclick={toggleAmbience}>{ambienceOn ? 'Ambience: On' : 'Ambience: Off'}</button>
        <button type="button" class:active={tab === 'watch'} onclick={() => (tab = 'watch')}>
          {worldProfile?.vocabulary.watchTabLabel ?? 'TV & Watch Party'}
        </button>
        <button type="button" class:active={tab === 'studio'} onclick={() => (tab = 'studio')}>
          {eraLabels.streamPlatform} &amp; {eraLabels.studioLabel}
        </button>
        <button type="button" class="close-btn" onclick={onClose}>Close</button>
      </div>
    </div>

    <div class="tv-body">
      {#if tab === 'watch'}
        <div class="preview-wrap">
          {#if snap.sourceKind === 'video' || snap.sourceKind === 'local'}
            <video bind:this={previewVideoEl} class="preview-screen" playsinline loop></video>
          {:else}
            <canvas bind:this={previewCanvasEl} class="preview-screen" width="640" height="360"></canvas>
          {/if}
          <div class="transport-bar">
            <strong>{snap.title}</strong>
            <div class="transport-btns">
              <button type="button" onclick={() => screenPlayer.setPlaying(!snap.playing)}>{snap.playing ? 'Pause' : 'Play'}</button>
              <button type="button" onclick={() => screenPlayer.restart()}>Restart</button>
              <button type="button" onclick={() => screenPlayer.setAudio({ muted: !snap.muted })}>{snap.muted ? 'Unmute' : 'Mute'}</button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                aria-label="Volume"
                value={snap.volume}
                oninput={(e) => screenPlayer.setAudio({ volume: Number(e.currentTarget.value), muted: false })}
              />
            </div>
          </div>
        </div>

        <div class="cols">
          <section class="panel">
            <h4>{worldProfile?.vocabulary.channelsHeading ?? 'Broadcast Channels'}</h4>
            <div class="list">
              {#each channels as ch (ch.id)}
                <button
                  type="button"
                  class="item-btn"
                  class:selected={snap.sourceKind === 'channel' && snap.mediaId === ch.id}
                  onclick={() => screenPlayer.selectChannel(ch.id, age)}
                >
                  <span><strong>{ch.label}</strong><small>{ch.category} · {ch.tagline}</small></span>
                </button>
              {/each}
            </div>
          </section>

          <section class="panel">
            <h4>{worldProfile?.vocabulary.moviesHeading ?? 'Produced & Featured Movies'} ({movies.length})</h4>
            {#if movies.length === 0}
              <p class="muted">No works released yet. Switch to {eraLabels.streamPlatform} &amp; {eraLabels.studioLabel} to create your first!</p>
            {:else}
              <div class="list">
                {#each movies as m (m.id)}
                  <div class="movie-row">
                    <div>
                      <strong>{m.title}</strong>
                      <small>{m.rating}/100 · {m.beats.length} scenes · {m.creatorName}</small>
                    </div>
                    <div class="row-btns">
                      <button type="button" onclick={() => screenPlayer.playReel(m)}>
                        {worldProfile?.vocabulary.playActionLabel ?? 'Play on TV'}
                      </button>
                      <button type="button" onclick={() => void exportMovieWebm(m)}>WebM</button>
                      {#if allowUpload}
                        <button type="button" onclick={() => void uploadMovieToServer(m)}>Upload</button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}

            <h4>{worldProfile?.vocabulary.watchPartyHeading ?? 'Invite Town Guests to Watch Party'}</h4>
            <div class="row-btns" style="flex-wrap:wrap; margin-bottom:0.4rem;">
              {#each townGuests as tg (tg.id)}
                <button
                  type="button"
                  class:selected={selectedGuests.includes(tg.id)}
                  onclick={() => {
                    selectedGuests = selectedGuests.includes(tg.id) ? selectedGuests.filter((x) => x !== tg.id) : [...selectedGuests, tg.id];
                  }}
                >
                  {selectedGuests.includes(tg.id) ? '✓ ' : '+ '}{tg.name}
                </button>
              {/each}
              {#if townGuests.length > 0}
                <button type="button" onclick={inviteWatchParty} data-testid="invite-watch-party-btn">
                  {worldProfile?.vocabulary.startWatchPartyLabel ?? 'Start Watch Party'}
                </button>
              {/if}
            </div>
            {#if latestParty}
              <div class="list" style="margin-bottom:0.65rem;" data-testid="watch-party-reactions">
                {#each latestParty.guests as gr (gr.guestId)}
                  <div class="movie-row">
                    <div>
                      <strong>{gr.guestName} ({gr.sentiment})</strong>
                      <small>{gr.line}</small>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}

            <h4>{worldProfile?.vocabulary.localMediaHeading ?? 'Server Video Library & Local Playback'}</h4>
            <div class="row-btns">
              <label class="file-btn">
                {worldProfile?.vocabulary.loadLocalLabel ?? 'Load Local Video'}
                <input type="file" accept="video/*" onchange={onLocalFile} hidden />
              </label>
              {#if worldMultiplayer.connected}
                <button type="button" onclick={() => void refreshServerMedia()}>Refresh Server</button>
              {/if}
            </div>
            {#if serverMediaEnabled && serverMedia.length > 0}
              <div class="list" style="margin-top:0.45rem;">
                {#each serverMedia as item (item.id)}
                  <button
                    type="button"
                    class="item-btn"
                    onclick={() => screenPlayer.playVideoUrl(worldMultiplayer.resolveMediaUrl(item.url), item.title, item.id, item.adultOnly)}
                  >
                    <span><strong>{item.title}</strong><small>{item.mime} · {Math.round(item.sizeBytes / 1024)} KB</small></span>
                  </button>
                {/each}
              </div>
            {:else if worldMultiplayer.connected}
              <p class="muted">Server has no media files configured (start server with <code>--media-dir</code>).</p>
            {/if}
          </section>
        </div>
      {:else if g && profile}
        <div class="cols">
          <section class="panel">
            <h4>Creator Profile &amp; Gear</h4>
            <p class="muted">
              Subs: <strong>{profile.subscribers}</strong> · Views: <strong>{profile.totalViews}</strong> · Earnings:
              <strong>{profile.totalEarnings}</strong> · Films: <strong>{profile.filmsReleased}</strong>
            </p>
            <div class="form-row">
              <input type="text" placeholder="Stage name / alias" bind:value={stageNameInput} />
              <button
                type="button"
                onclick={() => {
                  session.mutate((game) => setMediaProfile(game, game.player.id, { stageName: stageNameInput }));
                  statusMsg = 'Saved creator stage name.';
                }}
              >
                Save Alias
              </button>
            </div>
            <label class="check">
              <input
                type="checkbox"
                checked={profile.discreetPersona}
                onchange={(e) => session.mutate((game) => setMediaProfile(game, game.player.id, { discreetPersona: e.currentTarget.checked }))}
              />
              <span>Discreet persona (minimize town gossip spillover)</span>
            </label>
            <div class="row-btns">
              {#each ['indie', 'studio'] as tier (tier)}
                {@const spec = MEDIA_GEAR_TIERS[tier as MediaGearTier]}
                <button
                  type="button"
                  disabled={profile.gearTier === tier || (profile.gearTier === 'studio' && tier === 'indie')}
                  onclick={() => {
                    session.mutate((game) => {
                      statusMsg = upgradeMediaGear(game, game.player.id, tier as MediaGearTier).message;
                    });
                  }}
                >
                  {spec.label} ({spec.price})
                </button>
              {/each}
              <button
                type="button"
                onclick={() => {
                  session.mutate((game) => {
                    statusMsg = collectMediaRoyalties(game, game.player.id).message;
                  });
                }}
              >
                Collect Royalties
              </button>
            </div>

            <h4>{eraLabels.streamPlatform}</h4>
            {#if !activeStream}
              <div class="form-row">
                <input type="text" placeholder="Broadcast title" bind:value={streamTitle} />
                <select bind:value={streamGenre}>
                  {#each genres as gn (gn.id)}
                    <option value={gn.id}>{gn.label}</option>
                  {/each}
                </select>
                <button
                  type="button"
                  onclick={() => {
                    session.mutate((game) => {
                      const res = startLivestream(game, game.player.id, {
                        title: streamTitle,
                        genreId: streamGenre,
                        adultOnly: Boolean(genres.find((x) => x.id === streamGenre)?.adultOnly),
                      });
                      statusMsg = res.message;
                    });
                  }}
                >
                  Go Live
                </button>
              </div>
            {:else}
              <p>
                <strong>LIVE:</strong>
                {activeStream.title} · {activeStream.viewers} viewers · {activeStream.tips} tips · +{activeStream.newSubs} subs
              </p>
              <div class="row-btns">
                <button
                  type="button"
                  onclick={() =>
                    session.mutate((game) => {
                      statusMsg = runStreamSegment(game, game.player.id, { kind: 'feature', label: 'Feature Segment' }).message;
                    })}
                >
                  Run Segment
                </button>
                <button
                  type="button"
                  onclick={() =>
                    session.mutate((game) => {
                      statusMsg = runStreamSegment(game, game.player.id, { kind: 'qa', label: 'Live Q&A & Chat', tipBoost: 8 }).message;
                    })}
                >
                  Live Q&amp;A
                </button>
                {#each extSegments as seg (seg.id)}
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((game) => {
                        statusMsg = runStreamSegment(game, game.player.id, seg).message;
                      })}
                  >
                    {seg.label}
                  </button>
                {/each}
                <button
                  type="button"
                  onclick={() =>
                    session.mutate((game) => {
                      statusMsg = endLivestream(game, game.player.id).message;
                    })}
                >
                  End Stream
                </button>
              </div>
            {/if}
          </section>

          <section class="panel">
            <h4>{eraLabels.studioLabel} — Production</h4>
            <div class="form-row">
              <input type="text" placeholder="Movie title" bind:value={filmTitle} />
              <select bind:value={filmGenre}>
                {#each genres as gn (gn.id)}
                  <option value={gn.id}>{gn.label}</option>
                {/each}
              </select>
              <select bind:value={filmTier}>
                <option value="amateur-indie">Amateur / Indie</option>
                <option value="studio-pro">Professional Studio</option>
              </select>
              <button
                type="button"
                onclick={() => {
                  session.mutate((game) => {
                    statusMsg = startFilmProject(game, game.player.id, {
                      title: filmTitle || 'Evening Feature',
                      genreId: filmGenre,
                      tier: filmTier,
                      adultOnly: Boolean(genres.find((x) => x.id === filmGenre)?.adultOnly),
                    }).message;
                  });
                }}
              >
                Greenlight
              </button>
            </div>

            {#each projects as p (p.id)}
              <div class="movie-row col">
                <div>
                  <strong>{p.title}</strong>
                  <small>{p.tier} · {p.beats.length} scenes shot · Quality {Math.round(p.qualityScore)}/100</small>
                </div>
                <div class="form-row">
                  <input type="text" placeholder="Scene heading" bind:value={sceneHeading} />
                  <select bind:value={sceneAngle}>
                    <option value="wide">Wide</option>
                    <option value="medium">Medium</option>
                    <option value="close">Close-up</option>
                    <option value="over-shoulder">Over-shoulder</option>
                    <option value="dolly">Dolly</option>
                  </select>
                </div>
                <input type="text" placeholder="Scene caption / subtitle" bind:value={sceneCaption} />
                <div class="row-btns">
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((game) => {
                        statusMsg = shootFilmScene(game, game.player.id, p.id, {
                          heading: sceneHeading || `Scene ${p.beats.length + 1}`,
                          caption: sceneCaption || 'Cameras roll.',
                          cameraAngle: sceneAngle,
                        }).message;
                      })}
                  >
                    Shoot Scene
                  </button>
                  <button
                    type="button"
                    onclick={() => {
                      session.mutate((game) => {
                        const res = releaseFilmProject(game, game.player.id, p.id);
                        statusMsg = res.message;
                        if (res.ok && res.movie) {
                          screenPlayer.playReel(res.movie);
                          tab = 'watch';
                        }
                      });
                    }}
                  >
                    Release &amp; {worldProfile?.vocabulary.playActionLabel ?? 'Play on TV'}
                  </button>
                </div>
              </div>
            {/each}
            {#if addonLabel}
              <p class="muted">Active add-on genres &amp; channels loaded from {addonLabel}.</p>
            {/if}
          </section>
        </div>
      {/if}
      {#if statusMsg}<p class="status">{statusMsg}</p>{/if}
    </div>
  </div>
</div>

<style>
  .tv-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1250;
    background: rgba(6, 9, 14, 0.72);
    display: grid;
    place-items: center;
    padding: 1rem;
  }
  .tv-modal {
    width: min(58rem, 100%);
    max-height: min(90dvh, 52rem);
    display: flex;
    flex-direction: column;
    background: #131823;
    color: #f4efe8;
    border: 1px solid #334155;
    border-radius: 12px;
    overflow: hidden;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
  }
  .tv-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid #283244;
  }
  .tv-head small,
  small,
  .muted {
    display: block;
    color: #94a3b8;
    font-size: 0.78rem;
  }
  .tv-tabs {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  button,
  .file-btn {
    border: 1px solid #3b475c;
    border-radius: 7px;
    background: #1e2636;
    color: #f8fafc;
    padding: 0.3rem 0.65rem;
    font-size: 0.8rem;
    cursor: pointer;
  }
  button.active {
    border-color: #38bdf8;
    background: #0c4a6e;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .tv-body {
    padding: 0.9rem 1rem 1rem;
    overflow-y: auto;
    display: grid;
    gap: 0.8rem;
  }
  .preview-wrap {
    border: 1px solid #2c374b;
    border-radius: 10px;
    overflow: hidden;
    background: #090d16;
  }
  .preview-screen {
    display: block;
    width: 100%;
    max-height: 270px;
    object-fit: contain;
    background: #090d16;
  }
  .transport-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    padding: 0.5rem 0.75rem;
    background: #18202e;
    flex-wrap: wrap;
  }
  .transport-btns,
  .row-btns,
  .form-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .cols {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr));
    gap: 0.8rem;
  }
  .panel {
    border: 1px solid #283244;
    border-radius: 10px;
    padding: 0.75rem;
    display: grid;
    gap: 0.55rem;
    align-content: start;
    background: #171d29;
  }
  .panel h4 {
    margin: 0;
    font-size: 0.9rem;
    color: #e2e8f0;
  }
  .list {
    display: grid;
    gap: 0.35rem;
  }
  .item-btn {
    text-align: left;
    padding: 0.45rem 0.6rem;
  }
  .item-btn.selected {
    border-color: #38bdf8;
    background: #102a43;
  }
  .movie-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    border: 1px solid #283244;
    border-radius: 8px;
    padding: 0.45rem 0.6rem;
    background: #121722;
    flex-wrap: wrap;
  }
  .movie-row.col {
    flex-direction: column;
    align-items: stretch;
  }
  input[type='text'],
  select {
    background: #0f141e;
    color: #f8fafc;
    border: 1px solid #334155;
    border-radius: 6px;
    padding: 0.28rem 0.5rem;
    font-size: 0.8rem;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.82rem;
  }
  .status {
    margin: 0;
    color: #7ce38b;
    font-size: 0.82rem;
  }
</style>
