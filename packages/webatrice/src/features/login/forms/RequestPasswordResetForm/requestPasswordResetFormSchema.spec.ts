import { makeHost } from '../../../../feature-widgets/known-hosts/__mocks__/useKnownHosts';
import { t } from '../__test-utils__/schemaTranslation';
import {
  buildRequestPasswordResetFormSchema,
  type RequestPasswordResetFormValues,
} from './requestPasswordResetFormSchema';

const baseValues = (
  overrides: Partial<RequestPasswordResetFormValues> = {},
): RequestPasswordResetFormValues =>
  ({
    userName: 'alice',
    email: '',
    selectedHost: makeHost({ name: 'h', host: 'h' }),
    ...overrides,
  });

describe('buildRequestPasswordResetFormSchema — not MFA', () => {
  const schema = buildRequestPasswordResetFormSchema(t, false);

  test('accepts a valid payload without email', () => {
    expect(schema.safeParse(baseValues()).success).toBe(true);
  });

  test('rejects an empty userName', () => {
    expect(schema.safeParse(baseValues({ userName: '' })).success).toBe(false);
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

  test('allows an empty email when not MFA', () => {
    expect(schema.safeParse(baseValues({ email: '' })).success).toBe(true);
  });
});

describe('buildRequestPasswordResetFormSchema — MFA', () => {
  const schema = buildRequestPasswordResetFormSchema(t, true);

  test('rejects an empty email when MFA is enabled', () => {
    expect(schema.safeParse(baseValues({ email: '' })).success).toBe(false);
  });

  test('accepts a populated email when MFA is enabled', () => {
    expect(schema.safeParse(baseValues({ email: 'a@b.com' })).success).toBe(true);
  });
});
