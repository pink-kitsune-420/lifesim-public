import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('draw, generate through isolated image services and reopen the complete scene', async ({ page }) => {
  test.setTimeout(135000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto('./#scene-studio');
  await button('Ink').click();
  await label('Action').selectOption({ label: 'seated' });
  await button('Next frame').click();
  await button('◇ Add key').click();
  await expect(button('Frame 2 on track 1')).toBeVisible();
  await button('Draw').click();
  const pad = label('Drawing pad');
  await pad.click();
  const png = await pad.evaluate((el) => (el as HTMLCanvasElement).toDataURL().split(',')[1]!);
  await button('Save frame & clear').click();
  await pad.click({ position: { x: 55, y: 50 } });
  await button('Add to scene').click();
  await label('Attach to').selectOption('1');
  const calls: string[] = [];
  await page.route('https://studio.invalid/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    calls.push(path);
    if (path === '/v1/images/generations') {
      expect(request.headers().authorization).toBe('Bearer temp-key');
      expect(request.postDataJSON().model).toBe('gpt-image-1');
      expect(request.postDataJSON()).not.toHaveProperty('response_format');
      return route.fulfill({ json: { data: [{ b64_json: png }] } });
    }
    expect(request.headers()).not.toHaveProperty('authorization');
    if (path === '/sdapi/v1/img2img') {
      expect(request.postDataJSON().init_images[0].length).toBeGreaterThan(0);
      return route.fulfill({ json: { images: [png] } });
    }
    if (path === '/prompt') return route.fulfill({ json: { prompt_id: 'demo' } });
    if (path === '/history/demo') return route.fulfill({ json: { demo: { outputs: { out: { images: [{ filename: 'demo.png' }] } } } } });
    if (path === '/view') return route.fulfill({ contentType: 'image/png', body: Buffer.from(png, 'base64') });
    return route.abort();
  });
  for (const provider of ['openai', 'sdapi', 'comfyui']) {
    await button('AI art').click();
    await label('Image provider').selectOption(provider);
    await label('Server address').fill('https://studio.invalid' + (provider === 'openai' ? '/v1' : ''));
    await label('Use as').selectOption(provider === 'openai' ? 'sheet' : 'prop');
    if (provider === 'openai') {
      await label('API key').fill('temp-key');
      await label('Server address').fill('https://studio.invalid/v1/');
      await expect(label('API key')).toHaveValue('');
      await label('API key').fill('temp-key');
    } else if (provider === 'comfyui') await label('Checkpoint filename').fill('demo.safetensors');
    else {
      await page.getByRole('dialog').getByText('Draw', { exact: true }).click();
      await pad.click();
      await button('Generate').click();
      await page.getByLabel(/Send the drawing pad/).check();
    }
    await label('Describe the artwork').fill('Blue lantern');
    await button('Generate image').click();
    await expect(page.getByAltText('Artwork preview')).toBeVisible();
    await button('Add to scene').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  expect(calls).toEqual(['/v1/images/generations', '/sdapi/v1/img2img', '/prompt', '/history/demo', '/view']);
  await button('Import').click();
  await page
    .locator('dialog input[type=file]')
    .setInputFiles(['a', 'b'].map((name) => ({ name: name + '.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })));
  await button('Add to scene').click();
  await expect(label('Attach to')).toBeVisible();
  const download = page.waitForEvent('download');
  await button('Save').click();
  const file = await (await download).path();
  const text = await readFile(file, 'utf8');
  expect(text.includes('temp-key') || text.includes('studio.invalid')).toBe(false);
  const project = JSON.parse(text);
  expect(project.layers.map((l: { count: number }) => l.count)).toEqual([1, 1, 2, 4, 1, 1, 2]);
  expect(project.layers[2].parent).toEqual(1);
  expect(project.layers[0].keys[0].action).toEqual('seated');
  await button('Remove').click();
  await page.locator('header input[type=file]').setInputFiles(file);
  await expect(page.locator('.layer .pick')).toHaveCount(7);
  await button('Camera & scene').click();
  await label('Duration in frames').fill('3');
  await label('Duration in frames').press('Tab');
  await page.locator('summary', { hasText: 'Export' }).click();
  const zip = page.waitForEvent('download');
  await button('Scene sheets · ZIP').click();
  const bytes = await readFile(await (await zip).path());
  expect(bytes.includes(Buffer.from('animation.json'))).toBe(true);
  expect(bytes.includes(Buffer.from('sheet-001.png'))).toBe(true);
  expect(errors).toEqual([]);
});

test('motion drafts are private, validated, optional and reversible', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  let attempt = 0;
  await page.route('https://motion.invalid/v1/chat/completions', async (route) => {
    const sent = route.request().postDataJSON();
    expect(JSON.stringify(sent.messages)).not.toContain('Rowan');
    expect(JSON.stringify(sent.messages)).not.toContain('data:image/');
    const key = { frame: 0, x: 39, y: 86, angle: 0, scale: 100, action: 'seated', face: 'happy' };
    const keys = [key, { ...key, frame: attempt++ === 0 ? 0 : 65, action: 'idle' }];
    return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ keys }) }, finish_reason: 'stop' }] } });
  });
  await page.goto('./#scene-studio');
  await button('AI motion').click();
  await page.getByLabel('Direction', { exact: true }).fill('Sit, then stand.');
  await page.getByLabel('Chat server').fill('https://motion.invalid/v1');
  await page.getByLabel('Chat model').fill('fake');
  await button('Draft motion').click();
  await expect(page.getByRole('alert')).toContainText('ascending');
  await button('Draft motion').click();
  await button('Apply motion').click();
  await expect(page.getByLabel('Action', { exact: true })).toHaveValue('seated');
  await button('Undo AI motion').click();
  await expect(page.getByLabel('Action', { exact: true })).toHaveValue('idle');
});

test('studio mixes a reusable look, previews changes and restores identical art', async ({ page }) => {
  test.setTimeout(100000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto('./?view=ink&look=Indigo%20Press#scene-studio');
  const stage = page.locator('.canvaswrap canvas:first-child');
  const hash = () =>
    stage.evaluate((el) => {
      const pixels = (el as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 1280, 720).data;
      let n = 0;
      for (let i = 0; i < pixels.length; i += 53) n = (n * 31 + pixels[i]!) | 0;
      return n;
    });
  // Kept pictures of plants sit on whole pixels, and browsers smooth edges in their own way from one drawing to the next.
  // So what should look the same is compared in blocks of 16 pixels: how far apart the most different one is.
  const view = () =>
    stage.evaluate((el) => {
      const { data } = (el as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 1280, 720);
      const sums = new Array<number>(80 * 45 * 3).fill(0);
      for (let i = 0; i < data.length; i++) {
        if (i % 4 === 3) continue;
        const px = i >> 2;
        sums[(Math.floor(px / 1280 / 16) * 80 + ((px % 1280) >> 4)) * 3 + (i % 4)]! += data[i]! / 256;
      }
      return sums;
    });
  const apart = (a: number[], b: number[]) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i]!)), 0);
  const SAME = 10;
  await expect(label('Scene art direction')).toHaveValue('Indigo Press');
  await expect.poll(hash).not.toBe(0);
  const before = await view();
  await button('Edit scene style').click();
  await label('Face source').selectOption('Anime Cel');
  await label('Finish').selectOption('duotone');
  await label('Style name').fill('Harbor print');
  await label('Style name').press('Tab');
  await label('Before and after').fill('45');
  await expect(page.getByAltText('Opening frame')).toBeVisible();
  const after = await view();
  expect(apart(before, after)).toBeGreaterThan(SAME * 2);
  const download = page.waitForEvent('download');
  await button('Save style').click();
  const file = await (await download).path();
  const look = JSON.parse(await readFile(file, 'utf8'));
  expect(look.render.eyeScale).toBe(1.38);
  expect(look.label).toBe('Harbor print');
  expect(look.finish.technique).toBe('duotone');
  expect(JSON.stringify(look).includes('data:image')).toBe(false);
  await button('Revert').click();
  expect(apart(await view(), before)).toBeLessThan(SAME);
  await button('Edit scene style').click();
  await label('Style file').setInputFiles(file);
  await expect(label('Style name')).toHaveValue('Harbor print');
  await button('Done').click();
  expect(apart(await view(), after)).toBeLessThan(SAME);
  await button('AI art').click();
  await page.getByText('Review style instructions').click();
  await expect(page.getByRole('dialog')).toContainText('indigo brush contours');
  await button('Close artwork').click();
  const sceneDownload = page.waitForEvent('download');
  await button('Save').click();
  const scene = await (await sceneDownload).path();
  await label('Scene art direction').selectOption('Pocket Arcade');
  await button('Edit scene style').click();
  const grid = label('Finish pixel size');
  await expect(grid).toHaveValue('2');
  const fine = await hash();
  await grid.selectOption('4');
  await expect.poll(hash).not.toBe(fine);
  const chunky = await hash();
  await grid.selectOption('1');
  await expect.poll(hash).not.toBe(chunky);
  await button('Done').click();
  await button('Edit scene style').click();
  await expect(grid).toHaveValue('1');
  await button('Done').click();
  await page.locator('header input[type=file]').setInputFiles(scene);
  await expect.poll(async () => apart(await view(), after)).toBeLessThan(SAME);
  expect(errors).toEqual([]);
});

test('each 2D drawing mode renders without WebGL and respects per-actor selection and export', async ({ page }) => {
  test.setTimeout(125000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (kind: string, ...args: unknown[]) {
        if (kind.includes('webgl')) throw Error('Unexpected WebGL construction');
        return Reflect.apply(original, this, [kind, ...args]);
      },
    });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto('./?view=paint&look=Modern%20Anime#scene-studio');
  await expect(button('Painted')).toHaveAttribute('aria-pressed', 'true');
  const hash = () =>
    page.locator('.canvaswrap canvas:first-child').evaluate((el) => {
      const pixels = (el as HTMLCanvasElement).getContext('2d')!.getImageData(220, 130, 490, 500).data;
      let n = 0;
      for (let i = 0; i < pixels.length; i += 31) n = (n * 31 + pixels[i]!) | 0;
      return n;
    });
  await expect.poll(hash).not.toBe(0);
  const distinct = new Set<number>();
  for (const name of ['Ink', 'Painted', 'Anime cel', 'Cut paper', 'Pixel art']) {
    await button(name).click();
    await expect(button(name)).toHaveAttribute('aria-pressed', 'true');
    distinct.add(await hash());
  }
  expect(distinct.size).toBe(5);
  const fine = await hash();
  await label('Pixel size').selectOption('4');
  await expect.poll(hash).not.toBe(fine);
  await button('Portrait').click();
  await expect(label('Portrait preview')).toBeVisible();
  await label('2D parts').selectOption({ label: 'Mariner' });
  await button('Full scene').click();
  await button('Mira').click();
  await expect(button('Painted')).toHaveAttribute('aria-pressed', 'true');
  await button('Cut paper').click();
  await button('Apply to cast').click();
  await button('Rowan').click();
  await expect(button('Cut paper')).toHaveAttribute('aria-pressed', 'true');
  await label('Action').selectOption('seated');
  await button('AI art').click();
  await expect(label('Drawing instructions')).toHaveValue('paper');
  await page.getByText('Review style instructions').click();
  await expect(page.getByRole('dialog')).toContainText('Cut paper collage');
  await button('Close artwork').click();
  await button('Camera & scene').click();
  await label('Duration in frames').fill('3');
  await label('Duration in frames').press('Tab');
  await button('Rowan').click();
  await button('Pixel art').click();
  const saved = page.waitForEvent('download');
  await button('Save').click();
  const source = await (await saved).path();
  const p = JSON.parse(await readFile(source, 'utf8'));
  expect(p.layers.map((l: { mode: string }) => l.mode)).toEqual(['pixel', 'paper']);
  await button('Painted').click();
  await page.locator('header input[type=file]').setInputFiles(source);
  await expect(button('Pixel art')).toHaveAttribute('aria-pressed', 'true');
  await expect(label('Pixel size')).toHaveValue('4');
  await expect(label('2D parts').locator('option:checked')).toHaveText('Mariner');
  await page.locator('summary', { hasText: 'Export' }).click();
  const zip = page.waitForEvent('download');
  await button('Layer sheets · ZIP').click();
  const bytes = await readFile(await (await zip).path());
  expect(bytes.includes(Buffer.from('"transparent": true'))).toBe(true);
  expect(bytes.includes(Buffer.from('sheet-001.png'))).toBe(true);
  await expect(page.locator('.status')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('vector designs redraw at portrait resolution and retain the original shot on export', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto('./?view=cel&look=Modern%20Anime&portrait=1&angle=32#scene-studio');
  const frame = label('Scene preview'),
    portrait = label('Portrait preview');
  const data = (target: typeof frame) => target.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const fingerprint = async () =>
    portrait.evaluate((el) => {
      const pixels = (el as HTMLCanvasElement).getContext('2d')!.getImageData(360, 90, 520, 450).data;
      let n = 0;
      for (let i = 0; i < pixels.length; i += 53) n = (31 * n + pixels[i]!) | 0;
      return n;
    });
  await expect(portrait).toBeVisible();
  await expect.poll(fingerprint).not.toBe(0);
  await expect(label('View')).toHaveValue('32');
  const shapes = new Set<number>();
  for (const design of ['Studio anime', 'Round cartoon', 'Graphic novel', 'Natural']) {
    await label('Character design').selectOption({ label: design });
    shapes.add(await fingerprint());
  }
  expect(shapes.size).toBe(4);
  await label('Scene art direction').selectOption({ label: 'Graphic Comic' });
  await expect(label('Character design')).toHaveValue('Natural');
  await button('Edit scene style').click();
  await page.getByText('Character proportions', { exact: true }).click();
  const prior = await fingerprint();
  await label('Cheek fullness').fill('0.86');
  await expect.poll(fingerprint).not.toBe(prior);
  const changed = await fingerprint();
  const saved = page.waitForEvent('download');
  await button('Save style').click();
  const source = await (await saved).path();
  expect(JSON.parse(await readFile(source, 'utf8')).shape.roundness).toBe(0.86);
  await button('Revert').click();
  await expect.poll(fingerprint).toBe(prior);
  await button('Edit scene style').click();
  await label('Style file').setInputFiles(source);
  await expect.poll(fingerprint).toBe(changed);
  await button('Done').click();
  const scene = await data(frame);
  expect((await data(portrait)) === scene).toBe(false);
  await page.locator('header summary').click();
  const png = page.waitForEvent('download');
  await button('Current frame · PNG').click();
  const bytes = await readFile(await (await png).path());
  expect(bytes.toString('base64') === scene.split(',')[1]).toBe(true);
  await button('Full scene').click();
  await expect(portrait).toBeHidden();
  expect((await data(frame)) === scene).toBe(true);
  expect(errors).toEqual([]);
});

test('swaps individual drawings and restores separate actor styles without changing the cast', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto('./?view=cel&angle=32&portrait=1&look=Modern%20Anime#scene-studio');
  const hash = () =>
    label('Portrait preview').evaluate((el) => {
      const data = (el as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 1280, 720).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 61) n = (n * 31 + data[i]!) | 0;
      return n;
    });
  await expect.poll(hash).not.toBe(0);
  const kits = new Set<number>();
  for (const name of ['Original', 'Mariner', 'Courier', 'Wayfarer']) {
    await label('2D parts').selectOption(name);
    kits.add(await hash());
  }
  expect(kits.size).toBe(4);
  await button('Mix parts').click();
  await label('Eyes').selectOption('Round');
  await label('Hands').selectOption('Point');
  await expect(label('2D parts')).toHaveValue('');
  await label('Actor 2D style').selectOption('Rosewater');
  await button('Edit actor style').click();
  await label('Style name').fill('Custom tint');
  await label('Style name').press('Tab');
  await button('Revert').click();
  await expect(label('Actor 2D style')).toHaveValue('Rosewater');
  const painted = await hash();
  await button('3D model').click();
  await expect(label('Actor 3D style')).toHaveValue('');
  await label('Actor 3D shader').selectOption('comic-halftone');
  await label('Actor 3D style').selectOption('Graphic Comic');
  await button('Anime cel').click();
  await expect.poll(hash).toBe(painted);
  await button('Mira').click();
  await expect(label('Actor 2D style')).toHaveValue('');
  await expect(label('2D parts')).toHaveValue('Original');
  await button('Rowan').click();
  await button('Edit actor style').click();
  await label('Finish').selectOption('duotone');
  await button('Done').click();
  const changed = await hash();
  expect(changed).not.toBe(painted);
  const save = page.waitForEvent('download');
  await button('Save').click();
  const src = await (await save).path();
  const data = JSON.parse(await readFile(src, 'utf8'));
  expect(data.pack.label).toBe('Modern Anime');
  expect(data.layers[0].parts.hands).toBe('Point');
  expect(data.layers[0].style2D.finish.technique).toBe('duotone');
  await label('Actor 2D style').selectOption('');
  await page.locator('header input[type=file]').setInputFiles(src);
  await expect.poll(hash).toBe(changed);
  await button('3D model').click();
  await expect(label('Actor 3D shader')).toHaveValue('comic-halftone');
  await expect(label('Actor 3D style')).toHaveValue('Graphic Comic');
  expect(errors).toEqual([]);
});

test('character designs keep the facing of each actor in the portrait and scene', async ({ page }) => {
  test.setTimeout(80000);
  const label = (name: string) => page.getByLabel(name, { exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('./?view=cel&angle=-80&portrait=1&look=Modern%20Anime#scene-studio');
  const eyeX = () =>
    label('Portrait preview').evaluate((el) => {
      // In profile the sclera and catchlights sit on the leading side.
      // Use the eye band to avoid hair, cheeks and the ear.
      const p = (el as HTMLCanvasElement).getContext('2d')!.getImageData(320, 245, 640, 135).data;
      let n = 0,
        x = 0;
      for (let i = 0; i < p.length; i += 4)
        if (p[i]! > 235 && p[i + 1]! > 230 && p[i + 2]! > 210 && p[i + 3]! > 200) {
          n++;
          x += ((i / 4) % 640) - 320;
        }
      return x / Math.max(1, n);
    });
  await expect.poll(eyeX).toBeLessThan(-45);
  for (const direction of [-1, 1]) {
    if (direction > 0) await button('Face right').click();
    for (const design of ['Studio anime', 'Graphic novel', 'Natural', 'Round cartoon']) {
      await label('Character design').selectOption({ label: design });
      await expect(label('View')).toHaveValue(String(80 * direction));
      await expect.poll(async () => direction * (await eyeX())).toBeGreaterThan(45);
    }
  }
  await button('Full scene').click();
  await button('Mira').click();
  await expect(label('View')).toHaveValue('-54');
  await label('Character design').selectOption('Natural');
  await expect(label('View')).toHaveValue('-54');
  await button('Rowan').click();
  await expect(label('View')).toHaveValue('80');
  await label('View').fill('180');
  await button('Front').click();
  await expect(label('View')).toHaveValue('0');
});
