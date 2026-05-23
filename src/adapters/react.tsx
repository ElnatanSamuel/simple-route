/**
 * ============================================================================
 * SIROU - React SPA Adapter (React Router v6/v7)
 * ============================================================================
 *
 * Consumes the compiled static registry and route manifest to generate
 * a fully wired React Router v6/v7 createBrowserRouter configuration.
 *
 * Each route component is wrapped in a parameter extraction layer that
 * uses useParams() to extract URL dynamic segments and passes them
 * down as standard `params` props to the user's component.
 *
 * Usage:
 * ```tsx
 * import { createSirouRouter } from "sirou/react";
 * import { componentRegistry, routeManifest } from "./.sirou/registry";
 *
 * const router = createSirouRouter(componentRegistry, routeManifest);
 *
 * function App() {
 *   return <RouterProvider router={router} />;
 * }
 * ```
 */

import React from 'react';
import type { ComponentType } from 'react';
import type { RouteComponentProps, RouteParams } from '../types';
import { SecurityGuard } from '../guard/index';
import { sanitizeAndFreeze } from '../utils/sanitizer';

// ---------------------------------------------------------------------------
// Type Definitions for React Router (avoids hard dependency)
// ---------------------------------------------------------------------------

/**
 * Minimal type contracts for React Router v6/v7 API surfaces.
 * We type these locally to avoid requiring react-router-dom as
 * a compile-time dependency — it's a peer dependency.
 */
interface RouteObject {
  path?: string;
  element?: React.ReactNode;
  children?: RouteObject[];
}

type CreateBrowserRouterFn = (routes: RouteObject[]) => unknown;
type UseParamsFn = () => Record<string, string | undefined>;

// ---------------------------------------------------------------------------
// Route Manifest Entry (matches registry.js output shape)
// ---------------------------------------------------------------------------

interface ManifestEntry {
  readonly path: string;
  readonly componentKey: string;
  readonly requireAuth: boolean;
  readonly allowedRoles: readonly string[];
}

// ---------------------------------------------------------------------------
// Parameter Extraction Wrapper
// ---------------------------------------------------------------------------

/**
 * Creates a wrapper component that extracts URL parameters via useParams()
 * and passes them as frozen props to the underlying user component.
 *
 * This layer decouples the user's component from React Router's API —
 * the user component receives a clean `params` prop object instead of
 * having to call useParams() directly.
 */
function createParamExtractor(
  Component: ComponentType<RouteComponentProps>,
  requireAuth: boolean,
  allowedRoles: readonly string[],
  useParamsHook: UseParamsFn
): React.ComponentType {
  function ParamExtractor(): React.JSX.Element | null {
    const rawParams = useParamsHook();

    /**
     * Transform React Router's params (which may have undefined values)
     * into our clean RouteParams type (string values only).
     * Undefined values are coerced to empty strings.
     */
    const cleanParams: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const [key, value] of Object.entries(rawParams)) {
      if (value !== undefined) {
        cleanParams[key] = value;
      }
    }

    /**
     * Sanitize and freeze the params to prevent prototype pollution
     * and enforce immutability in the user's component.
     */
    const params: RouteParams = sanitizeAndFreeze(cleanParams);

    const componentElement = React.createElement(Component, { params });

    /**
     * Wrap with SecurityGuard if the route has auth requirements.
     * Public routes (requireAuth=false) pass through the guard with
     * zero overhead — it renders children immediately.
     */
    return React.createElement(
      SecurityGuard,
      {
        requireAuth,
        allowedRoles,
        children: componentElement,
      }
    );
  }

  ParamExtractor.displayName = `SirouRoute(${Component.displayName || Component.name || 'Unknown'})`;

  return ParamExtractor;
}

// ---------------------------------------------------------------------------
// React Router Path Conversion
// ---------------------------------------------------------------------------

/**
 * Converts Sirou schema paths to React Router path syntax.
 * Both use :param for dynamic segments, but React Router uses
 * "*" as a catch-all splat route inside the path string.
 */
function toReactRouterPath(sirouPath: string): string {
  if (sirouPath === '*') {
    return '*';
  }
  return sirouPath;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Creates a fully configured React Router v6/v7 browser router
 * from the compiled Sirou registry and manifest.
 *
 * This function dynamically imports React Router APIs to avoid
 * bundling them when this adapter isn't used. The peer dependency
 * must be installed in the consuming project.
 *
 * @param registry - The compiled component registry from .sirou/registry.js
 * @param manifest - The compiled route manifest from .sirou/registry.js
 * @returns A React Router browser router instance
 */
export function createSirouRouter(
  registry: Readonly<Record<string, ComponentType<RouteComponentProps>>>,
  manifest: readonly ManifestEntry[]
): unknown {
  /**
   * Dynamically require React Router APIs.
   * This is intentionally a require() call to avoid bundler
   * static analysis pulling in react-router-dom when this
   * adapter module is never imported.
   */
  /* eslint-disable @typescript-eslint/no-var-requires */
  const reactRouter = require('react-router-dom') as {
    createBrowserRouter: CreateBrowserRouterFn;
    useParams: UseParamsFn;
  };

  const { createBrowserRouter, useParams } = reactRouter;

  /**
   * Build the React Router route configuration by mapping each
   * manifest entry to a RouteObject with a param-extracting element.
   */
  const routes: RouteObject[] = [];

  for (const entry of manifest) {
    const Component = registry[entry.componentKey];

    if (Component === undefined) {
      if (process.env['NODE_ENV'] !== 'production') {
        console.warn(
          `[Sirou] Component "${entry.componentKey}" not found in registry. ` +
          `Skipping route "${entry.path}".`
        );
      }
      continue;
    }

    const WrappedElement = createParamExtractor(
      Component,
      entry.requireAuth,
      entry.allowedRoles,
      useParams
    );

    routes.push({
      path: toReactRouterPath(entry.path),
      element: React.createElement(WrappedElement),
    });
  }

  return createBrowserRouter(routes);
}

/**
 * Creates React Router route objects without creating a browser router.
 * Useful when you need to integrate Sirou routes into an existing
 * React Router setup or add layout routes.
 *
 * @param registry - The compiled component registry
 * @param manifest - The compiled route manifest
 * @param useParamsHook - The useParams hook from React Router
 * @returns Array of React Router RouteObject
 */
export function createSirouRoutes(
  registry: Readonly<Record<string, ComponentType<RouteComponentProps>>>,
  manifest: readonly ManifestEntry[],
  useParamsHook: UseParamsFn
): RouteObject[] {
  const routes: RouteObject[] = [];

  for (const entry of manifest) {
    const Component = registry[entry.componentKey];
    if (Component === undefined) continue;

    const WrappedElement = createParamExtractor(
      Component,
      entry.requireAuth,
      entry.allowedRoles,
      useParamsHook
    );

    routes.push({
      path: toReactRouterPath(entry.path),
      element: React.createElement(WrappedElement),
    });
  }

  return routes;
}
