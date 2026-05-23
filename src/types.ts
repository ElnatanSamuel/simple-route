/**
 * ============================================================================
 * SIROU - Universal Schema-Driven Routing Engine
 * Core Type Definitions
 * ============================================================================
 *
 * All type contracts for the routing engine. These types enforce strict
 * boundaries across the schema validator, compiler, runtime adapters,
 * auth/guard layers, and universal primitives.
 */

import type { ComponentType, ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Route Schema Types — The declarative manifest contract
// ---------------------------------------------------------------------------

/**
 * A single route entry as defined in `routes-schema.json`.
 * This is the primary input contract for the entire system.
 */
export interface RouteSchemaEntry {
  /** URL path pattern. Supports dynamic segments (:param) and wildcard (*). */
  readonly path: string;

  /** Relative file path to the view component module (without extension). */
  readonly filePath: string;

  /**
   * Unique identifier key for the component. Used as the lookup key in
   * the compiled static registry map.
   */
  readonly componentKey: string;

  /**
   * When true, the route requires an authenticated session.
   * The SecurityGuard will intercept unauthenticated access and redirect to /login.
   */
  readonly requireAuth?: boolean;

  /**
   * Whitelist of role strings permitted to access this route.
   * Only evaluated when requireAuth is true.
   * If omitted while requireAuth is true, any authenticated user gains access.
   */
  readonly allowedRoles?: readonly string[];
}

/**
 * The full schema is a readonly array of route entries.
 * Validated at compile time by the schema validator.
 */
export type RouteSchema = readonly RouteSchemaEntry[];

// ---------------------------------------------------------------------------
// Compiled Registry Types — Output of AOT compilation
// ---------------------------------------------------------------------------

/**
 * The compiled component map: a frozen string-to-component lookup table.
 * Keys are componentKey values from the schema, values are lazy or eager
 * React component references.
 */
export type ComponentRegistry = Readonly<Record<string, ComponentType<RouteComponentProps>>>;

/**
 * A compiled route record enriched with the resolved component reference.
 * This is what runtime adapters consume.
 */
export interface CompiledRoute {
  readonly path: string;
  readonly componentKey: string;
  readonly component: ComponentType<RouteComponentProps>;
  readonly requireAuth: boolean;
  readonly allowedRoles: readonly string[];
}

/**
 * The full compiled manifest consumed by runtime adapters.
 */
export type CompiledManifest = readonly CompiledRoute[];

// ---------------------------------------------------------------------------
// Runtime Component Props — Universal prop contract for view components
// ---------------------------------------------------------------------------

/**
 * Frozen parameter bag extracted from the current URL.
 * Keys are dynamic segment names (e.g., "id" from /:id).
 * Values are always strings as parsed from the URL.
 */
export type RouteParams = Readonly<Record<string, string>>;

/**
 * Standard props injected into every routed view component.
 * This is the universal contract that all view components must accept.
 */
export interface RouteComponentProps {
  /** Frozen object containing extracted URL dynamic segment values. */
  readonly params: RouteParams;
}

// ---------------------------------------------------------------------------
// Auth Types — Authentication and authorization context contract
// ---------------------------------------------------------------------------

/**
 * The authentication state object provided to UniversalAuthProvider.
 * Consumers set this to reflect the current user session.
 */
export interface AuthState {
  /** Whether the current user has an active authenticated session. */
  readonly isAuthenticated: boolean;

  /**
   * The role identifier for the current user.
   * Null when unauthenticated or when the system doesn't use roles.
   */
  readonly role: string | null;
}

/**
 * Full auth context value exposed via useAuth().
 * Extends AuthState with the updater function.
 */
export interface AuthContextValue extends AuthState {
  /** Update the current auth state. Called on login/logout/role-change. */
  readonly setAuthState: (state: AuthState) => void;
}

// ---------------------------------------------------------------------------
// Navigation Types — Universal navigation abstractions
// ---------------------------------------------------------------------------

/**
 * The standardized navigation interface returned by useUniversalNavigate().
 * Provides a single .to() method that resolves to the correct framework
 * navigation call at runtime.
 */
export interface UniversalNavigator {
  /** Navigate to the given href path string. */
  readonly to: (href: string) => void;
}

/**
 * Props for the <UniversalLink> component.
 * Renders an <a> tag on web and TouchableOpacity on native.
 */
export interface UniversalLinkProps {
  /** The destination path to navigate to. */
  readonly href: string;

  /** Child content rendered inside the link. */
  readonly children: ReactNode;

  /** Optional CSS class name (web only). */
  readonly className?: string;

  /** Optional inline styles. */
  readonly style?: Record<string, string | number>;

  /** Optional accessible label for screen readers. */
  readonly accessibilityLabel?: string;
}

// ---------------------------------------------------------------------------
// Compiler Types — Internal CLI compiler contracts
// ---------------------------------------------------------------------------

/**
 * Detected target environment flags set by the CLI's project scanner.
 */
export interface TargetEnvironment {
  readonly isExpo: boolean;
  readonly isReactNativeCLI: boolean;
  readonly isNextJS: boolean;
  readonly isReactSPA: boolean;
  readonly hasAppDirectory: boolean;
  readonly projectRoot: string;
}

/**
 * Options passed to the compiler orchestrator.
 */
export interface CompilerOptions {
  readonly schemaPath: string;
  readonly projectRoot: string;
  readonly outputDir: string;
  readonly clean: boolean;
  readonly verbose: boolean;
}

/**
 * Result returned by the compiler after a successful build.
 */
export interface CompilerResult {
  readonly generatedFiles: readonly string[];
  readonly targetEnvironment: TargetEnvironment;
  readonly routeCount: number;
  readonly timestamp: number;
}

// ---------------------------------------------------------------------------
// Path Matching Types — Internal path-to-regexp contracts
// ---------------------------------------------------------------------------

/**
 * A parsed token from a URL path pattern.
 * Either a static string segment or a dynamic parameter descriptor.
 */
export type PathToken =
  | { readonly type: 'static'; readonly value: string }
  | { readonly type: 'param'; readonly name: string }
  | { readonly type: 'wildcard' };

/**
 * Compiled path matcher result.
 */
export interface PathMatchResult {
  readonly matched: boolean;
  readonly params: RouteParams;
}

/**
 * A compiled path pattern with its regex and parameter extraction logic.
 */
export interface CompiledPath {
  readonly pattern: RegExp;
  readonly keys: readonly string[];
  readonly source: string;
}

// ---------------------------------------------------------------------------
// Guard Types — Security guard configuration
// ---------------------------------------------------------------------------

/**
 * Props for the SecurityGuard wrapper component.
 */
export interface SecurityGuardProps {
  /** The route's authentication requirement flag. */
  readonly requireAuth: boolean;

  /** The whitelist of permitted roles for this route. */
  readonly allowedRoles: readonly string[];

  /** The guarded child content to render on successful authorization. */
  readonly children: ReactNode;

  /** Optional path to redirect unauthenticated users. Defaults to "/login". */
  readonly loginPath?: string;

  /** Optional path to redirect unauthorized users. Defaults to "/". */
  readonly homePath?: string;
}

// ---------------------------------------------------------------------------
// Query Parser Types — Hardened URL query parsing
// ---------------------------------------------------------------------------

/**
 * Sanitized query parameter map.
 * All prototype-pollution vectors have been scrubbed.
 */
export type SanitizedQuery = Readonly<Record<string, string>>;
