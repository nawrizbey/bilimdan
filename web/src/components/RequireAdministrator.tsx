import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';

export function RequireAdministrator({ children }: { children: ReactNode }) {
  const role = useAppStore((s) => s.role);
  if (role !== 'administrator') return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
}
