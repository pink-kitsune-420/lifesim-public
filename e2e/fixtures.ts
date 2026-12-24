import { test as base, expect, type Page, type Route } from '@playwright/test';

// Every e2e page talks to a fake model server instead of a real one: deterministic, and CI has no GPU.
// Tests can replace `fake.reply` to script what the "model" says. Like a schema-constrained server, it only sends
// the fields the request's JSON schema has, so one script answers both line requests and suggestion requests.
export interface FakeModel {
  /** Return the assistant's message content for a chat request body. */
  reply: (body: { messages: { role: string; content: string }[]; response_format?: unknown }) => string;
  requests: unknown[];
  /** When true, the server is "down" (connection refused). */
  down: boolean;
  /** A slow model (T-1701): every chat answer takes this many ms. */
  delay: number;
}

export async function fakeModel(page: Page): Promise<FakeModel> {
  const fake: FakeModel = {
    reply: () =>
      JSON.stringify({
        say: 'Hello.',
        tone: 'neutral',
        intent: 'chat',
        do: 'none',
        wish: '',
        heard: 'chat',
        suggest: ['Hi!', 'How are you?', 'Nice day.'],
        suggest_as: ['chat', 'ask', 'chat'],
      }),
    requests: [],
    down: false,
    delay: 0,
  };
  const handle = async (route: Route) => {
    if (fake.down) return route.abort('connectionrefused');
    const req = route.request();
    if (req.url().endsWith('/models')) return route.fulfill({ json: { data: [{ id: 'fake-9b', status: { value: 'loaded' } }] } });
    const body = req.postDataJSON();
    fake.requests.push(body);
    if (fake.delay) {
      await new Promise((r) => setTimeout(r, fake.delay));
      // The page may have given up on it meanwhile.
      return route
        .fulfill({
          json: {
            model: 'fake-9b',
            choices: [{ message: { content: constrained(fake.reply(body), body) }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 100, completion_tokens: 20 },
          },
        })
        .catch(() => undefined);
    }
    return route.fulfill({
      json: {
        model: 'fake-9b',
        choices: [{ message: { content: constrained(fake.reply(body), body) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      },
    });
  };
  // LIVE_AI=1: talk to the real local model server instead (a manual check, never in CI).
  if (!process.env.LIVE_AI) await page.route('http://127.0.0.1:8080/v1/**', handle);
  await page.route('http://127.0.0.1:9/v1/**', (route) => route.abort('connectionrefused'));
  return fake;
}

/** Keep only the fields the request's schema has (as llama.cpp's grammar would); other replies pass unchanged. */
function constrained(content: string, body: { response_format?: unknown }): string {
  const props = (body.response_format as { json_schema?: { schema?: { properties?: object } } } | undefined)?.json_schema?.schema?.properties;
  if (!props) return content;
  try {
    const json = JSON.parse(content) as Record<string, unknown>;
    return JSON.stringify(Object.fromEntries(Object.entries(json).filter(([k]) => k in props)));
  } catch {
    return content;
  }
}

export const test = base.extend<{ fake: FakeModel }>({
  fake: [
    async ({ page }, use) => {
      await use(await fakeModel(page));
    },
    { auto: true },
  ],
});
export { expect };

/** Console errors a test should fail on (network refusals from a deliberately dead AI endpoint aside). */
export function watchErrors(page: Page, allow: RegExp[] = []): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !allow.some((r) => r.test(m.text()))) errors.push(m.text());
  });
  return errors;
}

// ---- the title screen -----------------------------------------------------------------------------------------------

/** Open one of the title screen's folds, if it is closed. */
async function unfold(page: Page, fold: string) {
  const details = page.locator(fold);
  await expect(details).toBeVisible();
  if (!(await details.evaluate((e) => (e as HTMLDetailsElement).open))) await details.locator('> summary').click();
}

/** The form for a name, looks, traits, story and world options without the wizard. */
export const customize = (page: Page) => unfold(page, 'details.quick-edit-wrap');

/** Begin the life set up in that form (its defaults when nothing was filled in). */
export async function startLife(page: Page) {
  await customize(page);
  await page.getByRole('button', { name: 'Start with custom settings' }).click();
}

/** The one-press start. */
export const playNow = (page: Page) => page.getByTestId('title-play-now').click();

export const openCreatorTools = (page: Page) => unfold(page, '[data-testid="title-creator-tools"]');

/** The mod list, under Creator Tools. */
export async function openMods(page: Page) {
  await openCreatorTools(page);
  await page.getByRole('button', { name: /^Mods \(/ }).click();
}

// ---- the play screen (M14) ----------------------------------------------------------------------------------------
// Specs reach things through these helpers, so a change of layout changes them here only.

/** The modal hub screen ("Me, paused" or "Settings, paused"). */
export const pauseScreen = (page: Page) => page.getByRole('dialog', { name: /, paused$/ });

const hubForSection = (section: string): 'character' | 'settings' => {
  if (section === 'settings' || section === 'ai' || section === 'director' || section === 'pictures' || section === 'debug' || section === 'menu') {
    return 'settings';
  }
  return 'character';
};

const SECTION_TAB_LABELS: Record<string, string> = {
  me: 'Profile',
  health: 'Health',
  train: 'Skills & Fitness',
  bag: 'Bag & Wardrobe',
  people: 'People',
  journal: 'Journal & Memories',
  money: 'Finances',
  jobs: 'Work',
  goals: 'Goals',
  settings: 'General & Display',
  ai: 'AI & Mods',
  director: 'Story Director',
  pictures: 'Pictures & Art',
  debug: 'Debug & Info',
};

const DEVICE_APP_FOR_SECTION: Record<string, string> = {
  home: 'home',
  web: 'web',
  messages: 'messages',
  calls: 'calls',
  feed: 'feed',
  camera: 'camera',
};

/** Open Me, Settings, or Phone directly at a section/app id. */
export async function openView(page: Page, section: string) {
  const devApp = DEVICE_APP_FOR_SECTION[section];
  if (devApp) {
    await closeView(page);
    const dev = page.locator('dialog.device-backdrop');
    if (!(await dev.count())) {
      await page.locator('[data-hub-btn="device"]').click();
    }
    if (devApp !== 'home') {
      const tile = dev.locator(`[data-device-app="${devApp}"]`);
      if (await tile.count()) await tile.first().click();
      else {
        const homeBtn = dev.locator('.dev-nav-btn');
        if (await homeBtn.count()) await homeBtn.first().click();
        await dev.locator(`[data-device-app="${devApp}"]`).click();
      }
    }
    return dev;
  }
  const openDev = page.locator('dialog.device-backdrop');
  if (await openDev.count()) {
    await openDev.locator('.dev-close-btn').click();
  }
  const targetHub = hubForSection(section);
  const pause = pauseScreen(page);
  if (!(await pause.count())) {
    await page.locator(`[data-hub-btn="${targetHub}"]`).click();
  } else {
    const hubTab = pause.locator(`[data-hub-tab="${targetHub}"]:visible`).first();
    if ((await hubTab.count()) && (await hubTab.getAttribute('aria-selected')) !== 'true') {
      await hubTab.click();
    }
  }
  if (['goals', 'jobs', 'money', 'people', 'journal'].includes(section)) {
    await pause.locator('[data-rail-section="life"]:visible, [data-section="life"]:visible').first().click();
    await pause.locator(`[data-life-tab="${section}"]:visible`).click();
    return pause;
  }
  const railTarget = pause.locator(`.hub-rail [data-rail-section="${section}"]`);
  if (await railTarget.isVisible()) {
    await railTarget.click();
    return pause;
  }
  const mobileTab = pause.locator(`.mobile-tabs [data-section="${section}"]`);
  if ((await mobileTab.count()) && (await mobileTab.first().isVisible())) {
    await mobileTab.first().click();
    return pause;
  }
  const labeled = pause.locator('.mobile-tabs button', { hasText: SECTION_TAB_LABELS[section] ?? section });
  if ((await labeled.count()) && (await labeled.first().isVisible())) {
    await labeled.first().click();
  }
  return pause;
}

/** What is in your wallet: in the top bar, or on the Money page where a phone's bar has no room for it. */
export async function expectMoney(page: Page, amount: string) {
  const bar = page.locator('.wallet');
  await expect(bar.or(page.locator('[data-hub-btn="character"]')).first()).toBeAttached();
  if (await bar.isVisible()) return expect(bar).toContainText(amount);
  const pause = await openView(page, 'money');
  await expect(pause.getByText(amount).filter({ visible: true }).first()).toBeVisible();
  await closeView(page);
}

/** Back from the pause screen or handheld device to the scene. */
export async function closeView(page: Page) {
  const back = page.getByRole('button', { name: 'Back to the world' });
  if (await back.count()) await back.click();
  const putAway = page.locator('dialog.device-backdrop .dev-close-btn');
  if (await putAway.count()) await putAway.click();
}

/** Leave the Body & Outfit Studio without keeping the changes; it asks first when there are any. */
export async function cancelLook(page: Page) {
  const studio = page.getByRole('dialog', { name: 'Body & Outfit Studio' });
  await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
  const discard = studio.getByRole('button', { name: 'Discard changes' });
  await expect(async () => {
    if (await discard.isVisible()) await discard.click();
    await expect(studio).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
}

/** The Act panel, opened. */
export async function openAct(page: Page) {
  const pop = page.getByRole('dialog', { name: 'What do you do?' });
  if (!(await pop.count())) await page.getByRole('button', { name: 'All actions…', exact: true }).click();
  await expect(pop).toBeVisible();
  return pop;
}

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface TreeLeaf {
  label: string;
  full: string;
  enabled: boolean;
  trail: string[];
}
const treeOf = (page: Page) => page.evaluate(() => (globalThis as unknown as { lifesim: { tree(): TreeLeaf[] } }).lifesim.tree());

/** Walk the Act tree down a path of branch labels (counts like "(3)" may be left out). */
export async function actPath(page: Page, ...labels: string[]) {
  const pop = await openAct(page);
  const search = pop.getByRole('searchbox', { name: 'What do you do?' });
  if (await search.inputValue()) await search.fill('');
  const root = pop.getByRole('navigation', { name: 'Where you are in the menu' }).getByRole('button', { name: 'All actions', exact: true });
  if (await root.count()) await root.click();
  for (const [index, label] of labels.entries()) {
    if (!index && label === 'Do') continue;
    if (index === 1 && labels[0] === 'People') {
      await pop
        .getByRole('group', { name: label, exact: true })
        .getByRole('button', { name: /^Inspect / })
        .click();
    } else {
      await pop
        .locator('button.branch,button[data-branch-label]')
        .and(pop.getByRole('button', { name: new RegExp(`^${esc(label)}(?: \\(\\d+\\))?(?: |$)`) }))
        .first()
        .click();
    }
  }
  return pop;
}

/** Do something by its name: from the action bar when it is there, else by walking the Act tree to it. */
export async function doOption(page: Page, name: RegExp) {
  const now = page.getByRole('navigation', { name: 'What you do' }).getByRole('button', { name });
  if (await now.count()) return now.first().click();
  const leaves = await treeOf(page);
  const leaf =
    leaves.find((l) => l.enabled && (name.test(l.label) || name.test(l.full))) ?? leaves.find((l) => name.test(l.label) || name.test(l.full));
  if (!leaf) throw new Error(`nothing in the Act tree matches ${name}`);
  const pop = await actPath(page, ...leaf.trail);
  await pop
    .getByRole('button', { name: new RegExp(`^${esc(leaf.label)}`) })
    .first()
    .click();
}

/** Go to a place by its name: Act › Go › its area › the place. */
export async function goTo(page: Page, place: string) {
  const leaf = (await treeOf(page)).find((l) => l.trail[0] === 'Go' && l.trail.length === 2 && l.label === place);
  if (!leaf) throw new Error(`no way to go to ${place} from here`);
  const pop = await actPath(page, ...leaf.trail);
  await pop
    .getByRole('button', { name: new RegExp(`^${esc(place)}`) })
    .first()
    .click();
}

/** Open a resident’s details from the scene. */
export async function person(page: Page, name: RegExp) {
  await page
    .getByRole('region', { name: 'People here' })
    .getByRole('group', { name })
    .first()
    .getByRole('button', { name: /^Inspect / })
    .click();
  const pop = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name }) });
  await expect(pop).toBeVisible();
  return pop;
}
