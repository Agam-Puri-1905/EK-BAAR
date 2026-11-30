import { Amplify } from 'aws-amplify';
import {
  confirmSignUp,
  fetchAuthSession,
  fetchUserAttributes,
  getCurrentUser,
  resendSignUpCode,
  signIn,
  signOut,
  signUp,
  updateUserAttributes,
} from 'aws-amplify/auth';
import { validateDisplayName } from './utils/profile';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { sessionStorage as amplifySessionStorage, sharedInMemoryStorage } from 'aws-amplify/utils';

const USER_POOL_ID = import.meta.env.VITE_USER_POOL_ID || '';
const USER_POOL_CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID || '';

export function isCognitoConfigured(): boolean {
  return Boolean(USER_POOL_ID && USER_POOL_CLIENT_ID);
}

/**
 * Where Cognito tokens are kept in the browser.
 *  - true : in memory only. The user is signed out on refresh AND when the tab/browser closes.
 *  - false: sessionStorage. The user stays signed in across refreshes, but is signed out as soon
 *           as the tab/browser is closed.
 * Amplify's default (localStorage) keeps people signed in for ~30 days, which we do not want.
 */
const SIGN_OUT_ON_REFRESH = true;

cognitoUserPoolsTokenProvider.setKeyValueStorage(
  SIGN_OUT_ON_REFRESH ? sharedInMemoryStorage : amplifySessionStorage,
);

/** Remove tokens left in localStorage by earlier builds so those users are signed out too. */
function clearLegacySession(): void {
  try {
    localStorage.removeItem('ek-baar-token');
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('CognitoIdentityServiceProvider.')) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage can be unavailable (private mode / blocked); nothing to clean up then.
  }
}
clearLegacySession();

if (isCognitoConfigured()) {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: USER_POOL_ID,
        userPoolClientId: USER_POOL_CLIENT_ID,
      },
    },
  });
}

export async function getAuthToken(): Promise<string | null> {
  if (!isCognitoConfigured()) return null;
  try {
    const session = await fetchAuthSession();
    return session.tokens?.idToken?.toString() ?? null;
  } catch {
    return null;
  }
}

export async function isAuthenticated(): Promise<boolean> {
  if (!isCognitoConfigured()) return false;
  try {
    await getCurrentUser();
    return Boolean(await getAuthToken());
  } catch {
    return false;
  }
}

export type LoginResult = 'signed_in' | 'needs_confirmation';

/**
 * Signs in with email + password. Only returns 'signed_in' when Cognito really issued a session.
 *
 * Amplify's signIn() does NOT throw for an unverified email (CONFIRM_SIGN_UP) or a required
 * password reset: it resolves with `isSignedIn: false` and a next step. Ignoring that result
 * made the UI behave as if any password had worked, so every outcome is checked here.
 */
export async function loginWithEmail(email: string, password: string): Promise<LoginResult> {
  if (!isCognitoConfigured()) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }
  // signIn() refuses to run while a session exists, and a stale session must never mask a
  // failed attempt, so always start from a signed-out state.
  try {
    await signOut();
  } catch {
    // Already signed out.
  }

  const { isSignedIn, nextStep } = await signIn({ username: email.trim(), password });

  if (nextStep.signInStep === 'CONFIRM_SIGN_UP') {
    return 'needs_confirmation';
  }
  if (nextStep.signInStep === 'RESET_PASSWORD') {
    throw new Error('RESET_PASSWORD_REQUIRED');
  }
  if (!isSignedIn || nextStep.signInStep !== 'DONE') {
    throw new Error('SIGN_IN_INCOMPLETE');
  }
  // Defence in depth: only report success if we actually hold a token.
  if (!(await getAuthToken())) {
    throw new Error('SIGN_IN_INCOMPLETE');
  }
  return 'signed_in';
}

export async function registerWithEmail(
  email: string,
  password: string,
): Promise<{ nextStep: string }> {
  if (!isCognitoConfigured()) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }
  const result = await signUp({
    username: email.trim(),
    password,
    options: {
      userAttributes: { email: email.trim() },
    },
  });
  return { nextStep: result.nextStep.signUpStep };
}

export async function confirmRegistration(email: string, code: string): Promise<void> {
  if (!isCognitoConfigured()) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }
  await confirmSignUp({
    username: email.trim(),
    confirmationCode: code.trim(),
  });
}

export async function resendVerificationCode(email: string): Promise<void> {
  if (!isCognitoConfigured()) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }
  await resendSignUpCode({ username: email.trim() });
}

export type UserRole = 'family' | 'helper';

export interface UserProfile {
  sub: string;
  email: string;
  /** Saved on the Cognito account (standard `name` attribute), so it follows the user across devices. */
  name: string;
  emailVerified: boolean;
  /** Saved on this device only: Cognito has no matching standard attribute. */
  role: UserRole;
}

const ROLE_KEY = 'ek-baar-role';

export function getRolePreference(): UserRole {
  try {
    return localStorage.getItem(ROLE_KEY) === 'helper' ? 'helper' : 'family';
  } catch {
    return 'family';
  }
}

export function saveRolePreference(role: UserRole): void {
  try {
    localStorage.setItem(ROLE_KEY, role);
  } catch {
    // Storage blocked (private mode): the choice simply isn't remembered.
  }
}

/** Returns the signed-in user's profile, or null when signed out. */
export async function getUserProfile(): Promise<UserProfile | null> {
  if (!isCognitoConfigured()) return null;
  try {
    const user = await getCurrentUser();
    const attrs = await fetchUserAttributes();
    return {
      sub: attrs.sub ?? user.userId,
      email: attrs.email ?? user.signInDetails?.loginId ?? '',
      name: attrs.name ?? '',
      emailVerified: attrs.email_verified === 'true',
      role: getRolePreference(),
    };
  } catch {
    return null;
  }
}

/** Validates and saves the display name to the user's Cognito account. Returns the saved name. */
export async function updateDisplayName(rawName: string): Promise<string> {
  const result = validateDisplayName(rawName);
  if (!result.ok) throw new Error(result.error);
  if (!isCognitoConfigured()) throw new Error('AUTH_NOT_CONFIGURED');
  await updateUserAttributes({ userAttributes: { name: result.value } });
  return result.value;
}

export async function logout(): Promise<void> {
  clearLegacySession();
  if (isCognitoConfigured()) {
    try {
      await signOut();
    } catch {
      // Ignore signOut errors when already signed out
    }
  }
}
