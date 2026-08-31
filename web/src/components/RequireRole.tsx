import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import type { Role } from '../lib/navItems';

/**
 * Keeps a route to the roles it belongs to.
 *
 * Hiding an entry from the sidebar only hides it; the URL still works, and a
 * teacher who bookmarked the learner Settings, or typed a skill path, would
 * still land in a screen built for a student. The guard is what makes "not in
 * your nav" also mean "not yours".
 *
 * The fallback is the dashboard, which every role can open — an administrator
 * is forwarded on from there to their own panel.
 */
export function RequireRole({ roles, children }: { roles: readonly Role[]; children: ReactNode }) {
  const role = useAppStore((s) => s.role);
  if (!roles.includes(role)) return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
}
