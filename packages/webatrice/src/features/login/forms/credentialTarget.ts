import type { Host } from '@app/types';

export function sameLoginHost(a: Host | undefined, b: Host | undefined): boolean {
  return a?.id === b?.id && a?.host === b?.host && a?.port === b?.port;
}

export function sameAccount(a: string | undefined, b: string | undefined): boolean {
  return Boolean(a?.trim()) && a.trim().toLowerCase() === b?.trim().toLowerCase();
}
