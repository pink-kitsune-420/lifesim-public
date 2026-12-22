import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);

test('the web distribution includes the project and bundled font licenses', async ({ request }) => {
  const license = await request.get('/licenses/lifesim.txt');
  expect(await license.text()).toBe(readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'));
  const notice = await request.get('/licenses/NOTICE.txt');
  expect(await notice.text()).toBe(readFileSync(new URL('../NOTICE', import.meta.url), 'utf8'));
  const notices = await request.get('/licenses/dependencies.md');
  const text = await notices.text();
  for (const entry of ['@fontsource/atkinson-hyperlegible/400.css', '@fontsource-variable/literata/opsz.css']) {
    expect(text).toContain(readFileSync(join(dirname(require.resolve(entry)), 'LICENSE'), 'utf8').trim());
  }
});
