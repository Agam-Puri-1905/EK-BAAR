import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isAuthenticated, isCognitoConfigured } from '../auth';

/**
 * Sends signed-out visitors to /auth (and brings them back afterwards).
 * Needed because the session no longer survives a refresh or closing the browser.
 * Without Cognito configured (local UI development) pages stay open.
 */
export default function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const configured = isCognitoConfigured();
  const [state, setState] = useState<'checking' | 'ok' | 'denied'>(configured ? 'checking' : 'ok');

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    void isAuthenticated().then((ok) => {
      if (!cancelled) setState(ok ? 'ok' : 'denied');
    });
    return () => {
      cancelled = true;
    };
  }, [configured, location.pathname]);

  if (state === 'checking') return null;
  if (state === 'denied') {
    return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}
