import { makeHost } from '../../../../feature-widgets/known-hosts/__mocks__/useKnownHosts';
import { t } from '../__test-utils__/schemaTranslation';
import {
  buildResetPasswordFormSchema,
  type ResetPasswordFormValues,
} from './resetPasswordFormSchema';

const baseValues = (overrides: Partial<ResetPasswordFormValues> = {}): ResetPasswordFormValues =>
  ({
    userName: 'alice',
    token: 'token123',
    newPassword: 'password1',
    passwordAgain: 'password1',
    selectedHost: makeHost({ name: 'h', host: 'h' }),
    ...overrides,
  });

describe('buildResetPasswordFormSchema', () => {
  const schema = buildResetPasswordFormSchema(t);

  test('accepts a valid payload', () => {
    expect(schema.safeParse(baseValues()).success).toBe(true);
  });

  test('rejects an empty userName', () => {
    expect(schema.safeParse(baseValues({ userName: '' })).success).toBe(false);
  });

  test('rejects an empty token', () => {
    expect(schema.safeParse(baseValues({ token: '' })).success).toBe(false);
  });

  test('rejects a new password shorter than 8 chars', () => {
    expect(
      schema.safeParse(baseValues({ newPassword: 'short', passwordAgain: 'short' })).success,
    ).toBe(false);
  });

  test('rejects mismatched password confirmation', () => {
    const result = schema.safeParse(baseValues({ passwordAgain: 'different1' }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('passwordAgain'))).toBe(true);
    }
  });

  test.each([undefined, null])('rejects a missing selectedHost (%s)', (selectedHost) => {
    const result = schema.safeParse({ ...baseValues(), selectedHost });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ['selectedHost'], message: 'Common.validation.required',
      }));
    }
  });
});
