import { expect, test, type Page } from '@playwright/test';

import { boardReport, dockReport, dockViolations, previewReport, previewViolations } from '../fixtures/geometry';
import { closeChats, openChats, openHarness, settle, showCardInPreview, type LayoutWindow } from '../fixtures/harness';

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2000, height: 1125 },
];
const PLAYER_COUNTS = [2, 3, 4, 6];
const SEATS = ['player', 'spectator'] as const;
const PREVIEW = ['empty', 'showing a card'] as const;

for (const players of PLAYER_COUNTS) {
  for (const as of SEATS) {
    for (const preview of PREVIEW) {
      const tag = players === 4 && as === 'player' && preview === 'showing a card' ? '@smoke' : [];
      test(`${players} players, as ${as}, preview ${preview}: every seat fits its pane`, { tag }, async ({ page }) => {
        await page.setViewportSize(VIEWPORTS[0]);
        await openHarness(page, { players, as, previewMode: preview === 'empty' ? 'image' : 'both' });
        if (preview !== 'empty') {
          await showCardInPreview(page);
        }
        const failures: string[] = [];
        for (const viewport of VIEWPORTS) {
          await page.setViewportSize(viewport);
          await settle(page);
          const report = await boardReport(page);
          expect(report.seats, `${viewport.width}x${viewport.height} seats`).toBe(players);
          expect(report.cards, `${viewport.width}x${viewport.height} cards`).toBeGreaterThan(players * 15);
          failures.push(...report.violations.map((v) => `${viewport.width}x${viewport.height}: ${v}`));
          failures.push(...previewViolations(await previewReport(page)).map((v) => `${viewport.width}x${viewport.height}: ${v}`));
          if (players >= 4) {
            const columns = report.seatSummaries.map((seat) => seat.columns);
            expect(columns.some((n) => n >= 8), 'a seat with eight or more columns').toBe(true);
            expect(columns.some((n) => n === 7), 'a seat with exactly seven columns').toBe(true);
          }
        }
        expect(failures).toEqual([]);
      });
    }
  }
}

const SIDEBAR_STATES = ['default', 'widest', 'collapsed'] as const;

async function setSidebar(page: Page, state: (typeof SIDEBAR_STATES)[number]): Promise<void> {
  if (state === 'widest') {
    await page.getByRole('separator', { name: 'Resize sidebar' }).focus();
    await page.keyboard.press('Home');
  } else if (state === 'collapsed') {
    await page.getByRole('button', { name: 'Collapse the dock' }).click();
  }
  await settle(page);
}

for (const as of SEATS) {
  for (const sidebar of SIDEBAR_STATES) {
    const title = `as ${as}, sidebar ${sidebar}: the chat dock sits on the bottom edge beside the sidebar without hiding tray controls`;
    test(title, async ({ page }) => {
      await page.setViewportSize(VIEWPORTS[0]);
      await openHarness(page, { players: 4, as, previewMode: 'both' });
      await setSidebar(page, sidebar);
      const failures: string[] = [];
      for (const chats of [{ open: 1, minimised: 0 }, { open: 1, minimised: 1 }, { open: 3, minimised: 1 }]) {
        await openChats(page, chats.open, chats.minimised);
        for (const preview of PREVIEW) {
          if (preview !== 'empty') {
            await showCardInPreview(page);
          }
          for (const viewport of VIEWPORTS) {
            await page.setViewportSize(viewport);
            await settle(page);
            const report = await dockReport(page);
            const where = `${viewport.width}x${viewport.height}, ${chats.open}+${chats.minimised} chats, preview ${preview}`;
            if (!report.items.some((item) => item.kind === 'window')) {
              failures.push(`${where}: no chat window`);
            }
            if (!report.sidebar) {
              failures.push(`${where}: no game sidebar`);
            }
            failures.push(...dockViolations(report).map((v) => `${where}: ${v}`));
          }
        }
        await page.setViewportSize(VIEWPORTS[0]);
        await closeChats(page);
      }
      expect(failures).toEqual([]);
    });
  }
}

test('the phase row fits, keeps keyboard labels and expands again without losing focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page);
  const bar = page.getByTestId('turn-bar');
  const phases = bar.getByRole('navigation', { name: 'Turn phases' });
  await expect(bar.getByText('First main phase', { exact: true })).toBeVisible();
  const currentSeat = page.locator('[role="region"][aria-current="true"]');
  await expect(currentSeat).toHaveAccessibleName('Alex\'s seat');
  const board = page.locator('[data-game-board]');
  const bounds = await board.boundingBox();
  const pass = bar.getByRole('button', { name: /^Pass turn/ });
  await pass.hover();
  await settle(page);
  const colors = () => pass.evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, text: style.color, border: style.borderTopColor };
  });
  const local = await colors();
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.setTurn(3, 5));
  await expect(currentSeat).toHaveAccessibleName('Tomo\'s seat');
  await expect(bar.getByText('Declare attackers', { exact: true })).toBeVisible();
  await expect(phases.getByRole('button', { name: 'Attack' })).toHaveAttribute('aria-current', 'step');
  await expect(pass).toBeEnabled();
  await settle(page);
  expect(await pass.evaluate((el) => el.matches(':hover'))).toBe(true);
  const opponent = await colors();
  expect(opponent.text).toEqual(opponent.border);
  expect(opponent.background).not.toEqual(opponent.border);
  expect(opponent.text).not.toEqual(local.text);
  expect(await board.boundingBox()).toEqual(bounds);
  const end = phases.getByRole('button', { name: 'End', exact: true });
  await expect(end).toBeInViewport({ ratio: 1 });
  await phases.getByRole('button', { name: 'Main 2' }).focus();
  await page.keyboard.press('Tab');
  await expect(end).toBeFocused();
  const label = end.getByText('End');
  await expect(label).toBeInViewport();
  // Enable hit testing just for the probe. A label behind the board is
  // still in the viewport and passes Playwright's visibility checks.
  expect(await label.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    el.style.pointerEvents = 'auto';
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    el.style.removeProperty('pointer-events');
    return top === el;
  })).toBe(true);

  await page.setViewportSize({ width: 1024, height: 768 });
  await settle(page);
  await expect(end).toBeInViewport({ ratio: 1 });
  await expect(phases.getByRole('button', { name: 'Untap' })).toBeInViewport({ ratio: 1 });
  await expect(bar.getByRole('button', { name: /^Pass turn/ })).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 1280, height: 720 });
  await settle(page);
  const tray = page.getByTestId('board-tray');
  for (const name of ['Library', 'Graveyard', 'Exile', 'Sideboard']) {
    const label = tray.getByText(name, { exact: true });
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth), name).toBe(true);
  }

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(phases.getByText('Start Combat')).toBeVisible();
  await expect(end).toBeFocused();
  await expect(end).toBeInViewport({ ratio: 1 });
  const current = phases.locator('[aria-current="step"]');
  const distance = await current.evaluate((el) => {
    const center = (rect: DOMRect) => rect.x + rect.width / 2;
    return center(el.getBoundingClientRect()) - center(el.querySelector('.phase-pointer')!.getBoundingClientRect());
  });
  expect(Math.abs(distance)).toBeLessThan(1);
});

test('the end of a long phase name fits inside the turn bar at larger text sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1152, height: 768 });
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'ru'));
  await openHarness(page);
  const bar = page.getByTestId('turn-bar');
  for (const scale of ['1.0715', '1.3']) {
    await page.evaluate((value) => document.documentElement.style.setProperty('--fs-scale', value), scale);
    for (const [phase, word] of [[5, 'атакующих'], [6, 'блокирующих']] as const) {
      await page.evaluate((step) => (window as LayoutWindow).layoutHarness.setTurn(1, step), phase);
      const label = bar.locator('.turn-phase-short');
      await expect(label).toContainText(word);
      await expect(label).toBeVisible();
      expect(await label.evaluate((el) => {
        const row = el.closest('[data-testid="turn-bar"]')!.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return rect.top >= row.top && rect.bottom <= row.bottom
          && el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
      }), `${word} at ${scale}`).toBe(true);
    }
  }
});

test('a narrow turn bar lets the keyboard reach every spell and pass once', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await openHarness(page, { busyStack: true });
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.setTurn(3, 4));
  const bar = page.getByTestId('turn-bar');
  const spells = bar.getByRole('group', { name: 'Stack' }).getByRole('button');
  await expect(spells).toHaveCount(3);
  await bar.getByRole('button', { name: 'End', exact: true }).focus();
  for (const spell of await spells.all()) {
    await page.keyboard.press('Tab');
    await expect(spell).toBeFocused();
    await expect(spell).toBeInViewport({ ratio: 0.95 });
  }
  await page.keyboard.press('Tab');
  const pass = bar.getByRole('button', { name: /^Pass turn/ });
  await expect(pass).toBeFocused();
  await expect(pass).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as LayoutWindow).layoutHarness.gameCommands)).toEqual(['nextTurn']);
});
