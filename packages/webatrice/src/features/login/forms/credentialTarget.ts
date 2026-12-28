import type { Host } from '@app/types';

type LoginHost = Pick<Host, 'id' | 'host' | 'port'>;

export function sameLoginHost(a: LoginHost | undefined, b: LoginHost | undefined): boolean {
  return a?.id === b?.id && a?.host === b?.host && a?.port === b?.port;
}

export function matchesLoginEndpoint(host: LoginHost, target: Pick<Host, 'host' | 'port'> | null): boolean {
  return host.host === target?.host && host.port === target.port;
}

export function sameAccount(a: string | undefined, b: string | undefined): boolean {
  return Boolean(a?.trim()) && a.trim().toLowerCase() === b?.trim().toLowerCase();
}
