import { createWorldServer } from '../apps/world-server/server.mjs';
import { expect, test, watchErrors } from './fixtures';

type Page = import('@playwright/test').Page;

async function start(page: Page, mode: string) {
  await page.addInitScript((m) => localStorage.setItem('lifesim.worldViewMode.v1', m), mode);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
}

test('talk with a resident where you stand: bubbles, topics, and time to leave', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page, 'side-2d');
  await page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    s.game.advance(120);
    s.game.emit('move', { who: s.game.player.id, to: 'oldtown.cafe' });
    s.version++;
  });
  await page.keyboard.press('t');
  const chat = page.getByTestId('world-chat');
  await chat.getByRole('group', { name: 'Talk with someone here' }).getByRole('button', { name: 'barista' }).click();
  await expect(chat).toHaveAccessibleName(/^Talking with/);
  const bubbles = page.getByTestId('speech-bubbles');
  await expect(bubbles.locator('.bubble')).toHaveCount(1);

  await chat.getByRole('group', { name: 'Bring up', exact: true }).getByRole('button').first().click();
  const way = chat
    .getByRole('group', { name: /^Ways to bring up/ })
    .getByRole('button')
    .first();
  const words = (await way.textContent())!.trim();
  await way.click();
  await expect(bubbles.locator('.bubble.me')).toHaveText(words);
  await expect(chat.locator('.lines li')).toHaveCount(3);

  await chat.getByRole('button', { name: /Leave/ }).click();
  await expect(chat).toHaveCount(0);
  // Free to move again.
  const x = () => page.evaluate(() => (globalThis as any).lifesim.session.game.log.length);
  expect(await x()).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('two players in one room read each other’s bubbles', async ({ page, browser }) => {
  test.slow();
  const srv = createWorldServer({ worldName: 'Chat House', maxPlayers: 4, bindMode: 'local', port: 0, aiCompanionCount: 0 });
  const port = await srv.listen(0, '127.0.0.1');
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const other = await context.newPage();
  // The server tells everyone who is in which room whenever somebody walks into one.
  let together = false;
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(String(payload)) as { type: string; rooms?: Record<string, unknown[]> };
      if (msg.type === 'room_directory') together = Object.values(msg.rooms ?? {}).some((who) => who.length === 2);
    }),
  );
  try {
    for (const p of [page, other]) {
      await start(p, 'top-down');
      await p.evaluate(() => ((globalThis as any).lifesim.ui.multiplayerOpen = true));
      await p.getByTestId('mp-server-url').fill(`http://127.0.0.1:${port}`);
      await p.getByTestId('mp-inspect-btn').click();
      await p.getByTestId('mp-confirm-18').check();
      await p.getByTestId('mp-confirm-trust').check();
      await p.getByTestId('mp-connect-btn').click();
      await expect(p.getByTestId('mp-connect-btn')).toHaveCount(0);
      await p.evaluate(() => ((globalThis as any).lifesim.ui.multiplayerOpen = false));
    }
    // Someone who has only just connected isn't in the room yet, and doesn't hear what is said there.
    await expect.poll(() => together).toBe(true);
    await other.keyboard.press('t');
    await page.keyboard.press('t');
    const chat = page.getByTestId('world-chat');
    await chat.getByRole('checkbox', { name: /Roleplay/ }).check();
    await expect(chat.getByRole('group', { name: 'Bring up' }).getByRole('button').first()).toBeVisible();
    await chat.getByRole('textbox', { name: 'Say something' }).fill('*waves* Hello there');
    await chat.getByRole('button', { name: 'Say', exact: true }).click();

    for (const p of [page, other]) {
      await expect(p.getByTestId('world-chat').locator('.log li')).toContainText('Hello there');
      // Passers-by have bubbles of their own.
      const bubble = p.getByTestId('speech-bubbles').locator('.bubble').filter({ hasText: 'Hello there' });
      await expect(bubble.locator('em')).toHaveText('waves');
      await expect(bubble).toHaveCSS('visibility', 'visible');
    }
  } finally {
    await context.close();
    await srv.close();
  }
});
