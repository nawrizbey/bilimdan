import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';

export function RequireDirector({ children }: { children: ReactNode }) {
  const role = useAppStore((s) => s.role);
  if (role !== 'director') return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
}
