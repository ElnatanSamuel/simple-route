/**
 * ============================================================================
 * SIROU - Security Guard (RBAC Gate)
 * ============================================================================
 *
 * Runtime security enforcement layer that evaluates authentication status
 * and role-based access control at the route component boundary.
 *
 * Behavior:
 * - If requireAuth is false → render children immediately (public route)
 * - If requireAuth is true AND user is not authenticated → render null,
 *   redirect to loginPath (default: "/login")
 * - If requireAuth is true AND user is authenticated BUT role is not in
 *   allowedRoles → render null, redirect to homePath (default: "/")
 * - If all checks pass → render children
 *
 * The guard kills view construction IMMEDIATELY by rendering null before
 * any child mount lifecycle executes. This prevents layout flashing and
 * ensures protected components never briefly appear to unauthorized users.
 */

import React, { useEffect, useRef } from 'react';
import type { SecurityGuardProps } from '../types';
import { useAuth } from '../auth/index';

// ---------------------------------------------------------------------------
// Environment-Safe Navigation
// ---------------------------------------------------------------------------

/**
 * Performs a redirect using the safest available mechanism.
 * This function is called inside useEffect to avoid breaking
 * React rendering rules — navigation is a side effect.
 *
 * On web: uses window.location.replace (no history entry)
 * On native: logs a warning (navigation must be handled by the adapter)
 */
function performRedirect(targetPath: string): void {
  /**
   * Check for web environment by testing for window and location.
   * This is safe in SSR/native environments where window is undefined.
   */
  if (typeof window !== 'undefined' && typeof window.location !== 'undefined') {
    /**
     * Use replace() instead of assign() to prevent the protected
     * route from appearing in browser history. The user can't
     * "back button" into a protected route after being kicked out.
     */
    window.location.replace(targetPath);
  } else if (process.env['NODE_ENV'] !== 'production') {
    /**
     * In non-web environments, the adapter layer should handle
     * navigation. Log a warning to help developers debug.
     */
    console.warn(
      `[Sirou SecurityGuard] Attempted redirect to "${targetPath}" ` +
      'in a non-web environment. Ensure your adapter handles auth redirects.'
    );
  }
}

// ---------------------------------------------------------------------------
// Security Guard Component
// ---------------------------------------------------------------------------

/**
 * The SecurityGuard component wraps route content and enforces
 * authentication and role-based access control.
 *
 * Usage:
 * ```tsx
 * <SecurityGuard requireAuth={true} allowedRoles={["admin", "superadmin"]}>
 *   <AdminPanel params={params} />
 * </SecurityGuard>
 * ```
 *
 * The guard renders null and redirects before any child component
 * mounts, preventing layout flashing of protected content.
 */
export function SecurityGuard({
  requireAuth,
  allowedRoles,
  children,
  loginPath = '/login',
  homePath = '/',
}: SecurityGuardProps): React.JSX.Element | null {
  const { isAuthenticated, role } = useAuth();

  /**
   * Use a ref to track whether we've already initiated a redirect.
   * This prevents multiple redirects from firing on re-renders.
   */
  const hasRedirected = useRef(false);

  /* --- Public Route: No auth required --- */
  if (!requireAuth) {
    return React.createElement(React.Fragment, null, children);
  }

  /* --- Authentication Check --- */
  if (!isAuthenticated) {
    /**
     * UNAUTHENTICATED ACCESS ATTEMPT
     * Kill view construction immediately — render null.
     * The useEffect below will fire the redirect after this render.
     */
    /* eslint-disable-next-line react-hooks/rules-of-hooks */
    useEffect(() => {
      if (!hasRedirected.current) {
        hasRedirected.current = true;
        performRedirect(loginPath);
      }
    }, [loginPath]);

    return null;
  }

  /* --- Role-Based Access Check --- */
  if (allowedRoles.length > 0 && (role === null || !allowedRoles.includes(role))) {
    /**
     * INSUFFICIENT PRIVILEGES
     * User is authenticated but their role is not in the allowed list.
     * Kill view construction — render null and redirect to home.
     */
    /* eslint-disable-next-line react-hooks/rules-of-hooks */
    useEffect(() => {
      if (!hasRedirected.current) {
        hasRedirected.current = true;
        performRedirect(homePath);
      }
    }, [homePath]);

    return null;
  }

  /* --- Access Granted: Render protected content --- */
  return React.createElement(React.Fragment, null, children);
}

// ---------------------------------------------------------------------------
// Higher-Order Component Variant
// ---------------------------------------------------------------------------

/**
 * HOC that wraps a component with SecurityGuard.
 * Useful when you need to apply guards programmatically.
 *
 * Usage:
 * ```tsx
 * const ProtectedAdmin = withGuard(AdminPanel, {
 *   requireAuth: true,
 *   allowedRoles: ["admin"],
 * });
 * ```
 */
export function withGuard<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  guardConfig: { requireAuth: boolean; allowedRoles: readonly string[] }
): React.ComponentType<P> {
  const displayName = WrappedComponent.displayName || WrappedComponent.name || 'Component';

  function GuardedComponent(props: P): React.JSX.Element | null {
    return React.createElement(
      SecurityGuard,
      {
        requireAuth: guardConfig.requireAuth,
        allowedRoles: guardConfig.allowedRoles,
        children: React.createElement(WrappedComponent, props),
      }
    );
  }

  GuardedComponent.displayName = `withGuard(${displayName})`;

  return GuardedComponent;
}
