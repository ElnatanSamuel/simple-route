/**
 * ============================================================================
 * SIROU - React Native CLI Adapter (React Navigation)
 * ============================================================================
 *
 * Transforms the compiled Sirou route schema into a React Navigation
 * native-stack navigator configuration for bare React Native CLI projects.
 *
 * Path conversion:
 * - Forward slashes are stripped
 * - Dynamic colon segments are cleaned into readable screen names
 * - Examples:
 *   "/" → "Home" (uses componentKey)
 *   "/user/:id" → "UserProfile" (uses componentKey)
 *   "/admin" → "AdminPanel" (uses componentKey)
 *
 * Each screen component is wrapped with a param extraction layer that
 * reads route.params from React Navigation and passes them as the
 * standard Sirou `params` prop.
 *
 * Usage:
 * ```tsx
 * import { createSirouNativeStack } from "sirou/native-cli";
 * import { componentRegistry, routeManifest } from "./.sirou/registry";
 *
 * const AppNavigator = createSirouNativeStack(componentRegistry, routeManifest);
 *
 * function App() {
 *   return (
 *     <NavigationContainer>
 *       <AppNavigator />
 *     </NavigationContainer>
 *   );
 * }
 * ```
 */

import React from 'react';
import type { ComponentType } from 'react';
import type { RouteComponentProps, RouteParams } from '../types';
import { sanitizeAndFreeze } from '../utils/sanitizer';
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
// React Navigation Type Stubs (avoids hard dependency)
// ---------------------------------------------------------------------------

/**
 * Minimal type contracts for @react-navigation/native-stack.
 * These avoid requiring the package at compile time while
 * maintaining type safety within this adapter.
 */
interface NavigationRoute {
  readonly params?: Record<string, unknown>;
}

interface ScreenProps {
  readonly route: NavigationRoute;
}

// ---------------------------------------------------------------------------
// Screen Name Generation
// ---------------------------------------------------------------------------

/**
 * Converts a Sirou path to a React Navigation screen name.
 * Uses the componentKey as the screen identifier since it's
 * guaranteed to be unique and PascalCase.
 */
function toScreenName(componentKey: string): string {
  return componentKey;
}

/**
 * Determines which screen should be the initial route.
 * The root path "/" gets priority as the initial screen.
 */
function findInitialRouteName(manifest: readonly ManifestEntry[]): string | undefined {
  const rootEntry = manifest.find((e) => e.path === '/');
  if (rootEntry !== undefined) {
    return rootEntry.componentKey;
  }
  /* Fall back to the first non-wildcard route */
  const firstEntry = manifest.find((e) => e.path !== '*');
  return firstEntry?.componentKey;
}

// ---------------------------------------------------------------------------
// Screen Component Wrapper
// ---------------------------------------------------------------------------

/**
 * Creates a wrapper component that extracts route.params from
 * React Navigation and converts them to the Sirou params format.
 */
function createNativeScreenWrapper(
  Component: ComponentType<RouteComponentProps>,
  requireAuth: boolean,
  allowedRoles: readonly string[]
): ComponentType<ScreenProps> {
  function NativeScreenWrapper({ route }: ScreenProps): React.JSX.Element | null {
    /**
     * Extract params from React Navigation's route object.
     * Convert all values to strings for consistency with
     * the web URL-based param extraction.
     */
    const rawParams = route.params ?? {};
    const cleanParams: Record<string, string> = Object.create(null) as Record<string, string>;

    for (const [key, value] of Object.entries(rawParams)) {
      if (value !== null && value !== undefined) {
        cleanParams[key] = String(value);
      }
    }

    const params: RouteParams = sanitizeAndFreeze(cleanParams);
    const componentElement = React.createElement(Component, { params });

    return React.createElement(
      SecurityGuard,
      {
        requireAuth,
        allowedRoles,
        children: componentElement,
      }
    );
  }

  NativeScreenWrapper.displayName = `SirouScreen(${Component.displayName || Component.name || 'Unknown'})`;

  return NativeScreenWrapper;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Creates a React Navigation native-stack navigator component
 * pre-configured with all Sirou routes.
 *
 * @param registry - Compiled component registry from .sirou/registry.js
 * @param manifest - Compiled route manifest from .sirou/registry.js
 * @returns A React component that renders a NavigationContainer-compatible stack
 */
export function createSirouNativeStack(
  registry: Readonly<Record<string, ComponentType<RouteComponentProps>>>,
  manifest: readonly ManifestEntry[]
): ComponentType {
  /**
   * Dynamically require @react-navigation/native-stack.
   * This is a runtime-only import to avoid bundler errors when
   * this adapter is never used in a project.
   */
  /* eslint-disable @typescript-eslint/no-var-requires */
  const { createNativeStackNavigator } = require('@react-navigation/native-stack') as {
    createNativeStackNavigator: () => {
      Navigator: ComponentType<{ initialRouteName?: string; children?: React.ReactNode }>;
      Screen: ComponentType<{ name: string; component: ComponentType<ScreenProps>; options?: Record<string, unknown> }>;
    };
  };

  const Stack = createNativeStackNavigator();
  const initialRouteName = findInitialRouteName(manifest);

  /**
   * Build the navigator component with all screens.
   * Wildcard routes are excluded — React Navigation doesn't
   * support catch-all patterns; use the linking config instead.
   */
  function SirouNativeNavigator(): React.JSX.Element {
    const screens: React.ReactNode[] = [];

    for (const entry of manifest) {
      /* Skip wildcard routes — not applicable to native stack navigation */
      if (entry.path === '*') {
        continue;
      }

      const Component = registry[entry.componentKey];
      if (Component === undefined) {
        if (process.env['NODE_ENV'] !== 'production') {
          console.warn(
            `[Sirou Native] Component "${entry.componentKey}" not found in registry.`
          );
        }
        continue;
      }

      const WrappedScreen = createNativeScreenWrapper(
        Component,
        entry.requireAuth,
        entry.allowedRoles
      );

      const screenName = toScreenName(entry.componentKey);

      screens.push(
        React.createElement(Stack.Screen, {
          key: screenName,
          name: screenName,
          component: WrappedScreen,
          options: { title: screenName },
        })
      );
    }

    return React.createElement(
      Stack.Navigator,
      { initialRouteName },
      ...screens
    );
  }

  SirouNativeNavigator.displayName = 'SirouNativeNavigator';

  return SirouNativeNavigator;
}

/**
 * Generates a React Navigation linking configuration from the
 * Sirou route manifest. This enables deep linking support where
 * URL paths are automatically mapped to screen names.
 *
 * Usage:
 * ```tsx
 * const linking = createSirouLinkingConfig(routeManifest, "myapp");
 *
 * <NavigationContainer linking={linking}>
 *   <AppNavigator />
 * </NavigationContainer>
 * ```
 */
export function createSirouLinkingConfig(
  manifest: readonly ManifestEntry[],
  urlPrefix: string = ''
): {
  prefixes: string[];
  config: { screens: Record<string, string> };
} {
  const screens: Record<string, string> = {};

  for (const entry of manifest) {
    if (entry.path === '*') continue;

    const screenName = toScreenName(entry.componentKey);

    /**
     * Convert Sirou path format to React Navigation linking format.
     * Both use :param for dynamic segments, so minimal conversion is needed.
     * Strip leading slash since React Navigation expects relative paths.
     */
    const linkingPath = entry.path === '/' ? '' : entry.path.slice(1);
    screens[screenName] = linkingPath;
  }

  return {
    prefixes: urlPrefix ? [urlPrefix] : [],
    config: { screens },
  };
}
