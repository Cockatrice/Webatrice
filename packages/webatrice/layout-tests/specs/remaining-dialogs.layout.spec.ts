import { expect, test, type Locator, type Page } from '@playwright/test';
import { buttonBehind, expectInactive, expectOnlyDialogAndMessage, exposedNames, sendMessage, showNotice } from '../fixtures/dialogs';
import { gameCommands, openChats, openHarness, type HarnessOptions, type LayoutWindow } from '../fixtures/harness';

const ownBattlefield = (page: Page) => page.getByRole('listbox', { name: /^Alex's battlefield, \d+ cards$/ });
const button = (name: string | RegExp) => (page: Page) => page.locator('#root').getByRole('button', { name, exact: true }).first();
const reveal = (page: Page) => page.evaluate(() => (window as LayoutWindow).layoutHarness.reveal());

async function press(control: Locator, key = 'Enter') {
  await control.focus();
  await control.press(key);
}

interface DialogCase {
  what: string;
  harness: HarnessOptions;
  /** What has focus before the dialog opens, and again once it closes. */
  opener: (page: Page) => Locator;
  /** Gets the page to where the opener is. */
  ready?: (page: Page) => Promise<void>;
  /** Defaults to Enter on the opener. */
  open?: (page: Page, opener: Locator) => Promise<void>;
  dialog: string | RegExp;
  /** What the dialog's markup says explains it. */
  description?: string | RegExp;
  role?: 'dialog' | 'alertdialog';
  /** A name only the page behind has. */
  background?: string;
  smoke?: boolean;
}

const OPEN_TABS = 'Open tabs';
const SIGN_IN_HEADING = 'Play Magic online, free, with anyone.';
const signedOut = { harness: { path: '/login', user: 'signedOut' }, background: SIGN_IN_HEADING } as const;
const MODERATED = 'GolbogDoomslay';
const dialogNamed = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

const shortcut = (key: string): Pick<DialogCase, 'opener' | 'open' | 'harness' | 'background'> => ({
  harness: { players: 2 }, opener: ownBattlefield, open: (_page, opener) => press(opener, key), background: 'Upkeep',
});
const fromMenu = (item: string): DialogCase['open'] => async (page, opener) => {
  await press(opener);
  await press(page.getByRole('menuitem', { name: item, exact: true }));
};

const CASES: DialogCase[] = [
  { what: 'conceding', ...shortcut('F2'), dialog: 'Concede', smoke: true },
  { what: 'creating a token', ...shortcut('Control+k'), dialog: 'Create token' },
  { what: 'moving top cards until', ...shortcut('Control+Shift+y'), dialog: 'Put top cards on stack until…' },
  { what: 'a number prompt', ...shortcut('Control+e'), dialog: 'Draw cards' },
  { what: 'leaving a game', harness: { players: 2 }, opener: button('Leave'), dialog: 'Leave game', background: 'Upkeep' },
  { what: 'game info', harness: { players: 2 }, opener: button('Game info'), dialog: 'Game info', background: 'Upkeep' },
  {
    what: 'moving a card', harness: { players: 2 }, background: 'Upkeep', dialog: /^Move /,
    opener: (page) => ownBattlefield(page).getByRole('option').first(),
    open: (_page, opener) => press(opener, 'm'),
  },
  {
    what: 'lobby game info', harness: { lobby: true }, background: 'Ready to start',
    opener: button('Game info'), dialog: 'Commander · layout check',
  },
  { what: 'creating a game', harness: { route: 'room' }, opener: button('Create game'), dialog: 'Create a game in Main Room' },
  {
    what: 'room game info', harness: { route: 'dashboard', path: '/room/1' },
    opener: button('More for Precons only'), open: fromMenu('Game info'), dialog: 'Precons only',
  },
  {
    what: 'someone\'s games, from their chat profile', harness: { route: 'home' }, smoke: true, dialog: 'mainman879\'s games',
    ready: (page) => openChats(page, 1),
    opener: button('mainman879: show profile'),
    open: async (page, opener) => {
      await press(opener);
      await press(page.getByRole('dialog', { name: 'mainman879 profile' }).getByRole('button', { name: 'More', exact: true }));
      await press(page.getByRole('menuitem', { name: 'Show this user\'s games' }));
    },
  },
  { what: 'a new folder', harness: { route: 'decks', storedDecks: true }, opener: button('New folder'), dialog: 'New folder' },
  { what: 'opening a shared deck', harness: { route: 'decks' }, opener: button('Open shared deck'), dialog: 'Open shared deck' },
  { what: 'share links', harness: { route: 'decks' }, opener: button('Share links'), dialog: 'My share links' },
  {
    what: 'deleting a deck', harness: { route: 'decks', storedDecks: true }, role: 'alertdialog', smoke: true,
    opener: button('More actions for Bolts'), open: fromMenu('Delete deck…'), dialog: 'Delete deck?',
  },
  {
    what: 'moving a deck', harness: { route: 'decks', storedDecks: true },
    opener: button('More actions for Bolts'), open: fromMenu('Move to folder…'), dialog: 'Move Bolts',
  },
  { what: 'changing a password', harness: { path: '/account' }, opener: button('Change Password'), dialog: 'Change password' },
  { what: 'changing an avatar', harness: { path: '/account' }, opener: button('Change Avatar'), dialog: 'Change avatar' },
  {
    what: 'restoring settings', harness: { path: '/settings' },
    opener: button('Restore all defaults'), dialog: 'Restore all defaults?',
  },
  {
    what: 'recording a shortcut', harness: { path: '/shortcuts' },
    opener: button('Edit shortcut for Roll dice…'), dialog: 'Roll dice…',
  },
  { what: 'a replay share code', harness: { route: 'replays' }, opener: button('Open share code'), dialog: 'Open share code' },
  {
    what: 'shutting down the server', harness: { path: '/administration', user: 'admin' },
    opener: button('Shut down server'), dialog: 'Shut down server',
  },
  // From here on, the dialog comes from the server's answer or takes over from another dialog, not straight from its opener.
  {
    what: 'banning a user, once their details load', harness: { path: `/player/${MODERATED}`, user: 'admin' }, smoke: true,
    opener: button('Ban from server'), dialog: 'Ban user from server',
  },
  {
    what: 'warning a user, once their details and the warnings load', harness: { path: `/player/${MODERATED}`, user: 'admin' },
    opener: button('Warn user'), dialog: 'Warn user for misconduct',
  },
  {
    what: 'a warning history, once it loads', harness: { path: `/player/${MODERATED}`, user: 'admin' },
    opener: button('View user\'s warn history'), dialog: 'Warning History',
  },
  {
    what: 'admin notes, once they load', harness: { path: `/player/${MODERATED}`, user: 'admin' },
    opener: button('View admin notes'), dialog: `Admin Notes for ${MODERATED}`,
  },
  {
    what: 'an empty ban history, which a notice replaces', harness: { path: `/player/${MODERATED}`, user: 'admin' },
    opener: button('View user\'s ban history'), dialog: 'Ban History',
  },
  {
    what: 'a temporary password, after the question', harness: { path: `/moderation?user=${MODERATED}`, user: 'admin' },
    opener: button('Reset password'), dialog: 'Password reset',
    open: async (page, opener) => {
      await press(opener);
      await press(dialogNamed(page, 'Reset Password').getByRole('button', { name: 'OK' }));
    },
  },
  {
    what: 'the note for a report in the queue', harness: { path: '/report-queue', user: 'admin' },
    ready: (page) => page.getByTestId('report-row-7').click(),
    opener: button('Resolve with note...'), dialog: 'Resolve report',
  },
  {
    what: 'a sent report, after its form and question', harness: { path: `/player/${MODERATED}`, user: 'registered' }, smoke: true,
    opener: button('Report user'), dialog: 'Report Submitted',
    open: async (page, opener) => {
      await press(opener);
      const form = dialogNamed(page, 'Report User');
      await form.getByRole('textbox', { name: 'Description', exact: true }).fill('Rude in chat');
      await press(form.getByRole('button', { name: 'Submit Report' }));
      await press(dialogNamed(page, 'Confirm Report').getByRole('button', { name: 'Yes' }));
    },
  },
  {
    what: 'a replay\'s share code, once the server sends it', harness: { route: 'replays' },
    ready: (page) => page.getByTestId('replay-item-match:1').click(),
    opener: button('Share match'), dialog: 'Replay Share Code', description: /list on the server: 1-abc$/,
  },
  {
    what: 'the card database', harness: { route: 'home' },
    opener: button('Alex'), open: fromMenu('Import cards'), dialog: 'Card database',
  },
  {
    what: 'importing from desktop', harness: { route: 'decks' },
    opener: button('Import'), open: fromMenu('From Cockatrice desktop…'), dialog: 'Import from Cockatrice',
  },
  {
    what: 'pasting a deck list instead of importing from desktop', harness: { route: 'decks' },
    opener: button('Import'), dialog: 'Import a deck',
    open: async (page, opener) => {
      await fromMenu('From Cockatrice desktop…')(page, opener);
      await press(dialogNamed(page, 'Import from Cockatrice').getByRole('button', { name: 'Paste a deck list' }));
    },
  },
  {
    what: 'choosing a printing from card details', harness: { route: 'decks', deckSave: 'failed' },
    opener: button('Actions for Lightning Bolt'), dialog: 'Choose printing',
    open: async (page, opener) => {
      await fromMenu('Card details')(page, opener);
      await press(dialogNamed(page, 'Lightning Bolt').getByRole('button', { name: 'Change printing' }));
    },
  },
  { what: 'registering', ...signedOut, opener: button('Create an account'), dialog: 'Create New Account' },
  {
    what: 'activating the account just registered', ...signedOut,
    opener: button('Create an account'), dialog: 'Account Activation',
    open: async (page, opener) => {
      await press(opener);
      await expect(dialogNamed(page, 'Create New Account')).toBeVisible();
      await page.evaluate(() => (window as LayoutWindow).layoutHarness.awaitActivation());
    },
  },
  { what: 'asking for a password reset', ...signedOut, opener: button('Forgot password?'), dialog: 'Request Password Reset' },
  {
    what: 'using a reset token', ...signedOut, opener: button('Forgot password?'), dialog: 'Reset Password',
    open: async (page, opener) => {
      await press(opener);
      await press(dialogNamed(page, 'Request Password Reset').getByRole('button', { name: 'I already have a reset token' }));
    },
  },
  {
    what: 'adding a server', ...signedOut, opener: button('Change server'), dialog: 'Add Known Host',
    open: async (page, opener) => {
      await press(opener);
      await press(page.getByRole('button', { name: 'Add new host' }));
    },
  },
  { what: 'the debug log', ...signedOut, opener: button('Debug log'), dialog: 'Debug Log' },
];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

for (const { what, harness, ready, opener: find, open = (_page, opener) => press(opener), dialog: name, role = 'dialog',
  description, background = OPEN_TABS, smoke } of CASES) {
  test(`${what}: only the dialog and new messages are reachable, and focus returns${smoke ? ' @smoke' : ''}`, async ({
    page, browserName,
  }) => {
    await openHarness(page, harness);
    await ready?.(page);
    const opener = find(page);
    await expect(opener).toBeVisible();
    if (browserName === 'chromium') {
      expect(await exposedNames(page)).toContain(background);
    }

    await open(page, opener);
    const dialog = page.getByRole(role, { name, exact: true });
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    if (description) {
      await expect(dialog).toHaveAccessibleDescription(description);
    }

    if (harness.user === 'signedOut') { // Nobody can write to them.
      await expectInactive(page, browserName, { control: opener, name: background });
    } else {
      await sendMessage(page, 'Bobby4261789', 'Are you free for a game?');
      await expectOnlyDialogAndMessage(page, browserName, { control: opener, name: background }, 'Are you free for a game?');
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });
}

test('the country list in Edit profile stays in the dialog\'s layer, and Escape closes one at a time @smoke', async ({
  page, browserName,
}) => {
  await openHarness(page, { path: '/account', user: 'registered' });
  const opener = button('Edit')(page);
  await press(opener);
  const dialog = dialogNamed(page, 'Edit user profile');
  await expect(dialog.getByRole('textbox', { name: 'Email' })).toBeFocused();
  const country = dialog.getByRole('combobox', { name: 'Country' });
  await press(country);
  const list = page.getByRole('listbox', { name: 'Country' });
  await expect(list).toBeVisible();
  await expect(country).toBeFocused();

  await sendMessage(page, 'Bobby4261789', 'Are you free for a game?');
  await expectOnlyDialogAndMessage(page, browserName, { control: opener, name: OPEN_TABS }, 'Are you free for a game?');
  if (browserName === 'chromium') {
    expect(await exposedNames(page)).toContain('Canada');
  }
  await expect(country).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(country).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('sending the note for a report disables its button and keeps focus beside it', async ({ page }) => {
  await openHarness(page, { path: '/report-queue', user: 'admin' });
  await page.getByTestId('report-row-7').click();
  const resolve = button('Resolve with note...')(page);
  await press(resolve);
  await expect(dialogNamed(page, 'Resolve report').getByRole('textbox')).toBeFocused();
  await page.keyboard.type('Warned.');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Resolve report' })).toBeHidden();
  await expect(resolve).toBeDisabled();
  await expect(page.locator('aside:focus')).toContainText('Resolving...');
});

test('a room game\'s password question takes focus and gives it back', async ({ page }) => {
  await openHarness(page, { route: 'dashboard', path: '/room/1' });
  const join = button('Join Precons only (asks for the password)')(page);
  await press(join);
  const question = dialogNamed(page, 'Password for Precons only');
  await expect(question.getByLabel('Password for Precons only')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(join).toBeFocused();
});

test('notices that arrive together each take focus, and the last returns it @smoke', async ({ page, browserName }) => {
  await openHarness(page, { route: 'home' });
  const opener = page.getByRole('button', { name: 'Notifications' });
  await opener.focus();
  await showNotice(page, 'Restart soon', 'Games are saved first.');
  await showNotice(page, 'Restart postponed', 'Carry on playing.');

  const ok = page.getByRole('dialog', { name: 'Restart soon' }).getByRole('button', { name: 'OK' });
  await expect(ok).toBeFocused();
  const first = await ok.elementHandle();
  await page.keyboard.press('Enter');
  const next = page.getByRole('dialog', { name: 'Restart postponed' }).getByRole('button', { name: 'OK' });
  await expect(next).toBeFocused();
  // Focus staying on the same button would leave a screen reader with nothing to say about the new notice.
  expect(await next.evaluate((element, before) => element === before, first)).toBe(false);
  await expectInactive(page, browserName, { control: opener, name: OPEN_TABS });

  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('viewing the top cards moves focus to the window and back, and leaves the board usable @smoke', async ({ page }) => {
  await openHarness(page, { players: 2 });
  const battlefield = ownBattlefield(page);
  await press(battlefield, 'Control+Alt+w');
  await expect(page.getByRole('dialog', { name: 'View top cards of library' }).getByRole('spinbutton')).toBeFocused();
  await page.keyboard.press('Enter');

  const view = page.getByRole('dialog', { name: /^Top 3 cards/ });
  await expect(view.getByRole('heading')).toBeFocused();
  await expect(view).not.toHaveAttribute('aria-modal');
  await expect(page.locator('#root')).not.toHaveAttribute('inert');
  expect(await gameCommands(page)).toEqual(['dumpZone']);

  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect(battlefield).toBeFocused();
});

test('Escape during a drag out of the top cards cancels the drag, keeps the window and moves nothing', async ({ page }) => {
  await openHarness(page, { players: 2 });
  await press(ownBattlefield(page), 'Control+Alt+w');
  await expect(page.getByRole('dialog', { name: 'View top cards of library' }).getByRole('spinbutton')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.showTopCards('Opt', 'Duress', 'Ponder'));
  const view = page.getByRole('dialog', { name: /^Top 3 cards/ });
  const card = view.getByRole('option', { name: 'Opt' });
  await expect(card).toBeVisible();
  await expect(view.getByRole('heading')).toBeFocused();

  const from = (await card.boundingBox())!;
  const to = await page.evaluate(() => {
    const board = document.querySelector('[data-battlefield-owner="1"]')!;
    const { left, top, right, bottom } = board.getBoundingClientRect();
    for (let y = top + 10; y < bottom; y += 10) {
      for (let x = left + 10; x < right; x += 10) {
        if (board.contains(document.elementFromPoint(x, y))) {
          return { x, y };
        }
      }
    }
    throw new Error('The window covers the whole battlefield.');
  });
  const drag = async () => {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await expect(card).toHaveCSS('opacity', '0');
  };

  await drag();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCSS('opacity', '1');
  await page.mouse.up();
  await expect(view).toBeVisible();
  expect(await gameCommands(page)).toEqual(['dumpZone']);

  // The same drag does move the card when nothing cancels it.
  await drag();
  await page.mouse.up();
  await expect.poll(() => gameCommands(page)).toEqual(['dumpZone', 'moveCard']);
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
});

test('Escape during a drag on the board keeps the selection, and the next Escape clears it', async ({ page }) => {
  await openHarness(page, { players: 2 });
  const card = ownBattlefield(page).getByRole('option').first();
  await press(card, ' ');
  const selected = page.locator('[data-card][aria-selected="true"]');
  await expect(selected).toHaveCount(1);
  const centre = async (target: Locator) => {
    const { x, y, width, height } = (await target.boundingBox())!;
    return [x + width / 2, y + height / 2] as const;
  };
  const from = await centre(card);
  const to = await centre(page.locator('[data-battlefield-owner="2"]'));
  const drag = async () => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await expect(page.locator('body')).toHaveCSS('cursor', 'grabbing');
  };

  await drag();
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveCSS('cursor', 'grabbing');
  await page.mouse.up();
  await expect(selected).toHaveCount(1);
  expect(await gameCommands(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(selected).toHaveCount(0);

  await drag();
  await page.mouse.up();
  await expect.poll(() => gameCommands(page)).toEqual(['moveCard']);
});

test('a revealed hand gives focus back to where you entered it from, not where you were as it opened', async ({ page }) => {
  await openHarness(page, { players: 2 });
  await ownBattlefield(page).focus();
  await reveal(page);
  const revealed = page.getByRole('dialog', { name: /reveals their hand$/ });
  await expect(revealed).toBeVisible();
  const life = page.getByRole('spinbutton', { name: 'Alex\'s life' });
  await life.focus();

  await press(revealed.getByRole('button', { name: 'Close' }).first());
  await expect(revealed).toBeHidden();
  await expect(life).toBeFocused();
});

test('a revealed hand leaves focus alone, and gives it back when closed from inside', async ({ page }) => {
  await openHarness(page, { players: 2 });
  const life = page.getByRole('spinbutton', { name: 'Alex\'s life' });
  await life.focus();
  await reveal(page);
  const revealed = page.getByRole('dialog', { name: /reveals their hand$/ });
  await expect(revealed).toBeVisible();
  await expect(life).toBeFocused();

  await press(revealed.getByRole('button', { name: 'Close' }).first());
  await expect(revealed).toBeHidden();
  await expect(life).toBeFocused();
});

test('a hand revealed behind a dialog waits there, and Escape closes only the dialog', async ({ page, browserName }) => {
  await openHarness(page, { players: 2 });
  await press(ownBattlefield(page), 'Control+i');
  const dice = page.getByRole('dialog', { name: 'Roll Dice' });
  const sides = dice.getByRole('textbox', { name: 'Number of sides' });
  await expect(sides).toBeFocused();
  await reveal(page);
  const revealed = page.getByRole('dialog', { name: /reveals their hand$/, includeHidden: true });
  await expect(revealed).toBeVisible();
  await expect(sides).toBeFocused();
  await expectInactive(page, browserName, {
    control: revealed.getByRole('button', { name: 'Close', includeHidden: true }).first(), name: 'Opt',
  });

  await sides.focus();
  await page.keyboard.press('Escape');
  await expect(dice).toBeHidden();
  await expect(revealed).toBeVisible();
  await expect(ownBattlefield(page)).toBeFocused();
  if (browserName === 'chromium') {
    expect(await exposedNames(page)).toContain('Opt');
  }
});

test('Escape in a dialog leaves the chat profile behind it open', async ({ page, browserName }) => {
  await openHarness(page, { route: 'home' });
  await openChats(page, 1);
  await press(button('mainman879: show profile')(page));
  const profile = page.getByRole('dialog', { name: 'mainman879 profile', includeHidden: true });
  const more = profile.getByRole('button', { name: 'More', exact: true, includeHidden: true });
  await expect(more).toBeFocused();
  await showNotice(page, 'Restart soon', 'Games are saved first.');
  const notice = page.getByRole('dialog', { name: 'Restart soon' });
  await expect(notice.getByRole('button', { name: 'OK' })).toBeFocused();
  await expectInactive(page, browserName, { ...buttonBehind(page, 'More'), control: more });

  await page.keyboard.press('Escape');
  await expect(notice).toBeHidden();
  await expect(profile).toBeVisible();
  await expect(more).toBeFocused();
});
