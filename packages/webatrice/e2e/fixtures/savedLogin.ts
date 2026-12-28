import { expect, type Page } from '@playwright/test';

import type { LoginPage } from '../pages';
import { E2E_HOST_LABEL } from './flows';

// Keep stored credentials out of Playwright's test results, including on failure.
export function savedLogin(page: Page, password: string): Promise<'saved' | 'empty' | 'unexpected'> {
  return page.evaluate(({ label, password }) => new Promise<'saved' | 'empty' | 'unexpected'>((resolve, reject) => {
    const open = indexedDB.open('Webatrice');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const read = database.transaction('hosts').objectStore('hosts').getAll();
      database.close();
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        const hosts: { name: string; userName?: string; remember?: boolean; hashedPassword?: string }[] = read.result;
        const host = hosts.find(row => row.name === label);
        if (!host || hosts.some(row => row !== host && row.hashedPassword)) {
          resolve('unexpected');
        } else if (!host.remember && !host.hashedPassword && !host.userName) {
          resolve('empty');
        } else if (host.remember && host.userName && host.hashedPassword
          && !host.hashedPassword.includes(password) && !host.hashedPassword.startsWith('$challenge$')) {
          resolve('saved');
        } else {
          resolve('unexpected');
        }
      };
    };
  }), { label: E2E_HOST_LABEL, password });
}

export async function signInSavingPassword(
  login: LoginPage, page: Page, username: string, password: string, automatic = false,
): Promise<void> {
  await page.getByText(automatic ? 'Sign in automatically' : 'Save password', { exact: true }).click();
  await expect(page.getByLabel('Save password')).toBeChecked();
  await login.login(username, password);
}
