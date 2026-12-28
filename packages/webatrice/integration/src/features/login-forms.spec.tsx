import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';

import RegisterForm, { type RegisterFormValues } from '../../../src/features/login/forms/RegisterForm/RegisterForm';
import ResetPasswordForm, { type ResetPasswordFormValues } from '../../../src/features/login/forms/ResetPasswordForm/ResetPasswordForm';
import RequestPasswordResetForm from '../../../src/features/login/forms/RequestPasswordResetForm/RequestPasswordResetForm';
import AccountActivationForm from '../../../src/features/login/forms/AccountActivationForm/AccountActivationForm';
import RegistrationDialog from '../../../src/features/login/dialogs/RegistrationDialog/RegistrationDialog';
import ResetPasswordDialog from '../../../src/features/login/dialogs/ResetPasswordDialog/ResetPasswordDialog';

import { renderFeatureScreen } from './helpers';

// Stubbing KnownHosts decouples these specs from the known-hosts service
// (its store loads asynchronously from Dexie). The forms still drive their
// own onSubmit / state via the render-side stub. A second notification simulates
// editing the same row. Even a disabled picker receives selected-host updates.
vi.mock('@app/feature-widgets/known-hosts', () => ({
  KnownHosts: ({ value, onChange }: { value?: { host: string }; onChange: (v: unknown) => void }) => (
    <button
      type="button"
      data-testid="pick-host"
      onClick={() =>
        onChange({
          id: 1,
          name: 'h',
          host: value ? 'edited.example' : 'original.example',
          port: '4747',
          editable: false,
          remember: false,
          // RequestPasswordResetForm syncs username from the picked host on
          // change — give it a concrete value so the form doesn't need a
          // separate text input mutation in the test.
          userName: 'alice',
        })
      }
    >
      host
    </button>
  ),
  useKnownHosts: vi.fn(),
}));

beforeEach(() => {
  vi.useRealTimers();
});

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(`Common.label.${name}`);

function enter(name: string, value: string) {
  fireEvent.change(field(name), { target: { value } });
}

function checkHostEditClears(...names: string[]) {
  for (const name of names) {
    expect(field(name).value.length).toBeGreaterThan(0);
  }
  fireEvent.click(screen.getByTestId('pick-host'));
  for (const name of names) {
    expect(field(name).value.length).toBe(0);
  }
}

describe('Login forms (integration)', () => {
  it('RegisterForm clears the old password and submits a fresh one for the edited host', async () => {
    const onSubmit = vi.fn<(values: RegisterFormValues) => void>();
    renderFeatureScreen(<RegisterForm onSubmit={onSubmit} />);

    fireEvent.click(screen.getByTestId('pick-host'));
    enter('username', 'alice');
    enter('password', 'previous');
    enter('confirmPassword', 'previous');
    checkHostEditClears('password', 'confirmPassword');

    enter('password', 'replacement');
    enter('confirmPassword', 'replacement');
    fireEvent.click(screen.getByRole('button', { name: 'RegisterForm.label.register' }));

    await waitFor(() => expect(onSubmit.mock.calls.length).toBe(1));
    const [submitted] = onSubmit.mock.calls[0];
    expect(submitted.selectedHost.host).toBe('edited.example');
    expect(submitted.userName).toBe('alice');
    expect(submitted.password === 'replacement' && submitted.passwordConfirm === submitted.password).toBe(true);
  });

  it('mounts AccountActivationForm and submits a token', async () => {
    const onSubmit = vi.fn();
    renderFeatureScreen(<AccountActivationForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Common.label.token'), { target: { value: 'tok123' } });
    fireEvent.click(screen.getByRole('button', { name: 'AccountActivationForm.label.activate' }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ token: 'tok123' }));
    });
  });

  it('mounts RequestPasswordResetForm and submits with the host-driven username', async () => {
    const onSubmit = vi.fn();
    renderFeatureScreen(
      <RequestPasswordResetForm onSubmit={onSubmit} skipTokenRequest={vi.fn()} />,
    );

    // Picking the host populates the username from the host (see the mock
    // above), so no manual change is needed before submitting.
    fireEvent.click(screen.getByTestId('pick-host'));
    fireEvent.click(screen.getByRole('button', { name: 'RequestPasswordResetForm.request' }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
  });

  it('ResetPasswordForm clears the old token and password and submits fresh values for the edited host', async () => {
    const onSubmit = vi.fn<(values: ResetPasswordFormValues) => void>();
    renderFeatureScreen(<ResetPasswordForm onSubmit={onSubmit} />);

    fireEvent.click(screen.getByTestId('pick-host'));
    enter('username', 'alice');
    enter('token', 'previous-token');
    enter('password', 'previous');
    enter('passwordAgain', 'previous');
    checkHostEditClears('token', 'password', 'passwordAgain');

    enter('token', 'replacement-token');
    enter('password', 'replacement');
    enter('passwordAgain', 'replacement');
    fireEvent.click(screen.getByRole('button', { name: 'ResetPasswordForm.label.reset' }));

    await waitFor(() => expect(onSubmit.mock.calls.length).toBe(1));
    const [submitted] = onSubmit.mock.calls[0];
    expect(submitted.selectedHost.host).toBe('edited.example');
    expect(submitted.userName).toBe('alice');
    expect(submitted.token === 'replacement-token').toBe(true);
    expect(submitted.newPassword === 'replacement' && submitted.passwordAgain === submitted.newPassword).toBe(true);
  });

  it('mounts RegistrationDialog open and renders the embedded form', () => {
    renderFeatureScreen(<RegistrationDialog isOpen onSubmit={vi.fn()} />);
    expect(screen.getByText('RegistrationDialog.title')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'RegisterForm.label.register' }),
    ).toBeInTheDocument();
  });

  it('mounts ResetPasswordDialog open and renders the embedded form', () => {
    renderFeatureScreen(<ResetPasswordDialog isOpen onSubmit={vi.fn()} />);
    expect(screen.getByText('ResetPasswordDialog.title')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'ResetPasswordForm.label.reset' }),
    ).toBeInTheDocument();
  });
});
