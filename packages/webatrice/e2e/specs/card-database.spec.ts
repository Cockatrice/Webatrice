import { text } from 'node:stream/consumers';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/test';
import { registerAndReachRooms } from '../fixtures/flows';

const setXml = (code: string) => `<?xml version="1.0" encoding="UTF-8"?>
<cockatrice_carddatabase version="4">
  <sets><set><name>${code}</name><longname>Set ${code}</longname><settype>Custom</settype><releasedate>2020-01-01</releasedate></set></sets>
  <cards><card><name>Card ${code}</name><text/><prop><type>Artifact</type></prop><set>${code}</set></card></cards>
</cockatrice_carddatabase>`;

async function openCardDatabase(page: Page, tabName: string) {
  const { user } = await registerAndReachRooms(page);
  const menu = page.getByRole('button', { name: user.username, exact: true });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Import cards' }).click();
  const dialog = page.getByRole('dialog', { name: 'Card database' });
  const tab = (name: string) => dialog.getByRole('tab', { name });
  await tab(tabName).click();
  return { dialog, tab, menu };
}

/** A real double-click: both presses at one spot, whatever has opened there in between. */
async function doubleClick(page: Page, target: ReturnType<Page['locator']>) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
}

/** Makes the app's next write to `table` wait behind another one, until the returned function is called. */
async function holdWrites(page: Page, table: string) {
  await page.evaluate(async (store) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('Webatrice');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction(store, 'readwrite');
    let held = true;
    Object.assign(window, { releaseWrites: () => {
      held = false;
    } });
    await new Promise<void>((resolve) => {
      const wait = () => {
        const request = transaction.objectStore(store).count();
        request.onsuccess = () => {
          resolve();
          if (held) {
            wait();
          } else {
            db.close();
          }
        };
      };
      wait();
    });
  }, table);
  return () => page.evaluate(() => (window as unknown as { releaseWrites: () => void }).releaseWrites());
}

/** What the player reads after `failNextTokenWrite`, which makes the browser report full storage. */
const STORAGE_FULL = 'This browser has no storage space left for card data. Free up some space, then try again.';

async function failNextTokenWrite(page: Page) {
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function failOnce(this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name !== 'cardSources') {
        return put.apply(this, args);
      }
      IDBObjectStore.prototype.put = put;
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
}

async function holdEnter(page: Page) {
  for (let press = 0; press < 6; press++) {
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
}

test('TK.xml waits for a token save and exports only saved edits', async ({ page }) => {
  test.setTimeout(90_000);
  const { dialog } = await openCardDatabase(page, 'Custom tokens');
  const newName = dialog.getByRole('textbox', { name: 'Please enter the name of the token:' });
  const pt = dialog.getByRole('textbox', { name: 'P/T' });
  const save = dialog.getByRole('button', { name: 'Save token' });
  const exportButton = dialog.getByRole('button', { name: 'Export TK.xml' });
  const checkExport = async (expected: string) => {
    await expect(exportButton).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
    expect(download.suggestedFilename()).toBe('TK.xml');
    expect(await text(await download.createReadStream())).toContain(`<pt>${expected}</pt>`);
  };

  await newName.fill('Spirit');
  await newName.press('Enter');
  await pt.fill('2/3');
  await save.click();
  await pt.fill('4/4');
  await expect(save).toBeEnabled();

  const release = await holdWrites(page, 'cardSources');
  try {
    await save.click();
    await expect(exportButton).toBeDisabled();
    await pt.fill('5/5');
    await expect(exportButton).toBeDisabled();
  } finally {
    await release();
  }
  await checkExport('4/4');
  await expect(pt).toHaveValue('5/5');
  await expect(save).toBeEnabled();

  await failNextTokenWrite(page);
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText(STORAGE_FULL);
  await checkExport('4/4');
  await expect(pt).toHaveValue('5/5');
  await save.click();
  await checkExport('5/5');
});

test('unsaved token edits are only lost after a question', async ({ page }) => {
  test.setTimeout(90_000);
  const { dialog, tab, menu } = await openCardDatabase(page, 'Custom tokens');
  const token = (name: string) => dialog.getByRole('option', { name });
  const annotation = dialog.getByRole('textbox', { name: 'Annotation' });
  const prompt = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
  const keep = prompt.getByRole('button', { name: 'Keep editing' });
  const discard = prompt.getByRole('button', { name: 'Discard changes' });
  const newName = dialog.getByRole('textbox', { name: 'Please enter the name of the token:' });

  for (const name of ['Angel', 'Zombie']) {
    await newName.fill(name);
    await newName.press('Enter');
    await expect(token(name)).toHaveAttribute('aria-selected', 'true');
  }

  await test.step('keeping them leaves everything as it was, whichever way out was tried', async () => {
    await annotation.fill('Decayed');
    for (const leave of [
      () => page.keyboard.press('Escape'),
      () => tab('Loaded data').click(),
      () => dialog.getByRole('button', { name: 'Close', exact: true }).click(),
      () => page.mouse.click(5, 5),
      () => token('Angel').click(),
      () => doubleClick(page, token('Angel')),
      async () => {
        await token('Zombie').focus();
        await page.keyboard.press('ArrowUp');
      },
      async () => {
        await newName.fill('Cat');
        await newName.press('Enter');
      },
    ]) {
      await leave();
      await expect(prompt).toHaveAccessibleDescription(/Your changes to Zombie/);
      await expect(keep).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(prompt).toBeHidden();
      await expect(dialog).toBeVisible();
      await expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
      await expect(annotation).toHaveValue('Decayed');
      await expect(annotation).toBeFocused();
    }
    await expect(token('Cat')).toHaveCount(0);
  });

  await test.step('answering with Enter does not save the token', async () => {
    await page.keyboard.press('Escape');
    await expect(keep).toBeFocused();
    await holdEnter(page);
    await expect(annotation).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Save token' })).toBeEnabled();
  });

  await test.step('discarding them carries on, with focus where it was headed', async () => {
    await token('Angel').click();
    await discard.click();
    await expect(token('Angel')).toBeFocused();
    await expect(annotation).toHaveValue('');
    await page.keyboard.press('ArrowDown');
    await expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
    await expect(annotation).toHaveValue('');

    await annotation.fill('Decayed');
    await tab('Loaded data').click();
    await discard.click();
    await expect(tab('Loaded data')).toBeFocused();
    await expect(dialog.getByRole('tabpanel', { name: 'Loaded data' })).toBeVisible();
  });

  await test.step('a saved token leaves without a question', async () => {
    await tab('Custom tokens').click();
    await token('Zombie').click();
    await annotation.fill('Decayed');
    await dialog.getByRole('button', { name: 'Save token' }).click();
    await tab('Loaded data').click();
    await expect(dialog.getByRole('tabpanel', { name: 'Loaded data' })).toBeVisible();
    await expect(prompt).toBeHidden();
    await tab('Custom tokens').click();
    await token('Zombie').click();
    await expect(annotation).toHaveValue('Decayed');
  });

  await test.step('typing goes on during a slow save, and what came later is not lost', async () => {
    const save = dialog.getByRole('button', { name: 'Save token' });
    await annotation.fill('A');
    const release = await holdWrites(page, 'cardSources');
    await annotation.press('Enter');
    await expect(save).toBeDisabled();
    await expect(annotation).toBeFocused();
    await tab('Loaded data').click();
    await expect(prompt).toBeHidden();
    await annotation.fill('B');
    await release();
    await expect(keep).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(annotation).toHaveValue('B');
    await expect(annotation).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(save).toBeDisabled();
    await expect(annotation).toBeFocused();
  });

  await test.step('a failed save leaves the edits and focus in place', async () => {
    await annotation.fill('C');
    await expect(dialog.getByRole('button', { name: 'Save token' })).toBeEnabled(); // The save before this one is done.
    await failNextTokenWrite(page);
    await annotation.press('Enter');
    await expect(dialog.getByRole('alert')).toContainText(STORAGE_FULL);
    await expect(annotation).toHaveValue('C');
    await expect(annotation).toBeFocused();
    await tab('Loaded data').click();
    await expect(keep).toBeFocused();
    await page.keyboard.press('Escape');
  });

  await test.step('adding a token and closing the window work after a discard', async () => {
    await annotation.fill('Other');
    await newName.fill('Cat');
    await newName.press('Enter');
    await discard.click();
    await expect(token('Cat')).toHaveAttribute('aria-selected', 'true');
    await expect(token('Cat')).toBeFocused();
    await annotation.fill('Other');
    await page.keyboard.press('Escape');
    await discard.click();
    await expect(dialog).toBeHidden();
    await expect(menu).toBeFocused();
  });
});

test('unsaved set changes are only lost after a question', async ({ page }) => {
  test.setTimeout(90_000);
  const { dialog, tab, menu } = await openCardDatabase(page, 'Loaded data');
  const prompt = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
  const keep = prompt.getByRole('button', { name: 'Keep editing' });
  const discard = prompt.getByRole('button', { name: 'Discard changes' });
  const set = (code: string) => dialog.getByRole('checkbox', { name: code });
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  const reopen = async () => {
    await menu.click();
    await page.getByRole('menuitem', { name: 'Import cards' }).click();
    await tab('Manage sets').click();
  };
  await dialog.locator('input[type=file]').setInputFiles(['AAA', 'BBB'].map((code) => ({
    name: `${code}.xml`, mimeType: 'text/xml', buffer: Buffer.from(setXml(code)),
  })));
  await expect(dialog.getByRole('button', { name: /^Remove / })).toHaveCount(2);
  const newSets = dialog.getByRole('alertdialog', { name: 'New sets found' });
  if (await newSets.isVisible()) {
    await newSets.getByRole('button', { name: 'Yes', exact: true }).click();
  }
  await tab('Manage sets').click();
  await expect(set('AAA')).toBeChecked();

  await test.step('keeping them leaves everything as it was, whichever way out was tried', async () => {
    await set('AAA').focus();
    await page.keyboard.press('Space');
    for (const leave of [
      () => page.keyboard.press('Escape'),
      () => tab('Loaded data').click(),
      () => dialog.getByRole('button', { name: 'Close', exact: true }).click(),
      () => page.mouse.click(5, 5),
    ]) {
      await leave();
      await expect(prompt).toHaveAccessibleDescription(/Your changes to the sets/);
      await expect(keep).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(prompt).toBeHidden();
      await expect(set('AAA')).not.toBeChecked();
      await expect(set('AAA')).toBeFocused();
    }
  });

  await test.step('changes that were undone leave without a question', async () => {
    await page.keyboard.press('Space');
    await expect(save).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(menu).toBeFocused();
  });

  await test.step('discarding them carries on, with focus where it was headed', async () => {
    await reopen();
    await set('AAA').click();
    await tab('Loaded data').click();
    await discard.click();
    await expect(tab('Loaded data')).toBeFocused();
    await tab('Manage sets').click();
    await expect(set('AAA')).toBeChecked();
  });

  await test.step('a slow save closes the window only once nothing newer would be lost', async () => {
    await set('AAA').click();
    const release = await holdWrites(page, 'setPreferences');
    await save.click();
    await expect(save).toBeDisabled();
    await set('BBB').click();
    await release();
    await expect(keep).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(set('BBB')).not.toBeChecked();
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(prompt).toBeHidden();

    await reopen();
    await expect(set('AAA')).not.toBeChecked();
    await expect(set('BBB')).not.toBeChecked();
  });

  await test.step('a tab chosen during a slow save opens once it is done, and the window stays', async () => {
    await set('AAA').click();
    const release = await holdWrites(page, 'setPreferences');
    await save.click();
    await expect(save).toBeDisabled();
    await tab('Loaded data').click();
    await expect(tab('Manage sets')).toHaveAttribute('aria-selected', 'true');
    await release();
    await expect(dialog.getByRole('tabpanel', { name: 'Loaded data' })).toBeVisible();
    await tab('Manage sets').click();
    await expect(set('AAA')).toBeChecked();
  });
});

test('one action removes at most one card file', async ({ page }) => {
  test.setTimeout(90_000);
  const { dialog } = await openCardDatabase(page, 'Loaded data');
  const remove = (name: string) => dialog.getByRole('button', { name: `Remove ${name}` });
  const removable = dialog.getByRole('button', { name: /^Remove / });
  const question = page.getByRole('dialog', { name: /^Remove .*\?$/ });
  const confirm = question.getByRole('button', { name: 'Remove file' });
  const codes = ['AAA', 'BBB', 'CCC', 'DDD'];
  await dialog.locator('input[type=file]').setInputFiles(codes.map((code) => ({
    name: `${code}.xml`, mimeType: 'text/xml', buffer: Buffer.from(setXml(code)),
  })));
  await expect(removable).toHaveCount(4);
  const newSets = dialog.getByRole('alertdialog', { name: 'New sets found' });
  if (await newSets.isVisible()) {
    await newSets.getByRole('button', { name: 'Yes', exact: true }).click();
  }

  for (const width of [1280, 480]) {
    await test.step(`a double-click asks once and removes nothing, ${width} px wide`, async () => {
      await page.setViewportSize({ width, height: 720 });
      await doubleClick(page, remove('AAA.xml'));
      await expect(page.getByRole('dialog', { name: 'Remove AAA.xml?' })).toBeVisible();
      await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(question).toBeHidden();
      await expect(remove('AAA.xml')).toBeFocused();
      await expect(removable).toHaveCount(4);
    });
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  await test.step('Enter held on Remove neither answers nor closes the question', async () => {
    await holdEnter(page);
    await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(remove('AAA.xml')).toBeFocused();
    await expect(removable).toHaveCount(4);
  });

  await test.step('a double-click on the answer removes only the chosen file', async () => {
    await remove('AAA.xml').click();
    await doubleClick(page, confirm);
    await expect(remove('AAA.xml')).toHaveCount(0);
    await expect(removable).toHaveCount(3);
    await expect(question).toBeHidden();
  });

  await test.step('focus moves to the next file, then to a button that is always there', async () => {
    for (const [name, next] of [['BBB', 'CCC'], ['DDD', 'CCC'], ['CCC', null]]) {
      await remove(`${name}.xml`).focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await expect(confirm).toBeFocused();
      await holdEnter(page);
      await expect(remove(`${name}.xml`)).toHaveCount(0);
      await expect(next ? remove(`${next}.xml`) : dialog.getByRole('button', { name: 'Add custom sets/cards' })).toBeFocused();
      await expect(question).toBeHidden();
    }
  });
});
