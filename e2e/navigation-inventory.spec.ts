import { actPath, expect, test } from './fixtures';

type Leaf = { label: string; enabled: boolean; trail: string[] };

for (const world of ['Linden City', 'Harrow Bay']) {
  test('audit every listed action and pause destination in ' + world, async ({ page }, info) => {
    const mobile = info.project.name === 'mobile';
    const width = mobile ? (world === 'Linden City' ? 320 : 844) : world === 'Linden City' ? 1280 : 768;
    const height = mobile ? (world === 'Linden City' ? 568 : 390) : world === 'Linden City' ? 800 : 1024;
    await page.setViewportSize({ width, height });
    await page.goto('/');
    if (world === 'Harrow Bay') {
      await page.getByRole('radio', { name: /Harrow Bay/ }).check();
      await page.getByRole('button', { name: 'Start with defaults' }).click();
    } else await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();

    const tree = await page.evaluate(() => (window as unknown as { lifesim: { tree(): Leaf[] } }).lifesim.tree());
    expect(tree.length).toBeGreaterThan(0);
    const groups = new Map<string, Leaf[]>();
    for (const leaf of tree) {
      const route = JSON.stringify(leaf.trail);
      const leaves = groups.get(route) ?? [];
      leaves.push(leaf);
      groups.set(route, leaves);
    }
    for (const [route, leaves] of groups) {
      const menu = await actPath(page, ...JSON.parse(route));
      await expect(menu.getByRole('heading', { level: 2 }).first(), route).toBeFocused();
      if (leaves[0]?.trail[0] === 'People' && leaves[0].trail.length === 2) {
        await menu.getByText('All actions with this person', { exact: true }).click();
        const listed = await page.evaluate(() =>
          (window as any).lifesim.session.game
            .options()
            .filter((o: any) => o.listed)
            .map((o: any) => o.key),
        );
        const actual: string[] = [];
        const categories = menu.locator('details.group');
        await expect(categories.first()).toBeVisible();
        for (const group of await categories.all()) {
          await group.locator('summary').click();
          const entries = group.locator('li[data-option-key]');
          for (const entry of await entries.all()) {
            if (!listed.includes(await entry.getAttribute('data-option-key'))) continue;
            const button = entry.locator('button.opt');
            await expect(button).toBeVisible();
            actual.push(JSON.stringify([(await button.locator('strong').innerText()).trim(), await button.isEnabled()]));
          }
          await group.locator('summary').click();
        }
        expect(actual.sort(), route).toEqual(leaves.map((l) => JSON.stringify([l.label.replace(/ \(€[\d,.]+\)$/, ''), l.enabled])).sort());
        expect(await menu.locator('.panel-body').evaluate((e) => e.scrollWidth - e.clientWidth), route).toBeLessThanOrEqual(1);
        continue;
      }
      const rows = menu.locator('.rows > li > .row > button.opt');
      await expect(rows, route).toHaveCount(leaves.length);
      const actual = await rows.evaluateAll((buttons) =>
        buttons.map((b) => [b.querySelector('strong')!.textContent!.trim(), !(b as HTMLButtonElement).disabled]),
      );
      expect(actual, route).toEqual(leaves.map((l) => [l.label.replace(/ \(€[\d,.]+\)$/, ''), l.enabled]));
      expect(await menu.locator('.panel-body').evaluate((e) => e.scrollWidth - e.clientWidth), route).toBeLessThanOrEqual(1);
    }
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: /\(pause screen\)/ }).click();
    const hub = page.getByRole('dialog', { name: /paused$/ });
    const tiles = await hub.locator('[data-section]').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.section!));
    for (const section of tiles) {
      const tile = hub.locator('[data-section="' + section + '"]');
      await tile.click();
      const screen = hub.locator('.screen');
      expect(await screen.evaluate((e) => e.scrollWidth - e.clientWidth), section).toBeLessThanOrEqual(1);
      await hub
        .getByRole('button', { name: /^Back to / })
        .first()
        .click();
      await expect(tile).toBeFocused();
    }
    await info.attach('navigation-inventory', {
      contentType: 'application/json',
      body: JSON.stringify({ world, width, height, actions: tree.length, routes: groups.size, sections: tiles }, null, 2),
    });
    console.log(world, width + '×' + height, tree.length + ' actions', groups.size + ' routes', tiles.length + ' destinations');
  });
}
