import { expect, type Locator, type Page } from '@playwright/test';

import type { LayoutWindow } from './harness';

/** A control on the page behind a dialog, and a name found nowhere else that assistive technology must lose with it. */
export interface Background {
  control: Locator;
  name: string;
}

export const buttonBehind = (page: Page, name: string): Background => ({
  control: page.locator('#root').getByRole('button', { name, includeHidden: true }).first(),
  name,
});

export const sendMessage = (page: Page, from: string, text: string) => page.evaluate(([sender, body]) =>
  (window as LayoutWindow).layoutHarness.privateMessage(sender, body), [from, text]);

export const showNotice = (page: Page, title: string, content: string) => page.evaluate(([heading, body]) =>
  (window as LayoutWindow).layoutHarness.notice(heading, body), [title, content]);

/** What assistive technology is given: the names of every node Chromium does not leave out. */
export async function exposedNames(page: Page): Promise<string[]> {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  await session.detach();
  return nodes.filter((node) => !node.ignored).map((node) => String(node.name?.value ?? '')).filter(Boolean);
}

export async function expectInactive(page: Page, browserName: string, { control, name }: Background): Promise<void> {
  await control.evaluate((element: HTMLElement) => element.focus());
  await expect(control).not.toBeFocused();
  if (browserName === 'chromium') {
    expect(await exposedNames(page)).not.toContain(name);
  }
}

export async function expectOnlyDialogAndMessage(
  page: Page, browserName: string, background: Background, text: string,
): Promise<void> {
  const live = page.locator('[aria-live="polite"]').filter({ hasText: text });
  await expect(live).toHaveCount(1);
  expect(await live.evaluate((region) => region.closest('[inert],[aria-hidden="true"]'))).toBeNull();
  if (browserName === 'chromium') {
    expect(await exposedNames(page)).toContain(text);
  }
  await expectInactive(page, browserName, background);
}
