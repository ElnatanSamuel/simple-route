/**
 * ============================================================================
 * SIROU - useUniversalNavigate Hook
 * ============================================================================
 *
 * Returns a standardized navigation interface with a `.to(href)` method
 * that maps dynamically to the correct framework navigation call:
 *
 * - Next.js → useRouter().push(href)
 * - React Router → useNavigate()(href)
 * - Expo Router → router.push(href)
 * - React Navigation → navigation.navigate(screenName, params)
 *
 * Environment detection uses runtime sniffing to determine which framework
 * is active. Dynamic inline require() calls are used inside environment
 * switches to bypass bundler static inspection — this prevents crashes
 * from invalid imports in environments where a framework isn't installed.
 */

import { useMemo } from 'react';
import type { UniversalNavigator } from '../types';

// ---------------------------------------------------------------------------
// Environment Detection
// ---------------------------------------------------------------------------

/**
 * Detects the current runtime environment.
 * Each check is ordered from most specific to least specific.
 *
 * Detection strategy:
 * 1. __NEXT_DATA__ global → Next.js (client-side rendered pages)
 * 2. navigator.product === 'ReactNative' → React Native (Expo or CLI)
 * 3. window exists → Web (React Router SPA or Expo Web)
 * 4. Fallback → Unknown (SSR or test environment)
 */
type RuntimeEnvironment = 'nextjs' | 'react-native' | 'web' | 'unknown';

function detectRuntime(): RuntimeEnvironment {
  /**
   * Next.js injects __NEXT_DATA__ into the global scope on client pages.
   * Check this first because Next.js also has `window`, so the web
   * check would incorrectly match.
   */
  if (typeof globalThis !== 'undefined' && '__NEXT_DATA__' in globalThis) {
    return 'nextjs';
  }

  /**
   * React Native sets navigator.product to 'ReactNative'.
   * This works for both bare RN CLI and Expo managed projects.
   */
  if (
    typeof navigator !== 'undefined' &&
    navigator.product === 'ReactNative'
  ) {
    return 'react-native';
  }

  /**
   * Standard web environment — window and document are available.
   * This covers React Router SPAs and Expo Web.
   */
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    return 'web';
  }

  return 'unknown';
}

// ---------------------------------------------------------------------------
// Framework-Specific Navigators
// ---------------------------------------------------------------------------

/**
 * Creates a Next.js navigator using next/navigation's useRouter.
 * The require() call is inside the function body to prevent bundler
 * static analysis from pulling in Next.js when this code path isn't taken.
 */
function createNextNavigator(): UniversalNavigator {
  try {
    /* Dynamic require to bypass bundler static inspection */
    const { useRouter } = require('next/navigation') as {
      useRouter: () => { push: (href: string) => void };
    };
    const router = useRouter();
    return Object.freeze({
      to: (href: string) => router.push(href),
    });
  } catch {
    /**
     * Fallback if next/navigation isn't available.
     * This shouldn't happen if the environment detection is correct,
     * but we handle it gracefully.
     */
    return createFallbackNavigator();
  }
}

/**
 * Creates a React Router navigator using react-router-dom's useNavigate.
 */
function createWebNavigator(): UniversalNavigator {
  try {
    const { useNavigate } = require('react-router-dom') as {
      useNavigate: () => (href: string) => void;
    };
    const navigate = useNavigate();
    return Object.freeze({
      to: (href: string) => navigate(href),
    });
  } catch {
    /**
     * If react-router-dom isn't available, check for expo-router.
     * Expo Web apps use expo-router instead of react-router-dom.
     */
    try {
      const { useRouter } = require('expo-router') as {
        useRouter: () => { push: (href: string) => void };
      };
      const router = useRouter();
      return Object.freeze({
        to: (href: string) => router.push(href),
      });
    } catch {
      return createFallbackNavigator();
    }
  }
}

/**
 * Creates a React Native navigator.
 * Tries expo-router first (Expo managed), then @react-navigation/native (bare RN).
 */
function createNativeNavigator(): UniversalNavigator {
  /* Try Expo Router first — it's more specific */
  try {
    const { useRouter } = require('expo-router') as {
      useRouter: () => { push: (href: string) => void };
    };
    const router = useRouter();
    return Object.freeze({
      to: (href: string) => router.push(href),
    });
  } catch {
    /* Not Expo — try React Navigation */
  }

  /* Try React Navigation */
  try {
    const { useNavigation } = require('@react-navigation/native') as {
      useNavigation: () => { navigate: (name: string, params?: Record<string, unknown>) => void };
    };
    const navigation = useNavigation();
    return Object.freeze({
      to: (href: string) => {
        /**
         * React Navigation expects screen names, not URL paths.
         * Extract the screen name from the href path.
         * For deep linking to work properly, consumers should
         * configure the linking config via createSirouLinkingConfig().
         */
        const cleanPath = href.startsWith('/') ? href.slice(1) : href;
        const segments = cleanPath.split('/');
        const screenName = segments[0] || 'Home';
        navigation.navigate(screenName);
      },
    });
  } catch {
    return createFallbackNavigator();
  }
}

/**
 * Fallback navigator for environments where no framework router is available.
 * Uses window.location on web, logs a warning on native.
 */
function createFallbackNavigator(): UniversalNavigator {
  return Object.freeze({
    to: (href: string) => {
      if (typeof window !== 'undefined' && typeof window.location !== 'undefined') {
        window.location.href = href;
      } else if (process.env['NODE_ENV'] !== 'production') {
        console.warn(
          `[Sirou] No navigation framework detected. Cannot navigate to "${href}". ` +
          'Install react-router-dom, next, expo-router, or @react-navigation/native.'
        );
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Public Hook
// ---------------------------------------------------------------------------

/**
 * Universal navigation hook that returns a `.to(href)` method.
 *
 * Usage:
 * ```tsx
 * function MyComponent() {
 *   const nav = useUniversalNavigate();
 *
 *   return (
 *     <button onClick={() => nav.to("/user/42")}>
 *       View Profile
 *     </button>
 *   );
 * }
 * ```
 *
 * The hook automatically detects the runtime environment and delegates
 * to the appropriate framework's navigation API. No configuration needed.
 */
export function useUniversalNavigate(): UniversalNavigator {
  const runtime = detectRuntime();

  /**
   * Memoize the navigator based on the runtime environment.
   * The runtime won't change during the app's lifecycle, so this
   * is effectively computed once per component mount.
   */
  const navigator = useMemo((): UniversalNavigator => {
    switch (runtime) {
      case 'nextjs':
        return createNextNavigator();
      case 'react-native':
        return createNativeNavigator();
      case 'web':
        return createWebNavigator();
      case 'unknown':
        return createFallbackNavigator();
    }
  }, [runtime]);

  return navigator;
}
