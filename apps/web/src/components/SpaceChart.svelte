<script lang="ts">
  import {
    airSupplyOf,
    badAirOf,
    canHarvestHydroponics,
    chartOf,
    chartRoutes,
    colonyDigestsOf,
    colonistsOnGround,
    completedMissionsOf,
    departureOf,
    eligibleCrewFor,
    flightFuel,
    flightTime,
    groundAt,
    groundsOf,
    habitatDomesOnGround,
    hasLocalLaunchpad,
    isArcaneIsruGround,
    isruReserveOf,
    missionControlAvailable,
    missionOf,
    missionTargetsOf,
    netMissionFuelCost,
    roverDeployFee,
    roverKindForGround,
    roversOnGround,
    surveysOf,
    systemPreviewOf,
    totalDvOf,
    totalFuelCostOf,
    vehiclesFor,
    type SpaceFlight as Flight,
  } from '@lifesim/bundled';
  import { fmtClock, fmtDay, money } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { launchAnim } from '../lib/world/launch-anim.svelte';

  // The planets where they really are, what it takes to fly to them, and Mission Control for staged rockets and arcane craft.

  /** Whole days looked ahead. */
  let ahead = $state(0);
  let picked = $state<string | null>(null);
  let pickedVehicle = $state<string | null>(null);
  let selectedCrew = $state<string[]>([]);
  let busy = $state(false);
  let feedback = $state<string | null>(null);

  const game = $derived.by(() => {
    void session.version;
    return session.game;
  });
  const chart0 = $derived.by(() => {
    void session.version;
    return game ? chartOf(game) : null;
  });
  const at = $derived.by(() => {
    void session.version;
    return (game?.world.time ?? 0) + (chart0?.voyage ? 0 : ahead * 1440);
  });
  const chart = $derived(game && chart0 ? chartOf(game, at) : null);
  const viewChart = $derived.by(() => {
    void session.version;
    return chart ?? (game ? systemPreviewOf(game, at) : null);
  });
  const routes = $derived.by(() => {
    void session.version;
    return game && chart0 && !chart0.voyage ? chartRoutes(game, at) : [];
  });
  /** The one drawn: whichever was picked, or the first that goes round the star. */
  const route = $derived(routes.find((r) => r.to.id === picked) ?? routes.find((r) => r.path.length) ?? null);
  const plan = $derived.by(() => {
    void session.version;
    return game ? departureOf(game.world, game.player.location) : null;
  });

  const mcAvailable = $derived.by(() => {
    void session.version;
    return !!game && missionControlAvailable(game);
  });
  const groundCount = $derived.by(() => {
    void session.version;
    return game ? Object.keys(groundsOf(game.world)).length : 0;
  });
  const hereGround = $derived.by(() => {
    void session.version;
    return game ? groundAt(game.world, game.player.location) : null;
  });
  const hereBadAir = $derived(badAirOf(hereGround));
  const hereSupply = $derived.by(() => {
    void session.version;
    return game && hereBadAir ? airSupplyOf(game, game.player.id, hereBadAir) : null;
  });
  const padDiscount = $derived.by(() => {
    void session.version;
    if (!game) return false;
    const dist = game.world.places[game.player.location]?.district;
    return !!dist && hasLocalLaunchpad(game, dist);
  });
  const mission = $derived.by(() => {
    void session.version;
    return game ? missionOf(game.world) : null;
  });
  const vehicles = $derived.by(() => {
    void session.version;
    return game ? vehiclesFor(game) : [];
  });
  const selectedVehicle = $derived(vehicles.find((v) => v.id === pickedVehicle) ?? vehicles[0] ?? null);
  const selectedVehicleDv = $derived(selectedVehicle ? totalDvOf(selectedVehicle) : 0);
  const maxExtraCrew = $derived(Math.max(0, (selectedVehicle?.crewCap ?? 1) - 1));
  const crewRoster = $derived.by(() => {
    void session.version;
    return game ? eligibleCrewFor(game, game.player.id) : [];
  });
  const activeCrew = $derived(selectedCrew.filter((id) => crewRoster.some((c) => c.id === id && c.eligible)).slice(0, maxExtraCrew));
  const hereIsru = $derived.by(() => {
    void session.version;
    return game && hereGround ? isruReserveOf(game.world, hereGround.id) : 0;
  });
  const hereArcaneIsru = $derived.by(() => {
    void session.version;
    return !!game && isArcaneIsruGround(game, hereGround);
  });
  const hereRovers = $derived.by(() => {
    void session.version;
    return game && hereGround ? roversOnGround(game.world, hereGround.id, game.player.id) : [];
  });
  const preferredRoverKind = $derived.by(() => {
    void session.version;
    return game ? roverKindForGround(game, hereGround) : 'surface-rover';
  });
  const deployFee = $derived.by(() => {
    void session.version;
    return game ? roverDeployFee(game, hereGround, preferredRoverKind, game.player.id) : 0;
  });
  const hereDomes = $derived.by(() => {
    void session.version;
    return game && hereGround ? habitatDomesOnGround(game.world, hereGround.id) : [];
  });
  const hereColonists = $derived.by(() => {
    void session.version;
    return game && hereGround ? colonistsOnGround(game.world, hereGround.id) : [];
  });
  const fuelBreakdown = $derived.by(() => {
    void session.version;
    if (!game || !selectedVehicle) return null;
    const gross = Math.round(totalFuelCostOf(selectedVehicle) * (padDiscount ? 0.75 : 1));
    return netMissionFuelCost(game.world, hereGround?.id ?? 'earth', gross);
  });
  const activeFuelBreakdown = $derived.by(() => {
    void session.version;
    if (!game || !mission) return null;
    return netMissionFuelCost(game.world, mission.originGround, mission.fuelCost);
  });
  const activeCrewNames = $derived.by(() => {
    void session.version;
    if (!game || !mission?.crewIds?.length) return [];
    return mission.crewIds.map((id) => ({ id, name: game.world.characters[id]?.name ?? id }));
  });
  const colonies = $derived.by(() => {
    void session.version;
    return game ? colonyDigestsOf(game) : [];
  });
  const canHarvestHere = $derived.by(() => {
    void session.version;
    return !!game && !!hereGround && canHarvestHydroponics(game, hereGround.id);
  });
  function toggleCrew(id: string) {
    if (selectedCrew.includes(id)) {
      selectedCrew = selectedCrew.filter((x) => x !== id);
    } else if (selectedCrew.length < maxExtraCrew) {
      selectedCrew = [...selectedCrew, id];
    }
  }
  const targets = $derived.by(() => {
    void session.version;
    return game ? missionTargetsOf(game, at) : [];
  });
  const surveys = $derived.by(() => {
    void session.version;
    return game ? Object.values(surveysOf(game.world)) : [];
  });
  const completed = $derived.by(() => {
    void session.version;
    return game ? completedMissionsOf(game.world) : [];
  });
  const hereSurveyed = $derived.by(() => {
    void session.version;
    if (!game || !hereGround) return true;
    return !!surveysOf(game.world)[hereGround.id];
  });
  const previewTarget = $derived(targets.find((t) => t.ground.id === picked) ?? targets.find((t) => t.path.length) ?? null);
  const previewPath = $derived(chart?.voyage?.path ?? route?.path ?? previewTarget?.path ?? []);

  /** Everything fits: a flight may swing out past the furthest planet. */
  const widest = $derived(Math.max(1, ...(viewChart?.planets.map((p) => p.far) ?? []), ...previewPath.map((p) => Math.hypot(p.x, p.y))));
  const scale = $derived(86 / widest);
  // Up on the page is up on the chart, and planets go round the way clocks don't.
  const px = (n: number) => n * scale;
  const line = (path: { x: number; y: number }[]) => path.map((p) => `${px(p.x).toFixed(2)},${(-px(p.y)).toFixed(2)}`).join(' ');
  const ship = $derived.by(() => {
    const v = viewChart?.voyage;
    if (!v?.path.length) return null;
    const i = v.done * (v.path.length - 1);
    const [a, b] = [v.path[Math.floor(i)]!, v.path[Math.ceil(i)]!];
    const k = i % 1;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, i: Math.floor(i) };
  });
  const day = (t: number) => `${fmtDay(t)}, ${fmtClock(t)}`;
  const fuel = (f: Flight) => flightFuel(game!, game!.player.location, f);
  const cost = (f: Flight) => `${flightTime(f.minutes)} · ${money(fuel(f))} of fuel`;
  const airLabel = (air?: string) => (air === 'none' ? 'Vacuum' : air === 'thin' ? 'Thin air' : air === 'kept' ? 'Kept air' : 'Open air');
  const phaseLabel = (p: string) =>
    p === 'prep'
      ? 'On pad'
      : p === 'fueled'
        ? 'Ready for launch'
        : p === 'ascent'
          ? 'Ascent'
          : p === 'orbit'
            ? 'In orbit'
            : p === 'transfer'
              ? 'In transfer'
              : 'Landed';
  const padVisualLabel = (p: string, kind: string) =>
    p === 'prep'
      ? kind === 'arcane'
        ? 'On berth — brass mooring masts'
        : 'On pad — vertical stack & gantry'
      : p === 'fueled'
        ? kind === 'arcane'
          ? 'Sigil charge rings glowing'
          : 'Cryogenic venting puffs active'
        : p === 'ascent' || p === 'transfer'
          ? 'Ignition plume & liftoff'
          : p === 'landed'
            ? 'Touchdown struts deployed'
            : 'In parking orbit';

  async function runAction(key: string) {
    if (busy) return;
    busy = true;
    feedback = null;
    try {
      const before = game ? missionOf(game.world) : null;
      const res = await session.perform(key);
      if (!res.ok) {
        feedback = res.reason ?? 'Action unavailable right now.';
        return;
      }
      const after = game ? missionOf(game.world) : null;
      if (key === 'spacecraft.launch-mission||' && after) {
        launchAnim.start('liftoff', after.vehicleId, after.originGround);
      } else if (key === 'spacecraft.advance-stage||' && before?.phase !== 'landed' && after?.phase === 'landed') {
        launchAnim.start('touchdown', after.vehicleId, after.targetGround);
      }
    } finally {
      busy = false;
    }
  }
  async function prepareLaunch(vehicleId: string, targetGroundId: string) {
    if (busy) return;
    busy = true;
    feedback = null;
    try {
      const res = await session.perform(`spacecraft.launch-prep||${vehicleId}~${targetGroundId}`);
      if (!res.ok) {
        feedback = res.reason ?? 'Action unavailable right now.';
        return;
      }
      for (const cid of activeCrew) {
        const cr = await session.perform(`spacecraft.crew-invite||${cid}`);
        if (!cr.ok) feedback = cr.reason ?? 'Could not board a crew member.';
      }
      selectedCrew = [];
    } finally {
      busy = false;
    }
  }
</script>

{#if viewChart || mcAvailable}
  <div class="chart" data-testid="star-chart">
    {#if viewChart}
      <svg viewBox="-100 -100 200 200" role="img" aria-label="{viewChart.star.name} and its planets, {day(at)}">
        <defs>
          <radialGradient id="star-glow">
            <stop offset="0" stop-color={viewChart.star.color ?? '#ffe2a8'} />
            <stop offset="0.3" stop-color={viewChart.star.color ?? '#ffe2a8'} stop-opacity="0.45" />
            <stop offset="1" stop-color={viewChart.star.color ?? '#ffe2a8'} stop-opacity="0" />
          </radialGradient>
        </defs>
        <circle r="17" fill="url(#star-glow)" />
        <circle r="4.4" fill={viewChart.star.color ?? '#ffe2a8'} />
        <text class="name faint" y="11">{viewChart.star.name}</text>
        {#each viewChart.planets as p (p.id)}
          <circle class="orbit" r={px(p.far)} />
        {/each}
        {#if viewChart.voyage && ship}
          <polyline class="way" points={line(viewChart.voyage.path)} />
          {@const end = viewChart.voyage.path.at(-1)!}
          <circle class="meet" cx={px(end.x)} cy={-px(end.y)} r="4.6" />
          <polyline class="flown" points={line([...viewChart.voyage.path.slice(0, ship.i + 1), ship])} />
        {:else if previewPath.length}
          <polyline class="way" points={line(previewPath)} />
          {@const end = previewPath.at(-1)!}
          <circle class="meet" cx={px(end.x)} cy={-px(end.y)} r="4.6" />
        {/if}
        {#each viewChart.planets as p (p.id)}
          {@const about = viewChart.stations.filter((s) => s.around === p.id)}
          <g transform="translate({px(p.x)} {-px(p.y)})">
            {#if p.ring}<ellipse rx="5.6" ry="1.6" class="ring" style:stroke={p.ring} />{/if}
            <circle r="3.4" fill={p.color} />
            {#if viewChart.here === p.id}<circle class="here" r="5.4" />{/if}
            <text class="name" y="-6.5">{p.name}</text>
            {#each about as s, i (s.id)}
              <circle class="station" cx="6" cy={i * 5} r="1.2" />
              {#if viewChart.here === s.id}<circle class="here" cx="6" cy={i * 5} r="2.8" />{/if}
              <text class="name faint" class:left={px(p.x) < 30} class:right={px(p.x) >= 30} x={px(p.x) < 30 ? 10 : -6} y={i * 5 + 1.6}>
                {s.name}
              </text>
            {/each}
          </g>
        {/each}
        {#if ship}
          <circle class="ship" cx={px(ship.x)} cy={-px(ship.y)} r="2.2" />
        {/if}
      </svg>

      {#if chart?.voyage}
        <p class="note">On the way to {chart.voyage.to}. Down on {day(chart.voyage.until)}.</p>
      {:else}
        <label class="ahead">
          <span>{ahead ? `In ${ahead} ${ahead === 1 ? 'day' : 'days'}: ${fmtDay(at)}` : 'Today'}</span>
          <input type="range" min="0" max="14" step="1" bind:value={ahead} aria-label="Days ahead" />
        </label>
        {#if routes.length}
          <ul>
            {#each routes as r (r.to.id)}
              <li>
                <button type="button" aria-pressed={route?.to.id === r.to.id} onclick={() => (picked = r.to.id)}>
                  <strong>{r.to.label}</strong>
                  <span>{r.now ? cost(r.now) : 'Out of reach on that day'}</span>
                  {#if r.best && (!r.now || fuel(r.best) < fuel(r.now) * 0.85)}
                    <small>Best after that: {day(r.best.depart)} · {cost(r.best)}</small>
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        {#if plan}<p class="note">You plan to leave on {day(plan.at)}.</p>{/if}
      {/if}
    {/if}

    {#if mcAvailable}
      <section class="mc" data-testid="mission-control" aria-label="Mission Control">
        <header class="mc-head">
          <h3>Mission Control</h3>
          <div class="chips">
            <span class="chip">{hereGround?.name ?? 'Earth'}</span>
            <span class="chip">{(hereGround?.pull ?? 1).toFixed(2)} g</span>
            <span class="chip" class:warn={!!hereBadAir && !hereSupply}>{airLabel(hereGround?.air)}</span>
            {#if hereBadAir}
              <span class="chip" class:ok={!!hereSupply} class:warn={!hereSupply}>
                {hereSupply ? `Air: ${hereSupply.label}` : 'Needs suit'}
              </span>
            {/if}
            {#if padDiscount}<span class="chip ok">Pad −25% fuel</span>{/if}
            {#if hereIsru > 0 || (hereGround && hereGround.id !== 'earth' && hereGround.id !== 'open-space')}
              <span class="chip" class:ok={hereIsru > 0} data-testid="isru-reserve-chip">
                {hereArcaneIsru ? 'Aether' : 'ISRU'} Tank: {money(hereIsru)}
              </span>
            {/if}
            {#if hereRovers.length > 0}
              <span class="chip ok" data-testid="rover-ready-chip">
                {hereRovers[0]!.kind === 'ley-carriage' ? 'Ley-Carriage' : 'Rover'} ({hereRovers[0]!.charge}%)
              </span>
            {/if}
          </div>
        </header>

        {#if feedback}<p class="err" role="alert">{feedback}</p>{/if}

        {#if groundCount < 2}
          <div class="mc-card">
            <p class="note">
              Chart Earth, Low Earth Orbit Station, Luna, and Ares (Mars) in Keplerian orbits to assemble staged rockets and run orbital missions.
            </p>
            <button
              type="button"
              class="primary"
              data-testid="bootstrap-space-btn"
              disabled={busy}
              onclick={() => runAction('spacecraft.bootstrap-program||')}
            >
              Establish Space Program (Sol System)
            </button>
          </div>
        {:else if mission}
          {@const dvPct = Math.min(100, Math.round((mission.requiredDv / Math.max(0.1, mission.vehicleDv)) * 100))}
          <div class="mc-card active" data-testid="active-mission">
            <div class="row-top">
              <strong>{mission.vehicleLabel} → {mission.targetName}</strong>
              <span class="chip kind">{mission.kind}</span>
            </div>
            <div class="row-sub">
              <span>{phaseLabel(mission.phase)}</span>
              <span>Stage {mission.stageIndex} / {mission.stageCount}</span>
            </div>
            <small class="pad-status" data-testid="pad-visual-status">{padVisualLabel(mission.phase, mission.kind)}</small>
            <div
              class="dv-bar"
              role="progressbar"
              aria-valuenow={mission.requiredDv}
              aria-valuemin="0"
              aria-valuemax={mission.vehicleDv}
              aria-label="Mission delta-v usage"
            >
              <div class="dv-fill go" style:width="{dvPct}%"></div>
            </div>
            <small class="muted">
              Δv budget: {mission.requiredDv.toFixed(1)} / {mission.vehicleDv.toFixed(1)} km/s · Propellant: {money(
                mission.fuelCost,
              )}{mission.fuelPaid
                ? mission.isruFuelUsed
                  ? ` (loaded · ${money(mission.isruFuelUsed)} ISRU)`
                  : ' (loaded)'
                : activeFuelBreakdown?.isruCredit
                  ? ` (${money(activeFuelBreakdown.isruCredit)} ISRU · ${money(activeFuelBreakdown.cash)} cash)`
                  : ''}
            </small>
            {#if activeCrewNames.length}
              <div class="crew-strip" data-testid="active-crew-list">
                <span class="sub-label">Crew</span>
                {#each activeCrewNames as c (c.id)}
                  <span class="chip ok">{c.name}</span>
                {/each}
              </div>
            {/if}
            {#if mission.stageLog.length}
              <ol class="telemetry" aria-label="Mission telemetry log">
                {#each mission.stageLog as line, i (`${i}:${line}`)}
                  <li>{line}</li>
                {/each}
              </ol>
            {/if}
            <div class="mc-actions">
              {#if mission.phase === 'prep'}
                <button type="button" class="primary" disabled={busy} onclick={() => runAction('spacecraft.fuel-stage||')}>
                  Fuel &amp; Check Stages ({activeFuelBreakdown && activeFuelBreakdown.cash === 0
                    ? '$0 · ISRU fueled'
                    : money(activeFuelBreakdown?.cash ?? mission.fuelCost)})
                </button>
                <button type="button" disabled={busy} onclick={() => runAction('spacecraft.abort-mission||')}>Stand Down</button>
              {:else if mission.phase === 'fueled'}
                <button type="button" class="primary" disabled={busy} onclick={() => runAction('spacecraft.launch-mission||')}>
                  Ignite &amp; Launch
                </button>
                <button
                  type="button"
                  data-testid="watch-liftoff-btn"
                  onclick={() => launchAnim.start('liftoff', mission.vehicleId, mission.originGround)}
                >
                  Watch Liftoff
                </button>
                <button type="button" disabled={busy} onclick={() => runAction('spacecraft.abort-mission||')}>Stand Down</button>
              {:else if mission.phase === 'ascent' || mission.phase === 'orbit' || mission.phase === 'transfer'}
                <button type="button" class="primary" disabled={busy} onclick={() => runAction('spacecraft.advance-stage||')}>
                  Execute Next Stage
                </button>
                <button
                  type="button"
                  data-testid="watch-liftoff-btn"
                  onclick={() => launchAnim.start('liftoff', mission.vehicleId, mission.originGround)}
                >
                  Watch Liftoff
                </button>
              {:else if mission.phase === 'landed'}
                {#if !hereSurveyed}
                  <button type="button" class="primary" disabled={busy} onclick={() => runAction('spacecraft.survey-body||')}>
                    Survey Surface
                  </button>
                {/if}
                {#if hereRovers.length === 0 && hereGround && !hereGround.adrift}
                  <button type="button" disabled={busy} onclick={() => runAction(`spacecraft.deploy-rover||${preferredRoverKind}`)}>
                    {preferredRoverKind === 'ley-carriage' ? 'Summon Ley-Carriage' : 'Deploy Surface Rover'} ({deployFee === 0
                      ? 'Free'
                      : money(deployFee)})
                  </button>
                {/if}
                {#if hereDomes.length > 0}
                  {#each activeCrewNames.filter((c) => !hereColonists.some((r) => r.charId === c.id)) as c (c.id)}
                    <button type="button" disabled={busy} onclick={() => runAction(`spacecraft.settle-colonist||${c.id}~${hereDomes[0]!.id}`)}>
                      Settle {c.name}
                    </button>
                  {/each}
                {/if}
                <button type="button" class:primary={hereSurveyed} disabled={busy} onclick={() => runAction('spacecraft.return-home||')}>
                  Return Home
                </button>
              {/if}
            </div>
            {#if hereColonists.length > 0 && game}
              <div class="crew-strip" data-testid="colony-residents-list">
                <span class="sub-label">Colonists</span>
                {#each hereColonists as col (col.charId)}
                  <span class="chip ok">{game.world.characters[col.charId]?.name ?? col.charId} · {col.role}</span>
                {/each}
              </div>
            {/if}
          </div>
        {:else if targets.length}
          <div class="mc-card">
            <div class="sub-label">Vehicle stack</div>
            <div class="vehicles" role="radiogroup" aria-label="Rocket vehicle">
              {#each vehicles as v (v.id)}
                {@const dv = totalDvOf(v)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedVehicle?.id === v.id}
                  class:selected={selectedVehicle?.id === v.id}
                  onclick={() => (pickedVehicle = v.id)}
                >
                  <span class="v-name">{v.label}</span>
                  <small>{v.kind} · {v.stages.length} stages · {dv.toFixed(1)} km/s</small>
                </button>
              {/each}
            </div>

            {#if selectedVehicle && fuelBreakdown}
              <p class="v-desc">
                {selectedVehicle.description} Fuel: {money(fuelBreakdown.gross)}{#if fuelBreakdown.isruCredit > 0}
                  · ISRU −{money(fuelBreakdown.isruCredit)} → <strong>{money(fuelBreakdown.cash)}</strong>{/if}.
              </p>
              <div class="crew-roster" data-testid="crew-roster">
                <div class="sub-label">Crew Roster ({1 + activeCrew.length} / {selectedVehicle.crewCap})</div>
                <div class="chips">
                  <span class="chip ok">You (Pilot)</span>
                  {#each crewRoster.slice(0, 8) as cand (cand.id)}
                    {@const pickedIt = activeCrew.includes(cand.id)}
                    {@const full = !pickedIt && activeCrew.length >= maxExtraCrew}
                    <button
                      type="button"
                      class="crew-chip"
                      class:picked={pickedIt}
                      disabled={!cand.eligible || full}
                      title={cand.eligible
                        ? full
                          ? 'Crew bay full'
                          : `Familiarity ${Math.round(cand.familiarity)}`
                        : (cand.reason ?? 'Unavailable')}
                      onclick={() => toggleCrew(cand.id)}
                    >
                      {pickedIt ? '✓ ' : ''}{cand.name}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="sub-label">Destinations</div>
            <ul class="targets">
              {#each targets as t (t.ground.id)}
                {@const canGo = selectedVehicleDv >= t.dv}
                {@const ratio = Math.min(100, Math.round((t.dv / Math.max(0.1, selectedVehicleDv)) * 100))}
                <li class="target">
                  <div class="row-top">
                    <button type="button" class="link-btn" onclick={() => (picked = t.ground.id)}>
                      <strong>{t.ground.name}</strong>
                    </button>
                    <span class="chip" class:ok={canGo} class:warn={!canGo}>{canGo ? 'GO' : 'NEED Δv'}</span>
                  </div>
                  <div class="row-sub">
                    <span>{t.pull.toFixed(2)} g · {airLabel(t.air)}</span>
                    <span>{t.dv.toFixed(1)} km/s · {flightTime(t.minutes)}</span>
                  </div>
                  <div class="dv-bar" aria-hidden="true">
                    <div class="dv-fill" class:go={canGo} class:short={!canGo} style:width="{ratio}%"></div>
                  </div>
                  <div class="target-foot">
                    {#if t.surveyed}<span class="chip ok">Surveyed ✓</span>{:else}<span class="muted">Unsurveyed</span>{/if}
                    <button
                      type="button"
                      class="prep-btn"
                      disabled={busy || !selectedVehicle || !canGo}
                      onclick={() => selectedVehicle && prepareLaunch(selectedVehicle.id, t.ground.id)}
                    >
                      Prepare Launch
                    </button>
                  </div>
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        {#if colonies.length > 0}
          <div class="mc-card" data-testid="colony-digest">
            <div class="sub-label">Active Colonies</div>
            <ul class="targets">
              {#each colonies as col (col.groundId)}
                {@const isHere = hereGround?.id === col.groundId}
                <li class="target">
                  <div class="row-top">
                    <strong>{col.groundName}</strong>
                    <span class="chip ok">{col.colonistCount} colonist{col.colonistCount === 1 ? '' : 's'}</span>
                  </div>
                  <div class="row-sub">
                    <span>+{money(col.dailyIsru)}/day {col.arcane ? 'Aether' : 'ISRU'}</span>
                    <span>
                      Pantry: {col.totalCrops} crop{col.totalCrops === 1 ? '' : 's'} · {col.stockedPatches} patch{col.stockedPatches === 1
                        ? ''
                        : 'es'}
                    </span>
                  </div>
                  {#if col.lastReport}
                    <small class="muted">{col.lastReport.summary}</small>
                  {/if}
                  {#if isHere}
                    <div class="mc-actions">
                      <button
                        type="button"
                        disabled={busy || !canHarvestHere}
                        title={canHarvestHere ? 'Tend dome grow bay' : 'Crops regrowing until tomorrow'}
                        onclick={() => runAction('spacecraft.harvest-hydroponics||')}
                      >
                        {col.arcane ? 'Harvest Ley-Garden' : 'Harvest Hydroponics'}
                      </button>
                      {#if col.totalCrops > 0}
                        <button type="button" disabled={busy} onclick={() => runAction('spacecraft.collect-pantry||')}>Collect Pantry</button>
                      {/if}
                      {#if game && ((game.player.inventory?.['hull-patch'] ?? 0) > 0 || (game.player.inventory?.['crystal-seal'] ?? 0) > 0)}
                        <button type="button" disabled={busy} onclick={() => runAction('spacecraft.stock-pantry-patch||')}>Stock Patch</button>
                      {/if}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        <footer class="mc-foot muted">
          <span>Surveys: {surveys.length}</span>
          <span>Completed flights: {completed.length}</span>
        </footer>
      </section>
    {/if}
  </div>
{/if}

<style>
  .chart {
    display: grid;
    gap: 0.6rem;
    padding: 0.6rem;
  }
  svg {
    width: 100%;
    max-height: min(22rem, 52vh);
    border-radius: var(--r-md);
    background: radial-gradient(circle, #141a33, #070915 75%);
  }
  .orbit {
    fill: none;
    stroke: #46517c;
    stroke-width: 0.5;
  }
  .name {
    fill: #e8ecf7;
    font-size: 5.4px;
    font-weight: 600;
    text-anchor: middle;
  }
  .faint {
    fill: #a9b4d2;
    font-weight: 400;
    font-size: 4.8px;
  }
  .left {
    text-anchor: start;
  }
  .right {
    text-anchor: end;
  }
  .way,
  .flown {
    fill: none;
    stroke: var(--sodium);
    stroke-width: 0.9;
    stroke-dasharray: 2.4 2;
  }
  .flown {
    stroke-dasharray: none;
    stroke-width: 1.3;
  }
  .meet,
  .here {
    fill: none;
    stroke: var(--sodium);
    stroke-width: 0.8;
  }
  .meet {
    stroke-dasharray: 1.6 1.4;
  }
  .ring {
    fill: none;
    stroke-width: 0.8;
  }
  .station {
    fill: #e8ecf7;
  }
  .ship {
    fill: #fff;
    stroke: var(--sodium);
    stroke-width: 0.8;
  }
  .ahead {
    display: grid;
    gap: 0.25rem;
    font-size: var(--t-sm);
  }
  .ahead input {
    width: 100%;
    accent-color: var(--sodium);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  li button {
    width: 100%;
    display: grid;
    gap: 0.1rem;
    text-align: left;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--sunken);
    color: var(--paper);
  }
  li button[aria-pressed='true'] {
    border-color: var(--sodium);
  }
  li span,
  .note {
    margin: 0;
    font-size: var(--t-sm);
  }
  li small,
  .muted {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .mc {
    display: grid;
    gap: 0.5rem;
    border-top: 1px solid var(--line);
    padding-top: 0.55rem;
  }
  .mc-head {
    display: grid;
    gap: 0.35rem;
  }
  .mc-head h3 {
    margin: 0;
    font-size: var(--t-sm);
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem;
  }
  .chip {
    font-size: 0.7rem;
    padding: 0.12rem 0.4rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    white-space: nowrap;
  }
  .chip.ok {
    border-color: #4f9e6f;
    color: #b7ebd0;
  }
  .chip.warn {
    border-color: #b87442;
    color: #ffd7b0;
  }
  .chip.kind {
    text-transform: capitalize;
  }
  .mc-card {
    display: grid;
    gap: 0.45rem;
    padding: 0.55rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: color-mix(in srgb, var(--sunken) 88%, transparent);
  }
  .mc-card.active {
    border-color: var(--sodium);
  }
  .sub-label {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .vehicles {
    display: grid;
    gap: 0.3rem;
  }
  .vehicles button {
    display: grid;
    gap: 0.08rem;
    text-align: left;
    padding: 0.38rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface, var(--sunken));
    color: var(--paper);
    cursor: pointer;
  }
  .vehicles button.selected {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 14%, var(--sunken));
  }
  .v-name {
    font-size: var(--t-sm);
    font-weight: 600;
  }
  .v-desc {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .targets {
    gap: 0.4rem;
  }
  .target {
    display: grid;
    gap: 0.25rem;
    padding: 0.45rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--sunken);
  }
  .row-top,
  .row-sub,
  .target-foot,
  .mc-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .row-sub {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .link-btn {
    width: auto !important;
    padding: 0 !important;
    border: 0 !important;
    background: transparent !important;
    cursor: pointer;
    font-size: var(--t-sm);
  }
  .dv-bar {
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }
  .dv-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.2s ease;
  }
  .dv-fill.go {
    background: #53b57d;
  }
  .dv-fill.short {
    background: #c27848;
  }
  .telemetry {
    margin: 0;
    padding: 0.4rem 0.4rem 0.4rem 1.35rem;
    max-height: 7.5rem;
    overflow: auto;
    border-radius: var(--r-sm);
    background: rgba(0, 0, 0, 0.28);
    font-size: var(--t-xs);
    display: grid;
    gap: 0.2rem;
  }
  .mc-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  button.primary,
  .prep-btn {
    width: auto;
    padding: 0.36rem 0.62rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--sodium);
    background: color-mix(in srgb, var(--sodium) 22%, var(--sunken));
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .mc-actions button:not(.primary) {
    width: auto;
    padding: 0.36rem 0.62rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }
  .err {
    margin: 0;
    font-size: var(--t-xs);
    color: #ffb8a2;
  }
  .pad-status {
    color: #9be0f7;
    font-size: 0.72rem;
  }
  .crew-roster,
  .crew-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
  }
  .crew-roster {
    display: grid;
    gap: 0.28rem;
  }
  .crew-chip {
    font-size: 0.7rem;
    padding: 0.14rem 0.44rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    cursor: pointer;
  }
  .crew-chip.picked {
    border-color: #4f9e6f;
    background: color-mix(in srgb, #4f9e6f 22%, var(--sunken));
    color: #d6f7e5;
  }
</style>
