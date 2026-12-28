import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../../hooks/useSettings');
vi.mock('../../feature-widgets/known-hosts/useKnownHosts');
// Stub the KnownHosts UI so importing the widget barrel doesn't drag MUI in.
vi.mock('../../feature-widgets/known-hosts/KnownHosts', () => ({ default: () => null }));

type AnyRecord = Record<string, any>;

let useAutoLoginModule: typeof import('./useAutoLogin');
let getSettingsMock: any;
let getKnownHostsMock: any;
let makeSettings: (o?: AnyRecord) => AnyRecord;
let makeHost: (o?: AnyRecord) => AnyRecord;

beforeEach(async () => {
  // Fresh module graph per test so autoLoginGate.hasChecked resets.
  vi.resetModules();
  useAutoLoginModule = await import('./useAutoLogin');
  const settingsMockModule = await import('../../hooks/__mocks__/useSettings');
  const hostsMockModule = await import('../../feature-widgets/known-hosts/__mocks__/useKnownHosts');
  getSettingsMock = settingsMockModule.getSettings;
  getKnownHostsMock = hostsMockModule.getKnownHosts;
  makeSettings = settingsMockModule.makeSettings as any;
  makeHost = hostsMockModule.makeHost as any;
});

interface ConfigureOptions {
  autoConnect?: boolean;
  remember?: boolean;
  hashedPassword?: string;
  userName?: string;
}

const configure = ({
  autoConnect = false,
  remember = false,
  hashedPassword = undefined,
  userName = 'joe',
}: ConfigureOptions) => {
  const settings = makeSettings({ autoConnect });
  const host = makeHost({ remember, hashedPassword, userName, lastSelected: true });

  getSettingsMock.mockResolvedValue(settings);
  getKnownHostsMock.mockResolvedValue({ hosts: [host], selectedHost: host });
};

describe('useAutoLogin', () => {
  test('fires onLogin when all conditions are met', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: true, hashedPassword: 'hp', userName: 'joe' });

    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));

    await waitFor(() => expect(onLogin).toHaveBeenCalledTimes(1));
    expect(onLogin.mock.calls[0][0]).toMatchObject({
      userName: 'joe',
      remember: true,
      password: '',
    });
  });

  test('does not fire when settings.autoConnect is false', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: false, remember: true, hashedPassword: 'hp' });

    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));

    // Let the pending promise flush.
    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('does not fire when host lacks remember flag', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: false, hashedPassword: 'hp' });

    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));

    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('does not fire when host lacks hashedPassword', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: true, hashedPassword: undefined });

    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));

    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('uses the current saved server if settings resolve after its address changed', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: true, hashedPassword: 'hp' });
    let release!: () => void;
    getSettingsMock.mockReturnValue(new Promise(resolve => {
      release = () => resolve(makeSettings({ autoConnect: true }));
    }));
    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));
    const host = makeHost({ host: 'new.example', remember: false });
    getKnownHostsMock.mockResolvedValue({ hosts: [host], selectedHost: host });
    release();
    await waitFor(() => expect(useAutoLoginModule.autoLoginGate.hasChecked).toBe(true));
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('does not send an unscoped credential without a saved username', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: true, hashedPassword: 'hp', userName: '' });
    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));
    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('does not fire when a connection attempt is already in flight', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: true, hashedPassword: 'hp' });

    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, true));

    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('fires at most once per session, even across unmount + remount', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: true, remember: true, hashedPassword: 'hp' });

    const { unmount } = renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));
    await waitFor(() => expect(onLogin).toHaveBeenCalledTimes(1));

    unmount();
    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));

    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).toHaveBeenCalledTimes(1);
  });

  test('manual login then logout does NOT auto-connect on return to /login', async () => {
    const onLogin = vi.fn();

    configure({ autoConnect: false, remember: true, hashedPassword: 'hp' });
    const { unmount } = renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));
    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();

    unmount();
    configure({ autoConnect: true, remember: true, hashedPassword: 'hp' });
    renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));

    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('ticking the auto-connect checkbox after mount does NOT trigger a login', async () => {
    const onLogin = vi.fn();
    configure({ autoConnect: false, remember: true, hashedPassword: 'hp' });

    const { rerender } = renderHook(() => useAutoLoginModule.useAutoLogin(onLogin, false));
    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();

    configure({ autoConnect: true, remember: true, hashedPassword: 'hp' });
    rerender();

    await Promise.resolve();
    await Promise.resolve();
    expect(onLogin).not.toHaveBeenCalled();
  });
});
