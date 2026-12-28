import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const flushStoresAndEffects = async (): Promise<void> => {
  await act(async () => {
    await settingsStore.whenReady();
    await knownHostsStore.whenReady();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

import { settingsStore } from '../../../src/hooks/useSettings';
import {
  forgetPassword, getKnownHosts, knownHostsStore, updateKnownHost, useKnownHosts,
} from '../../../src/feature-widgets/known-hosts/useKnownHosts';
import { persistLoginCredentials } from '../../../src/features/login/persistLoginCredentials';
import { Login } from '@app/features/login';
import { autoLoginGate } from '../../../src/features/login/useAutoLogin';
import { HostDTO, SettingDTO } from '@app/services';
import { APP_USER } from '@app/types';
import { server } from '@cockatrice/datatrice';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';

import { resetDexie } from '../services/dexie/resetDexie';
import { renderAppScreen, store } from './helpers';

const simulateLogout = () => {
  store.dispatch(server.Actions.updateStatus({ status: { state: WebsocketTypes.StatusEnum.DISCONNECTED, description: null } }));
};

const seedAutoConnect = async (credential = 'stored-hash') => {
  const setting = new SettingDTO(APP_USER);
  setting.autoConnect = true;
  await setting.save();

  const id = (await HostDTO.add({
    name: 'Test Server',
    host: 'server.example',
    port: '4748',
    editable: false,
  })) as number;
  const host = (await HostDTO.get(id))!;
  host.remember = true;
  host.userName = 'alice';
  host.hashedPassword = credential;
  host.lastSelected = true;
  await host.save();
};

const attempted = (): boolean =>
  server.Selectors.getConnectionAttemptMade(store.getState());

afterEach(async () => {
  // Absorb any state updates that lingered past the test body (stores
  // resolving after unmount, trailing effect commits) so they're wrapped
  // in act and don't trip React's warning during teardown.
  await flushStoresAndEffects();
});

beforeEach(async () => {
  // setup.ts's beforeEach installs fake timers and re-creates the WebClient
  // singleton. Dexie + React async need real timers; module caches persist
  // across tests and need explicit reset.
  vi.useRealTimers();
  await resetDexie();

  // Reset the module-level caches that load from Dexie. Without this, a
  // test would read the PREVIOUS test's snapshot (the Dexie clear only
  // truncates storage, not the useSettings / useKnownHosts subscribers'
  // cached values).
  settingsStore.reset();
  knownHostsStore.reset();
  autoLoginGate.hasChecked = false;
});

describe('autoconnect — cold start', () => {
  it('auto-logs in when Dexie has autoConnect=true + host with stored credentials', async () => {
    await seedAutoConnect();

    renderAppScreen(<Login />);

    await waitFor(() => {
      expect(attempted()).toBe(true);
    });
  });

  it('does NOT attempt login when Dexie has no settings row', async () => {
    renderAppScreen(<Login />);

    await flushStoresAndEffects();

    expect(attempted()).toBe(false);
  });

  it('does NOT attempt login when autoConnect=true but lastSelected host lacks credentials', async () => {
    const setting = new SettingDTO(APP_USER);
    setting.autoConnect = true;
    await setting.save();
    await HostDTO.add({
      name: 'Unremembered',
      host: 'server.example',
      port: '4748',
      editable: false,
      lastSelected: true,
    });

    renderAppScreen(<Login />);

    await flushStoresAndEffects();

    expect(attempted()).toBe(false);
  });
});

describe('autoconnect — logout cycle (same session)', () => {
  it('does not auto-reconnect after first auto-login + logout within the same JS session', async () => {
    await seedAutoConnect();

    const first = renderAppScreen(<Login />);
    await waitFor(() => {
      expect(attempted()).toBe(true);
    });

    // Simulate "logged out and returned to /login": unmount, clear the
    // store's connectionAttemptMade flag (the app-level equivalent of
    // DISCONNECTED → status.connectionAttemptMade reset), remount.
    first.unmount();
    simulateLogout();

    renderAppScreen(<Login />);
    await flushStoresAndEffects();

    expect(attempted()).toBe(false);
  });

  it('does not auto-connect when the user enabled autoConnect mid-session and then logged out', async () => {
    const first = renderAppScreen(<Login />);
    await flushStoresAndEffects();
    expect(attempted()).toBe(false);
    first.unmount();

    await seedAutoConnect();

    renderAppScreen(<Login />);
    await flushStoresAndEffects();

    expect(attempted()).toBe(false);
  });
});

describe('autoconnect — refresh', () => {
  it('auto-connects again after resetting the session gate (page-refresh equivalent)', async () => {
    await seedAutoConnect();

    const first = renderAppScreen(<Login />);
    await waitFor(() => {
      expect(attempted()).toBe(true);
    });
    first.unmount();

    // Simulate a browser refresh: the session gate naturally resets on a
    // fresh JS context, and the real connection flag resets too.
    simulateLogout();
    autoLoginGate.hasChecked = false;

    renderAppScreen(<Login />);
    await waitFor(() => {
      expect(attempted()).toBe(true);
    });
  });
});

describe('saved credentials on an edited host (real Dexie)', () => {
  it.each([{ host: 'other.example' }, { port: '443' }])(
    'preserves a rename, then forgets the password after editing %j even with late completions', async patch => {
      await seedAutoConnect();
      const { selectedHost: original } = await getKnownHosts();
      const id = original.id!;
      await updateKnownHost(id, { name: 'Renamed', desktopPort: '4747', supportsHashedPassword: true });
      expect((await HostDTO.get(id)).hashedPassword).toBeTruthy();
      const pending = { selectedHost: original, userName: 'alice', remember: true };
      await updateKnownHost(id, patch);
      await updateKnownHost(id, { supportsHashedPassword: true }, original);
      await persistLoginCredentials('late', pending, updateKnownHost);
      expect(await HostDTO.get(id)).toMatchObject({
        ...patch, name: 'Renamed', remember: false, hashedPassword: null, userName: null,
      });
      expect((await getKnownHosts()).selectedHost.supportsHashedPassword).toBeUndefined();
      expect(original.host).toBe('server.example');
      expect(original.port).toBe('4748');
      await updateKnownHost(id, { host: original.host, port: original.port });
      await persistLoginCredentials('late', pending, updateKnownHost);
      expect((await getKnownHosts()).selectedHost.hashedPassword).toBeFalsy();
      knownHostsStore.reset();
      renderAppScreen(<Login />);
      await flushStoresAndEffects();
      expect(attempted()).toBe(false);
    },
  );

  it('never reassigns a saved password to a different account on the same server', async () => {
    await seedAutoConnect();
    const { selectedHost } = await getKnownHosts();
    await updateKnownHost(selectedHost.id!, { userName: 'ALICE' });
    expect((await getKnownHosts()).selectedHost.hashedPassword).toBeTruthy();
    await updateKnownHost(selectedHost.id!, { userName: 'bob' });
    expect((await getKnownHosts()).selectedHost.remember).toBe(false);
    expect((await HostDTO.get(selectedHost.id!)).hashedPassword).toBeFalsy();
  });

  it.each([true, false])('invalidation wins a race with the first save (save first: %s)', async saveFirst => {
    await HostDTO.add({ name: 'Local', host: 'localhost', port: '4748', editable: true, lastSelected: true });
    const { selectedHost } = await getKnownHosts();
    const save = () => persistLoginCredentials('pending', { selectedHost, remember: true, userName: 'alice' }, updateKnownHost);
    const clear = () => forgetPassword(selectedHost, 'Alice');
    await Promise.all(saveFirst ? [save(), clear()] : [clear(), save()]);
    expect((await HostDTO.get(selectedHost.id!)).hashedPassword).toBeFalsy();
    expect((await getKnownHosts()).selectedHost.remember).toBe(false);
  });

  it.each(['unchanged', 'replaced', 'restored'])(
    'honours a pending opt-out only across identical saves in another tab (%s)', async mode => {
      await seedAutoConnect('$scrypt$original');
      const { selectedHost: first } = await getKnownHosts();
      const second = await HostDTO.get(first.id!);
      const save = (selectedHost: HostDTO, credential: string) =>
        persistLoginCredentials(credential, { selectedHost, userName: 'alice', remember: true }, updateKnownHost);
      await save(second, mode === 'unchanged' ? second.hashedPassword! : '$scrypt$new');
      if (mode === 'restored') {
        await save(await HostDTO.get(first.id!), first.hashedPassword!);
      }
      await persistLoginCredentials(undefined, { selectedHost: first, userName: 'alice', remember: false }, updateKnownHost);
      knownHostsStore.reset();
      const { selectedHost: reloaded } = await getKnownHosts();
      expect(reloaded.remember).toBe(mode !== 'unchanged');
      if (mode === 'unchanged') {
        expect(Boolean(reloaded.hashedPassword)).toBe(false);
        renderAppScreen(<Login />);
        await flushStoresAndEffects();
        expect(attempted()).toBe(false);
      } else {
        expect(reloaded.hashedPassword === (mode === 'restored' ? first.hashedPassword : '$scrypt$new')).toBe(true);
      }
    },
  );

  it('rejects a pending first save for Bob over Alice after Bob resets his password', async () => {
    await seedAutoConnect();
    const { selectedHost } = await getKnownHosts();
    await forgetPassword(selectedHost, 'Bob');
    await persistLoginCredentials('pending', { selectedHost, remember: true, userName: 'bob' }, updateKnownHost);
    const row = await HostDTO.get(selectedHost.id!);
    expect(row.userName).toBe('alice');
    expect(row.hashedPassword === selectedHost.hashedPassword).toBe(true);
  });

  it('honours Alice’s pending opt-out after another tab resets Bob on the same server', async () => {
    await seedAutoConnect('$scrypt$original');
    const { selectedHost } = await getKnownHosts();
    await forgetPassword(await HostDTO.get(selectedHost.id!), 'Bob');
    await persistLoginCredentials(undefined, { selectedHost, userName: 'alice', remember: false }, updateKnownHost);
    knownHostsStore.reset();
    const { selectedHost: reloaded } = await getKnownHosts();
    expect(reloaded.remember).toBe(false);
    expect(Boolean(reloaded.hashedPassword)).toBe(false);
  });

  it('matches the effective socket address, preserving other paths, accounts and malformed rows', async () => {
    const common = { name: 'Local', host: 'test.example/play', port: '4748', editable: true,
      userName: 'alice', remember: true, hashedPassword: 'saved' };
    await HostDTO.bulkAdd([
      common, { ...common, host: 'TEST.EXAMPLE/play', port: '443' }, { ...common, host: 'test.example:443/play' },
      { ...common, host: 'test.example/Play' }, { ...common, userName: 'bob' },
      { ...common, host: 'invalid host' }, { ...common, host: 'invalid host', port: '443' },
    ]);
    await forgetPassword(common, 'ALICE');
    await forgetPassword({ host: 'invalid host', port: '443' }, 'alice');
    expect((await HostDTO.getAll()).map(h => Boolean(h.hashedPassword))).toEqual([false, false, false, true, true, true, false]);
  });

  it.each(['reset', 'opt-out'])('keeps the password masked and retries a failed %s when IndexedDB recovers', async mode => {
    await seedAutoConnect();
    const { selectedHost } = await getKnownHosts();
    const fail = vi.spyOn(HostDTO.prototype, 'save').mockRejectedValueOnce(new Error('aborted'));
    try {
      const remove = mode === 'reset' ? forgetPassword(selectedHost, 'alice')
        : persistLoginCredentials(undefined, { selectedHost, remember: false, userName: 'alice' }, updateKnownHost);
      await expect(remove).rejects.toThrow('aborted');
      expect((await getKnownHosts()).selectedHost.hashedPassword).toBeFalsy();
      expect((await HostDTO.get(selectedHost.id!)).hashedPassword).toBeTruthy();
    } finally {
      fail.mockRestore();
    }
    await updateKnownHost(selectedHost.id!, { name: 'Renamed' });
    expect((await getKnownHosts()).selectedHost.hashedPassword).toBeFalsy();
    expect((await HostDTO.get(selectedHost.id!)).hashedPassword).toBeFalsy();
    knownHostsStore.reset();
    renderAppScreen(<Login />);
    await flushStoresAndEffects();
    expect(attempted()).toBe(false);
  });

  it('clears duplicates for the affected server and account without racing selection or another account', async () => {
    await seedAutoConnect();
    const { selectedHost: original } = await getKnownHosts();
    const { result, unmount } = renderHook(useKnownHosts);
    const duplicate = { ...original, id: undefined, lastSelected: false };
    await act(async () => {
      await result.current.add({ ...duplicate, userName: 'ALICE' });
      await result.current.add({ ...duplicate, userName: 'bob' });
      const other = await result.current.add({ ...duplicate, port: '4749' });
      await Promise.all([
        forgetPassword(original, 'Alice'),
        result.current.select(other.id!),
        persistLoginCredentials('late', { selectedHost: original, remember: true, userName: 'alice' }, updateKnownHost),
      ]);
    });
    const rows = await HostDTO.getAll();
    expect(rows.map(h => [h.userName, Boolean(h.hashedPassword), Boolean(h.remember)])).toEqual([
      [null, false, false], [null, false, false], ['bob', true, true], ['alice', true, true],
    ]);
    expect((await getKnownHosts()).selectedHost.port).toBe('4749');
    expect((await HostDTO.getAll()).filter(h => h.lastSelected).map(h => h.port)).toEqual(['4749']);
    unmount();
  });
});
