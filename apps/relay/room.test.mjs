import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRelay } from './server.mjs';
test('match-scoped seats reject old invitations, wrong versions and turns; retried moves receive the original receipt', async () => {
  let now = 10000;
  const relay = createRelay({ now: () => now });
  await new Promise((r) => relay.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + relay.address().port;
  const send = (path, b, token) =>
    fetch(base + path, {
      method: b ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + (token ?? ''), 'Content-Type': 'application/json' },
      ...(b ? { body: JSON.stringify(b) } : {}),
    });
  try {
    const board = { definition: 'american-checkers', version: 1, revision: 0, turn: 'host', board: '.'.repeat(64), moves: [], result: null };
    assert.equal((await send('/rooms', { ...board, definition: 'ext-harbour-repair', program: [['halt']] })).status, 400);
    const room = await (await send('/rooms', { ...board, journal: 'host journal', settings: {}, save: 'my life' })).json();
    assert.match(room.guestPath, /^\/join\/[\w-]{32}$/);
    const preview = () => fetch(base + room.guestPath, { redirect: 'manual' });
    const unopened = await preview();
    assert.equal(unopened.status, 302);
    assert.equal(unopened.headers.get('Location'), '/#seat=' + [room.id, room.invite, board.definition, board.version].join('.'));
    const call = (r, b, key) => send('/rooms/' + room.id + '/' + r, b, key);
    const agreement = { definition: board.definition, version: 1 };
    assert.equal((await call('join', { ...agreement, version: 2 }, room.invite)).status, 409);
    const guest = (await (await call('join', agreement, room.invite)).json()).seat;
    assert.equal((await call('join', agreement, room.invite)).status, 410);
    assert.equal((await preview()).headers.get('Location'), '/#room=' + room.id);
    const order = { ...agreement, id: 'turn1', expected: 1, move: { from: 8, to: 26 } };
    assert.equal((await call('move', order, guest)).status, 409);
    assert.equal((await call('host', null, guest)).status, 403);
    assert.equal((await call('move', order, room.watch)).status, 403);
    for (const path of ['/saves', '/settings', '/journal', '/dialogue', '/api/kv', '/api/ai'])
      assert.equal((await send(path, null, guest)).status, 404);
    const snapshot = await (await call('view', null, guest)).json();
    assert.deepEqual(
      Object.keys(snapshot).sort(),
      ['definition', 'version', 'revision', 'turn', 'board', 'moves', 'result', 'closed', 'hostOnline', 'guest', 'pending'].sort(),
    );
    const v = { ...board, revision: 1, turn: 'guest', moves: [order.move] };
    await call('publish', { view: v }, room.host);
    assert.equal((await call('move', { ...order, version: 2 }, guest)).status, 409);
    assert.equal((await call('move', order, guest)).status, 202);
    assert.equal((await (await call('move', order, guest)).json()).id, 'turn1');
    await call('publish', { view: { ...v, revision: 2 }, receipt: { id: 'turn1', ok: true } }, room.host);
    const replay = await (await call('move', order, guest)).json();
    assert.equal(replay.status, 'accepted');
    assert.equal(replay.revision, 2);
    now += 9000;
    assert.equal((await (await call('view', null, guest)).json()).hostOnline, false);
    await call('close', {}, room.host);
    assert.equal((await (await call('view', null, guest)).json()).closed, true);
    assert.equal((await call('move', order, guest)).status, 410);
    now += 7 * 3600 * 1000;
    assert.equal((await call('view', null, guest)).status, 410);
  } finally {
    await new Promise((r) => relay.close(r));
  }
});

test('relay persists optional sanitized PvP tabletop rules on room creation and view', async () => {
  const relay = createRelay();
  await new Promise((r) => relay.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + relay.address().port;
  try {
    const board = {
      definition: 'standard-chess',
      version: 1,
      revision: 0,
      turn: 'host',
      board: '.'.repeat(64),
      moves: [],
      result: null,
    };
    const res = await fetch(base + '/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...board,
        rules: { disablePvpAutoplay: true, disablePvpHints: true, turnClockSec: 60, timeoutPolicy: 'forfeit' },
      }),
    });
    assert.equal(res.status, 201);
    const room = await res.json();
    assert.deepEqual(room.rules, { disablePvpAutoplay: true, disablePvpHints: true, turnClockSec: 60, timeoutPolicy: 'forfeit' });
    const viewRes = await fetch(base + '/rooms/' + room.id + '/view', { headers: { Authorization: 'Bearer ' + room.watch } });
    assert.equal(viewRes.status, 200);
    const v = await viewRes.json();
    assert.deepEqual(v.rules, room.rules);
  } finally {
    await new Promise((r) => relay.close(r));
  }
});
