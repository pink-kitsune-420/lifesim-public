import { readFile } from 'node:fs/promises';
import { closeView, expect, openView, person, test } from './fixtures';

test('a local playtest records roleplay inputs, world events and model replies only while enabled', async ({ page, fake }) => {
  await page.goto('/');
  const recorder = page
    .locator('details')
    .filter({ has: page.locator('summary').filter({ hasText: /^Playtest recorder/ }) })
    .first();
  await recorder.locator('summary').first().click();
  const enable = page.getByLabel('Record this playtest');
  await expect(enable).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Download playtest log' })).toBeDisabled();
  await enable.check();
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  const game = () =>
    page.evaluate(() => {
      const g = (window as any).lifesim.session.game;
      return [g.world.time, g.log.length, g.player.location];
    });
  const initial = await game();
  await openView(page, 'ai');
  await page.locator('details.mods-fold > summary').click();
  const secret = page.getByLabel('API key', { exact: true });
  await secret.fill('observer-test-private-setting');
  await secret.fill('');
  await closeView(page);
  expect(await game()).toEqual(initial);
  await page.getByRole('button', { name: 'All actions…', exact: true }).click();
  await page.locator('#act-q').fill('Bean & Bloom');
  await page.locator('.rows .opt:enabled').first().click();
  const pop = await person(page, /barista with paint/i);
  await pop.getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.said').first()).toBeVisible();
  const line = 'Did you paint those chairs?';
  await dialog.locator('input[type=text]').fill(line);
  await dialog.locator('form.say button[type="submit"]').click();
  await expect(dialog.locator('.said').filter({ hasText: line })).toBeVisible();
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await page.getByRole('button', { name: 'Stop playtest recording' }).click();
  await openView(page, 'debug');
  await recorder.locator('summary').first().click();
  await expect(enable).not.toBeChecked();
  await page.getByText('Recent dialogue', { exact: true }).click();
  await expect(recorder.getByText(line, { exact: false })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download playtest log' }).click();
  const raw = await readFile((await (await download).path())!, 'utf8');
  expect(raw).not.toContain('observer-test-private-setting');
  const parsed = JSON.parse(raw);
  expect(parsed.format).toBe('lifesim-play-observer');
  const rows = parsed.records as { id: number; kind: string; data: any }[];
  expect(rows.map((r) => r.id)).toEqual(rows.map((_, i) => i + 1));
  expect(rows.some((r) => r.kind === 'checkpoint' && r.data.world.playerId === 'player')).toBe(true);
  expect(rows.some((r) => r.kind === 'ui.input' && r.data.value === 'Bean & Bloom')).toBe(true);
  const typed = rows.find((r) => r.kind === 'action' && r.data.input === line);
  expect(typed).toBeTruthy();
  expect(rows.some((r) => r.kind === 'action.result' && r.data.action === typed!.id && r.data.ok)).toBe(true);
  expect(rows.some((r) => r.kind === 'event' && r.data.type === 'talk.line' && r.data.data.line.text === line)).toBe(true);
  expect(rows.some((r) => r.kind === 'ai.response' && r.data.ok && r.data.purpose === 'reply' && r.data.text)).toBe(true);
  const reply = rows.find((r) => r.kind === 'ai.response' && r.data.purpose === 'reply')!;
  expect(rows.find((r) => r.id === reply.data.request)).toMatchObject({ kind: 'ai.request', data: { purpose: 'reply', target: 'mara' } });
  expect(fake.requests.length).toBeGreaterThan(0);
  await page.reload();
  await recorder.locator('summary').first().click();
  await expect(enable).not.toBeChecked();
  await expect(recorder.getByText(rows.length + ' records')).toBeVisible();
  await page.getByRole('button', { name: 'Clear log and stop' }).click();
  await page.reload();
  await recorder.locator('summary').first().click();
  await expect(recorder.getByText('0 records')).toBeVisible();
});
