import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/contexts/auth-context';
import { canAccessPath } from '@/lib/role-access';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  /** Optional explicit roles; otherwise path-based matrix is used */
  allowedRoles?: string[];
}

export function ProtectedRoute({ children, requireAdmin = false, allowedRoles }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        setLocation('/login');
        return;
      }

      // Procure admin gate unchanged — only role === admin
      if (requireAdmin && user?.role !== 'admin') {
        setLocation('/');
        return;
      }

      if (allowedRoles && user?.role && !allowedRoles.includes(user.role)) {
        setLocation('/');
        return;
      }

      if (!requireAdmin && !allowedRoles && user?.role && !canAccessPath(user.role, location)) {
        setLocation('/');
        return;
      }
    }
  }, [isAuthenticated, isLoading, user, requireAdmin, allowedRoles, location, setLocation]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (requireAdmin && user?.role !== 'admin') {
    return null;
  }

  if (allowedRoles && user?.role && !allowedRoles.includes(user.role)) {
    return null;
  }

  if (!requireAdmin && !allowedRoles && user?.role && !canAccessPath(user.role, location)) {
    return null;
  }

  return <>{children}</>;
}
