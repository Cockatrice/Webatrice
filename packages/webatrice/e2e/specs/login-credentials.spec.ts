import { E2E_ADMIN, E2E_HOST_LABEL, E2E_JUDGE, reachHost, reachRoomsAs, registerAndReachRooms } from '../fixtures/flows';
import { savedLogin, signInSavingPassword } from '../fixtures/savedLogin';
import { queryServerDb } from '../fixtures/serverDb';
import { serverHas } from '../fixtures/serverVersion';
import { expect, test } from '../fixtures/test';
import { LoginPage, RoomsPage } from '../pages';

test.setTimeout(90_000);

test('a saved password signs a registered account in again', async ({ page }) => {
  const { login, rooms, user } = await registerAndReachRooms(page);
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  await signInSavingPassword(login, page, user.username, user.password);
  await rooms.waitForRoomList();
  await expect.poll(() => savedLogin(page, user.password)).toBe('saved');

  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  await expect(page.getByLabel(/^username$/i)).toHaveValue(user.username);
  await login.loginButton.click();
  await rooms.waitForRoomList();
});

test('editing the server clears typed and saved passwords and stops automatic sign-in', async ({ page }) => {
  const { login, rooms, user } = await registerAndReachRooms(page);
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  await signInSavingPassword(login, page, user.username, user.password, true);
  await rooms.waitForRoomList();
  await expect.poll(() => savedLogin(page, user.password)).toBe('saved');
  await page.reload();
  await rooms.waitForRoomList();

  await page.getByRole('button', { name: user.username, exact: true }).click();
  await page.getByRole('menuitem', { name: /sign out/i }).click();
  await expect(login.loginButton).toBeEnabled();
  const password = page.locator('input[name="password"]');
  await password.fill('discard this draft');
  await login.openHostPicker();
  await page.getByRole('button', { name: 'Edit e2e', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Known Host' });
  // Same isolated Servatrice under a second loopback address.
  await edit.getByLabel(/host address/i).fill('127.0.0.1');
  await edit.getByRole('button', { name: 'Save Changes' }).click();
  await expect(edit).toBeHidden();
  await expect(password).toHaveValue('');
  await expect(page.getByLabel(/^username$/i)).toHaveValue('');
  await expect.poll(() => savedLogin(page, user.password)).toBe('empty');
  await page.reload();
  await expect(login.loginButton).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByLabel('Save password')).not.toBeChecked();
  await expect(page.getByLabel(/^username$/i)).toHaveValue('');
});

test('a saved password signs a seeded older-format account in again', async ({ page }) => {
  const login = new LoginPage(page);
  const rooms = new RoomsPage(page);
  await reachHost(login);
  await signInSavingPassword(login, page, E2E_JUDGE.username, E2E_JUDGE.password);
  await rooms.waitForRoomList();
  await expect.poll(() => savedLogin(page, E2E_JUDGE.password)).toBe('saved');

  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  await expect(page.getByLabel(/^username$/i)).toHaveValue(E2E_JUDGE.username);
  await login.loginButton.click();
  await rooms.waitForRoomList();
});

test('a wrong password is refused and nothing is saved', async ({ page }) => {
  const { login, user } = await registerAndReachRooms(page);
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  await signInSavingPassword(login, page, user.username, `${user.password}wrong`);

  await expect(page.getByText(/incorrect username or password/i).first()).toBeVisible({ timeout: 15_000 });
  await expect(login.loginButton).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByLabel(/^username$/i)).toHaveValue(user.username);
  expect(await savedLogin(page, user.password)).toBe('empty');
});

test('a ban shows its end time and reason, and is indefinite without one', async ({ page }) => {
  const { login, user } = await registerAndReachRooms(page);
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  const ban = (minutes: number, reason: string) => queryServerDb(
    'insert into cockatrice_bans (user_name, ip_address, id_admin, time_from, minutes, reason, visible_reason, clientid) '
    + `select '${user.username}', '', id, now(), ${minutes}, 'e2e', '${reason}', '' `
    + `from cockatrice_users where name = '${E2E_ADMIN.username}'`,
  );

  ban(60, 'Testing bans');
  await login.login(user.username, user.password);
  await expect(page.getByText(/^You are banned until .+\. Reason: Testing bans$/)).toBeVisible({ timeout: 15_000 });
  await expect(login.loginButton).toBeEnabled({ timeout: 15_000 });

  queryServerDb(`delete from cockatrice_bans where user_name = '${user.username}'`);
  ban(0, 'Testing long bans');
  await login.login(user.username, user.password);
  await expect(page.getByText('You are banned indefinitely. Reason: Testing long bans')).toBeVisible({ timeout: 15_000 });
});

test('signing in elsewhere signs the first page out and says why', async ({ page, newContext }) => {
  const { login, user } = await registerAndReachRooms(page);

  const secondPage = await (await newContext()).newPage();
  await reachRoomsAs(secondPage, user);

  const notice = page.getByRole('dialog', { name: 'Connection closed' });
  await expect(notice).toContainText(/logged out due to logging in at another location/i, { timeout: 15_000 });
  await notice.getByRole('button', { name: 'OK' }).click();
  await expect(notice).toBeHidden();
  await expect(login.hostPicker).toBeVisible();
  await expect(page.getByText(/logged out due to logging in at another location/i)).toBeVisible();
  await new RoomsPage(secondPage).waitForRoomList();
});

test('a reset token requested from the login page sets a new password', async ({ page }) => {
  const { login, rooms, user } = await registerAndReachRooms(page);
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);

  await signInSavingPassword(login, page, user.username, user.password);
  await rooms.waitForRoomList();
  await expect.poll(() => savedLogin(page, user.password)).toBe('saved');
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);
  await page.getByRole('button', { name: /forgot password/i }).click();
  await page.getByRole('dialog').getByLabel(/^username$/i).fill(user.username);
  await page.getByRole('button', { name: 'Request Reset Token' }).click();

  const reset = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Reset Password' }) });
  await expect(reset).toBeVisible({ timeout: 15_000 });
  await expect(reset.getByLabel(/^username$/i)).toHaveValue(user.username);
  const token = queryServerDb(`select token from cockatrice_users where name = '${user.username}'`);
  expect(token).not.toBe('');

  const newPassword = `${user.password}new`;
  await reset.getByLabel(/^token$/i).fill(token);
  await reset.getByLabel(/^password$/i).fill(newPassword);
  await reset.getByLabel(/password again/i).fill(newPassword);
  await reset.getByRole('button', { name: 'Reset Password' }).click();
  await expect(page.getByText('Password Reset Successfully')).toBeVisible({ timeout: 15_000 });
  await expect(reset).toBeHidden();
  await expect.poll(() => savedLogin(page, user.password)).toBe('empty');

  await login.login(user.username, newPassword);
  await rooms.waitForRoomList();
});

test('repeated wrong passwords name the time to try again', async ({ page }) => {
  test.skip(!serverHas('deckSharing'), 'login limits arrived with Cockatrice 3.1');
  const { login, user } = await registerAndReachRooms(page);
  await page.reload();
  await login.selectHost(E2E_HOST_LABEL);

  await expect(async () => {
    await login.login(user.username, `${user.password}wrong`);
    await expect(page.getByText(/too many login attempts\. please try again after/i).first()).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
});
