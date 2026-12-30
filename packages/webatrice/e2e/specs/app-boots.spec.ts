import { expect, test } from '../fixtures/test';

// Test 1: app-boots & renders.
//
// Loads the production bundle in a real browser and asserts it mounts
// without crashing. This catches bundle regressions, broken chunk loads,
// and other "the app simply does not start" problems that no jsdom test
// can. No Servatrice interaction; this spec passes whether or not the
// container is reachable.

test('the app boots and mounts the root', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });

  await page.goto('/');

  // Whichever screen Webatrice settles on (Initialize splash / FeatureDetection
  // redirect / Login), the React tree must mount: the layout chrome attaches
  // a body containing more than the empty <div id="root">.
  const root = page.locator('#root');
  await expect(root).toBeAttached();
  await expect(root).not.toBeEmpty();

  expect(errors, `unexpected page/console errors:\n${errors.join('\n')}`).toEqual([]);
});

test('a first visit starts in the system\'s light theme, without a dark flash', async ({ newContext }) => {
  const context = await newContext({ colorScheme: 'light' });
  await context.addInitScript(() => {
    const shown = new Set<string>();
    Object.assign(window, { shownSchemes: shown });
    const look = () => {
      if (document.documentElement) {
        shown.add(getComputedStyle(document.documentElement).colorScheme);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const page = await context.newPage();
  // The styles arrive first, as on a slow connection.
  await page.route(/\/assets\/boot-.*\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });

  await page.goto('/');
  await expect(page.getByRole('button', { name: /^change server$/i }).first()).toBeVisible();

  const shown = await page.evaluate(() => [...(window as unknown as { shownSchemes: Set<string> }).shownSchemes]);
  expect(shown).toContain('light');
  expect(shown).not.toContain('dark');
});
