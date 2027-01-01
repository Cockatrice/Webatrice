import { expect, test, type Page } from '@playwright/test';
import { openHarness } from '../fixtures/harness';

// Each class below is used in src, which is all Tailwind builds.
const SCALE = 1.0715;

test.beforeEach(async ({ page }) => {
  await openHarness(page, { route: 'home' });
  // Outside the app, so no component stylesheet applies and React leaves it alone.
  await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.id = 'probe';
    document.body.append(probe);
  });
});

const show = (page: Page, html: string) => page.evaluate((content) => {
  document.getElementById('probe')!.innerHTML = content;
}, html);

const style = (page: Page, selector: string, properties: string[]) => page.locator(`#probe ${selector}`).first()
  .evaluate((element, names) => names.map((name) => getComputedStyle(element).getPropertyValue(name)), properties);

const pixels = async (page: Page, selector: string, properties: string[]) =>
  (await style(page, selector, properties)).map(parseFloat);

const gap = (page: Page) => page.evaluate(() => {
  const [first, second] = [...document.querySelectorAll('#probe > div > *')].map((child) => child.getBoundingClientRect());
  return second.top - first.bottom;
});

test('text sizes and their line heights follow the font scale @smoke', async ({ page }) => {
  await show(page, '<p class="text-sm">a</p><p class="text-[12px]">b</p><p class="text-sm leading-tight">c</p>'
    + '<div style="font-size: 20px"><p class="text-[0.7em]">d</p></div>');
  for (const scale of [SCALE, 2]) {
    await page.evaluate((value) => document.documentElement.style.setProperty('--fs-scale', String(value)), scale);
    const [size, lineHeight] = await pixels(page, 'p:nth-child(1)', ['font-size', 'line-height']);
    expect(size).toBeCloseTo(14 * scale, 1);
    expect(lineHeight).toBeCloseTo(20 * scale, 1);
    expect((await pixels(page, 'p:nth-child(2)', ['font-size']))[0]).toBeCloseTo(12 * scale, 1);
    const [tightSize, tightLine] = await pixels(page, 'p:nth-child(3)', ['font-size', 'line-height']);
    expect(tightLine / tightSize).toBeCloseTo(1.25, 1);
    // Use the em utility from LanguageDropdown. It follows the parent without a second font scale.
    expect((await pixels(page, 'div > p', ['font-size']))[0]).toBeCloseTo(20 * 0.7, 1);
  }
});

test('utilities win over the page reset @smoke', async ({ page }) => {
  await show(page, '<div class="space-y-4"><p>a</p><p>b</p></div>');
  expect(await gap(page)).toBeCloseTo(16, 0);
  await show(page, '<div class="divide-y divide-border-subtle"><p>a</p><p>b</p></div>');
  const widths = [
    ...await pixels(page, 'p:first-child', ['border-top-width', 'border-bottom-width']),
    ...await pixels(page, 'p:last-child', ['border-top-width', 'border-bottom-width']),
  ];
  expect(widths.reduce((sum, width) => sum + width)).toBe(1);
  await show(page, '<section class="border-t">a</section>');
  expect(await style(page, 'section', ['border-top-width', 'border-top-style', 'border-top-color']))
    .toEqual(['1px', 'solid', 'rgb(229, 231, 235)']);
});

test('stock corner sizes stay apart from the theme\'s own @smoke', async ({ page }) => {
  await show(page, '<i class="rounded-sm"></i><b class="rounded-ui-sm"></b><u class="rounded-lg"></u><s class="rounded-ui-lg"></s>');
  const radii = await Promise.all(['i', 'b', 'u', 's'].map((tag) => pixels(page, tag, ['border-top-left-radius'])));
  expect(radii.flat()).toEqual([4, 6, 8, 12]);
});

test('colors follow the theme, with and without opacity @smoke', async ({ page }) => {
  await show(page, '<i class="bg-bg-surface"></i><b class="bg-accent/15"></b>');
  // Drawn to a canvas, because browsers report a mixed color in different notations.
  const drawn = (tag: string) => page.locator(`#probe ${tag}`).evaluate((element) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  });
  for (const theme of ['dark', 'light']) {
    const [surface, accent] = await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
      const tokens = getComputedStyle(document.documentElement);
      return ['--bg-surface', '--accent-primary'].map((token) => tokens.getPropertyValue(token).trim().split(/\s+/).map(Number));
    }, theme);
    expect(await drawn('i'), theme).toEqual(surface);
    (await drawn('b')).forEach((channel, index) => {
      expect(Math.abs(channel - (accent[index] * 0.15 + 255 * 0.85)), `${theme} ${index}`).toBeLessThan(2);
    });
  }
});

test('a focus ring shows at once, even where the default outline is hidden @smoke', async ({ page }) => {
  await show(page, '<input class="transition-colors focus:outline-hidden focus-visible:outline-solid focus-visible:outline-2 '
    + 'focus-visible:outline-accent">');
  await page.locator('#probe input').focus();
  const [outline, width, animated] = await style(page, 'input', ['outline-style', 'outline-width', 'transition-property']);
  expect([outline, width]).toEqual(['solid', '2px']);
  expect(animated).not.toContain('outline');
});

test('hover styles do not depend on the pointer the device reports @smoke', async ({ page }) => {
  const conditions = await page.evaluate(() => {
    const found: string[] = [];
    const visit = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) {
          found.push(rule.conditionText);
        }
        if ('cssRules' in rule) {
          visit(rule.cssRules as CSSRuleList);
        }
      }
    };
    [...document.styleSheets].forEach((sheet) => visit(sheet.cssRules));
    return found;
  });
  expect(conditions.length).toBeGreaterThan(3);
  expect(conditions.filter((condition) => /hover/.test(condition))).toEqual([]);
});

test('native controls and buttons keep their defaults @smoke', async ({ page }) => {
  await show(page, '<button>a</button><button disabled>b</button><textarea placeholder="c"></textarea>');
  expect(await style(page, 'button', ['cursor'])).toEqual(['pointer']);
  expect(await style(page, 'button:disabled', ['cursor'])).toEqual(['default']);
  expect(await page.locator('#probe textarea').evaluate((element) => getComputedStyle(element, '::placeholder').color))
    .toBe('rgb(156, 163, 175)');
});
