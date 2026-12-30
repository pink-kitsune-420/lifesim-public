<script lang="ts">
  import { ADULT_AGE, money } from '@lifesim/engine';
  import {
    assignJobRole,
    createCustomJobRole,
    exportJobRolePack,
    jobRolesOf,
    runJobRoleShift,
    unassignJobRole,
    workforceRosterOf,
    worldVerbsFor,
    type JobEmploymentMode,
    type JobRoleDef,
    type WorldVerbPlayMode,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let selectedRoleId = $state('role.quarry-miner');
  let selectedPlayMode = $state<WorldVerbPlayMode>('hands-on');
  let selectedEmpMode = $state<JobEmploymentMode>('shift');
  let selectedNpcId = $state('');
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');
  let exportNotice = $state('');
  let exportTone = $state<'ok' | 'err'>('ok');

  let draftTitle = $state('');
  let draftWage = $state(22);
  let draftEmp = $state<JobEmploymentMode>('shift');
  let selectedVerbIds = $state<string[]>(['interact.workshop', 'interact.vehicle']);
  let exportedJson = $state('');
  let lastRoleForExport = $state<JobRoleDef | null>(null);

  const CURATED_TASKS: readonly { verbId: string; label: string; minutes: number; skillId?: string }[] = [
    { verbId: 'interact.workshop', label: 'Craft', minutes: 40, skillId: 'skill.making' },
    { verbId: 'interact.land', label: 'Excavate', minutes: 45, skillId: 'skill.fitness' },
    { verbId: 'interact.house', label: 'Build', minutes: 50, skillId: 'skill.making' },
    { verbId: 'interact.vehicle', label: 'Haul', minutes: 35, skillId: 'skill.fitness' },
    { verbId: 'interact.business', label: 'Serve', minutes: 40, skillId: 'skill.charisma' },
    { verbId: 'atlas.travel-region', label: 'Run route', minutes: 55 },
  ];

  const view = $derived.by(() => {
    session.version;
    const g = session.game!;
    const roles = jobRolesOf(g);
    const activeRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;
    const npcs = Object.values(g.world.characters)
      .filter((c) => !c.isPlayer && c.id !== g.player.id && (c.age ?? ADULT_AGE) >= ADULT_AGE)
      .sort((a, b) => a.name.localeCompare(b.name));
    const roster = workforceRosterOf(g.world).map((a) => ({
      ...a,
      name: g.world.characters[a.actorId]?.name ?? a.actorId,
      roleTitle: roles.find((r) => r.id === a.roleId)?.title ?? a.roleId,
    }));
    const managedVerbs = worldVerbsFor(g, null, { mode: 'managed' }).slice(0, 6);
    const verbChoices: { verbId: string; label: string; minutes: number; skillId?: string }[] = [
      ...CURATED_TASKS,
      ...managedVerbs
        .filter((v) => !CURATED_TASKS.some((c) => c.verbId === v.id))
        .slice(0, 4)
        .map((v) => ({ verbId: v.id, label: v.label, minutes: v.minutes ?? 30 })),
    ];
    return { roles, activeRole, npcs, roster, verbChoices };
  });

  function say(msg: string, tone: 'ok' | 'err' = 'ok') {
    notice = msg;
    noticeTone = tone;
  }

  function runShift() {
    const role = view.activeRole;
    if (!role) return;
    session.mutate((g) => {
      const res = runJobRoleShift(g, {
        actorId: g.player.id,
        roleId: role.id,
        employmentMode: role.employmentModes.includes(selectedEmpMode) ? selectedEmpMode : role.employmentModes[0],
        playMode: selectedPlayMode,
        advanceTime: false,
      });
      say(res.notice, res.ok ? 'ok' : 'err');
    });
  }

  function hireNpc() {
    const role = view.activeRole;
    const npcId = selectedNpcId || view.npcs[0]?.id;
    if (!role || !npcId) {
      say('No eligible adult resident available to hire.', 'err');
      return;
    }
    session.mutate((g) => {
      try {
        assignJobRole(g, npcId, role.id, {
          employmentMode: 'shift',
          playMode: 'managed',
          employerId: g.player.id,
          wagePerHour: role.wagePerHour,
        });
        const nm = g.world.characters[npcId]?.name ?? npcId;
        say(`Assigned ${nm} to ${role.title} (${money(role.wagePerHour)}/h).`);
      } catch (err) {
        say(err instanceof Error ? err.message : String(err), 'err');
      }
    });
  }

  function removeNpc(actorId: string) {
    session.mutate((g) => {
      unassignJobRole(g, actorId);
      say(`Removed ${g.world.characters[actorId]?.name ?? actorId} from roster.`);
    });
  }

  function toggleVerb(verbId: string) {
    if (selectedVerbIds.includes(verbId)) {
      if (selectedVerbIds.length > 1) selectedVerbIds = selectedVerbIds.filter((id) => id !== verbId);
    } else {
      selectedVerbIds = [...selectedVerbIds, verbId];
    }
  }

  function createRole(e: SubmitEvent) {
    e.preventDefault();
    const title = draftTitle.trim();
    if (!title) {
      say('Enter a title for the custom role.', 'err');
      return;
    }
    const tasks = selectedVerbIds.map((vid, idx) => {
      const meta = view.verbChoices.find((v) => v.verbId === vid);
      return {
        id: `t-${idx + 1}`,
        label: meta?.label ?? vid,
        verbId: vid,
        minutes: meta?.minutes ?? 35,
        ...(meta && 'skillId' in meta && meta.skillId ? { skillId: meta.skillId } : {}),
        weight: 1,
      };
    });
    session.mutate((g) => {
      try {
        const created = createCustomJobRole(g, {
          title,
          employmentModes: draftEmp === 'owner' ? ['owner', 'shift'] : draftEmp === 'freelance' ? ['freelance', 'shift'] : ['shift', 'freelance'],
          playModes: ['hands-on', 'queued', 'managed'],
          tasks,
          wagePerHour: Number(draftWage) || 18,
          ownerMarginPct: 0.25,
          freelancePay: Math.round((Number(draftWage) || 18) * 2.2),
        });
        selectedRoleId = created.id;
        lastRoleForExport = created;
        draftTitle = '';
        say(`Created custom role “${created.title}” (${created.tasks.length} task block(s)).`);
      } catch (err) {
        say(err instanceof Error ? err.message : String(err), 'err');
      }
    });
  }

  function exportPack() {
    const role = lastRoleForExport ?? view.activeRole;
    if (!role) return;
    const pack = exportJobRolePack(role);
    exportedJson = JSON.stringify(pack, null, 2);
    exportNotice = `Exported “${role.title}” as lifesim-pack JSON.`;
    exportTone = 'ok';
  }

  async function copyExportJson() {
    if (!exportedJson) return;
    try {
      await navigator.clipboard?.writeText(exportedJson);
      exportNotice = 'Copied lifesim-pack JSON to clipboard.';
      exportTone = 'ok';
    } catch {
      exportNotice = 'Select the JSON preview below to copy manually.';
      exportTone = 'err';
    }
  }
</script>

<div class="rc-card" data-testid="role-composer-panel">
  <div class="rc-head">
    <div>
      <strong>Modular Jobs &amp; Living Workforce</strong>
      <small>Shared WorldVerb task blocks for shift work, freelancing, owners, and hired NPCs</small>
    </div>
    <span class="rc-pill">{view.roles.length} roles</span>
  </div>

  <div class="rc-row">
    <select class="rc-role-full" bind:value={selectedRoleId} aria-label="Select modular role" data-testid="role-select">
      {#each view.roles as r (r.id)}
        <option value={r.id}>{r.title} · {money(r.wagePerHour)}/h ({r.source ?? 'registry'})</option>
      {/each}
    </select>
  </div>
  <div class="rc-row">
    <select bind:value={selectedEmpMode} aria-label="Employment mode">
      <option value="shift">Shift</option>
      <option value="freelance">Freelance</option>
      <option value="owner">Owner</option>
    </select>
    <select bind:value={selectedPlayMode} aria-label="Play mode">
      <option value="hands-on">Hands-On</option>
      <option value="queued">Queued</option>
      <option value="managed">Managed</option>
    </select>
    <button type="button" data-testid="role-run-btn" onclick={runShift}>Run Shift / Task</button>
  </div>

  {#if view.activeRole}
    <div class="rc-pills">
      {#each view.activeRole.tasks as t (t.id)}
        <span class="rc-pill">{t.label} · {t.minutes}m</span>
      {/each}
    </div>
  {/if}

  <div class="rc-divider"></div>

  <div class="rc-subhead">
    <strong>Living NPC Workforce ({view.roster.length})</strong>
  </div>
  <div class="rc-row">
    <select
      value={selectedNpcId || view.npcs[0]?.id || ''}
      onchange={(e) => (selectedNpcId = (e.currentTarget as HTMLSelectElement).value)}
      aria-label="Choose resident to assign"
      data-testid="role-npc-select"
    >
      {#each view.npcs as npc (npc.id)}
        <option value={npc.id}>{npc.name}</option>
      {/each}
    </select>
    <button type="button" data-testid="role-hire-btn" onclick={hireNpc}>Hire to Role</button>
  </div>

  {#if view.roster.length > 0}
    <div class="rc-roster">
      {#each view.roster as a (a.actorId)}
        <div class="rc-roster-row">
          <div>
            <strong>{a.name}</strong>
            <small>{a.roleTitle} · {a.shiftsCompleted} shift(s) · {money(a.totalEarned)} earned</small>
          </div>
          <button type="button" onclick={() => removeNpc(a.actorId)}>Unassign</button>
        </div>
      {/each}
    </div>
  {/if}

  <div class="rc-divider"></div>

  <form class="rc-form" data-testid="role-composer-form" onsubmit={createRole}>
    <div class="rc-subhead">
      <strong>Role &amp; Business Composer</strong>
    </div>
    <div class="rc-row">
      <input
        type="text"
        bind:value={draftTitle}
        maxlength="40"
        placeholder="New role title (e.g. Salvage Foreman)"
        aria-label="Custom role title"
        data-testid="role-title-input"
      />
      <input type="number" min="0" max="500" step="1" bind:value={draftWage} aria-label="Hourly wage" data-testid="role-wage-input" />
      <select bind:value={draftEmp} aria-label="Default employment mode">
        <option value="shift">Shift</option>
        <option value="freelance">Freelance</option>
        <option value="owner">Owner</option>
      </select>
    </div>
    <div class="rc-pills">
      {#each view.verbChoices as v (v.verbId)}
        <button
          type="button"
          class="rc-chip"
          class:active={selectedVerbIds.includes(v.verbId)}
          aria-pressed={selectedVerbIds.includes(v.verbId)}
          onclick={() => toggleVerb(v.verbId)}
        >
          {v.label} ({v.minutes}m)
        </button>
      {/each}
    </div>
    <div class="rc-row">
      <button type="submit" data-testid="role-create-btn">Create Role</button>
      <button type="button" data-testid="role-export-btn" onclick={exportPack}>Export Pack JSON</button>
      {#if exportedJson}
        <button type="button" data-testid="role-copy-json-btn" onclick={copyExportJson}>Copy JSON</button>
      {/if}
    </div>
  </form>

  {#if notice}<p class="rc-note {noticeTone}" role="status" data-testid="role-status-note">{notice}</p>{/if}
  {#if exportNotice}<p class="rc-note {exportTone}" role="status" data-testid="role-export-note">{exportNotice}</p>{/if}

  {#if exportedJson}
    <pre class="rc-json" data-testid="role-export-json">{exportedJson}</pre>
  {/if}
</div>

<style>
  .rc-card {
    display: grid;
    gap: 0.6rem;
    padding: 0.85rem;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.14));
    border-radius: 10px;
    background: var(--card, rgba(255, 255, 255, 0.04));
    min-width: 0;
  }
  .rc-head,
  .rc-subhead,
  .rc-roster-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
  }
  .rc-head small,
  .rc-roster-row small {
    display: block;
    color: var(--muted, #9aa4b2);
  }
  .rc-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .rc-row select,
  .rc-row input[type='text'] {
    flex: 1 1 140px;
    min-width: 0;
  }
  .rc-row input[type='number'] {
    width: 78px;
  }
  .rc-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .rc-pill,
  .rc-chip {
    font-size: 0.74rem;
    padding: 0.18rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.18));
    background: rgba(255, 255, 255, 0.06);
  }
  .rc-chip {
    cursor: pointer;
  }
  .rc-chip.active {
    color: #fbbf24;
    border-color: rgba(251, 191, 36, 0.55);
    background: rgba(251, 191, 36, 0.12);
  }
  .rc-divider {
    height: 1px;
    background: var(--border, rgba(255, 255, 255, 0.1));
  }
  .rc-roster,
  .rc-form {
    display: grid;
    gap: 0.45rem;
  }
  .rc-roster-row {
    padding: 0.45rem 0.55rem;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.18);
  }
  .rc-note {
    margin: 0;
    font-size: 0.84rem;
  }
  .rc-note.ok {
    color: #86efac;
  }
  .rc-note.err {
    color: #fca5a5;
  }
  .rc-row select.rc-role-full {
    flex: 1 1 100%;
    width: 100%;
  }
  .rc-json {
    margin: 0;
    max-height: 220px;
    overflow: auto;
    padding: 0.55rem;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid var(--border, rgba(255, 255, 255, 0.14));
    font-size: 0.72rem;
    line-height: 1.35;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
