import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { openHarness } from '../fixtures/harness';

interface Label {
  text: string;
  lines: string[];
  cut: boolean;
}

const sideBar = (page: Page) => page.locator('nav', { has: page.locator('a[href="/settings"]') });

const labelSpans = (page: Page) => sideBar(page).locator('a > span:not(.sr-only)');

// The words as drawn, line by line, and whether any of a label is outside its box.
const labels = (page: Page): Promise<Label[]> => labelSpans(page).evaluateAll((spans) => spans.map((span) => {
  const text = span.firstChild as Text;
  const lines = new Map<number, string>();
  const range = document.createRange();
  for (let i = 0; i < text.length; i++) {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    // The first letter after a break also reports the end of the line before it.
    const top = Math.round([...range.getClientRects()].at(-1)!.top);
    if (text.data[i] !== '\u00ad') {
      lines.set(top, (lines.get(top) ?? '') + text.data[i]);
    }
  }
  return { text: text.data, lines: [...lines.values()], cut: span.scrollWidth > span.clientWidth || span.scrollHeight > span.clientHeight };
}));

const openRail = async (page: Page, language: string) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript((lng) => window.localStorage.setItem('i18nextLng', lng), language);
  await openHarness(page, { route: 'home' });
};

test('the German side bar shows every label in full and within reach @smoke', async ({ page }) => {
  await openRail(page, 'de');
  const rail = sideBar(page);
  await expect(rail.getByRole('link', { name: 'Wiederholungen', exact: true })).toBeVisible();
  const settings = rail.getByRole('link', { name: 'Einstellungen', exact: true });
  await expect(settings).toBeInViewport({ ratio: 1 });

  const shown = await labels(page);
  expect(shown.filter((label) => label.cut)).toEqual([]);
  expect(shown.filter((label) => label.lines.length > 1).map((label) => label.lines)).toEqual([
    ['Wieder', 'holungen'], ['Ein', 'stellungen'],
  ]);
  // Every link keeps its height, so two lines move nothing below them.
  const heights = await rail.getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
  expect(new Set(heights)).toEqual(new Set([58]));
});

test('the English side bar keeps one line per label', async ({ page }) => {
  await openRail(page, 'en_US');
  const shown = await labels(page);
  expect(shown.length).toBeGreaterThan(4);
  expect(shown.filter((label) => label.cut || label.lines.length > 1)).toEqual([]);
});
