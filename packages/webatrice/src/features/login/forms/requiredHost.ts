import { z } from 'zod';
import type { HostDTO } from '@app/services';

// KnownHosts can report no selection while loading. Only a selected host may be submitted.
export function requiredHost(message: string): z.ZodType<HostDTO, HostDTO | undefined> {
  return z.custom<HostDTO>((host) => host !== undefined && host !== null, { message });
}
