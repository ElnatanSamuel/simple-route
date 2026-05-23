/**
 * ============================================================================
 * SIROU - Main Entry Point
 * ============================================================================
 *
 * Root barrel export for the sirou package.
 * Re-exports all public APIs from their respective modules.
 *
 * Consumers use subpath imports for specific adapters:
 *   import { createSirouRouter } from "sirou/react";
 *   import { createNextEngine } from "sirou/next";
 *   import { createSirouNativeStack } from "sirou/native-cli";
 *   import { useUniversalNavigate, UniversalLink } from "sirou/components";
 *   import { UniversalAuthProvider, useAuth } from "sirou/auth";
 *   import { SecurityGuard } from "sirou/guard";
 *
 * The root import provides types and utility functions:
 *   import type { RouteSchema, RouteComponentProps } from "sirou";
 */

// ---------------------------------------------------------------------------
// Type Exports
// ---------------------------------------------------------------------------

export type {
  RouteSchemaEntry,
  RouteSchema,
  ComponentRegistry,
  CompiledRoute,
  CompiledManifest,
  RouteParams,
  RouteComponentProps,
  AuthState,
  AuthContextValue,
  UniversalNavigator,
  UniversalLinkProps,
  TargetEnvironment,
  CompilerOptions,
  CompilerResult,
  PathToken,
  PathMatchResult,
  CompiledPath,
  SecurityGuardProps,
  SanitizedQuery,
} from './types';

// ---------------------------------------------------------------------------
// Utility Exports
// ---------------------------------------------------------------------------

export { validateSchema, parseAndValidateSchema, SchemaValidationError } from './schema-validator';
export { compilePath, matchPath, testPath, slugArrayToPath, tokenizePath, findMatchingRoute } from './utils/path-matcher';
export { parseQuery, parseUrlQuery } from './utils/query-parser';
export { isSafeKey, sanitizeObject, sanitizeAndFreeze, sanitizeString, containsCodeInjectionVector } from './utils/sanitizer';
