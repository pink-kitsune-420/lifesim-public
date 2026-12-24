import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Replica, type Batch, type SaveFile } from '@lifesim/engine';
import { Life } from './life';
import { createWorldServer } from './server.mjs';

type Msg = Record<string, any>;
const WREN = { name: 'Wren Hale', pronouns: 'she', age: 27 };
const ADA = { name: 'Ada Lund', pronouns: 'they', age: 31 };

/** Someone's browser: a connection and their own copy of the world. */
class Guest {
  readonly inbox: Msg[] = [];
  private waiting: { is: (m: Msg) => boolean; go: (m: Msg) => void }[] = [];
  copy: Replica | null = null;
  who = '';
  token = '';
  private n = 0;
  private constructor(
    readonly ws: WebSocket,
    private readonly life: Life,
  ) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Msg;
      if (m.type === 'life_state') {
        this.who = m.who;
        this.token = m.token ?? this.token;
        this.copy = new Replica(life.content, m.save as SaveFile, m.who);
      } else if (m.type === 'life_batch') for (const b of m.batches as Batch[]) this.copy!.receive(b);
      const i = this.waiting.findIndex((w) => w.is(m));
      if (i >= 0) this.waiting.splice(i, 1)[0]!.go(m);
      else this.inbox.push(m);
    });
  }
  static async open(port: number, life: Life, hello: Msg = {}): Promise<Guest> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const g = new Guest(ws, life);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    g.send({ type: 'hello', confirmedAdult18: true, confirmedHostTrust: true, card: { name: 'Guest' }, ...hello });
    await g.next('welcome');
    return g;
  }
  send(m: Msg) {
    this.ws.send(JSON.stringify(m));
  }
  next(type: string, is: (m: Msg) => boolean = () => true): Promise<Msg> {
    const match = (m: Msg) => m.type === type && is(m);
    const i = this.inbox.findIndex(match);
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0]!);
    return new Promise((res, rej) => {
      const late = setTimeout(() => rej(new Error(`No ${type} came.`)), 5000);
      this.waiting.push({ is: match, go: (m) => (clearTimeout(late), res(m)) });
    });
  }
  async begin(player: Msg) {
    this.send({ type: 'life_begin', player });
    await this.next('life_state');
  }
  async act(key: string) {
    const n = ++this.n;
    this.send({ type: 'life_do', n, deed: { key } });
    return (await this.next('life_done', (m) => m.n === n)).result as { ok: boolean; reason?: string; until?: number };
  }
  close() {
    return new Promise((res) => {
      this.ws.addEventListener('close', res, { once: true });
      this.ws.close();
    });
  }
}
const soon = async (is: () => boolean, what: string) => {
  for (let i = 0; i < 250; i++) {
    if (is()) return;
    await new Promise((res) => setTimeout(res, 20));
  }
  assert.fail(`${what} never happened.`);
};
/** The same world, as seen from the same seat. */
const agree = (guest: Guest, life: Life) => {
  const theirs = new Replica(life.content, life.state(), guest.who).game.world;
  assert.deepEqual(guest.copy!.game.world, theirs);
};

test('two people live in one world, which is still there after the server has been away', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lifesim-world-'));
  const file = path.join(dir, 'world.json');
  try {
    const life = new Life({ world: 'aldermere', file, seed: 5 });
    const server = createWorldServer({ port: 0, aiCompanionCount: 0, dayLengthMinutes: 60, life });
    const port = await server.listen(0, '127.0.0.1');
    const info = (await (await fetch(`http://127.0.0.1:${port}/api/world/info`)).json()) as Msg;
    assert.equal(info.life.setting, 'aldermere');

    const wren = await Guest.open(port, life);
    await wren.next('life_needed');
    wren.send({ type: 'life_begin', player: { ...WREN, age: 12 } });
    assert.match((await wren.next('life_refused')).message, /18/);
    await wren.begin(WREN);
    const ada = await Guest.open(port, life);
    await ada.begin(ADA);
    assert.notEqual(wren.who, ada.who);
    assert.equal((await wren.next('peer_who')).name, ADA.name);

    // What one does, the other sees.
    const door = ada.copy!.game.options().find((o) => o.category === 'Travel' && o.enabled && o.minutes >= 5)!;
    const went = await ada.act(door.key);
    assert.equal(went.ok, true);
    assert.ok(went.until);
    await soon(() => !!wren.copy!.game.char(ada.who).activity, 'Ada setting off');
    assert.equal((await ada.act(door.key)).ok, false);

    // Something done in one's own copy goes through as well, but nobody can touch another's life.
    const { change } = wren.copy!.change((g) => g.setFlag(wren.who, 'mark', 'hers'));
    wren.send({ type: 'life_change', change });
    const at = { place: life.state().world.characters[wren.who]!.location, room: null, x: 3, z: 4, yaw: 0 };
    wren.send({ type: 'life_change', change: wren.copy!.change((g) => g.emit('world.position', at)).change });
    const theft = wren.copy!.change((g) => g.setFlag(ada.who, 'mark', 'stolen')).change;
    wren.send({ type: 'life_change', change: theft });
    await soon(() => wren.copy!.unanswered === 0 && ada.copy!.game.char(wren.who).flags.mark === 'hers', 'the mark');
    assert.deepEqual(wren.copy!.game.world.flags.worldPosition, at);
    assert.deepEqual(ada.copy!.game.world.seats![wren.who]!.worldPosition, at);
    assert.equal(ada.copy!.game.char(ada.who).flags.mark, undefined);
    assert.equal(wren.copy!.game.char(ada.who).flags.mark, undefined);

    // With both of them busy nobody has to wait for the clock; once one is done it runs as it always does.
    const wait = wren.copy!.game.options().find((o) => o.actionId === 'core-life.wait' && o.enabled && o.minutes >= 5)!;
    const from = life.time!;
    assert.equal((await wren.act(wait.key)).ok, true);
    await soon(() => !life.busy(wren.who) || !life.busy(ada.who), 'one of them being done');
    assert.ok(life.time! >= from + 4);
    for (const g of [wren, ada]) g.send({ type: 'life_stop' });
    await soon(() => !wren.copy!.game.char(ada.who).activity && !ada.copy!.game.char(wren.who).activity, 'both of them stopping');
    agree(wren, life);
    agree(ada, life);

    // One leaves, and nothing happens to them.
    await ada.close();
    await soon(() => !wren.copy!.game.players().includes(ada.who), 'Ada leaving');
    const [before, token, me] = [structuredClone(wren.copy!.game.char(ada.who).stats), wren.token, wren.who];
    const t = life.time!;
    await server.close();
    assert.ok(!readFileSync(file, 'utf8').includes(token), 'the secret itself is never written down');

    const again = new Life({ file });
    assert.equal(again.time, t);
    const second = createWorldServer({ port: 0, aiCompanionCount: 0, life: again });
    const port2 = await second.listen(0, '127.0.0.1');
    const back = await Guest.open(port2, again, { lifeToken: token });
    await back.next('life_state');
    assert.equal(back.who, me);
    assert.equal(back.copy!.game.char(me).flags.mark, 'hers');
    assert.deepEqual(back.copy!.game.char(ada.who).stats, before);

    // The same life opened twice: the second takes over.
    const twice = await Guest.open(port2, again, { lifeToken: token });
    await twice.next('life_state');
    assert.match((await back.next('kicked')).message, /somewhere else/);
    assert.deepEqual(twice.copy!.game.players(), [me]);
    await second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('says plainly which worlds there are', () => {
  assert.throws(() => new Life({ world: 'atlantis' }), /There is: .*city/);
  assert.equal(new Life({ world: 'town' }).setting, 'town');
});
