import type { Page, Route } from '@playwright/test';
import { expect, person, test, watchErrors } from './fixtures';

// T-804: play on your phone. The desktop app's phone access (apps/desktop/src-tauri/src/remote.rs, tested in Rust)
// is emulated here: the page marked as a remote copy, the PC's save folder behind /api/kv, the AI relay at /ai/v1.
const CODE = '0123456789abcdef0123456789abcdef';

interface Pc {
  files: Map<string, string>;
  ai: { path: string; auth: string | null }[];
}

async function emulatePc(page: Page): Promise<Pc> {
  const pc: Pc = { files: new Map(), ai: [] };
  // The page, marked as served by phone access.
  await page.route(
    (url) => url.pathname === '/' || url.pathname === '/index.html',
    async (route) => {
      const res = await route.fetch();
      const html = (await res.text()).replace('</head>', '<meta name="lifesim-remote" content="1" /></head>');
      await route.fulfill({ response: res, body: html });
    },
  );
  await page.route('**/api/kv/*', async (route: Route) => {
    const req = route.request();
    if (req.headers().authorization !== `Bearer ${CODE}`) return route.fulfill({ status: 401, json: { error: 'not paired' } });
    const b = req.postDataJSON() as Record<string, unknown>;
    const op = new URL(req.url()).pathname.split('/').at(-1);
    if (op === 'get') return route.fulfill({ json: { value: pc.files.get(b.key as string) ?? null } });
    if (op === 'set') for (const [k, v] of b.entries as [string, string][]) pc.files.set(k, v);
    if (op === 'del') for (const k of b.keys as string[]) pc.files.delete(k);
    if (op === 'keys') return route.fulfill({ json: { keys: [...pc.files.keys()].filter((k) => k.startsWith(b.prefix as string)).sort() } });
    return route.fulfill({ json: {} });
  });
  // The PC's model server, through the relay.
  await page.route('**/ai/v1/**', async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    pc.ai.push({ path, auth: req.headers().authorization ?? null });
    if (path.endsWith('/models')) return route.fulfill({ json: { data: [{ id: 'fake-9b', status: { value: 'loaded' } }] } });
    const body = req.postDataJSON() as { response_format?: { json_schema?: { name?: string } } };
    const content =
      body.response_format?.json_schema?.name === 'suggest'
        ? { suggest: ['Do you like it here?', 'Nice plants.', 'Busy morning?'], suggest_as: ['ask', 'chat', 'ask'] }
        : { say: 'Morning! Nice to see a new face.', tone: 'friendly', intent: 'chat', do: 'none', wish: '', heard: 'chat' };
    return route.fulfill({ json: { model: 'fake-9b', choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] } });
  });
  return pc;
}

const lock = (pc: Pc) => JSON.parse([...pc.files.entries()].find(([k]) => k.startsWith('lock:'))?.[1] ?? 'null') as { owner: string } | null;
const device = (page: Page) => page.evaluate(() => (globalThis as unknown as { lifesim: { session: { device: string } } }).lifesim.session.device);

test('a phone pairs, plays a life saved on the PC with the AI through it, and hands it back and forth', async ({ page }) => {
  const errors = watchErrors(page, [/401/]);
  const pc = await emulatePc(page);

  // Not paired: it says how, and won't start a life it couldn't save.
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Connect to your PC' })).toBeVisible();
  await expect(page.getByText(/isn't paired with your PC yet/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start a new life' })).toBeDisabled();

  // The link from the desktop app pairs it, and the code leaves the address bar.
  await page.goto(`/#pair=${CODE}`);
  await expect(page.getByRole('heading', { name: 'Connect to your PC' })).toHaveCount(0);
  expect(page.url()).not.toContain('pair=');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await page.evaluate(() =>
    (globalThis as unknown as { lifesim: { session: { perform(k: string): Promise<unknown> } } }).lifesim.session.perform(
      'core-life.travel||walk:oldtown.cafe',
    ),
  );

  // Talking: the line and the suggestions come from the PC's model, asked through the relay with the pairing code.
  await (await person(page, /barista with paint/i)).getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Morning! Nice to see a new face.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Do you like it here?' })).toBeVisible();
  expect(pc.ai.some((c) => c.path === '/ai/v1/chat/completions')).toBe(true);
  expect(pc.ai.every((c) => c.auth === `Bearer ${CODE}`)).toBe(true);
  await page.screenshot({ path: `test-results/screens/phone-play-${test.info().project.name}.png` });

  // Saved on the PC, as this device's.
  await expect.poll(() => lock(pc)?.owner).toBe(await device(page));
  expect([...pc.files.keys()].some((k) => k.startsWith('slot:'))).toBe(true);

  // The PC opens the same life: the phone notices on its own, stops, and offers to take it back.
  const before = pc.files.get([...pc.files.keys()].find((k) => k.startsWith('state:'))!);
  pc.files.set(
    [...pc.files.keys()].find((k) => k.startsWith('lock:'))!,
    JSON.stringify({ owner: 'the-pc', at: new Date().toISOString() }),
  );
  const taken = page.getByRole('alertdialog', { name: 'Playing on another device' });
  await expect(taken).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `test-results/screens/phone-takeover-${test.info().project.name}.png` });
  // Nothing it does now is saved over the PC's game.
  await page.evaluate(() =>
    (globalThis as unknown as { lifesim: { session: { perform(k: string): Promise<unknown> } } }).lifesim.session.perform(
      'core-life.travel||walk:riverside.park',
    ),
  );
  expect(pc.files.get([...pc.files.keys()].find((k) => k.startsWith('state:'))!)).toBe(before);
  expect(lock(pc)?.owner).toBe('the-pc');

  await taken.getByRole('button', { name: 'Take it back' }).click();
  await expect(taken).toHaveCount(0);
  await expect.poll(() => lock(pc)?.owner).toBe(await device(page));

  // Closed and opened again: the life is still there, from the PC.
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  await expect(page.getByText('Bean & Bloom').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('the desktop app: turning phone access on shows a QR code and a link per network', async ({ page }) => {
  // Stands in for the desktop app's commands (saves in memory, phone access answering with example addresses).
  await page.addInitScript(() => {
    const files = new Map<string, string>();
    const calls: [string, unknown][] = [];
    let on = false;
    const info = {
      port: 5179,
      links: [
        { label: 'Tailscale', url: 'http://pc.tailnet.example:5179/#pair=0123456789abcdef0123456789abcdef' },
        { label: 'Wi-Fi', url: 'http://pc.home.example:5179/#pair=0123456789abcdef0123456789abcdef' },
      ],
    };
    const w = window as unknown as Record<string, unknown>;
    w.phoneCalls = calls;
    w.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
        calls.push([cmd, args]);
        switch (cmd) {
          case 'kv_get':
            return files.get(args.key as string) ?? null;
          case 'kv_set_many':
            for (const [k, v] of args.entries as [string, string][]) files.set(k, v);
            return null;
          case 'kv_del_many':
            for (const k of args.keys as string[]) files.delete(k);
            return null;
          case 'kv_keys':
            return [...files.keys()].filter((k) => k.startsWith(args.prefix as string)).sort();
          case 'phone_status':
            return on ? info : null;
          case 'phone_start':
            on = true;
            return info;
          case 'phone_stop':
            on = false;
            return null;
        }
        throw new Error(`unknown command ${cmd}`);
      },
    };
  });
  await page.goto('/');
  await page.getByText('Play on your phone').click();
  await page.getByRole('button', { name: 'Turn on phone access' }).click();
  // The AI relay goes to the model server this game uses.
  const started = await page.evaluate(
    () => ((window as unknown as { phoneCalls: [string, unknown][] }).phoneCalls.find((c) => c[0] === 'phone_start') ?? [])[1],
  );
  expect(started).toEqual({ aiEndpoint: 'http://127.0.0.1:8080/v1', aiKey: '', imgEndpoint: '' });
  const qr = page.getByRole('img', { name: 'QR code for the Tailscale link' });
  await expect(qr).toBeVisible();
  await expect(qr.locator('svg')).toBeVisible();
  await expect(page.getByText('http://pc.tailnet.example:5179/#pair=')).toBeVisible();
  await expect(page.getByText('Tailscale encrypts the connection.')).toBeVisible();
  await page.screenshot({ path: `test-results/screens/phone-access-${test.info().project.name}.png`, fullPage: false });
  await page.getByRole('radio', { name: 'Wi-Fi' }).click();
  await expect(page.getByRole('img', { name: 'QR code for the Wi-Fi link' })).toBeVisible();
  await expect(page.getByText('http://pc.home.example:5179/#pair=')).toBeVisible();
  await expect(page.getByText(/On Wi-Fi the connection isn't encrypted/)).toBeVisible();
  await page.getByRole('button', { name: 'Turn off phone access' }).click();
  await expect(page.getByRole('button', { name: 'Turn on phone access' })).toBeVisible();
});
