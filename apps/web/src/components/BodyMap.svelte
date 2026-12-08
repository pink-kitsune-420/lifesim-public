<script lang="ts">
  import {
    activeBodySchemaOf,
    bodyConditioningReport,
    bodySchemasRegistry,
    physiqueDescriptorsOf,
    resolveBodyAsset,
    setBodySchema,
    zoneTierOf,
    type BodyZoneId,
    type BodyZoneReport,
    type HotspotShape,
    type ZoneRecoveryState,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let {
    selectedZone = null,
    onSelectZone,
    compact = false,
    collapsible = false,
    defaultOpen = true,
    bodyArtUrl = null,
    allowSchemaSwitch = false,
  }: {
    selectedZone?: BodyZoneId | null;
    onSelectZone?: (zone: BodyZoneId | null) => void;
    compact?: boolean;
    collapsible?: boolean;
    defaultOpen?: boolean;
    bodyArtUrl?: string | null;
    allowSchemaSwitch?: boolean;
  } = $props();

  let open = $state(true);
  let side = $state<'front' | 'back'>('front');
  let activeRegion = $state<string | null>(null);
  let initializedOpen = false;

  $effect(() => {
    if (!initializedOpen) {
      initializedOpen = true;
      open = collapsible ? defaultOpen : true;
    }
  });

  const report = $derived.by(() => {
    session.version;
    const g = session.game!;
    const schema = activeBodySchemaOf(g, g.player.id);
    const schemas = bodySchemasRegistry(g);
    const zones = bodyConditioningReport(g, g.player.id);
    const byId = Object.fromEntries(zones.map((z) => [z.meta.id, z])) as Record<string, BodyZoneReport>;
    const descriptors = physiqueDescriptorsOf(g, g.player.id, 3);
    const focused = selectedZone ? (byId[selectedZone] ?? null) : null;
    const weeklyTotalSets = Math.round(zones.reduce((s, z) => s + z.weeklySets, 0));
    const soreCount = zones.filter((z) => z.recovery === 'sore').length;
    const workedCount = zones.filter((z) => z.recovery === 'worked').length;

    const regions = [...schema.regions]
      .sort((a, b) => a.order - b.order)
      .map((reg) => {
        const list = zones.filter((z) => z.meta.region === reg.id);
        const avgLevel = list.length ? Math.round(list.reduce((s, z) => s + z.level, 0) / list.length) : 10;
        const sore = list.filter((z) => z.recovery === 'sore').length;
        const worked = list.filter((z) => z.recovery === 'worked').length;
        const sets = Math.round(list.reduce((s, z) => s + z.weeklySets, 0));
        const status: ZoneRecoveryState = sore > 0 ? 'sore' : worked > 0 ? 'worked' : 'fresh';
        const statusText =
          sore > 0
            ? `${sore} ${schema.recoveryLabels.sore.toLowerCase()}`
            : worked > 0
              ? `${worked} ${schema.recoveryLabels.worked.toLowerCase()}`
              : `All ${schema.recoveryLabels.fresh.toLowerCase()}`;
        return {
          id: reg.id,
          label: reg.label,
          zones: list,
          avgLevel,
          tier: zoneTierOf(avgLevel),
          sets,
          status,
          statusText,
        };
      });

    const regionLabelById = Object.fromEntries(schema.regions.map((r) => [r.id, r.label])) as Record<string, string>;
    const drillZones = activeRegion ? zones.filter((z) => z.meta.region === activeRegion) : [];

    // Collect drawable SVG hotspots for the active side purely from the schema definition
    const drawableZones = schema.zones
      .map((sz) => ({
        sz,
        rep: byId[sz.id],
        shapes: (side === 'front' ? sz.frontShapes : sz.backShapes) ?? [],
      }))
      .filter((x) => x.shapes.length > 0 && !!x.rep);

    const baseShapes: readonly HotspotShape[] = side === 'front' ? schema.silhouetteBase.front : schema.silhouetteBase.back;
    const resolvedBodyArt =
      bodyArtUrl ??
      (() => {
        const a = resolveBodyAsset(schema.id, side);
        return a.generated ? a.url : null;
      })();

    return {
      schema,
      schemas,
      zones,
      byId,
      regions,
      regionLabelById,
      drillZones,
      drawableZones,
      baseShapes,
      resolvedBodyArt,
      descriptors,
      focused,
      weeklyTotalSets,
      soreCount,
      workedCount,
    };
  });

  function fillFor(rec: ZoneRecoveryState, active: boolean, injured = false): string {
    if (injured) return '#e11d48';
    if (active) return '#f5b942';
    if (rec === 'sore') return '#f87171';
    if (rec === 'worked') return '#fbbf24';
    return '#4ade80';
  }

  function opacityFor(level: number, active: boolean): number {
    if (active) return 0.92;
    return Math.min(0.84, 0.28 + (level / 100) * 0.54);
  }

  function strokeFor(id: string): string {
    return selectedZone === id ? '#ffffff' : '#94a3b8';
  }

  function strokeW(id: string): number {
    return selectedZone === id ? 2.2 : 1.15;
  }

  function toggle(id: BodyZoneId) {
    const next = selectedZone === id ? null : id;
    if (next) {
      const target = report.byId[next];
      if (target) {
        activeRegion = target.meta.region;
        if (target.meta.side === 'back') side = 'back';
        else if (target.meta.side === 'front') side = 'front';
      }
    }
    onSelectZone?.(next);
  }

  function switchSchema(schemaId: string) {
    activeRegion = null;
    onSelectZone?.(null);
    session.mutate((g) => {
      setBodySchema(g, g.player.id, schemaId);
    });
  }

  function onSvgClick(e: PointerEvent) {
    const el = (e.target as Element | null)?.closest('[data-zone]');
    const zid = el?.getAttribute('data-zone');
    if (zid) toggle(zid as BodyZoneId);
  }
</script>

<section class="body-map" class:compact class:collapsed={collapsible && !open} aria-label="Body conditioning overview">
  {#if collapsible}
    <div class="bm-drawer-bar">
      <div class="bm-summary-txt">
        <strong>Body Conditioning{report.schema.id !== 'human' ? ` · ${report.schema.shortLabel}` : ''}</strong>
        <small>
          {#if report.focused}
            Filtering: <strong>{report.focused.meta.label}</strong> ({report.focused.tier})
          {:else if report.soreCount > 0}
            {report.soreCount}
            {report.schema.recoveryLabels.sore.toLowerCase()} · {report.zones.length - report.soreCount}
            {report.schema.recoveryLabels.fresh.toLowerCase()}
          {:else if report.workedCount > 0}
            {report.workedCount} {report.schema.recoveryLabels.worked.toLowerCase()} · {report.weeklyTotalSets} sets this week
          {:else}
            All {report.zones.length} zones {report.schema.recoveryLabels.fresh.toLowerCase()}{report.descriptors.length
              ? ` · ${report.descriptors[0]}`
              : ''}
          {/if}
        </small>
      </div>
      <div class="bm-drawer-btns">
        {#if report.focused && onSelectZone}
          <button type="button" class="clear-btn" onclick={() => onSelectZone(null)}>Clear filter</button>
        {/if}
        <button type="button" class="toggle-btn" aria-expanded={open} onclick={() => (open = !open)}>
          {open ? 'Hide Body Map ▴' : 'Body Map & Stats ▾'}
        </button>
      </div>
    </div>
  {:else}
    <div class="bm-head">
      <div>
        <strong>Body Conditioning{report.schema.id !== 'human' ? ` · ${report.schema.label}` : ''}</strong>
        {#if report.descriptors.length > 0}
          <small class="bm-desc">{report.descriptors.join(' · ')}</small>
        {:else}
          <small class="bm-desc">Tap a region to inspect all {report.zones.length} zones, weekly sets &amp; perks</small>
        {/if}
      </div>
      <div class="bm-legend" aria-hidden="true">
        <span class="leg"><i class="dot fresh"></i>{report.schema.recoveryLabels.fresh}</span>
        <span class="leg"><i class="dot worked"></i>{report.schema.recoveryLabels.worked}</span>
        <span class="leg"><i class="dot sore"></i>{report.schema.recoveryLabels.sore}</span>
      </div>
    </div>
  {/if}

  {#if open}
    {#if allowSchemaSwitch && report.schemas.length > 1}
      <div class="schema-row">
        <label class="schema-lbl" for="bm-schema-sel">Physiology:</label>
        <select
          id="bm-schema-sel"
          class="schema-sel"
          value={report.schema.id}
          onchange={(e) => switchSchema((e.currentTarget as HTMLSelectElement).value)}
        >
          {#each report.schemas as sc (sc.id)}
            <option value={sc.id}>{sc.label} ({sc.zones.length} zones)</option>
          {/each}
        </select>
        <small class="schema-note">{report.schema.summary}</small>
      </div>
    {/if}

    <div class="bm-grid">
      <!-- Pure Data-Driven Front / Back Silhouette (optional AI anatomy backdrop + schema SVG hotspots) -->
      <div class="bm-svg-col">
        <div class="side-toggle" role="group" aria-label="Body silhouette view">
          <button type="button" class:active={side === 'front'} onclick={() => (side = 'front')}>Front</button>
          <button type="button" class:active={side === 'back'} onclick={() => (side = 'back')}>Back</button>
        </div>
        <div class="bm-svg-wrap" aria-hidden="true">
          <svg viewBox="0 0 140 220" class="bm-svg" role="presentation" onpointerup={onSvgClick}>
            {#if report.resolvedBodyArt}
              <image href={report.resolvedBodyArt} x="0" y="0" width="140" height="220" preserveAspectRatio="xMidYMid slice" opacity="0.52" />
            {/if}

            <!-- Schema decorative base silhouette -->
            {#each report.baseShapes as sh, bIdx (`base-${bIdx}`)}
              {#if sh.kind === 'rect'}
                <rect x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={sh.rx ?? 3} fill="#334155" stroke="#64748b" stroke-width="1.3" />
              {:else if sh.kind === 'ellipse'}
                <ellipse cx={sh.cx} cy={sh.cy} rx={sh.rx} ry={sh.ry} fill="#334155" stroke="#64748b" stroke-width="1.3" />
              {:else}
                <path d={sh.d} fill="#334155" stroke="#64748b" stroke-width="1.3" />
              {/if}
            {/each}

            <!-- Schema interactive anatomical hotspots -->
            {#each report.drawableZones as { sz, rep, shapes } (sz.id)}
              <g class="zone-part" data-zone={sz.id}>
                {#each shapes as sh, sIdx (`${sz.id}-${sIdx}`)}
                  {#if sh.kind === 'rect'}
                    <rect
                      x={sh.x}
                      y={sh.y}
                      width={sh.w}
                      height={sh.h}
                      rx={sh.rx ?? 6}
                      fill={fillFor(rep!.recovery, selectedZone === sz.id, !!rep!.injury)}
                      fill-opacity={opacityFor(rep!.level, selectedZone === sz.id)}
                      stroke={strokeFor(sz.id)}
                      stroke-width={strokeW(sz.id)}
                    />
                  {:else if sh.kind === 'ellipse'}
                    <ellipse
                      cx={sh.cx}
                      cy={sh.cy}
                      rx={sh.rx}
                      ry={sh.ry}
                      fill={fillFor(rep!.recovery, selectedZone === sz.id, !!rep!.injury)}
                      fill-opacity={opacityFor(rep!.level, selectedZone === sz.id)}
                      stroke={strokeFor(sz.id)}
                      stroke-width={strokeW(sz.id)}
                    />
                  {:else}
                    <path
                      d={sh.d}
                      fill={fillFor(rep!.recovery, selectedZone === sz.id, !!rep!.injury)}
                      fill-opacity={opacityFor(rep!.level, selectedZone === sz.id)}
                      stroke={strokeFor(sz.id)}
                      stroke-width={strokeW(sz.id)}
                    />
                  {/if}
                {/each}
              </g>
            {/each}
          </svg>
        </div>
      </div>

      <!-- Progressive Drill-Down: Schema Regions -> Tap any Region to inspect individual zones -->
      <div class="bm-panel">
        {#if !activeRegion}
          <div class="region-grid" role="group" aria-label="Body regions">
            {#each report.regions as reg (reg.id)}
              <button type="button" class="reg-card {reg.status}" onclick={() => (activeRegion = reg.id)}>
                <div class="zt-top">
                  <span class="zt-name">{reg.label}</span>
                  <span class="zt-lvl">{reg.tier}</span>
                </div>
                <div class="zt-bar" aria-hidden="true">
                  <span style:width={`${Math.max(8, reg.avgLevel)}%`}></span>
                </div>
                <div class="zt-sub">
                  <span>{reg.zones.length} zones{reg.sets > 0 ? ` · ${reg.sets}s wk` : ''}</span>
                  <span class="zt-rec {reg.status}">{reg.statusText} ›</span>
                </div>
              </button>
            {/each}
          </div>
          <small class="drill-hint">Tap any region (or part on the diagram) to inspect individual zones &amp; filter workouts.</small>
        {:else}
          <div class="drill-head">
            <button type="button" class="back-btn" onclick={() => (activeRegion = null)}>← All regions</button>
            <strong>{report.regionLabelById[activeRegion] ?? activeRegion}</strong>
          </div>
          <div class="bm-zones">
            {#each report.drillZones as z (z.meta.id)}
              {@const active = selectedZone === z.meta.id}
              <button type="button" class="z-tile {z.recovery}" class:active onclick={() => toggle(z.meta.id)}>
                <div class="zt-top">
                  <span class="zt-name">{z.meta.shortLabel}</span>
                  <span class="zt-lvl">Lv.{z.level}</span>
                </div>
                <div class="zt-bar" aria-hidden="true">
                  <span style:width={`${Math.max(8, z.level)}%`}></span>
                </div>
                <div class="zt-sub">
                  <span class="zt-vol {z.volumeStatus}">{z.weeklySets} sets/wk</span>
                  <span class="zt-rec {z.recovery}">{report.schema.recoveryLabels[z.recovery]}</span>
                </div>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>

    {#if report.focused && !compact}
      <div class="bm-detail" role="status">
        <div>
          <strong>{report.focused.meta.label} · {report.focused.tier} (Lv.{report.focused.level})</strong>
          <small>
            This week: <strong>{report.focused.weeklySets} sets</strong> (optimal {report.focused.meta.optimalWeeklySets[0]}–{report.focused.meta
              .optimalWeeklySets[1]} · {report.focused.volumeStatus}) · {report.focused.meta.perkTitle}: {report.focused.activePerkText}
          </small>
          {#if report.focused.recovery === 'sore'}
            <small class="sore-tip">
              {report.schema.recoveryLabels.sore} (-25% XP if pushed again) — {report.schema.recoveryMethodHint}
            </small>
          {/if}
        </div>
        {#if onSelectZone}
          <button type="button" class="clear-btn" onclick={() => onSelectZone(null)}>Show all zones</button>
        {/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  .body-map {
    display: grid;
    gap: 0.55rem;
    padding: 0.62rem 0.75rem;
    border-radius: 11px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .body-map.collapsed {
    padding: 0.48rem 0.7rem;
  }
  .body-map.compact {
    padding: 0.52rem 0.64rem;
  }
  .bm-drawer-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .bm-summary-txt {
    display: grid;
    gap: 0.1rem;
  }
  .bm-summary-txt strong {
    font-size: 0.84rem;
  }
  .bm-summary-txt small {
    font-size: 0.73rem;
    color: var(--muted);
  }
  .bm-drawer-btns {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .toggle-btn {
    min-height: 30px;
    padding: 0.25rem 0.62rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 0.73rem;
    font-weight: 700;
    cursor: pointer;
  }
  .toggle-btn:hover {
    border-color: var(--sodium);
  }
  .bm-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .bm-head strong {
    display: block;
    font-size: 0.85rem;
  }
  .bm-desc {
    display: block;
    font-size: 0.73rem;
    color: var(--muted);
  }
  .bm-legend {
    display: flex;
    gap: 0.5rem;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .leg {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    display: inline-block;
  }
  .dot.fresh {
    background: #4ade80;
  }
  .dot.worked {
    background: #fbbf24;
  }
  .dot.sore {
    background: #f87171;
  }
  .schema-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    padding: 0.34rem 0.5rem;
    border-radius: 8px;
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .schema-lbl {
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--muted);
  }
  .schema-sel {
    min-height: 28px;
    padding: 0.16rem 0.45rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.74rem;
    font-weight: 600;
  }
  .schema-note {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .bm-grid {
    display: grid;
    grid-template-columns: 90px minmax(0, 1fr);
    gap: 0.65rem;
    align-items: start;
  }
  .bm-svg-col {
    display: grid;
    gap: 0.28rem;
    justify-items: center;
  }
  .side-toggle {
    display: inline-flex;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    overflow: hidden;
  }
  .side-toggle button {
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 0.68rem;
    font-weight: 700;
    min-height: 26px;
    min-width: 38px;
    padding: 0.2rem 0.45rem;
    cursor: pointer;
  }
  .side-toggle button.active {
    background: var(--sodium);
    color: #171b24;
  }
  .bm-svg-wrap {
    display: flex;
    justify-content: center;
  }
  .bm-svg {
    width: 82px;
    height: auto;
    display: block;
    border-radius: 8px;
  }
  .zone-part {
    cursor: pointer;
    transition: opacity 0.15s ease;
  }
  .zone-part:hover {
    filter: brightness(1.14);
  }
  .bm-panel {
    display: grid;
    gap: 0.4rem;
  }
  .region-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.38rem;
  }
  .reg-card,
  .z-tile {
    display: grid;
    gap: 0.2rem;
    min-height: 44px;
    padding: 0.42rem 0.52rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
    font-size: 0.74rem;
  }
  .reg-card:hover,
  .z-tile:hover {
    border-color: color-mix(in srgb, var(--sodium) 55%, var(--line));
  }
  .z-tile.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 14%, var(--raised));
  }
  .drill-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .drill-head strong {
    font-size: 0.8rem;
  }
  .back-btn {
    min-height: 28px;
    padding: 0.18rem 0.52rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--sodium);
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
  .drill-hint {
    font-size: 0.71rem;
    color: var(--muted);
  }
  .bm-zones {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.34rem;
  }
  .zt-top,
  .zt-sub {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.2rem;
  }
  .zt-name {
    font-weight: 700;
    font-size: 0.74rem;
  }
  .zt-lvl {
    font-size: 0.69rem;
    color: var(--muted);
  }
  .zt-bar {
    height: 4px;
    border-radius: 999px;
    background: var(--sunken);
    overflow: hidden;
  }
  .zt-bar span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--sodium);
  }
  .zt-sub {
    font-size: 0.67rem;
    color: var(--muted);
  }
  .zt-vol.optimal {
    color: var(--good, #86efac);
  }
  .zt-vol.high {
    color: #fbbf24;
  }
  .zt-rec.fresh {
    color: var(--good, #86efac);
  }
  .zt-rec.worked {
    color: #fbbf24;
  }
  .zt-rec.sore {
    color: #fca5a5;
    font-weight: 700;
  }
  .bm-detail {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.48rem 0.6rem;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--sodium) 40%, var(--line));
    background: var(--raised);
  }
  .bm-detail div {
    display: grid;
    gap: 0.14rem;
  }
  .bm-detail strong {
    font-size: 0.8rem;
  }
  .bm-detail small {
    font-size: 0.73rem;
    color: var(--muted);
  }
  .bm-detail .sore-tip {
    color: #fca5a5;
  }
  .clear-btn {
    min-height: 28px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: 7px;
    padding: 0.22rem 0.55rem;
    font-size: 0.72rem;
    cursor: pointer;
  }
  @media (max-width: 520px) {
    .bm-grid {
      grid-template-columns: 74px minmax(0, 1fr);
      gap: 0.45rem;
    }
    .bm-svg {
      width: 68px;
    }
    .bm-zones {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
