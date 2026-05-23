/**
 * ============================================================================
 * SIROU - Next.js App Router Adapter
 * ============================================================================
 *
 * Provides a `createNextEngine()` function that the user places inside
 * an optional catch-all route at `app/[[...slug]]/page.tsx`.
 *
 * How it works:
 * 1. Next.js catches all unmatched routes via the [[...slug]] pattern
 * 2. The engine receives the slug array as a page prop
 * 3. It converts the slug array back to a URL path string
 * 4. It matches the path against compiled schema patterns using path-to-regexp
 * 5. It extracts dynamic segments and freezes them as a params object
 * 6. It renders the matched component with params + SecurityGuard wrapping
 *
 * Usage in app/[[...slug]]/page.tsx:
 * ```tsx
 * import { createNextEngine } from "sirou/next";
 * import { componentRegistry, routeManifest } from "../../.sirou/registry";
 *
 * const SirouPage = createNextEngine(componentRegistry, routeManifest);
 * export default SirouPage;
 * ```
 */

import React from 'react';
import type { ComponentType } from 'react';
import type { RouteComponentProps, RouteParams } from '../types';
import { compilePath, matchPath, slugArrayToPath, findMatchingRoute } from '../utils/path-matcher';
import type { CompiledPath } from '../types';
import { SecurityGuard } from '../guard/index';

// ---------------------------------------------------------------------------
// Manifest Entry (matches registry.js output)
// ---------------------------------------------------------------------------

interface ManifestEntry {
  readonly path: string;
  readonly componentKey: string;
  readonly requireAuth: boolean;
  readonly allowedRoles: readonly string[];
}

// ---------------------------------------------------------------------------
// Next.js Page Props
// ---------------------------------------------------------------------------

/**
 * Next.js App Router page component props for catch-all routes.
 * The params object contains the slug array from [[...slug]].
 */
interface NextPageProps {
  readonly params: {
    readonly slug?: string[];
  };
}

// ---------------------------------------------------------------------------
// Pre-compilation Cache
// ---------------------------------------------------------------------------

/**
 * Compiled path cache keyed by source pattern string.
 * Prevents recompiling the same patterns on every page render.
 * This is a module-level singleton — compiled once per server process.
 */
const compiledPathCache = new Map<string, CompiledPath>();

function getOrCompilePath(pattern: string): CompiledPath {
  let compiled = compiledPathCache.get(pattern);
  if (compiled === undefined) {
    compiled = compilePath(pattern);
    compiledPathCache.set(pattern, compiled);
  }
  return compiled;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Creates a Next.js page component that matches routes from the
 * Sirou schema and renders the appropriate component.
 *
 * The returned component is designed to be used as the default export
 * in an app/[[...slug]]/page.tsx catch-all route file.
 *
 * @param registry - Compiled component registry from .sirou/registry.js
 * @param manifest - Compiled route manifest from .sirou/registry.js
 * @returns A Next.js page component
 */
export function createNextEngine(
  registry: Readonly<Record<string, ComponentType<RouteComponentProps>>>,
  manifest: readonly ManifestEntry[]
): ComponentType<NextPageProps> {
  /**
   * Pre-compile all path patterns from the manifest.
   * This happens once when the module loads, not on every render.
   */
  const compiledPaths: CompiledPath[] = [];
  for (const entry of manifest) {
    compiledPaths.push(getOrCompilePath(entry.path));
  }

  /**
   * The Next.js page component.
   * Receives the slug array from the catch-all route and matches
   * it against the compiled schema patterns.
   */
  function SirouNextPage(props: NextPageProps): React.JSX.Element | null {
    /**
     * Extract the slug array from Next.js params.
     * For the root path "/", slug will be undefined or empty.
     */
    const slugArray = props.params.slug ?? [];
    const urlPath = slugArrayToPath(slugArray);

    /**
     * Find the first matching route using the path-to-regexp engine.
     * Routes are tested in schema order — first match wins.
     */
    const matchResult = findMatchingRoute(compiledPaths, urlPath);

    /* --- No Match: Check for wildcard fallback --- */
    if (matchResult === null) {
      /**
       * Look for a wildcard (*) route in the manifest.
       * This serves as the 404/not-found fallback.
       */
      const wildcardEntry = manifest.find((e) => e.path === '*');
      if (wildcardEntry !== undefined) {
        const WildcardComponent = registry[wildcardEntry.componentKey];
        if (WildcardComponent !== undefined) {
          const emptyParams: RouteParams = Object.freeze(
            Object.create(null) as Record<string, string>
          );
          return React.createElement(
            SecurityGuard,
            {
              requireAuth: wildcardEntry.requireAuth,
              allowedRoles: wildcardEntry.allowedRoles,
              children: React.createElement(WildcardComponent, { params: emptyParams }),
            }
          );
        }
      }

      /* No wildcard route defined — render nothing */
      return null;
    }

    /* --- Match Found: Resolve component and render --- */
    const { index, result } = matchResult;
    const manifestEntry = manifest[index];

    if (manifestEntry === undefined) {
      return null;
    }

    const Component = registry[manifestEntry.componentKey];

    if (Component === undefined) {
      if (process.env['NODE_ENV'] !== 'production') {
        console.warn(
          `[Sirou Next] Component "${manifestEntry.componentKey}" not found in registry.`
        );
      }
      return null;
    }

    /**
     * The params are already sanitized and frozen by the path matcher.
     * Pass them directly to the component as a frozen data object.
     */
    const params = result.params;

    return React.createElement(
      SecurityGuard,
      {
        requireAuth: manifestEntry.requireAuth,
        allowedRoles: manifestEntry.allowedRoles,
        children: React.createElement(Component, { params }),
      }
    );
  }

  SirouNextPage.displayName = 'SirouNextPage';

  return SirouNextPage;
}

/**
 * Utility to check if a given URL path matches any route in the manifest.
 * Useful for programmatic route validation in API routes or middleware.
 */
export function matchSirouRoute(
  manifest: readonly ManifestEntry[],
  urlPath: string
): { entry: ManifestEntry; params: RouteParams } | null {
  const compiledPaths = manifest.map((e) => getOrCompilePath(e.path));
  const result = findMatchingRoute(compiledPaths, urlPath);

  if (result === null) {
    return null;
  }

  const entry = manifest[result.index];
  if (entry === undefined) {
    return null;
  }

  return {
    entry,
    params: result.result.params,
  };
}
