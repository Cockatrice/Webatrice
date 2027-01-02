import { expect, test, type Locator, type Page } from '@playwright/test';

import { gameCommands, openHarness, settle, type LayoutWindow } from '../fixtures/harness';

const NAME = 'Eternal Witness';
const EMPTY = 'Hover a card to preview it here';

const ownCard = (page: Page) => page.locator('[data-battlefield-owner="1"]').getByRole('option', { name: NAME });
const idOf = async (card: Locator) => Number(await card.getAttribute('data-card-id'));
const flip = (page: Page, id: number, faceDown: boolean) =>
  page.evaluate(([card, down]) => (window as LayoutWindow).layoutHarness.flipCard(card, down), [id, faceDown] as const);
const discard = (page: Page, zone: string, id: number) =>
  page.evaluate(([from, card]) => (window as LayoutWindow).layoutHarness.discard(from, card), [zone, id] as const);

/** Collects, frame by frame, what still shows the card once its back is drawn. */
async function watchFrames(page: Page, id: number) {
  await page.evaluate(([cardId, name]) => {
    const leaks: string[] = [];
    Object.assign(window, { leaks });
    const look = () => {
      if (document.querySelector(`[data-battlefield-owner="1"] [data-card-id="${cardId}"] [title^="# "]`)) {
        // Nothing else is hovered or focused, so any zoom is of this card.
        const zoom = document.querySelector('[data-testid="hover-card-zoom"], [data-testid="big-card-preview"]');
        if (zoom) {
          leaks.push('zoom');
        }
        if (document.querySelector('[data-testid="card-preview-pane"]')!.textContent!.includes(name)) {
          leaks.push('Card info');
        }
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, [id, NAME] as const);
  return () => page.evaluate(() => (window as unknown as { leaks: string[] }).leaks);
}

test('a card turned face down under the pointer takes its zoom and Card info with it', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { players: 2, previewMode: 'both' });
  const pane = page.getByTestId('card-preview-pane');
  const zoom = page.getByTestId('hover-card-zoom');
  const card = ownCard(page);
  const id = await idOf(card);
  const leaks = await watchFrames(page, id);

  await card.hover();
  await expect(zoom).toBeVisible();
  await expect(pane.getByText(NAME).first()).toBeVisible();
  await flip(page, id, true);
  await expect(zoom).toBeHidden();
  await expect(pane.getByText(EMPTY)).toBeVisible();
  // The pointer hasn't moved, so turning it up shows it again.
  await flip(page, id, false);
  await expect(zoom).toBeVisible();
  await expect(pane.getByText(NAME).first()).toBeVisible();
  await discard(page, 'table', id);
  await expect(zoom).toBeHidden();
  await expect(pane.getByText(EMPTY)).toBeVisible();
  await settle(page);
  expect(await leaks()).toEqual([]);
});

test('a focused card that is turned face down closes its held zoom, and Tab stays in Card info', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { players: 2, previewMode: 'text' });
  const pane = page.getByTestId('card-preview-pane');
  const description = pane.getByRole('group', { name: 'Description' });
  const card = ownCard(page);
  const id = await idOf(card);
  const leaks = await watchFrames(page, id);

  await card.focus();
  await page.keyboard.down('z');
  await expect(page.getByTestId('big-card-preview')).toContainText(NAME);
  await flip(page, id, true);
  await expect(page.getByTestId('big-card-preview')).toBeHidden();
  await expect(pane.getByText(EMPTY)).toBeVisible();
  await page.keyboard.up('z');
  await flip(page, id, false);
  await expect(description).toContainText(NAME);

  // Hovering leaves the card in Card info, where its description can take focus.
  await card.hover();
  await description.focus();
  await expect(description).toContainText(NAME);
  await flip(page, id, true);
  await expect(pane.getByRole('radio', { name: 'Description' })).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await gameCommands(page)).toEqual([]);
  expect(await leaks()).toEqual([]);
});

test('the pop-out clears with the card, and when the sidebar that feeds it closes', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { players: 2, previewMode: 'text' });
  const opening = page.waitForEvent('popup');
  await page.getByTestId('card-preview-pane').getByRole('button', { name: 'Open preview in a separate window' }).click();
  const popup = await opening;
  expect(context.pages()).toContain(popup);
  await expect(popup.getByText(EMPTY)).toBeVisible({ timeout: 60_000 });
  const card = ownCard(page);
  const id = await idOf(card);
  await card.hover();
  await expect(popup.getByText(NAME).first()).toBeVisible();
  await flip(page, id, true);
  await expect(popup.getByText(NAME)).toHaveCount(0);
  await expect(popup.getByText(EMPTY)).toBeVisible();
  await flip(page, id, false);
  await expect(popup.getByText(NAME).first()).toBeVisible();
  await page.getByRole('button', { name: 'Collapse the dock' }).click();
  await expect(popup.getByText(NAME)).toHaveCount(0);
});
