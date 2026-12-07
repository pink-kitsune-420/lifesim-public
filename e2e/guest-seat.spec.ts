import { fork } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from './fixtures';

test('a guest captures, disconnects, rejoins, retries and finishes the same match', async ({ page, browser, fake }, info) => {
  fake.down = true;
  await page.goto('/');
  const proc = fork('apps/relay/server.mjs', [], {
    env: { ...process.env, ROOM_PORT: '0', ROOM_HOST_ORIGIN: new URL(page.url()).origin },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const [{ port }] = await once(proc, 'message');
  const relay = 'http://127.0.0.1:' + port;
  const guestContext = await browser.newContext({
    viewport: info.project.name === 'mobile' ? { width: 360, height: 640 } : { width: 1024, height: 768 },
  });
  try {
    await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
    await page.getByRole('button', { name: /^Talk to .*barista/i }).click();
    const dlg = page.locator('.dialog');
    await dlg.locator('summary').filter({ hasText: 'Shared activities' }).click();
    await dlg.getByRole('button', { name: /^Play checkers/ }).click();
    await dlg.getByRole('button', { name: /Play the board/ }).click();
    // Three-piece fixture. The guest has a forced double capture after e3–d4.
    await page.evaluate(() => {
      const s = (window as any).lifesim.session,
        g = s.game,
        m = g.world.flags['activities.match'];
      const cells = Array(64).fill('.');
      cells[8] = 'b';
      cells[17] = 'r';
      cells[44] = 'r';
      g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, board: cells.join('') } });
      s.version++;
    });
    await dlg.getByRole('button', { name: 'Invite guest…' }).click();
    await dlg.getByLabel('Private relay address').fill(relay);
    await dlg.getByRole('button', { name: 'Create private invitation' }).click();
    const url = await dlg.getByLabel('Guest invitation').inputValue();
    await dlg.getByRole('button', { name: 'Copy player link' }).click();
    await expect(dlg.getByRole('status').filter({ hasText: /copied|Link selected/i })).toBeVisible();
    const invitation = new URL(url);
    expect(invitation.pathname).toMatch(/^\/join\/[\w-]{32}$/);
    expect(invitation.hash).toBe('');
    const preview = await page.request.get(url, { maxRedirects: 0 });
    expect(preview.status()).toBe(302);
    const [room, invite] = new URL(preview.headers().location!, relay).hash.slice(6).split('.');
    const legacy = new URL(relay);
    legacy.hash = new URLSearchParams({ room: room!, invite: invite!, rules: 'american-checkers', v: '2' }).toString();
    const guest = await guestContext.newPage();
    await guest.goto(legacy.href);
    await expect(guest.getByRole('status')).toContainText('Rules version mismatch');
    // A rejected link must leave the invitation available. Exercise both generations of guest link.
    legacy.hash = legacy.hash.replace('v=2', 'v=1').replaceAll('&', '&amp;');
    await guest.goto(info.project.name === 'mobile' ? legacy.href : url);
    await guest.reload();
    await expect(guest.getByRole('status')).toHaveText('Host’s turn');
    await dlg.getByRole('button', { name: 'e3 · Red checker' }).click();
    await dlg.getByRole('button', { name: 'd4 · Empty' }).click();
    await expect(guest.getByRole('status')).toHaveText('Your turn');
    // A heartbeat during a touch must leave the button under the player's finger.
    const checker = await guest.getByRole('button', { name: 'a7 · Black checker' }).elementHandle();
    for (let i = 0; i < 2; i++) await guest.waitForResponse((r) => r.url().endsWith('/view'));
    expect(await checker!.evaluate((button) => button.isConnected)).toBe(true);
    await guest.getByRole('button', { name: 'a7 · Black checker' }).click();
    // Cut the host connection after it saves the guest move but before the relay receives the receipt.
    let cut = true;
    const receiptSent = page.waitForRequest((r) => r.url().endsWith('/publish') && r.method() === 'POST' && r.postDataJSON().receipt?.ok === true);
    await page.route('**/publish', (r) => (cut && r.request().method() === 'POST' && r.request().postDataJSON().receipt ? r.abort() : r.continue()));
    const submitted = guest.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/move'));
    await guest.getByRole('button', { name: 'c5 · Empty' }).click();
    const order = (await submitted).postDataJSON();
    await receiptSent;
    await page.reload();
    await expect(guest.getByRole('status')).toContainText('Host disconnected', { timeout: 14000 });
    cut = false;
    await page.getByRole('button', { name: 'Resume private checkers table' }).click();
    await expect(guest.locator('#moves')).toContainText('2');
    await guest.getByRole('button', { name: 'Disconnect seat' }).click();
    await guest.close();
    await expect(dlg).toContainText('Guest disconnected');
    const again = await guestContext.newPage();
    await again.goto(url);
    await expect(again.locator('#moves')).toContainText('2');
    const receipt = await again.evaluate(async (order) => {
      const id = new URLSearchParams(location.hash.slice(1)).get('room')!;
      return (
        await fetch('/rooms/' + id + '/move', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + localStorage.getItem('seat.' + id), 'Content-Type': 'application/json' },
          body: JSON.stringify(order),
        })
      ).json();
    }, order);
    expect(receipt.status).toBe('accepted');
    await expect(again.getByRole('status')).toHaveText('Your turn', { timeout: 10000 });
    await again.getByRole('button', { name: 'c5 · Black checker' }).click();
    await again.getByRole('button', { name: 'e3 · Empty' }).click();
    await expect(again.getByRole('status')).toHaveText('Guest wins');
    expect(await page.evaluate(() => (window as any).lifesim.session.game.world.flags['activities.match'].moves.length)).toBe(3);
  } finally {
    await guestContext.close();
    proc.kill();
  }
});
