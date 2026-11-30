import { beforeEach, describe, expect, it, vi } from 'vitest';

const amplify = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  fetchUserAttributes: vi.fn(),
  updateUserAttributes: vi.fn(),
  fetchAuthSession: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('aws-amplify', () => ({ Amplify: { configure: vi.fn() } }));
vi.mock('aws-amplify/auth/cognito', () => ({
  cognitoUserPoolsTokenProvider: { setKeyValueStorage: vi.fn() },
}));
vi.mock('aws-amplify/utils', () => ({ sessionStorage: {}, sharedInMemoryStorage: {} }));
vi.mock('aws-amplify/auth', () => ({
  ...amplify,
  confirmSignUp: vi.fn(),
  resendSignUpCode: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
}));

async function loadAuth(configured = true) {
  vi.resetModules();
  vi.stubEnv('VITE_USER_POOL_ID', configured ? 'pool' : '');
  vi.stubEnv('VITE_USER_POOL_CLIENT_ID', configured ? 'client' : '');
  return import('../src/auth');
}

beforeEach(() => {
  Object.values(amplify).forEach((fn) => fn.mockReset());
});

describe('getUserProfile', () => {
  it('reads name and email from the Cognito account', async () => {
    amplify.getCurrentUser.mockResolvedValue({
      userId: 'u1',
      signInDetails: { loginId: 'x@y.in' },
    });
    amplify.fetchUserAttributes.mockResolvedValue({
      sub: 'sub-1',
      email: 'asha@example.com',
      name: 'Asha Devi',
      email_verified: 'true',
    });
    const { getUserProfile } = await loadAuth();
    await expect(getUserProfile()).resolves.toEqual({
      sub: 'sub-1',
      email: 'asha@example.com',
      name: 'Asha Devi',
      emailVerified: true,
      role: 'family',
    });
  });

  it('falls back to the login id and empty name when attributes are missing', async () => {
    amplify.getCurrentUser.mockResolvedValue({
      userId: 'u1',
      signInDetails: { loginId: 'x@y.in' },
    });
    amplify.fetchUserAttributes.mockResolvedValue({});
    const { getUserProfile } = await loadAuth();
    await expect(getUserProfile()).resolves.toMatchObject({
      sub: 'u1',
      email: 'x@y.in',
      name: '',
      emailVerified: false,
    });
  });

  it('returns null when signed out', async () => {
    amplify.getCurrentUser.mockRejectedValue(new Error('UserUnAuthenticatedException'));
    const { getUserProfile } = await loadAuth();
    await expect(getUserProfile()).resolves.toBeNull();
  });

  it('returns null when Cognito is not configured', async () => {
    const { getUserProfile } = await loadAuth(false);
    await expect(getUserProfile()).resolves.toBeNull();
    expect(amplify.getCurrentUser).not.toHaveBeenCalled();
  });

  it('includes the role saved on this device', async () => {
    amplify.getCurrentUser.mockResolvedValue({ userId: 'u1' });
    amplify.fetchUserAttributes.mockResolvedValue({ email: 'a@b.in' });
    const { getUserProfile, saveRolePreference } = await loadAuth();
    saveRolePreference('helper');
    await expect(getUserProfile()).resolves.toMatchObject({ role: 'helper' });
  });
});

describe('updateDisplayName', () => {
  it('saves the cleaned name to Cognito', async () => {
    amplify.updateUserAttributes.mockResolvedValue({});
    const { updateDisplayName } = await loadAuth();
    await expect(updateDisplayName('  Asha   Devi ')).resolves.toBe('Asha Devi');
    expect(amplify.updateUserAttributes).toHaveBeenCalledWith({
      userAttributes: { name: 'Asha Devi' },
    });
  });

  it('refuses invalid names without calling Cognito', async () => {
    const { updateDisplayName } = await loadAuth();
    await expect(updateDisplayName('1234')).rejects.toThrow('NAME_INVALID');
    expect(amplify.updateUserAttributes).not.toHaveBeenCalled();
  });

  it('refuses to save when Cognito is not configured', async () => {
    const { updateDisplayName } = await loadAuth(false);
    await expect(updateDisplayName('Asha')).rejects.toThrow('AUTH_NOT_CONFIGURED');
  });

  it('passes on network errors', async () => {
    amplify.updateUserAttributes.mockRejectedValue(new Error('NetworkError'));
    const { updateDisplayName } = await loadAuth();
    await expect(updateDisplayName('Asha')).rejects.toThrow('NetworkError');
  });
});

describe('role preference', () => {
  it('defaults to family and ignores unknown values', async () => {
    const { getRolePreference } = await loadAuth();
    expect(getRolePreference()).toBe('family');
    localStorage.setItem('ek-baar-role', 'admin');
    expect(getRolePreference()).toBe('family');
  });
});
