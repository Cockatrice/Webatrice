import { z } from 'zod';
import type { TFunction } from 'i18next';
import { requiredHost } from '../requiredHost';

export const buildRequestPasswordResetFormSchema = (t: TFunction, isMFA: boolean) =>
  z.object({
    userName: z.string().trim().min(1, t('Common.validation.required')),
    email: isMFA
      ? z.string().trim().min(1, t('Common.validation.required'))
      : z.string().trim().optional(),
    selectedHost: requiredHost(t('Common.validation.required')),
  });

export type RequestPasswordResetFormValues = z.infer<
  ReturnType<typeof buildRequestPasswordResetFormSchema>
>;
