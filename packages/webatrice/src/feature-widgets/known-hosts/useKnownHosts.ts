import { buildWebSocketUrl } from '@cockatrice/sockatrice';
import { HostDTO } from '@app/services';
import type { Host, PendingLoginHost } from '@app/types';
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
  return applyRemovals(hosts, pendingRemovals);
});

export type KnownHostsHook = Loadable<KnownHostsValue> & {
  select: (id: number) => Promise<void>;
  add: (host: Host) => Promise<HostDTO>;
  update: typeof updateKnownHost;
  remove: (id: number) => Promise<void>;
};

type Endpoint = Pick<Host, 'host' | 'port'>;
type Removal = {
  endpoint: string;
  userName?: string;
  row?: { id: number; revision?: number };
};

const forgotten = { remember: false, userName: null, hashedPassword: null };
const pendingRemovals = new Set<Removal>();

function endpointKey({ host, port }: Endpoint): string {
  try {
    return new URL(buildWebSocketUrl(host, port)).href;
  } catch {
    // Malformed legacy rows have no canonical endpoint. Match only their exact fields.
    return JSON.stringify([host, port]);
  }
}

function applyRemovals(hosts: HostDTO[], removals: Set<Removal>) {
  if (!removals.size) {
    return normalize(hosts);
  }
  return normalize(hosts.map(host => {
    const endpoint = endpointKey(host);
    const matches = [...removals].filter(r => r.endpoint === endpoint
      && (!r.row || (r.row.id === host.id && r.row.revision === host.credentialRevision)));
    if (!matches.length) {
      return host;
    }
    // A late save for Bob could be replacing Alice on this row. Invalidate
    // all earlier saves to the endpoint, but keep Alice's existing password.
    const clear = matches.some(r => !r.userName || !host.userName || r.userName.toLowerCase() === host.userName.toLowerCase());
    return Object.assign(new HostDTO(), host, clear
      ? { ...forgotten, credentialRevision: (host.credentialRevision ?? 0) + 1 }
      : { saveRevision: (host.saveRevision ?? 0) + 1 });
  }));
}

// Use fresh rows in one transaction. Keep a failed removal masked in this tab
// and retry with the next write, before a selection or probe can restore it.
async function changeHosts<T>(change: (hosts: HostDTO[]) => Promise<T>): Promise<T> {
  const { hosts, result, removals } = await HostDTO.readWrite(async () => {
    const stored = await HostDTO.getAll();
    const removals = new Set(pendingRemovals);
    const { hosts } = applyRemovals(stored, removals);
    for (const [index, host] of hosts.entries()) {
      if (host !== stored[index]) {
        await host.save();
      }
    }
    return { hosts, result: await change(hosts), removals };
  });
  removals.forEach(r => pendingRemovals.delete(r));
  knownHostsStore.setValue(applyRemovals(hosts, pendingRemovals));
  return result;
}

function requestRemoval(removal: Removal) {
  pendingRemovals.add(removal);
  const current = knownHostsStore.peek();
  if (current) {
    knownHostsStore.setValue(applyRemovals(current.hosts, new Set([removal])));
  }
  return changeHosts(async () => undefined);
}

export function forgetPassword(target: Endpoint, userName: string) {
  return requestRemoval({ endpoint: endpointKey(target), userName });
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

function hadPassword(host: Host | PendingLoginHost) {
  return 'hadSavedPassword' in host ? host.hadSavedPassword : Boolean(host.hashedPassword);
}

export const updateKnownHost = (id: number, patch: Partial<Host>, expected?: Host | PendingLoginHost) => {
  if (expected && patch.remember === false && hadPassword(expected)) {
    return requestRemoval({ endpoint: endpointKey(expected), row: { id, revision: expected.credentialRevision } });
  }
  return changeHosts(async hosts => {
    const row = hosts.find(h => h.id === id);
    if (!row || (expected && (row.host !== expected.host || row.port !== expected.port
      || row.credentialRevision !== expected.credentialRevision || row.saveRevision !== expected.saveRevision
      || row.userName !== expected.userName || hadPassword(row) !== hadPassword(expected)
      || ('hashedPassword' in expected && row.hashedPassword !== expected.hashedPassword)))) {
      return;
    }
    const edited = (patch.host !== undefined && patch.host !== row.host)
      || (patch.port !== undefined && patch.port !== row.port);
    const changedAccount = 'userName' in patch && row.userName?.toLowerCase() !== patch.userName?.toLowerCase();
    // An identical Auto Connect save in another tab must not invalidate a pending opt-out.
    const sameLogin = row.remember && patch.remember && row.userName === patch.userName
      && row.hashedPassword === patch.hashedPassword;
    if (edited || changedAccount || ('hashedPassword' in patch && !sameLogin)) {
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
};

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
