import { expect, test, type Locator, type Page } from '@playwright/test';

import { answerCards, gameCommands, openHarness, settle, startGame, type LayoutWindow } from '../fixtures/harness';

const NAME = 'Eternal Witness';
const EMPTY = 'Hover a card to preview it here';

const ownCard = (page: Page) => page.locator('[data-battlefield-owner="1"]').getByRole('option', { name: NAME });
const idOf = async (card: Locator) => Number(await card.getAttribute('data-card-id'));
const flip = (page: Page, id: number, faceDown: boolean, zone = 'table') => page.evaluate(
  ([card, down, from]) => (window as LayoutWindow).layoutHarness.flipCard(card, down, from), [id, faceDown, zone] as const,
);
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

test('a hidden spell or hand card stays hidden however it is pointed at or focused', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { lobby: true, players: 2, busyStack: true, previewMode: 'both' });
  await answerCards(page, () => ({ oracle_text: 'Draw a card.' }));
  await startGame(page);
  const pane = page.getByTestId('card-preview-pane');
  const zooms = page.getByTestId('hover-card-zoom').or(page.getByTestId('big-card-preview'));
  const spell = page.locator('[data-zone="stack"][data-card-id]').filter({ has: page.locator('[title="Opt"]') });
  const held = page.getByTestId('board-tray').getByRole('option', { name: 'Cultivate' });
  for (const [card, zone, name] of [[spell, 'stack', 'Opt'], [held, 'hand', 'Cultivate']] as const) {
    const id = await idOf(card);
    await card.hover();
    await expect(pane.getByText(name).first()).toBeVisible();
    // The board loads the same art for the card itself. Let it finish, so any later request is for a preview.
    for (const art of [card.locator('img'), pane.locator('img')]) {
      await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.src.includes('scryfall') && img.complete)).toBe(true);
    }
    await flip(page, id, true, zone);
    await expect(pane.getByText(EMPTY)).toBeVisible();
    const asked: string[] = [];
    page.on('request', (request) => asked.push(decodeURIComponent(request.url())));
    const hidden = async (how: string) => {
      // Longer than the pause before a hover zoom.
      await page.waitForTimeout(600);
      await expect.soft(pane.getByText(name), how).toHaveCount(0);
      await expect.soft(zooms, how).toHaveCount(0);
      expect.soft(asked.filter((url) => url.includes(name)), how).toEqual([]);
    };
    await page.getByTestId('game-log').hover();
    await card.hover();
    await hidden(`${zone} hover`);
    await page.mouse.down({ button: 'middle' });
    await hidden(`${zone} middle button`);
    await page.mouse.up({ button: 'middle' });
    await card.focus();
    await hidden(`${zone} focus`);
    await page.keyboard.down('z');
    await hidden(`${zone} Z`);
    await page.keyboard.up('z');
    if (zone === 'stack') {
      const chip = page.locator('.turn-stack').getByRole('button', { name });
      await chip.click();
      await hidden('turn bar click');
      await page.getByTestId('game-log').hover();
    }
    page.removeAllListeners('request');
    await flip(page, id, false, zone);
    await card.hover();
    await expect(pane.getByText(name).first()).toBeVisible();
  }
});

test('a spell opened from the turn bar outlives the pointer and the spell', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { players: 2, busyStack: true, previewMode: 'text' });
  const description = page.getByTestId('card-preview-pane').getByRole('group', { name: 'Description' });
  const chip = page.locator('.turn-stack').getByRole('button', { name: 'Opt' });
  const id = await idOf(page.locator('[data-zone="stack"][data-card-id]').filter({ has: page.locator('[title="Opt"]') }));
  await chip.hover();
  await chip.click();
  await expect(description).toContainText('Opt');
  await page.getByTestId('game-log').hover();
  await settle(page);
  await expect(description).toContainText('Opt');
  await discard(page, 'stack', id);
  await expect(chip).toHaveCount(0);
  await expect(description).toContainText('Opt');
  await ownCard(page).hover();
  await expect(description).toContainText(NAME);
  await expect(description).not.toContainText('Opt');
});

for (const older of [false, true]) {
  const what = older ? ', with an older card still hovered' : '';
  test(`a related card opened from the menu by keyboard can be read${what}`, { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openHarness(page, { lobby: true, players: 2, previewMode: 'text' });
    await answerCards(page, (name) => (name === NAME ? { all_parts: [{ id: 'Sapling', name: 'Sapling', component: 'token' }] } : {}));
    await startGame(page);
    const description = page.getByTestId('card-preview-pane').getByRole('group', { name: 'Description' });
    if (older) {
      await page.getByTestId('board-tray').getByRole('option', { name: 'Farseek' }).hover();
      await page.mouse.move(2, 2);
    }
    const card = ownCard(page);
    await card.focus();
    await page.keyboard.press('Shift+F10');
    const view = page.getByRole('menuitem', { name: 'View related cards' });
    for (let i = 0; i < 30 && !await view.evaluate((el) => el === document.activeElement); i++) {
      await page.keyboard.press('ArrowDown');
    }
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'Sapling', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(card).toBeFocused();
    await expect(description).toContainText('Sapling');
    // A dialog that closes gives focus back to the card too.
    await page.keyboard.press('m');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toBeFocused();
    await expect(description).toContainText('Sapling');
    // Through the chat. F6 passes the hand, where focusing a card previews that one instead.
    await page.keyboard.press('Shift+Enter');
    for (let i = 0; i < 15 && !await description.evaluate((el) => el === document.activeElement, null, { timeout: 5_000 }); i++) {
      await page.keyboard.press('Shift+Tab');
    }
    await expect(description).toBeFocused();
    await expect(description).toContainText('Sapling');
    await page.keyboard.press('Shift+Tab');
    expect(await gameCommands(page)).toEqual([]);
    await card.focus();
    await expect(description).toContainText(NAME);
    await expect(description).not.toContainText('Back to');
  });
}

/** Previews one Soldier Token by focus, over another that is hovered, with the pop-out open. */
async function openPopOut(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { lobby: true, players: 2, busyStack: true, previewMode: 'text' });
  const all_parts = [{ id: 'Sapling', name: 'Sapling', component: 'token' }];
  await answerCards(page, (name) => (name.startsWith('Soldier') ? { all_parts } : {}));
  await startGame(page);
  const opening = page.waitForEvent('popup');
  await page.getByTestId('card-preview-pane').getByRole('button', { name: 'Open preview in a separate window' }).click();
  const popup = await opening;
  await expect(popup.getByText(EMPTY)).toBeVisible({ timeout: 60_000 });
  return {
    popup,
    link: popup.getByRole('button', { name: 'Sapling' }),
    back: popup.getByRole('button', { name: /^Back to/ }),
    // Scryfall's name for a token leaves out "Token".
    soldier: popup.getByText('Soldier', { exact: true }),
    copies: page.locator('[data-battlefield-owner="1"]').getByRole('option', { name: /^Soldier Token/ }),
  };
}

/**
 * The game loses focus to the pop-out, as when a player clicks it. Only Playwright's Firefox does this by itself, and
 * not always before the click it belongs to, so every engine gets the event here, in this order.
 */
async function leaveForPopOut(page: Page, popup: Page) {
  await popup.bringToFront();
  await page.evaluate(() => {
    const active = document.activeElement!;
    active.dispatchEvent(new FocusEvent('blur'));
    active.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
  await settle(page);
}

test('a card previewed by focus stays in the pop-out while the player clicks there', { tag: '@smoke' }, async ({ page }) => {
  const { popup, link, back, soldier, copies } = await openPopOut(page);
  await page.getByTestId('board-tray').getByRole('option', { name: 'Farseek' }).hover();
  await copies.first().focus();
  await expect(link).toBeVisible();
  await link.hover();
  await popup.mouse.down();
  await leaveForPopOut(page, popup);
  await popup.mouse.up();
  await expect(back).toHaveText('Back to Soldier Token');
  await back.click();
  await expect(soldier).toBeVisible();
  await expect(back).toHaveCount(0);
});

test('hovering a card in the game while the player is in the pop-out previews it', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Playwright focuses the game window in Firefox before moving the pointer there');
  const { popup, soldier, copies } = await openPopOut(page);
  const farseek = page.getByTestId('board-tray').getByRole('option', { name: 'Farseek' });
  await farseek.hover();
  await copies.first().focus();
  await expect(soldier).toBeVisible();
  await leaveForPopOut(page, popup);
  await page.mouse.move(2, 2);
  await expect(soldier).toBeVisible();
  await farseek.hover();
  await expect(popup.getByText('Farseek', { exact: true }).first()).toBeVisible();
  await expect(soldier).toHaveCount(0);
  await ownCard(page).hover();
  await expect(popup.getByText(NAME)).toBeVisible();
});

for (const left of [false, true]) {
  const when = left ? ', with the game in the background' : '';
  test(`a link or Back pressed late in the pop-out never acts on what is shown by then${when}`, async ({ page }) => {
    const { popup, link, back, soldier, copies } = await openPopOut(page);
    // Holds what the pop-out sends until it is let go.
    await popup.evaluate(() => {
      const send = BroadcastChannel.prototype.postMessage;
      const gate = { closed: false, held: [] as unknown[], open: () => {
        gate.closed = false;
        const channel = new BroadcastChannel('webatrice-card-preview');
        gate.held.splice(0).forEach((message) => send.call(channel, message));
        channel.close();
      } };
      Object.assign(window, { gate });
      BroadcastChannel.prototype.postMessage = function hold(message: { kind: string }) {
        if (gate.closed && message.kind !== 'close') {
          gate.held.push(message);
        } else {
          send.call(this, message);
        }
      };
    });
    const hold = () => popup.evaluate(() => {
      (window as unknown as { gate: { closed: boolean } }).gate.closed = true;
    });
    const release = async () => {
      expect(await popup.evaluate(() => {
        const { gate } = window as unknown as { gate: { held: unknown[]; open: () => void } };
        const count = gate.held.length;
        gate.open();
        return count;
      })).toBe(1);
      await settle(page);
    };

    await copies.last().hover();
    await copies.first().focus();
    await expect(link).toBeVisible();
    if (left) {
      await leaveForPopOut(page, popup);
    }
    await hold();
    await link.click();
    await flip(page, await idOf(copies.first()), true);
    await release();
    await expect(soldier).toBeVisible();
    await expect(back).toHaveCount(0);

    await link.click();
    await expect(back).toHaveText('Back to Soldier Token');
    await hold();
    await back.click();
    await page.locator('.turn-stack').getByRole('button', { name: 'Opt' }).click();
    await release();
    await expect(popup.getByText('Opt', { exact: true }).first()).toBeVisible();
    await expect(soldier).toHaveCount(0);
    await back.click();
    await expect(back).toHaveCount(0);
    await expect(popup.getByText('Opt', { exact: true }).first()).toBeVisible();
  });
}

for (const where of ['main', 'body'] as const) {
  test(`F6 after a click on nothing (${where}) previews the card it reaches`, { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openHarness(page, { players: 2, busyStack: true, previewMode: 'text' });
    const description = page.getByTestId('card-preview-pane').getByRole('group', { name: 'Description' });
    await page.locator('.turn-stack').getByRole('button', { name: 'Opt' }).click();
    if (where === 'main') {
      await page.getByTestId('turn-bar-active').click();
    } else {
      // An empty stretch of the top bar.
      const { width, height } = (await page.getByRole('banner').boundingBox())!;
      await page.getByRole('banner').click({ position: { x: width * 0.6, y: height / 2 } });
    }
    expect(await page.evaluate(() => document.activeElement!.localName)).toBe(where);
    await expect(description).toContainText('Opt');
    await page.keyboard.press('F6');
    const reached = page.locator('[data-card-id]:focus');
    await expect(reached).toHaveCount(1);
    const name = (await reached.getAttribute('aria-label'))!.split(/[,.(]/)[0].trim();
    await expect(description).toContainText(name);
    await expect(description).not.toContainText('Opt');
  });
}
