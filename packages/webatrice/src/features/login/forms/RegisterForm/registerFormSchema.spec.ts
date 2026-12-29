import { makeHost } from '../../../../feature-widgets/known-hosts/__mocks__/useKnownHosts';
import { t } from '../__test-utils__/schemaTranslation';
import { buildRegisterFormSchema, type RegisterFormValues } from './registerFormSchema';

const baseValues = (overrides: Partial<RegisterFormValues> = {}): RegisterFormValues =>
  ({
    userName: 'alice',
    password: 'password1',
    passwordConfirm: 'password1',
    email: '',
    emailConfirm: '',
    realName: '',
    country: '',
    selectedHost: makeHost({ name: 'h', host: 'h' }),
    ...overrides,
  });

describe('buildRegisterFormSchema — email not required', () => {
  const schema = buildRegisterFormSchema(t, false);

  test('accepts a valid payload', () => {
    expect(schema.safeParse(baseValues()).success).toBe(true);
  });

  test('rejects an empty userName', () => {
    const result = schema.safeParse(baseValues({ userName: '' }));
    expect(result.success).toBe(false);
  });

  test('rejects a password shorter than 8 chars', () => {
    const result = schema.safeParse(baseValues({ password: 'short', passwordConfirm: 'short' }));
    expect(result.success).toBe(false);
  });

  test('rejects mismatched password confirmation', () => {
    const result = schema.safeParse(baseValues({ passwordConfirm: 'different1' }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('passwordConfirm'))).toBe(true);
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

  test('allows empty email when email is not required', () => {
    expect(schema.safeParse(baseValues({ email: '', emailConfirm: '' })).success).toBe(true);
  });
});

describe('buildRegisterFormSchema — email required', () => {
  const schema = buildRegisterFormSchema(t, true);

  test('rejects an empty email when required', () => {
    const result = schema.safeParse(baseValues({ email: '', emailConfirm: '' }));
    expect(result.success).toBe(false);
  });

  test('rejects mismatched email confirmation', () => {
    const result = schema.safeParse(
      baseValues({ email: 'a@b.com', emailConfirm: 'c@d.com' }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('emailConfirm'))).toBe(true);
    }
  });

  test('accepts matching emails', () => {
    expect(
      schema.safeParse(baseValues({ email: 'a@b.com', emailConfirm: 'a@b.com' })).success,
    ).toBe(true);
  });
});
