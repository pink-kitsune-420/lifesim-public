<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { fmtClock, money, SLOTS, WEEKDAYS, weekdayOf } from '@lifesim/engine';
  import {
    DEVICE_CAPABILITY_LABELS,
    inviteContactByPhone,
    phoneOf,
    phoneStatus,
    placeQuickCall,
    playerDiaryNotesOf,
    playerVoiceProfileOf,
    pocketDeviceReport,
    sendInteractiveText,
    snapDevicePhoto,
    type DeviceCapability,
    weatherOver,
  } from '@lifesim/bundled';
  import { pauseNotes } from '../lib/pause';
  import { session } from '../lib/session.svelte';
  import { hubForSection, ui } from '../lib/ui.svelte';
  import BrowserHub from './BrowserHub.svelte';
  import SlotPanel from './SlotPanel.svelte';

  let modal: HTMLDialogElement;
  let heading = $state<HTMLElement | null>(null);
  let selectedContact = $state<string>('');
  let draftMsg = $state('');
  let actionNote = $state('');
  let callsOpen = $state(false);

  interface AppTile {
    id: string;
    label: string;
    icon: string;
    cap?: DeviceCapability;
    badge?: string | number;
    slot?: string;
    summary?: string;
  }

  const APP_ICONS: Record<string, string> = {
    messages: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    calls:
      'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
    feed: 'M4 6h16M4 12h10M4 18h14',
    web: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20',
    camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    custom: 'M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6z',
  };

  function quickTextsForVoice(styleId: string): string[] {
    if (styleId === 'witty') {
      return ['Surviving chaos over here — how’s your day?', 'Coffee / distraction emergency?', 'Checking if you’re still alive & free later!'];
    }
    if (styleId === 'shy') {
      return ['Hey… hope your day’s going okay.', 'No rush at all, free to hang out sometime?', 'Just wanted to say hi!'];
    }
    if (styleId === 'outgoing') {
      return ['Hey! What are you up to right now?!', 'Let’s meet up soon — where you at?', 'Hope today’s treating you great!'];
    }
    if (styleId === 'direct') {
      return ["How's your day going?", 'Want to meet up for a bit?', 'Free to talk or grab food today?'];
    }
    if (styleId === 'thoughtful') {
      return [
        'Been thinking about earlier — how is your day going?',
        'Feel like taking a quiet break together soon?',
        'Just checking in — hope your week feels steady.',
      ];
    }
    return ["Hey! How's your day going?", 'Free to hang out soon?', 'Just checking in — hope all is well!'];
  }

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const device = pocketDeviceReport(g, me.id);
    const active = device.activeDevice;
    const frame = active?.frame ?? 'smartphone';
    const shortLabel = active?.shortLabel ?? g.look().look.title ?? 'Device';
    const deviceLabel = active?.label ?? shortLabel;
    const phoneState = phoneOf(g);
    const status = g.content.isLoaded('phone') ? phoneStatus(g, me.id) : { battery: 100, bars: 4, why: null };
    const place = g.place(me.location);
    const weather = weatherOver(g.world) as { id: string; label: string } | undefined;

    // Contacts you have a number for or an existing message thread with
    const contactMap = new Map<string, { id: string; name: string; here: boolean; msgCount: number }>();
    for (const [id, rel] of Object.entries(g.world.relations[me.id] ?? {})) {
      const c = g.world.characters[id];
      if (!c || c.isPlayer) continue;
      if (rel.flags.hasNumber || phoneState.threads[id]) {
        contactMap.set(id, {
          id,
          name: c.name,
          here: c.location === me.location,
          msgCount: phoneState.threads[id]?.msgs.length ?? 0,
        });
      }
    }
    for (const [id, th] of Object.entries(phoneState.threads)) {
      if (!contactMap.has(id)) {
        const c = g.world.characters[id];
        contactMap.set(id, { id, name: c?.name ?? th.name, here: c?.location === me.location, msgCount: th.msgs.length });
      }
    }
    const contacts = [...contactMap.values()].sort((a, b) => b.msgCount - a.msgCount || a.name.localeCompare(b.name));
    const notes = pauseNotes(g).filter((n) => n.opens !== 'goals');
    const phonePanels = g.panels(SLOTS.phone, { viewer: me.id });

    const activeThreads = contacts.reduce((s, c) => s + (c.msgCount > 0 ? 1 : 0), 0);
    const diaryCount = playerDiaryNotesOf(g).length;
    const food = Math.round(g.stat(me.id, 'need.food'));
    const energy = Math.round(g.stat(me.id, 'need.energy'));
    const urgentHint =
      food < 35 ? `Hungry (${food}%) — grab food or cook` : energy < 35 ? `Low energy (${energy}%) — rest soon` : (notes[0]?.title ?? '');

    const voiceStyle = playerVoiceProfileOf(g, me.id).styleId;
    const quickTexts = quickTextsForVoice(voiceStyle);

    const apps: AppTile[] = [
      {
        id: 'messages',
        label: frame === 'ledger' ? 'Letters' : 'Messages',
        icon: 'messages',
        cap: 'messages',
        badge: contacts.reduce((s, c) => s + (c.msgCount > 0 ? 1 : 0), 0) || undefined,
      },
      { id: 'calls', label: 'Calls', icon: 'calls', cap: 'messages', badge: vBadgeCalls(phoneState.calls.length) },
      { id: 'feed', label: frame === 'grimoire' ? 'Chronicle' : 'Social Feed', icon: 'feed', cap: 'messages' },
      { id: 'camera', label: 'Camera', icon: 'camera', cap: 'camera' },
      { id: 'web', label: frame === 'grimoire' ? 'Lore Net' : 'Browser', icon: 'web', cap: 'web' },
      ...(active?.customApps ?? []).map((ca) => ({
        id: `custom:${ca.id}`,
        label: ca.label,
        icon: ca.icon ?? 'custom',
        slot: ca.slot,
        summary: ca.summary,
      })),
    ];

    return {
      clockShort: fmtClock(g.world.time),
      day: WEEKDAYS[weekdayOf(g.world.time)],
      money: money(g.stat(me.id, 'money')),
      device,
      active,
      frame,
      shortLabel,
      deviceLabel,
      phoneState,
      contacts,
      notes,
      phonePanels,
      apps,
      placeName: place.name,
      weather: weather?.label ?? '',
      canTextOrCall: device.hasCapability('messages'),
      canSnapPhoto: device.hasCapability('camera'),
      activeThreads,
      diaryCount,
      urgentHint,
      quickTexts,
      status,
      unreachable: frame === 'smartphone' ? status.why : null,
      slot: (s: string) => g.panels(s, { viewer: me.id }),
    };
  });

  const vBadgeCalls = (count: number) => (count > 0 ? count : undefined);

  const ME_DEEP_LINKS = [
    { id: 'money', label: 'Finances' },
    { id: 'jobs', label: 'Work' },
    { id: 'people', label: 'People' },
    { id: 'journal', label: 'Journal' },
    { id: 'bag', label: 'Bag & Wardrobe' },
    { id: 'health', label: 'Health' },
  ] as const;

  const app = $derived(ui.deviceApp || 'home');
  const activeTile = $derived(v.apps.find((a) => a.id === app));
  const activeContactId = $derived(selectedContact && v.contacts.some((c) => c.id === selectedContact) ? selectedContact : (v.contacts[0]?.id ?? ''));
  const activeThread = $derived(activeContactId ? v.phoneState.threads[activeContactId] : undefined);
  const activeContactName = $derived(v.contacts.find((c) => c.id === activeContactId)?.name ?? '');

  onMount(() => {
    const dialog = modal;
    dialog.showModal();
    return () => dialog.close();
  });

  $effect(() => {
    if (app === 'home') session.seeNotes(v.notes.map((n) => n.key));
  });

  $effect.pre(() => {
    const currentApp = app;
    void tick().then(() => {
      if (ui.deviceOpen && ui.deviceApp === currentApp) heading?.focus({ preventScroll: true });
    });
  });

  function sendMsg(e?: Event) {
    e?.preventDefault();
    if (!activeContactId) return;
    const text = draftMsg;
    draftMsg = '';
    session.mutate((g) => {
      const res = sendInteractiveText(g, activeContactId, text);
      actionNote = res.message;
    });
  }

  function sendQuick(text: string) {
    if (!activeContactId) return;
    session.mutate((g) => {
      const res = sendInteractiveText(g, activeContactId, text);
      actionNote = res.message;
    });
  }

  function callContact(contactId: string) {
    session.mutate((g) => {
      const res = placeQuickCall(g, contactId);
      actionNote = res.message;
    });
  }

  function inviteHere(contactId: string) {
    session.mutate((g) => {
      const res = inviteContactByPhone(g, contactId);
      actionNote = res.message;
    });
  }

  function takePhoto() {
    session.mutate((g) => {
      const res = snapDevicePhoto(g);
      actionNote = res.message;
    });
  }

  function openNotification(opens?: string) {
    if (opens === 'web') return ui.setDeviceApp('web');
    if (opens === 'people' || opens === 'money' || opens === 'jobs' || opens === 'journal' || opens === 'bag' || opens === 'health') {
      ui.openHub('character', opens);
      return;
    }
    if (opens) {
      ui.openHub(hubForSection(opens), opens);
      return;
    }
    ui.setDeviceApp('messages');
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !ui.deviceOpen || ui.pop || ui.pause) return;
    e.preventDefault();
    ui.back();
  }}
/>

<dialog
  use:cycleDialogTab
  bind:this={modal}
  class="device-backdrop"
  data-pocket-device={v.frame}
  aria-modal="true"
  aria-label="{v.deviceLabel}, device"
  oncancel={(e) => {
    e.preventDefault();
    ui.back();
  }}
  onclick={(e) => {
    if (e.target === modal) ui.closeDevice();
  }}
>
  <div class="handset" class:wide={ui.deviceWide && (app === 'web' || app === 'markets')}>
    <!-- Bezel top status bar -->
    <div class="status-bar" aria-hidden="true">
      <span>{v.frame === 'ledger' ? v.day : v.clockShort}</span>
      <span class="speaker-pill"></span>
      <span>
        {#if v.frame === 'smartphone'}{#if v.status.bars}<span class="bars">
              {#each [1, 2, 3, 4] as n (n)}<i class:on={n <= v.status.bars} style:height="{n * 25}%"></i>{/each}
            </span>{:else}No service{/if} · {Math.round(v.status.battery)}%{:else if v.frame === 'grimoire'}Arcane · Linked{:else if v.frame === 'commlink'}NET
          · SYNC{:else}{v.money}{/if}
      </span>
    </div>

    <!-- App bar -->
    <header class="dev-header">
      {#if app !== 'home'}
        <button type="button" class="dev-nav-btn" aria-label="Back to {v.shortLabel} home" onclick={() => ui.setDeviceApp('home')}> ‹ Home </button>
      {:else}
        <span class="dev-badge">Tier {v.active?.tier ?? 1}</span>
      {/if}
      <h2 bind:this={heading} tabindex="-1">{app === 'home' ? v.deviceLabel : (activeTile?.label ?? v.shortLabel)}</h2>
      <div class="dev-header-end">
        {#if app === 'web' || app === 'markets'}
          <button type="button" class="dev-nav-btn expand-btn" aria-pressed={ui.deviceWide} onclick={() => (ui.deviceWide = !ui.deviceWide)}>
            {ui.deviceWide ? 'Compact' : 'Wide'}
          </button>
        {/if}
        <button type="button" class="dev-close-btn" aria-label="Put away {v.shortLabel}" onclick={() => ui.closeDevice()}> ✕ </button>
      </div>
    </header>

    <!-- Scrollable viewport -->
    <div class="dev-body">
      {#if v.unreachable && app !== 'camera'}
        <p class="dev-toast" role="status">{v.unreachable}</p>
      {/if}
      {#if actionNote}
        <p class="dev-toast" role="status">{actionNote}</p>
      {/if}

      {#if app === 'home'}
        <section class="dev-glance" aria-label="Today at a glance">
          <div class="glance-row">
            <strong>{v.day} · {v.clockShort}</strong>
            <span>{v.weather ? `${v.weather} · ` : ''}{v.placeName}</span>
          </div>
          <div class="glance-pills">
            <button type="button" class="glance-pill" onclick={() => ui.setDeviceApp('messages')}>
              💬 {v.activeThreads}
              {v.activeThreads === 1 ? 'thread' : 'threads'}
            </button>
            <button type="button" class="glance-pill" onclick={(e) => ui.openHub('character', 'journal', e.currentTarget)}>
              📓 {v.diaryCount}
              {v.diaryCount === 1 ? 'note' : 'notes'} in Me
            </button>
            {#if v.urgentHint}
              <span class="glance-cue">{v.urgentHint}</span>
            {/if}
          </div>
        </section>

        <section class="dev-card" aria-label="Device status">
          <div class="dev-card-row">
            <div>
              <span class="kicker">Active {v.shortLabel}</span>
              <strong>{v.deviceLabel}</strong>
            </div>
            <span class="wallet-chip">{v.money}</span>
          </div>
          {#if v.device.auxItems.length}
            <p class="dev-meta">Synced with: <strong>{v.device.auxItems.map((a) => a.label).join(', ')}</strong></p>
          {/if}
          {#if v.device.recommendedUpgrade}
            <p class="dev-meta">
              Upgrade at gear/tech shops: <strong>{v.device.recommendedUpgrade.label}</strong> ({money(v.device.recommendedUpgrade.price, {
                compact: true,
              })})
            </p>
          {/if}
        </section>

        {#if v.notes.length}
          <section class="dev-notes" aria-label="Notifications">
            <h3 class="sec-kicker">Notifications</h3>
            <ul>
              {#each v.notes as n (n.key)}
                <li>
                  <button type="button" class="notif-row" onclick={() => openNotification(n.opens)}>
                    <strong>{n.title}</strong>
                    {#if n.text}<span>{n.text}</span>{/if}
                  </button>
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        <nav class="app-launcher" aria-label="{v.shortLabel} apps">
          {#each v.apps as tile (tile.id)}
            {@const locked = tile.cap ? !v.device.hasCapability(tile.cap) : false}
            <button
              type="button"
              class="app-icon-btn"
              class:locked
              data-device-app={tile.id}
              onclick={() => {
                actionNote = '';
                ui.setDeviceApp(tile.id);
              }}
            >
              <span class="icon-well" aria-hidden="true">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d={APP_ICONS[tile.icon] ?? APP_ICONS.custom} />
                </svg>
                {#if locked}
                  <span class="app-lock-dot" title="Locked on current device">🔒</span>
                {:else if tile.badge}
                  <span class="app-count-dot">{tile.badge}</span>
                {/if}
              </span>
              <span class="app-name">{tile.label}</span>
            </button>
          {/each}
        </nav>

        <section class="dev-deeplinks" aria-label="Open in Me">
          <h3 class="sec-kicker">Open in Me</h3>
          <div class="deeplink-grid">
            {#each ME_DEEP_LINKS as link (link.id)}
              <button
                type="button"
                class="deeplink-btn"
                data-device-deeplink={link.id}
                onclick={(e) => ui.openHub('character', link.id, e.currentTarget)}
              >
                {link.label} →
              </button>
            {/each}
          </div>
        </section>
      {:else if app === 'messages'}
        {#if !v.canTextOrCall}
          <div class="device-lock-card">
            <h3>Messaging Unavailable</h3>
            <p>{v.device.unlockHint('messages')}</p>
          </div>
        {:else if v.contacts.length === 0}
          <div class="device-lock-card">
            <h3>No Contacts with Numbers Yet</h3>
            <p>Talk with residents around {v.placeName} or town and swap numbers to text or call them directly here.</p>
            <button type="button" class="dev-primary-btn" onclick={() => ui.openHub('character', 'people')}>See everyone you know</button>
          </div>
        {:else}
          <div class="contact-strip" role="tablist" aria-label="Message threads">
            {#each v.contacts as c (c.id)}
              <button
                type="button"
                role="tab"
                class="contact-pill"
                aria-selected={c.id === activeContactId}
                onclick={() => {
                  selectedContact = c.id;
                  actionNote = '';
                }}
              >
                {c.name}
                {#if c.msgCount > 0}<span class="pill-n">{c.msgCount}</span>{/if}
              </button>
            {/each}
          </div>

          <div class="thread-head">
            <div>
              <strong>{activeContactName}</strong>
              <small>{v.contacts.find((c) => c.id === activeContactId)?.here ? 'Right nearby' : 'In contacts'}</small>
            </div>
            <div class="contact-acts">
              {#if !v.contacts.find((c) => c.id === activeContactId)?.here}
                <button type="button" class="dev-secondary-btn" onclick={() => inviteHere(activeContactId)}>Invite here</button>
              {/if}
              <button type="button" class="dev-secondary-btn" onclick={() => callContact(activeContactId)}>Call</button>
            </div>
          </div>

          <div class="chat-log" aria-label="Conversation history">
            {#if activeThread?.msgs.length}
              {#each activeThread.msgs as msg, idx (msg.t + ':' + idx)}
                <div class="bubble" class:me={msg.me}>
                  <p>{msg.text}</p>
                </div>
              {/each}
            {:else}
              <p class="dev-empty">No messages with {activeContactName} yet. Say hi below!</p>
            {/if}
          </div>

          <div class="quick-chips" aria-label="Quick texts">
            {#each v.quickTexts as qt (qt)}
              <button type="button" class="quick-chip" onclick={() => sendQuick(qt)}>{qt}</button>
            {/each}
          </div>

          <form class="composer" onsubmit={sendMsg}>
            <input type="text" placeholder="Message {activeContactName}…" bind:value={draftMsg} aria-label="Write a message" />
            <button type="submit" class="dev-primary-btn">Send</button>
          </form>

          {#if v.phoneState.calls.length}
            <div class="call-drawer">
              <button type="button" class="dev-link-btn" aria-expanded={callsOpen} onclick={() => (callsOpen = !callsOpen)}>
                {callsOpen ? 'Hide' : 'Show'} recent calls ({v.phoneState.calls.length})
              </button>
              {#if callsOpen}
                <ul class="call-list">
                  {#each v.phoneState.calls.slice(-6).reverse() as c, i (c.t + ':' + i)}
                    <li>
                      <strong>{c.dir === 'in' ? '↙' : '↗'} {c.name}</strong>
                      <small>{c.note}</small>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}
        {/if}
      {:else if app === 'calls'}
        {#if !v.canTextOrCall}
          <div class="device-lock-card">
            <h3>Calling Unavailable</h3>
            <p>{v.device.unlockHint('messages')}</p>
          </div>
        {:else if v.contacts.length === 0}
          <div class="device-lock-card">
            <h3>No Saved Numbers</h3>
            <p>Swap numbers when chatting with someone to call them from your {v.shortLabel}.</p>
            <button type="button" class="dev-primary-btn" onclick={() => ui.openHub('character', 'people')}>Open Me → People</button>
          </div>
        {:else}
          <ul class="contact-list" aria-label="Contacts to call">
            {#each v.contacts as c (c.id)}
              <li class="contact-row">
                <div>
                  <strong>{c.name}</strong>
                  <small>{c.here ? 'Right nearby' : `${c.msgCount} messages`}</small>
                </div>
                <div class="contact-acts">
                  <button type="button" class="dev-primary-btn" onclick={() => callContact(c.id)}>Call</button>
                  {#if !c.here}
                    <button type="button" class="dev-secondary-btn" onclick={() => inviteHere(c.id)}>Invite</button>
                  {/if}
                  <button
                    type="button"
                    class="dev-secondary-btn"
                    onclick={() => {
                      selectedContact = c.id;
                      ui.setDeviceApp('messages');
                    }}
                  >
                    Text
                  </button>
                </div>
              </li>
            {/each}
          </ul>
          {#if v.phoneState.calls.length}
            <section class="dev-notes" aria-label="Recent calls">
              <h3 class="sec-kicker">Recent Calls</h3>
              <ul class="call-list">
                {#each v.phoneState.calls.slice(-10).reverse() as c, i (c.t + ':' + i)}
                  <li>
                    <strong>{c.dir === 'in' ? '↙' : '↗'} {c.name}</strong>
                    <small>{c.note}</small>
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
        {/if}
      {:else if app === 'feed'}
        {#if v.phoneState.posts.length === 0 && v.phonePanels.length === 0}
          <p class="dev-empty">Your local feed is quiet right now.</p>
        {/if}
        {#if v.phoneState.posts.length}
          <ul class="feed-list">
            {#each v.phoneState.posts.slice(-15).reverse() as post, i (post.t + ':' + i)}
              <li class="feed-item">
                <strong>{post.by ? session.game!.char(post.by).name : 'Town Board'}</strong>
                <p>{post.text}</p>
              </li>
            {/each}
          </ul>
        {/if}
        {#each v.phonePanels as p (p.id)}
          {#if p.title !== 'Messages'}
            <div class="dev-panel"><SlotPanel panel={p} heading="h3" /></div>
          {/if}
        {/each}
      {:else if app === 'web'}
        {#if v.device.hasCapability('web')}
          <BrowserHub />
        {:else}
          <div class="device-lock-card">
            <h3>Browser Unavailable</h3>
            <p>{v.device.unlockHint('web')}</p>
          </div>
        {/if}
      {:else if app === 'camera'}
        {#if v.canSnapPhoto}
          <div class="camera-finder">
            <span class="kicker">Viewfinder · {v.active?.label}</span>
            <h3>{v.placeName}</h3>
            <p>{v.weather ? `Lighting: ${v.weather}` : 'Ready to shoot'}</p>
            <button type="button" class="dev-primary-btn" onclick={takePhoto}>Snap photo (3 min)</button>
          </div>
        {:else}
          <div class="device-lock-card">
            <h3>Camera Upgrade Needed</h3>
            <p>{v.device.unlockHint('camera')}</p>
            <small>
              Your {v.deviceLabel} covers calls, texts, and web, while street photography requires a Midrange Smartphone or Flagship Smartphone.
            </small>
          </div>
        {/if}
      {:else if app.startsWith('custom:') && activeTile?.slot}
        {#each v.slot(activeTile.slot) as p (p.id)}<div class="dev-panel"><SlotPanel panel={p} heading="h3" /></div>{/each}
      {:else}
        <div class="device-lock-card">
          <h3>Opened in Me</h3>
          <p>Finances, Work, People, Journal &amp; Memories, Bag &amp; Wardrobe, and Health live in your Me hub.</p>
          <button type="button" class="dev-primary-btn" onclick={() => ui.openHub('character', 'me')}>Open Me Hub →</button>
        </div>
      {/if}
    </div>

    <div class="home-indicator" aria-hidden="true">
      <span>{Object.keys(DEVICE_CAPABILITY_LABELS).length ? `${v.device.capabilities.size} features active` : ''}</span>
    </div>
  </div>
</dialog>

<style>
  .device-backdrop {
    --d-bezel: var(--sunken);
    --d-surface: var(--asphalt);
    --d-card: var(--panel);
    --d-line: var(--line);
    --d-ink: var(--paper);
    --d-muted: var(--muted);
    --d-accent: var(--sodium);
    border: 0;
    padding: 1rem;
    margin: 0;
    width: 100%;
    max-width: none;
    height: 100dvh;
    max-height: none;
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--scrim);
  }
  .device-backdrop[data-pocket-device='ledger'] {
    --d-bezel: #4d3221;
    --d-surface: #261d17;
    --d-card: #332720;
    --d-line: #5e4433;
    --d-accent: #e8b04a;
  }
  .device-backdrop[data-pocket-device='grimoire'] {
    --d-bezel: #2c2142;
    --d-surface: #1b172b;
    --d-card: #28223d;
    --d-line: #4e3f73;
    --d-accent: #d7a8ff;
  }
  .device-backdrop[data-pocket-device='commlink'] {
    --d-bezel: #103242;
    --d-surface: #0e1d26;
    --d-card: #152b38;
    --d-line: #28566e;
    --d-accent: #52d1ff;
  }
  .handset {
    width: min(25rem, 96vw);
    height: min(46rem, 90dvh);
    display: flex;
    flex-direction: column;
    background: var(--d-surface);
    color: var(--d-ink);
    border: 4px solid var(--d-bezel);
    border-radius: 26px;
    box-shadow: 0 24px 64px rgb(0 0 0 / 0.65);
    overflow: hidden;
    transition: width 0.2s ease;
  }
  .handset.wide {
    width: min(60rem, 95vw);
  }
  .status-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.45rem 1rem 0.25rem;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--d-muted);
    background: var(--d-bezel);
    font-variant-numeric: tabular-nums;
  }
  .bars {
    display: inline-flex;
    align-items: flex-end;
    gap: 1px;
    height: 0.62rem;
  }
  .bars i {
    width: 3px;
    background: currentColor;
    opacity: 0.25;
  }
  .bars i.on {
    opacity: 1;
  }
  .speaker-pill {
    width: 3.2rem;
    height: 0.32rem;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.14);
  }
  .dev-header {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.5rem;
    padding: 0.55rem 0.85rem;
    background: var(--d-bezel);
    border-bottom: 1px solid var(--d-line);
  }
  .dev-header h2 {
    margin: 0;
    text-align: center;
    font-size: 1rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dev-header-end {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .dev-badge {
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--d-accent);
    padding: 0.15rem 0.48rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--d-accent) 14%, transparent);
  }
  .dev-nav-btn,
  .dev-close-btn {
    min-height: 2.15rem;
    min-width: 2.15rem;
    padding: 0.2rem 0.6rem;
    border-radius: 9px;
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .dev-nav-btn:hover,
  .dev-close-btn:hover {
    border-color: var(--d-accent);
  }
  .dev-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .dev-toast {
    margin: 0;
    padding: 0.45rem 0.65rem;
    border-radius: 9px;
    background: var(--d-card);
    border-left: 3px solid var(--d-accent);
    font-size: var(--t-xs);
  }
  .dev-card {
    padding: 0.75rem 0.85rem;
    border-radius: 14px;
    background: var(--d-card);
    border: 1px solid var(--d-line);
    display: grid;
    gap: 0.3rem;
  }
  .dev-glance {
    padding: 0.65rem 0.85rem;
    border-radius: 14px;
    background: color-mix(in srgb, var(--d-accent) 11%, var(--d-card));
    border: 1px solid color-mix(in srgb, var(--d-accent) 32%, var(--d-line));
    display: grid;
    gap: 0.42rem;
  }
  .glance-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
    flex-wrap: wrap;
    font-size: var(--t-xs);
  }
  .glance-row span {
    color: var(--d-muted);
  }
  .glance-pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .glance-pill {
    font-size: 0.72rem;
    font-weight: 650;
    padding: 0.18rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
    cursor: pointer;
  }
  .glance-cue {
    font-size: 0.72rem;
    color: var(--d-accent);
    font-weight: 600;
  }
  .dev-card-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .kicker,
  .sec-kicker {
    display: block;
    font-size: 0.68rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--d-muted);
    margin: 0;
  }
  .wallet-chip {
    font-weight: 800;
    color: var(--d-accent);
    font-variant-numeric: tabular-nums;
  }
  .dev-meta {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--d-muted);
  }
  .dev-notes ul,
  .feed-list,
  .contact-list,
  .call-list {
    list-style: none;
    margin: 0.35rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .notif-row {
    width: 100%;
    text-align: left;
    padding: 0.55rem 0.75rem;
    border-radius: 11px;
    background: var(--d-card);
    border: 1px solid var(--d-line);
    border-left: 3px solid var(--d-accent);
    color: var(--d-ink);
    display: grid;
    gap: 0.12rem;
    cursor: pointer;
  }
  .notif-row span {
    font-size: var(--t-xs);
    color: var(--d-muted);
  }
  .app-launcher {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(5.5rem, 100%), 1fr));
    gap: 0.6rem;
  }
  .app-icon-btn {
    display: grid;
    justify-items: center;
    gap: 0.32rem;
    padding: 0.55rem 0.3rem;
    min-height: 4.5rem;
    border-radius: 14px;
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
    cursor: pointer;
  }
  .app-icon-btn:hover {
    border-color: var(--d-accent);
  }
  .app-icon-btn.locked {
    opacity: 0.78;
  }
  .icon-well {
    position: relative;
    width: 2.35rem;
    height: 2.35rem;
    border-radius: 11px;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--d-accent) 16%, var(--d-surface));
    color: var(--d-accent);
  }
  .app-count-dot,
  .app-lock-dot {
    position: absolute;
    top: -0.25rem;
    right: -0.28rem;
    min-width: 1.05rem;
    height: 1.05rem;
    padding: 0 0.25rem;
    border-radius: 999px;
    background: var(--d-accent);
    color: var(--ink-on-accent);
    font-size: 0.65rem;
    font-weight: 800;
    display: grid;
    place-items: center;
  }
  .app-lock-dot {
    background: var(--d-bezel);
    color: var(--d-ink);
    border: 1px solid var(--d-line);
  }
  .app-name {
    font-size: 0.76rem;
    font-weight: 700;
  }
  .dev-deeplinks {
    display: grid;
    gap: 0.4rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--d-line);
  }
  .deeplink-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
  }
  .deeplink-btn {
    min-height: 2.35rem;
    padding: 0.35rem 0.65rem;
    border-radius: 10px;
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    text-align: left;
    cursor: pointer;
  }
  .deeplink-btn:hover {
    border-color: var(--d-accent);
  }
  .contact-strip {
    display: flex;
    gap: 0.35rem;
    overflow-x: auto;
    padding-bottom: 0.25rem;
  }
  .contact-pill {
    flex: none;
    min-height: 2.15rem;
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .contact-pill[aria-selected='true'] {
    background: var(--d-accent);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .pill-n {
    margin-left: 0.25rem;
    opacity: 0.8;
  }
  .thread-head,
  .contact-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem 0.5rem;
    padding: 0.55rem 0.75rem;
    border-radius: 12px;
    background: var(--d-card);
    border: 1px solid var(--d-line);
  }
  .thread-head > :first-child,
  .contact-row > :first-child {
    min-width: 0;
    flex: 1 1 8rem;
  }
  .thread-head small,
  .contact-row small {
    display: block;
    font-size: var(--t-xs);
    color: var(--d-muted);
  }
  .contact-acts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .chat-log {
    display: grid;
    gap: 0.45rem;
    padding: 0.5rem;
    border-radius: 12px;
    background: color-mix(in srgb, var(--d-bezel) 75%, transparent);
    min-height: 7rem;
  }
  .bubble {
    max-width: 85%;
    justify-self: start;
    padding: 0.45rem 0.7rem;
    border-radius: 12px;
    background: var(--d-card);
    border: 1px solid var(--d-line);
    font-size: var(--t-sm);
  }
  .bubble.me {
    justify-self: end;
    background: color-mix(in srgb, var(--d-accent) 22%, var(--d-card));
    border-color: color-mix(in srgb, var(--d-accent) 45%, var(--d-line));
  }
  .bubble p {
    margin: 0;
  }
  .quick-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .quick-chip {
    min-height: 2.05rem;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
    font-size: 0.74rem;
    cursor: pointer;
  }
  .quick-chip:hover {
    border-color: var(--d-accent);
  }
  .composer {
    display: flex;
    gap: 0.4rem;
  }
  .composer input {
    flex: 1;
    min-width: 0;
    min-height: 2.35rem;
    padding: 0.35rem 0.65rem;
    border-radius: 10px;
    border: 1px solid var(--d-line);
    background: var(--d-bezel);
    color: var(--d-ink);
    font: inherit;
    font-size: var(--t-sm);
  }
  .dev-primary-btn,
  .dev-secondary-btn,
  .dev-link-btn {
    min-height: 2.3rem;
    padding: 0.3rem 0.75rem;
    border-radius: 10px;
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .dev-primary-btn {
    border: 0;
    background: var(--d-accent);
    color: var(--ink-on-accent);
  }
  .dev-secondary-btn,
  .dev-link-btn {
    border: 1px solid var(--d-line);
    background: var(--d-card);
    color: var(--d-ink);
  }
  .feed-item,
  .call-list li,
  .camera-finder,
  .device-lock-card {
    padding: 0.75rem 0.85rem;
    border-radius: 12px;
    background: var(--d-card);
    border: 1px solid var(--d-line);
    display: grid;
    gap: 0.3rem;
  }
  .feed-item p,
  .camera-finder p,
  .device-lock-card p {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--d-muted);
  }
  .camera-finder h3,
  .device-lock-card h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  .dev-empty {
    margin: 0.2rem 0;
    color: var(--d-muted);
    font-size: var(--t-sm);
  }
  .dev-panel :global(.journal) {
    padding: 0;
  }
  .home-indicator {
    padding: 0.35rem 0.9rem;
    text-align: center;
    font-size: 0.68rem;
    color: var(--d-muted);
    background: var(--d-bezel);
    border-top: 1px solid var(--d-line);
  }
  @media (max-width: 640px) {
    .device-backdrop {
      padding: 0;
      justify-content: center;
    }
    .handset,
    .handset.wide {
      width: 100%;
      height: 100%;
      border-radius: 0;
      border-width: 0;
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .expand-btn {
      display: none;
    }
  }
</style>
