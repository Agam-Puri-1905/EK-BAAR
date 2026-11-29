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
