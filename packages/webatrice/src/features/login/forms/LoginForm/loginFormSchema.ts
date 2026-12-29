import { z } from 'zod';
import type { TFunction } from 'i18next';
import { requiredHost } from '../requiredHost';

export const buildLoginFormSchema = (t: TFunction) =>
  z.object({
    userName: z.string().trim().min(1, t('Common.validation.required')),
    password: z.string(),
    remember: z.boolean(),
    autoConnect: z.boolean(),
    selectedHost: requiredHost(t('Common.validation.required')),
  });

type LoginFormSchema = ReturnType<typeof buildLoginFormSchema>;
export type LoginFormInput = z.input<LoginFormSchema>;
export type LoginFormOutput = z.output<LoginFormSchema>;

export type LoginFormValues = LoginFormOutput & {
  // Set by an explicit user action only, never by a server capability probe.
  allowWeakerSignIn?: 'legacyHash' | 'direct';
};
