import { Amplify } from 'aws-amplify';
import {
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  resendSignUpCode,
  signIn,
  signOut,
  signUp,
} from 'aws-amplify/auth';

const USER_POOL_ID = import.meta.env.VITE_USER_POOL_ID || '';
const USER_POOL_CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID || '';

export function isCognitoConfigured(): boolean {
  return Boolean(USER_POOL_ID && USER_POOL_CLIENT_ID);
}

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

const TOKEN_STORAGE_KEY = 'ek-baar-token';
const PROFILE_PREFS_KEY = 'ek-baar-profile-prefs';

export type UserRole = 'family' | 'helper';

export interface ProfilePreferences {
  displayName: string;
  role: UserRole;
}

export interface UserProfile {
  sub: string;
  email: string;
  displayName: string;
  role: UserRole;
  emailVerified?: boolean;
}

export function getProfilePreferences(): ProfilePreferences {
  try {
    const raw = localStorage.getItem(PROFILE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProfilePreferences>;
      return {
        displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
        role: parsed.role === 'helper' ? 'helper' : 'family',
      };
    }
  } catch {
    // Ignore malformed local preferences
  }
  return { displayName: '', role: 'family' };
}

export function saveProfilePreferences(prefs: Partial<ProfilePreferences>): ProfilePreferences {
  const current = getProfilePreferences();
  const next: ProfilePreferences = {
    displayName: prefs.displayName !== undefined ? prefs.displayName.trim() : current.displayName,
    role: prefs.role === 'helper' || prefs.role === 'family' ? prefs.role : current.role,
  };
  localStorage.setItem(PROFILE_PREFS_KEY, JSON.stringify(next));
  return next;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(''),
    );
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function getUserProfile(): Promise<UserProfile | null> {
  const prefs = getProfilePreferences();
  let loginEmail = '';
  let userId = '';

  if (isCognitoConfigured()) {
    try {
      const user = await getCurrentUser();
      userId = user.userId ?? '';
      loginEmail = user.signInDetails?.loginId ?? '';
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
  }

  const token = await getAuthToken();
  if (!token) {
    return null;
  }

  const claims = decodeJwtPayload(token);
  const sub = typeof claims?.sub === 'string' ? claims.sub : userId;
  const email =
    (typeof claims?.email === 'string' && claims.email) ||
    loginEmail ||
    (typeof claims?.['cognito:username'] === 'string' ? claims['cognito:username'] : '');
  const tokenName = typeof claims?.name === 'string' ? claims.name : '';
  const emailVerified =
    typeof claims?.email_verified === 'boolean' ? claims.email_verified : undefined;

  return {
    sub,
    email,
    displayName: prefs.displayName || tokenName || (email ? email.split('@')[0] : ''),
    role: prefs.role,
    emailVerified,
  };
}

export async function getAuthToken(): Promise<string | null> {
  if (isCognitoConfigured()) {
    try {
      const session = await fetchAuthSession();
      const idToken = session.tokens?.idToken?.toString() ?? null;
      if (idToken) {
        localStorage.setItem(TOKEN_STORAGE_KEY, idToken);
        return idToken;
      }
    } catch {
      // Fall through to stored token check
    }
  }
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export async function isAuthenticated(): Promise<boolean> {
  if (isCognitoConfigured()) {
    try {
      await getCurrentUser();
      const token = await getAuthToken();
      return Boolean(token);
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return false;
    }
  }
  return Boolean(localStorage.getItem(TOKEN_STORAGE_KEY));
}

export async function loginWithEmail(email: string, password: string): Promise<void> {
  if (!isCognitoConfigured()) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }
  await signIn({ username: email.trim(), password });
  const session = await fetchAuthSession();
  const idToken = session.tokens?.idToken?.toString();
  if (idToken) {
    localStorage.setItem(TOKEN_STORAGE_KEY, idToken);
  }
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

export async function logout(): Promise<void> {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  if (isCognitoConfigured()) {
    try {
      await signOut();
    } catch {
      // Ignore signOut errors when already signed out
    }
  }
}
