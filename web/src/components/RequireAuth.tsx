import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { RouteLoader } from './RouteLoader';
import { LoadError } from './LoadError';

export function RequireAuth({ children }: { children: ReactNode }) {
  const authStatus = useAppStore((s) => s.authStatus);
  const loadSession = useAppStore((s) => s.loadSession);

  if (authStatus === 'idle' || authStatus === 'loading') {
    return <RouteLoader />;
  }
  // The token is still there — we just could not reach the server to confirm
  // it. Sending the student to /login would ask a child to retype a generated
  // password to fix a network problem, so offer a retry instead. App.tsx also
  // retries this automatically when the browser reports it is back online.
  if (authStatus === 'offline') {
    return <LoadError onRetry={() => void loadSession()} />;
  }
  if (authStatus === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}
