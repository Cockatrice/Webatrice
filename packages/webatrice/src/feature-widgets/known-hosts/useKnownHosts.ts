import { HostDTO } from '@app/services';
import { Host } from '@app/types';
import { DefaultHosts } from '@app/utils';

import { createSharedStore, Loadable, useSharedStore } from '@app/hooks';

export interface KnownHostsValue {
  hosts: HostDTO[];
  selectedHost: HostDTO;
}

const fallbackHost = (hosts: HostDTO[]): HostDTO => {
  const [preferred] = DefaultHosts;
  return hosts.find((h) => h.host === preferred?.host && h.port === preferred?.port) ?? hosts[0];
};

const normalize = (hosts: HostDTO[]): KnownHostsValue => {
  const existing = hosts.find((h) => h.lastSelected);
  return { hosts, selectedHost: existing ?? fallbackHost(hosts) };
};

export const knownHostsStore = createSharedStore<KnownHostsValue>(async () => {
  let hosts = await HostDTO.getAll();
  if (!hosts?.length) {
    await HostDTO.bulkAdd(DefaultHosts);
    hosts = await HostDTO.getAll();
  }
  return normalize(hosts);
});

export type KnownHostsHook = Loadable<KnownHostsValue> & {
  select: (id: number) => Promise<void>;
  add: (host: Host) => Promise<HostDTO>;
  update: typeof updateKnownHost;
  remove: (id: number) => Promise<void>;
};

// Always patch fresh rows in one transaction. A selection or probe finishing late
// must never put an old copy of a password back, including from another tab.
async function changeHosts<T>(change: (hosts: HostDTO[]) => Promise<T>): Promise<T> {
  const { hosts, result } = await HostDTO.readWrite(async () => {
    const hosts = await HostDTO.getAll();
    return { hosts, result: await change(hosts) };
  });
  knownHostsStore.setValue(normalize(hosts));
  return result;
}

const select = (id: number) => changeHosts(async hosts => {
  const target = hosts.find((h) => h.id === id);
  if (!target) {
    throw new Error(`useKnownHosts.select: unknown host id ${id}`);
  }
  for (const host of hosts) {
    if (Boolean(host.lastSelected) !== (host === target)) {
      host.lastSelected = host === target;
      await host.save();
    }
  }
});

const add = (host: Host) => changeHosts(async hosts => {
  const created = await HostDTO.get((await HostDTO.add(host)) as number);
  hosts.push(created);
  return created;
});

const forgotten = { remember: false, userName: null, hashedPassword: null };

export const updateKnownHost = (id: number, patch: Partial<Host>, expected?: Host) =>
  changeHosts(async hosts => {
    const row = hosts.find(h => h.id === id);
    if (!row || (expected && (row.host !== expected.host || row.port !== expected.port
      || row.credentialRevision !== expected.credentialRevision
      || row.userName !== expected.userName || row.hashedPassword !== expected.hashedPassword))) {
      return;
    }
    const edited = (patch.host !== undefined && patch.host !== row.host)
      || (patch.port !== undefined && patch.port !== row.port);
    const changedAccount = 'userName' in patch && row.userName?.toLowerCase() !== patch.userName?.toLowerCase();
    if (edited || changedAccount || 'hashedPassword' in patch) {
      row.credentialRevision = (row.credentialRevision ?? 0) + 1;
    }
    Object.assign(row, patch);
    if (edited) {
      Object.assign(row, forgotten, { supportsHashedPassword: undefined });
    } else if (changedAccount && row.hashedPassword && !('hashedPassword' in patch)) {
      row.hashedPassword = null;
      row.remember = false;
    }
    await row.save();
    return row;
  });

export function forgetPassword(target: Pick<Host, 'host' | 'port'>, userName: string) {
  // A pending first save can still be carrying a row without a userName.
  const matches = (row: Host) => row.host === target.host && row.port === target.port
    && (!row.userName || row.userName.toLowerCase() === userName.toLowerCase());
  const clear = (row: HostDTO) => Object.assign(row, forgotten, {
    credentialRevision: (row.credentialRevision ?? 0) + 1,
  });

  // Stop offering the stale password immediately, even if the transaction aborts.
  const current = knownHostsStore.peek();
  if (current) {
    knownHostsStore.setValue(normalize(current.hosts.map(row =>
      matches(row) ? clear(Object.assign(new HostDTO(), row)) : row)));
  }
  return changeHosts(async hosts => {
    for (const row of hosts) {
      if (matches(row)) {
        await clear(row).save();
      }
    }
  });
}

const remove = (id: number) => changeHosts(async hosts => {
  const index = hosts.findIndex(h => h.id === id);
  if (index < 0) {
    return;
  }
  const { selectedHost } = normalize(hosts);
  await HostDTO.delete(id);
  hosts.splice(index, 1);
  if (selectedHost.id === id && hosts.length) {
    const next = fallbackHost(hosts);
    next.lastSelected = true;
    await next.save();
  }
});

export function useKnownHosts(): KnownHostsHook {
  const state = useSharedStore(knownHostsStore);
  return { ...state, select, add, update: updateKnownHost, remove };
}

export const getKnownHosts = (): Promise<KnownHostsValue> =>
  Promise.resolve(knownHostsStore.peek() ?? knownHostsStore.whenReady());
