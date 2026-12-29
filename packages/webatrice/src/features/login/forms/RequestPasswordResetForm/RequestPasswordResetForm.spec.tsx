import type { ComponentProps } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import type { KnownHosts } from '@app/feature-widgets/known-hosts';
import { renderWithProviders, disconnectedState } from '../../../../__test-utils__';
import { makeHost } from '../../../../feature-widgets/known-hosts/__mocks__/useKnownHosts';

let pickedHost: ReturnType<typeof makeHost>;

vi.mock('@app/feature-widgets/known-hosts', () => ({
  KnownHosts: ({ value, onChange, disabled }: ComponentProps<typeof KnownHosts>) => (
    <button
      type="button"
      data-testid="pick-host"
      disabled={disabled}
      onClick={() => onChange(pickedHost)}
    >
      host:{value ? 'set' : 'unset'}
    </button>
  ),
  useKnownHosts: vi.fn(),
}));

import RequestPasswordResetForm from './RequestPasswordResetForm';
import { server } from '@cockatrice/datatrice';

beforeEach(() => {
  pickedHost = makeHost({ id: 1, userName: 'preset' });
});

describe('RequestPasswordResetForm', () => {
  test('renders the username field, submit and skip buttons', () => {
    renderWithProviders(
      <RequestPasswordResetForm onSubmit={vi.fn()} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    expect(screen.getByLabelText('Common.label.username')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'RequestPasswordResetForm.request' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'RequestPasswordResetForm.skipRequest' }),
    ).toBeTruthy();
  });

  test('does not show the email field until MFA is challenged', () => {
    renderWithProviders(
      <RequestPasswordResetForm onSubmit={vi.fn()} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    expect(screen.queryByLabelText('Common.label.email')).toBeNull();
  });

  test('selecting a host populates the username from the host', async () => {
    renderWithProviders(
      <RequestPasswordResetForm onSubmit={vi.fn()} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    fireEvent.click(screen.getByTestId('pick-host'));
    await waitFor(() => {
      expect(
        (screen.getByLabelText('Common.label.username') as HTMLInputElement).value,
      ).toBe('preset');
    });
  });

  test('submits with the entered values when valid', async () => {
    const onSubmit = vi.fn();
    renderWithProviders(
      <RequestPasswordResetForm onSubmit={onSubmit} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    fireEvent.change(screen.getByLabelText('Common.label.username'), {
      target: { value: 'alice' },
    });
    fireEvent.click(screen.getByTestId('pick-host'));
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'RequestPasswordResetForm.request' }),
      );
    });
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ selectedHost: pickedHost });
  });

  test('does not submit when required fields are missing', async () => {
    const onSubmit = vi.fn();
    renderWithProviders(
      <RequestPasswordResetForm onSubmit={onSubmit} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    fireEvent.change(screen.getByLabelText('Common.label.username'), {
      target: { value: '' },
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'RequestPasswordResetForm.request' }),
      );
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('skip button forwards the current username to skipTokenRequest', () => {
    const skipTokenRequest = vi.fn();
    const { container } = renderWithProviders(
      <RequestPasswordResetForm onSubmit={vi.fn()} skipTokenRequest={skipTokenRequest} />,
      { preloadedState: disconnectedState },
    );
    fireEvent.change(screen.getByLabelText('Common.label.username'), {
      target: { value: 'bob' },
    });
    const submitted = vi.fn();
    container.addEventListener('submit', submitted);
    fireEvent.click(
      screen.getByRole('button', { name: 'RequestPasswordResetForm.skipRequest' }),
    );
    expect(skipTokenRequest).toHaveBeenCalledWith('bob');
    expect(submitted).not.toHaveBeenCalled();
  });

  test('shows the error message when RESET_PASSWORD_FAILED is dispatched', () => {
    const { store } = renderWithProviders(
      <RequestPasswordResetForm onSubmit={vi.fn()} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    act(() => {
      store.dispatch({ type: server.Types.RESET_PASSWORD_FAILED, payload: {} });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('RequestPasswordResetForm.error');
  });

  test.each(['server', 'account', 'unchanged'])('accepts a challenge only for the submitted request (%s)', async edit => {
    const { store } = renderWithProviders(
      <RequestPasswordResetForm onSubmit={vi.fn()} skipTokenRequest={vi.fn()} />,
      { preloadedState: disconnectedState },
    );
    fireEvent.click(screen.getByTestId('pick-host'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'RequestPasswordResetForm.request' }));
    });
    if (edit === 'account') {
      fireEvent.change(screen.getByLabelText('Common.label.username'), { target: { value: 'bob' } });
    } else if (edit === 'server') {
      pickedHost = makeHost({ id: 1, host: 'other.example', userName: 'preset' });
      fireEvent.click(screen.getByTestId('pick-host'));
    }
    act(() => {
      store.dispatch(server.Actions.disconnected());
      store.dispatch({ type: server.Types.RESET_PASSWORD_CHALLENGE, payload: {} });
    });
    if (edit === 'unchanged') {
      expect(screen.getByLabelText('Common.label.email')).toBeInTheDocument();
      expect(screen.getByText('RequestPasswordResetForm.mfaEnabled')).toBeInTheDocument();
    } else {
      expect(screen.queryByLabelText('Common.label.email')).toBeNull();
      expect(screen.getByTestId('pick-host')).toBeEnabled();
      expect(screen.getByLabelText('Common.label.username')).toBeEnabled();
    }
  });
});
