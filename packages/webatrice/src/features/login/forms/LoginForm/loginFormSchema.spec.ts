import { makeHost } from '../../../../feature-widgets/known-hosts/__mocks__/useKnownHosts';
import { t } from '../__test-utils__/schemaTranslation';
import { buildLoginFormSchema, type LoginFormInput } from './loginFormSchema';

describe('buildLoginFormSchema', () => {
  const schema = buildLoginFormSchema(t);
  const loading: LoginFormInput = {
    userName: 'alice',
    password: '',
    remember: false,
    autoConnect: false,
    selectedHost: undefined,
  };

  test.each([loading, { ...loading, selectedHost: null }])('rejects a missing host ($selectedHost)', (values) => {
    const result = schema.safeParse(values);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ['selectedHost'], message: 'Common.validation.required',
      }));
    }
  });

  test('accepts the selected host without taking sign-in permission from form fields', () => {
    const values = { ...loading, selectedHost: makeHost() };
    expect(schema.parse({ ...values, allowWeakerSignIn: 'direct' })).toEqual(values);
  });
});
