/**
 * ============================================================================
 * SIROU - Universal Auth Provider
 * ============================================================================
 *
 * Provides a framework-agnostic authentication context that works
 * identically across React SPA, Next.js, Expo, and React Native CLI.
 *
 * The consumer wraps their app with <UniversalAuthProvider> and passes
 * an initial AuthState. The SecurityGuard reads from this context
 * to enforce route-level RBAC protection.
 *
 * Architecture:
 * - Context is created with React.createContext (framework-agnostic)
 * - State is managed via useState (works in all React environments)
 * - The context value is memoized to prevent unnecessary re-renders
 */

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  type ReactNode,
} from 'react';
import type { AuthState, AuthContextValue } from '../types';

// ---------------------------------------------------------------------------
// Context Creation
// ---------------------------------------------------------------------------

/**
 * Default auth state: unauthenticated with no role.
 * Used when no provider is found in the component tree.
 */
const DEFAULT_AUTH_STATE: AuthContextValue = {
  isAuthenticated: false,
  role: null,
  setAuthState: () => {
    /**
     * No-op setter when used outside a provider.
     * This prevents crashes but logs a warning in development
     * to help developers catch missing provider wrapping.
     */
    if (process.env['NODE_ENV'] !== 'production') {
      console.warn(
        '[Sirou] setAuthState called outside of <UniversalAuthProvider>. ' +
        'Wrap your app with <UniversalAuthProvider> to enable auth state management.'
      );
    }
  },
};

/**
 * The auth context instance.
 * Exported for direct consumption in edge cases, but prefer useAuth().
 */
export const AuthContext = createContext<AuthContextValue>(DEFAULT_AUTH_STATE);
AuthContext.displayName = 'SirouAuthContext';

// ---------------------------------------------------------------------------
// Provider Component
// ---------------------------------------------------------------------------

interface UniversalAuthProviderProps {
  /** Initial authentication state. */
  readonly initialState?: AuthState;

  /** Child components that can access the auth context. */
  readonly children: ReactNode;
}

/**
 * Universal authentication provider component.
 *
 * Usage:
 * ```tsx
 * <UniversalAuthProvider initialState={{ isAuthenticated: true, role: "admin" }}>
 *   <App />
 * </UniversalAuthProvider>
 * ```
 *
 * The provider manages auth state internally and exposes it to all
 * descendants via the useAuth() hook. State changes trigger re-renders
 * only in components that consume the context.
 */
export function UniversalAuthProvider({
  initialState,
  children,
}: UniversalAuthProviderProps): React.JSX.Element {
  const [authState, setAuthState] = useState<AuthState>(
    initialState ?? { isAuthenticated: false, role: null }
  );

  /**
   * Memoize the context value to prevent unnecessary re-renders.
   * The value only changes when authState changes, not on every render
   * of the provider itself.
   */
  const contextValue = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated: authState.isAuthenticated,
      role: authState.role,
      setAuthState,
    }),
    [authState.isAuthenticated, authState.role]
  );

  return React.createElement(
    AuthContext.Provider,
    { value: contextValue },
    children
  );
}

// ---------------------------------------------------------------------------
// Consumer Hook
// ---------------------------------------------------------------------------

/**
 * Hook to access the current authentication state and updater.
 *
 * Usage:
 * ```tsx
 * function MyComponent() {
 *   const { isAuthenticated, role, setAuthState } = useAuth();
 *
 *   const handleLogin = () => {
 *     setAuthState({ isAuthenticated: true, role: "admin" });
 *   };
 *
 *   return isAuthenticated ? <Dashboard /> : <LoginForm onLogin={handleLogin} />;
 * }
 * ```
 *
 * @returns The current AuthContextValue
 * @throws Never — returns default state if used outside provider
 */
export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
