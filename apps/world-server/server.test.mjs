import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldServer } from './server.mjs';
import { sanitizeTableForPeer } from './world-room.mjs';
import { quantizeTransform, sanitizeHeldSummary, sanitizeLooseThingSync, sanitizeRoomArrangeSync } from './protocol.mjs';
import { AGE_GATE, HOST_TRUST_WARNING, discoverInviteUrls, verifyInviteCode } from './config.mjs';

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const inbox = [];
    const waiters = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (waiters.length) waiters.shift()(msg);
      else inbox.push(msg);
    });
    const nextMsg = (predicate, timeoutMs = 2000) =>
      new Promise((res, rej) => {
        const idx = inbox.findIndex((m) => !predicate || predicate(m));
        if (idx >= 0) return res(inbox.splice(idx, 1)[0]);
        const timer = setTimeout(() => rej(new Error('Timed out waiting for WS message')), timeoutMs);
        const check = (m) => {
          if (!predicate || predicate(m)) {
            clearTimeout(timer);
            res(m);
          } else {
            waiters.push(check);
          }
        };
        waiters.push(check);
      });
    const waitClose = () =>
      new Promise((res) => {
        if (ws.readyState === WebSocket.CLOSED) return res(1000);
        ws.addEventListener('close', (ev) => res(ev.code), { once: true });
      });
    ws.addEventListener('open', () => resolve({ ws, nextMsg, waitClose }), { once: true });
    ws.addEventListener('error', (err) => reject(err), { once: true });
  });
}

test('world-server enforces manifest, host isolation, 18+/host-trust gate, room-scoped sync, tables, consent, kick/ban, and clothed fallback', async () => {
  const srv = createWorldServer({
    worldName: 'Test Shared House',
    inviteCode: 'secret-pass',
    maxPlayers: 4,
    bindMode: 'local',
    port: 0,
    adultEnabled: true,
    editionPolicy: 'adult-opt-in-clothed-fallback',
    aiCompanionCount: 1,
  });
  const port = await srv.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  try {
    // 1. Public manifest & 18+ / host-trust metadata
    const infoRes = await fetch(`${baseUrl}/api/world/info`);
    assert.equal(infoRes.status, 200);
    const info = await infoRes.json();
    assert.equal(info.worldName, 'Test Shared House');
    assert.equal(info.ageGate, AGE_GATE);
    assert.equal(info.hostTrustWarning, HOST_TRUST_WARNING);
    assert.equal(info.requiresInviteCode, true);

    // 2. Strict host isolation on personal paths
    for (const priv of ['/saves', '/settings', '/journal', '/api/kv/get', '/api/ai/chat']) {
      const r = await fetch(`${baseUrl}${priv}`);
      assert.equal(r.status, 404, `${priv} must return 404`);
    }

    // 3. Reject missing 18+ or host-trust confirmation
    const unconfirmed = await openWs(wsUrl);
    unconfirmed.ws.send(JSON.stringify({ type: 'hello', confirmedAdult18: true, confirmedHostTrust: false, inviteCode: 'secret-pass' }));
    const errMsg = await unconfirmed.nextMsg((m) => m.type === 'error');
    assert.equal(errMsg.code, 'CONSENT_REQUIRED');
    const closeCode = await unconfirmed.waitClose();
    assert.equal(closeCode, 4003);

    // 4. Reject bad invite code (timing-safe)
    assert.equal(verifyInviteCode('secret-pass', 'wrong'), false);
    assert.equal(verifyInviteCode('secret-pass', 'secret-pass'), true);
    const badAuth = await openWs(wsUrl);
    badAuth.ws.send(JSON.stringify({ type: 'hello', confirmedAdult18: true, confirmedHostTrust: true, inviteCode: 'wrong' }));
    assert.equal(await badAuth.waitClose(), 4001);

    // 5. Connect Host (adultOptIn=true) and Peer (adultOptIn=false -> clothed fallback!)
    const host = await openWs(wsUrl);
    host.ws.send(
      JSON.stringify({
        type: 'hello',
        confirmedAdult18: true,
        confirmedHostTrust: true,
        inviteCode: 'secret-pass',
        adultOptIn: true,
        hostToken: srv.hostSecretToken,
        card: { name: 'HostAlex', pronouns: 'they', wearMode: 'uncensored' },
      }),
    );
    const hostWelcome = await host.nextMsg((m) => m.type === 'welcome');
    assert.equal(hostWelcome.worldName, 'Test Shared House');

    const guest = await openWs(wsUrl);
    guest.ws.send(
      JSON.stringify({
        type: 'hello',
        confirmedAdult18: true,
        confirmedHostTrust: true,
        inviteCode: 'secret-pass',
        adultOptIn: false,
        card: { name: 'GuestSam', pronouns: 'she', wearMode: 'uncensored' },
      }),
    );
    const guestWelcome = await guest.nextMsg((m) => m.type === 'welcome');
    // Clothed fallback: guest with adultOptIn=false MUST see host in clothed wearMode
    assert.equal(guestWelcome.peers[0].transform.wearMode, 'clothed');

    // 6. Room-scoped transform sync & table sync
    guest.ws.send(
      JSON.stringify({
        type: 'transform',
        roomId: 'living',
        x: 1.5,
        z: -0.5,
        yawRad: 1.1,
        posture: 'sit',
        locomotion: 'walk',
        wearMode: 'uncensored',
        motion: 'cooking',
      }),
    );
    const moved = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId);
    assert.equal(moved.transform.xMm, 1500);
    assert.equal(moved.transform.motion, 'cooking');
    assert.equal(moved.transform.wearMode, 'clothed'); // server forces non-opt-in peer to clothed

    guest.ws.send(JSON.stringify({ type: 'transform', roomId: 'living', x: 1.5, z: -0.5, motion: '<b>Hi</b>' }));
    const cleaned = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId);
    assert.equal(cleaned.transform.motion, '');

    // Move guest to kitchen -> leaves living room
    guest.ws.send(JSON.stringify({ type: 'transform', roomId: 'kitchen', x: 0.5, z: 0.5 }));
    const leftMsg = await host.nextMsg((m) => m.type === 'peer_leave' && m.peerId === guestWelcome.selfId);
    assert.equal(leftMsg.peerId, guestWelcome.selfId);

    // Out on the street: far beyond the size of a room, and shared only with people in the same town
    const street = (roomId, x) => JSON.stringify({ type: 'transform', roomId, outdoors: true, x, z: -900, up: 12.5 });
    host.ws.send(street('street:abc', 1200));
    guest.ws.send(street('street:abc', 1210.5));
    const met = await host.nextMsg((m) => m.type === 'peer_join' && m.peer.id === guestWelcome.selfId);
    assert.equal(met.peer.transform.xMm, 1210500);
    assert.equal(met.peer.transform.zMm, -900000);
    assert.equal(met.peer.transform.upMm, 12500);
    // Under the water, as deep as it goes and no deeper
    guest.ws.send(JSON.stringify({ type: 'transform', roomId: 'street:abc', outdoors: true, x: 1210.5, z: -900, up: -14.5, motion: 'diving' }));
    const dived = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId);
    assert.equal(dived.transform.upMm, -14500);
    assert.equal(dived.transform.motion, 'diving');
    guest.ws.send(JSON.stringify({ type: 'transform', roomId: 'street:abc', outdoors: true, x: 1210.5, z: -900, up: -900 }));
    const sunk = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId);
    assert.equal(sunk.transform.upMm, -60000);
    // What they ride goes along, and where on its deck they are; only out of doors, and only in the shape expected
    const afloat = { type: 'transform', roomId: 'street:abc', outdoors: true, x: 1210.5, z: -900 };
    const ride = { mode: 'launch', x: 1210, z: -899, yaw: 1.5 };
    guest.ws.send(JSON.stringify({ ...afloat, ride, aboard: { of: '', x: 0.5, z: -1, yaw: 0 } }));
    const sailed = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId && m.transform.ride);
    assert.deepEqual(sailed.transform.ride, { mode: 'launch', xMm: 1210000, zMm: -899000, yawMrad: 1500, yMm: null });
    assert.deepEqual(sailed.transform.aboard, { of: '', xMm: 500, zMm: -1000, yawMrad: 0 });
    // And how high, when it flies
    guest.ws.send(JSON.stringify({ ...afloat, ride: { ...ride, mode: 'plane', y: 24.5 } }));
    const flown = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId && m.transform.ride);
    assert.equal(flown.transform.ride.yMm, 24500);
    // Custom vehicle look is sanitized and forwarded only when provided
    guest.ws.send(
      JSON.stringify({
        ...afloat,
        ride: {
          ...ride,
          mode: 'car',
          look: { kind: 'car', body: 'saloon', paint: '#dc2626', wear: 2, mods: ['turbo-tune', '<b>bad</b>'], scale: 0.9 },
        },
      }),
    );
    const styled = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId && m.transform.ride?.look);
    assert.deepEqual(styled.transform.ride.look, {
      kind: 'car',
      body: 'saloon',
      paint: '#dc2626',
      wear: 2,
      mods: ['turbo-tune'],
      scale: 0.9,
    });
    guest.ws.send(JSON.stringify({ ...afloat, ride: { ...ride, mode: '<b>' }, aboard: { of: '"><i>', x: 1e9 } }));
    const plain = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId);
    assert.equal(plain.transform.ride, null);
    assert.equal(plain.transform.aboard, null);
    // What they have sent out, likewise
    guest.ws.send(JSON.stringify({ ...afloat, drone: { kind: 'camera-drone', x: 1230, y: 12.5, z: -890, yaw: 1, loaded: true } }));
    const sent = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId && m.transform.drone);
    assert.deepEqual(sent.transform.drone, { kind: 'camera-drone', xMm: 1230000, yMm: 12500, zMm: -890000, yawMrad: 1000, loaded: true });
    // Other worlds lie far out on the same street
    guest.ws.send(JSON.stringify({ ...afloat, x: 49248.5, ride: { ...ride, mode: 'hired-skiff', x: 49248, y: 40 } }));
    const far = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId && m.transform.ride);
    assert.equal(far.transform.xMm, 49248500);
    assert.equal(far.transform.ride.xMm, 49248000);
    // And what is out in space is shared with those near the same one
    host.ws.send(street('space:abc:oriel', 49248));
    guest.ws.send(street('space:abc:oriel', 49250));
    const near = await host.nextMsg(
      (m) => (m.type === 'peer_join' && m.peer.id === guestWelcome.selfId) || (m.type === 'room_peers' && m.peers.length),
    );
    assert.equal((near.peer ?? near.peers[0]).transform.roomId, 'space:abc:oriel');
    for (const p of [guest, host]) p.ws.send(street('street:abc', 1210.5));
    await host.nextMsg((m) => (m.type === 'peer_join' && m.peer.id === guestWelcome.selfId) || (m.type === 'room_peers' && m.peers.length));
    // Calling a closed room the street doesn't open it: the guest stays where they were
    guest.ws.send(JSON.stringify({ type: 'transform', roomId: 'cellar', outdoors: true, x: 5, z: 5 }));
    const stayed = await host.nextMsg((m) => m.type === 'peer_transform' && m.peerId === guestWelcome.selfId);
    assert.equal(stayed.transform.roomId, 'street:abc');
    assert.equal(stayed.transform.xMm, 1210500);
    guest.ws.send(street('street:other', 1200));
    await host.nextMsg((m) => m.type === 'peer_leave' && m.peerId === guestWelcome.selfId);
    host.ws.send(JSON.stringify({ type: 'transform', roomId: 'living', x: 0, z: 0 }));

    // Move back to living and test synced board table + mutual consent
    guest.ws.send(JSON.stringify({ type: 'transform', roomId: 'living', x: 0, z: 0 }));
    await host.nextMsg((m) => m.type === 'peer_join' && m.peer.id === guestWelcome.selfId);

    host.ws.send(JSON.stringify({ type: 'table_join', tableId: 'living:chess', kind: 'chess', state: { fen: 'start' } }));
    await host.nextMsg((m) => m.type === 'table_state');
    const guestTable = await guest.nextMsg((m) => m.type === 'table_state');
    assert.equal(guestTable.table.kind, 'chess');

    host.ws.send(
      JSON.stringify({ type: 'consent_request', requestId: 'req-1', toId: guestWelcome.selfId, category: 'social', actionLabel: 'High Five' }),
    );
    const prompt = await guest.nextMsg((m) => m.type === 'consent_prompt');
    assert.equal(prompt.request.actionLabel, 'High Five');
    guest.ws.send(JSON.stringify({ type: 'consent_response', requestId: 'req-1', accepted: true }));
    const reply = await host.nextMsg((m) => m.type === 'consent_response' && m.requestId === 'req-1');
    assert.equal(reply.accepted, true);

    // 7. Host kick/ban
    host.ws.send(JSON.stringify({ type: 'admin_ban', targetId: guestWelcome.selfId }));
    const kicked = await guest.nextMsg((m) => m.type === 'kicked');
    assert.equal(kicked.banned, true);
    await guest.waitClose();
    host.ws.close();

    // 8. Runtime invite URL discovery
    const urls = discoverInviteUrls(port, 'local');
    assert.equal(urls[0].url, `http://127.0.0.1:${port}`);
  } finally {
    await srv.close();
  }
});

test('world-server synchronizes canonical worldTime and consensus auto-skip fast-forward', async () => {
  const srv = createWorldServer({
    worldName: 'Clock Sync Test',
    maxPlayers: 4,
    bindMode: 'local',
    port: 0,
    dayLengthMinutes: 120,
    skipVotePolicy: 'all',
    fastForwardRateMinPerSec: 60,
    aiCompanionCount: 0,
  });
  const port = await srv.listen(0, '127.0.0.1');
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  try {
    const p1 = await openWs(wsUrl);
    p1.ws.send(
      JSON.stringify({
        type: 'hello',
        confirmedAdult18: true,
        confirmedHostTrust: true,
        hostToken: srv.hostSecretToken,
        card: { name: 'Alice', pronouns: 'she', wearMode: 'clothed' },
      }),
    );
    const w1 = await p1.nextMsg((m) => m.type === 'welcome');
    assert.equal(w1.isHost, true);
    assert.equal(w1.dayLengthMinutes, 120);
    assert.equal(w1.skipVotePolicy, 'all');
    assert.ok(Number.isFinite(w1.worldTime));

    const p2 = await openWs(wsUrl);
    p2.ws.send(
      JSON.stringify({
        type: 'hello',
        confirmedAdult18: true,
        confirmedHostTrust: true,
        card: { name: 'Bob', pronouns: 'he', wearMode: 'clothed' },
      }),
    );
    const w2 = await p2.nextMsg((m) => m.type === 'welcome');
    assert.equal(w2.isHost, false);

    // Only p1 sleeping -> consensus NOT yet reached
    const startT = w1.worldTime;
    p1.ws.send(
      JSON.stringify({
        type: 'activity_state',
        state: 'sleeping',
        label: 'Sleep',
        endsAtWorldTime: startT + 45,
        readyToSkip: true,
      }),
    );
    const c1 = await p1.nextMsg((m) => m.type === 'world_clock' && m.skipStatus?.skippableCount === 1);
    assert.equal(c1.fastForwardActive, false);

    // p2 enters auto-working ending earlier (+18 min) -> consensus reaches 2/2 and enters fast-forward!
    p2.ws.send(
      JSON.stringify({
        type: 'activity_state',
        state: 'auto-working',
        label: 'Work Shift',
        endsAtWorldTime: startT + 18,
        readyToSkip: true,
      }),
    );
    const ffStart = await p1.nextMsg((m) => m.type === 'world_clock' && m.fastForwardActive === true);
    assert.equal(ffStart.skipStatus.skippableCount, 2);

    // Wait for fast-forward to reach earliest completion (+18 min at 60 min/sec = ~0.3s) and automatically stop!
    const ffDone = await p1.nextMsg((m) => m.type === 'world_clock' && m.fastForwardActive === false && m.worldTime >= startT + 18, 3000);
    assert.ok(ffDone.worldTime >= startT + 18);
    assert.ok(ffDone.worldTime < startT + 30);

    // Host pause & rate control
    p1.ws.send(JSON.stringify({ type: 'host_clock_control', paused: true, dayLengthMinutes: 1440 }));
    const pausedMsg = await p2.nextMsg((m) => m.type === 'world_clock' && m.paused === true && m.dayLengthMinutes === 1440);
    assert.equal(pausedMsg.paused, true);

    p1.ws.close();
    p2.ws.close();
  } finally {
    await srv.close();
  }
});

test('media library supports HTTP Range 206 streaming, upload, adult filtering, and room media_sync watch-party', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = (await import('node:path')).default;
  const dir = mkdtempSync(path.join(tmpdir(), 'lifesim-media-'));
  try {
    mkdirSync(path.join(dir, 'adult'), { recursive: true });
    writeFileSync(path.join(dir, 'demo-clip.webm'), Buffer.from('0123456789abcdefWEBMDATA'));
    writeFileSync(path.join(dir, 'adult', 'private-clip.webm'), Buffer.from('ADULTCONTENTBYTES'));

    const srv = createWorldServer({
      port: 0,
      bindMode: 'local',
      mediaDir: dir,
      allowMediaUpload: true,
      adultEnabled: true,
      screenRemotePolicy: 'host-only',
    });
    const port = await srv.listen(0, '127.0.0.1');
    const base = `http://127.0.0.1:${port}`;
    try {
      const listPub = await (await fetch(`${base}/api/media/list`)).json();
      assert.equal(listPub.enabled, true);
      assert.equal(listPub.allowUpload, true);
      assert.equal(listPub.items.length, 1);
      assert.equal(listPub.items[0].adultOnly, false);

      const listAdult = await (await fetch(`${base}/api/media/list?adult=1`)).json();
      assert.equal(listAdult.items.length, 2);

      // HTTP Range 206 partial content
      const rRes = await fetch(`${base}${listPub.items[0].url}`, { headers: { Range: 'bytes=0-9' } });
      assert.equal(rRes.status, 206);
      assert.equal(rRes.headers.get('accept-ranges'), 'bytes');
      assert.equal(await rRes.text(), '0123456789');

      // Upload sanitized webm
      const upRes = await fetch(`${base}/api/media/upload`, {
        method: 'POST',
        headers: { 'X-Media-Name': '../my-movie.webm' },
        body: Buffer.from('UPLOADEDWEBM'),
      });
      assert.equal(upRes.status, 201);
      const upJson = await upRes.json();
      assert.equal(upJson.ok, true);
      assert.ok(upJson.item.url.startsWith('/api/media/file/'));

      // WebSocket room media_sync + host-only + adult filtering
      const wsUrl = `ws://127.0.0.1:${port}/ws`;
      const host = await openWs(wsUrl);
      host.ws.send(
        JSON.stringify({
          type: 'hello',
          confirmedAdult18: true,
          confirmedHostTrust: true,
          claimHost: true,
          adultOptIn: true,
          card: { name: 'Host' },
        }),
      );
      await host.nextMsg((m) => m.type === 'welcome');

      const guest = await openWs(wsUrl);
      guest.ws.send(
        JSON.stringify({
          type: 'hello',
          confirmedAdult18: true,
          confirmedHostTrust: true,
          adultOptIn: false,
          card: { name: 'Guest' },
        }),
      );
      await guest.nextMsg((m) => m.type === 'welcome');

      // Non-host blocked in host-only mode
      guest.ws.send(JSON.stringify({ type: 'media_sync', sourceKind: 'channel', mediaId: 'arcade-live', title: 'Arcade', playing: true }));
      const err = await guest.nextMsg((m) => m.type === 'error' && m.code === 'REMOTE_HOST_ONLY');
      assert.equal(err.code, 'REMOTE_HOST_ONLY');

      // Host broadcasts adult-only screen -> guest without adultOptIn receives Standby Screen filter
      host.ws.send(
        JSON.stringify({ type: 'media_sync', sourceKind: 'channel', mediaId: 'adult-ch', title: 'Late Night', playing: true, adultOnly: true }),
      );
      const hostSync = await host.nextMsg((m) => m.type === 'media_sync');
      const guestSync = await guest.nextMsg((m) => m.type === 'media_sync');
      assert.equal(hostSync.screen.mediaId, 'adult-ch');
      assert.equal(guestSync.screen.adultFiltered, true);
      assert.equal(guestSync.screen.title, 'Standby Screen');

      host.ws.close();
      guest.ws.close();
    } finally {
      await srv.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizeTableForPeer strips opponent hole cards per peer, respects spectator broadcast mode, and reveals on showdown', () => {
  const pokerTable = {
    id: 'bar:poker-1',
    kind: 'poker',
    hostId: 'p1',
    seats: ['p1', 'p2'],
    revision: 3,
    state: {
      stage: 'flop',
      hands: {
        p1: ['As', 'Kd'],
        p2: ['7c', '2h'],
      },
      seats: [
        { peerId: 'p1', holeCards: ['As', 'Kd'] },
        { peerId: 'p2', holeCards: ['7c', '2h'] },
      ],
    },
  };

  // Player 1 sees own hand, Player 2's hole cards are masked
  const forP1 = sanitizeTableForPeer(pokerTable, 'p1', { defaultCardCensorStyle: 'frosted-bar', turnClockSec: 30 });
  assert.deepEqual(forP1.state.hands.p1, ['As', 'Kd']);
  assert.deepEqual(forP1.state.hands.p2, { hidden: true, count: 2, style: 'frosted-bar' });
  assert.deepEqual(forP1.state.seats[0].holeCards, ['As', 'Kd']);
  assert.deepEqual(forP1.state.seats[1].holeCards, { hidden: true, count: 2, style: 'frosted-bar' });
  assert.equal(forP1.policy.turnClockSec, 30);

  // Authoritative server state must remain unmutated
  assert.deepEqual(pokerTable.state.hands.p2, ['7c', '2h']);

  // Spectator sees masked cards by default, open cards when broadcast enabled
  const forSpecHidden = sanitizeTableForPeer(pokerTable, 'spec', { spectatorsSeeHoleCards: false });
  assert.equal(forSpecHidden.state.hands.p1.hidden, true);
  assert.equal(forSpecHidden.state.hands.p2.hidden, true);

  const forSpecOpen = sanitizeTableForPeer(pokerTable, 'spec', { spectatorsSeeHoleCards: true });
  assert.deepEqual(forSpecOpen.state.hands.p1, ['As', 'Kd']);
  assert.deepEqual(forSpecOpen.state.hands.p2, ['7c', '2h']);

  // Showdown reveals everyone's cards
  const showdownTable = { ...pokerTable, state: { ...pokerTable.state, stage: 'showdown' } };
  const forP1Showdown = sanitizeTableForPeer(showdownTable, 'p1', {});
  assert.deepEqual(forP1Showdown.state.hands.p2, ['7c', '2h']);
});

test('Step 8: protocol sanitizers reject malformed/malicious held, arrange, and loose-thing payloads', () => {
  // Held summary validation
  assert.equal(sanitizeHeldSummary(null), null);
  assert.equal(sanitizeHeldSummary({ id: '__proto__', label: 'Mug' }), null);
  assert.deepEqual(sanitizeHeldSummary({ id: 'mug-1', label: '  \x00Blue\nMug  ', twoHanded: 1, color: '#2266aa' }), {
    id: 'mug-1',
    label: 'BlueMug',
    twoHanded: false,
    color: '#2266aa',
  });
  const validHeld = sanitizeHeldSummary({ id: 'mug-1', label: 'Blue\x07Mug', twoHanded: true, kind: 'cup', color: '#2266aa' });
  assert.deepEqual(validHeld, { id: 'mug-1', label: 'BlueMug', twoHanded: true, kind: 'cup', color: '#2266aa' });

  const t = quantizeTransform({ roomId: 'living', x: 1, z: 2, held: validHeld });
  assert.deepEqual(t.held, validHeld);
  assert.equal('held' in quantizeTransform({ roomId: 'living', x: 1, z: 2, held: { id: 'bad/id', label: 'X' } }), false);

  // Room arrange validation
  assert.equal(sanitizeRoomArrangeSync({ roomId: 'living', place: 'home', room: 'living', kind: 'home.arrange', layout: null }), null);
  assert.equal(
    sanitizeRoomArrangeSync({
      roomId: 'living',
      place: 'home',
      room: 'living',
      kind: 'home.arrange',
      layout: { w: 6, d: 6, pieces: Array.from({ length: 129 }, (_, i) => ({ key: `p${i}`, of: 'chair', x: 0, z: 0, w: 0.5, d: 0.5, h: 0.8 })) },
    }),
    null,
  );
  assert.equal(
    sanitizeRoomArrangeSync({
      roomId: 'living',
      place: 'home',
      room: 'living',
      kind: 'home.nudge',
      nudge: { key: 'table', x: Number.NaN, z: 1 },
    }),
    null,
  );
  const okArr = sanitizeRoomArrangeSync({
    roomId: 'living',
    place: 'home',
    room: 'living',
    kind: 'home.arrange',
    rev: 3,
    layout: { w: 8, d: 7, pieces: [{ key: 't1', of: 'table', x: 1.5, z: -0.5, w: 1.4, d: 0.8, h: 0.75, turn: 90 }] },
  });
  assert.equal(okArr.layout.pieces.length, 1);

  // Loose thing validation & velocity clamping
  assert.equal(sanitizeLooseThingSync({ roomId: 'living', id: 'mug1', action: 'throw', x: Number.POSITIVE_INFINITY, z: 0 }), null);
  assert.equal(sanitizeLooseThingSync({ roomId: 'living', id: '__proto__', action: 'settle', x: 0, z: 0 }), null);
  const okThing = sanitizeLooseThingSync({ roomId: 'living', id: 'mug1', action: 'throw', x: 1, y: 1.2, z: -0.5, vx: 999, vy: -999, vz: 2 });
  assert.equal(okThing.vx, 25);
  assert.equal(okThing.vy, -25);
  assert.equal(okThing.vz, 2);
});

test('Step 8: room-scoped broadcast and late-joiner sync for held items, room arrangements, and loose things', async () => {
  const srv = createWorldServer({
    worldName: 'Physics Sync House',
    inviteCode: 'sync-code',
    maxPlayers: 4,
    bindMode: 'local',
    port: 0,
    adultEnabled: false,
    enabledRooms: ['living', 'kitchen'],
  });
  const port = await srv.listen(0, '127.0.0.1');
  const wsUrl = `ws://127.0.0.1:${port}/ws`;
  const join = async (name) => {
    const c = await openWs(wsUrl);
    c.ws.send(
      JSON.stringify({
        type: 'hello',
        confirmedAdult18: true,
        confirmedHostTrust: true,
        inviteCode: 'sync-code',
        card: { name, pronouns: 'they', wearMode: 'clothed' },
      }),
    );
    await c.nextMsg((m) => m.type === 'welcome');
    return c;
  };
  let a, b, c, late;
  try {
    a = await join('Alice');
    b = await join('Bob');
    c = await join('Carol');
    // Put Carol in kitchen (isolated from living)
    c.ws.send(JSON.stringify({ type: 'transform', roomId: 'kitchen', x: 0, z: 0, yawRad: 0 }));
    await c.nextMsg((m) => m.type === 'room_peers' && m.roomId === 'kitchen');

    // Held-item transform reaches same-room peer Bob
    a.ws.send(
      JSON.stringify({
        type: 'transform',
        roomId: 'living',
        x: 1,
        z: 1,
        yawRad: 0,
        held: { id: 'mug-1', label: 'Coffee Mug', twoHanded: false, kind: 'cup' },
      }),
    );
    const pt = await b.nextMsg((m) => m.type === 'peer_transform' && m.transform.held?.id === 'mug-1');
    assert.equal(pt.transform.held.label, 'Coffee Mug');

    // Room arrangement broadcast reaches Bob
    a.ws.send(
      JSON.stringify({
        type: 'room_arrange_sync',
        roomId: 'living',
        place: 'home',
        room: 'living',
        kind: 'home.arrange',
        rev: 1,
        layout: { w: 7, d: 6, pieces: [{ key: 'desk', of: 'desk', x: 1, z: -1, w: 1.2, d: 0.6, h: 0.75, turn: 0 }] },
      }),
    );
    const arrMsg = await b.nextMsg((m) => m.type === 'room_arrange_sync');
    assert.equal(arrMsg.arrange.rev, 1);

    // Loose thing broadcast reaches Bob
    a.ws.send(
      JSON.stringify({
        type: 'thing_physics_sync',
        roomId: 'living',
        id: 'apple-1',
        action: 'settle',
        x: 2.1,
        y: 0.05,
        z: 0.4,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0.5,
      }),
    );
    const thMsg = await b.nextMsg((m) => m.type === 'thing_physics_sync');
    assert.equal(thMsg.thing.id, 'apple-1');

    // Late joiner Dave in living receives latest arrangement & settled loose thing immediately
    late = await join('Dave');
    const lateArr = await late.nextMsg((m) => m.type === 'room_arrange_sync');
    const lateThing = await late.nextMsg((m) => m.type === 'thing_physics_sync');
    assert.equal(lateArr.arrange.layout.pieces[0].key, 'desk');
    assert.equal(lateThing.thing.id, 'apple-1');

    // Carol in kitchen must NOT have received living room arrange/thing messages
    await assert.rejects(() => c.nextMsg((m) => m.type === 'room_arrange_sync' || m.type === 'thing_physics_sync', 200));
  } finally {
    for (const sock of [a, b, c, late]) sock?.ws?.close();
    await srv.close();
  }
});
