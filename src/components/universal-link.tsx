/**
 * ============================================================================
 * SIROU - UniversalLink Component
 * ============================================================================
 *
 * A cross-platform link component that renders the correct element
 * based on the runtime environment:
 *
 * WEB: Renders a semantic <a> tag to preserve:
 *   - SEO crawlability (search engines follow <a> links)
 *   - Native browser link context menus (Ctrl+Click, right-click → Open in New Tab)
 *   - Accessibility semantics (screen readers identify it as a link)
 *   - Browser status bar URL preview on hover
 *
 * NATIVE: Renders a TouchableOpacity wrapper that triggers
 *   navigation via the universal navigate hook.
 *
 * The component uses environment sniffing to determine the rendering
 * mode. Dynamic inline require() calls prevent bundler crashes from
 * importing React Native modules in web environments.
 */

import React from 'react';
import type { UniversalLinkProps } from '../types';
import { useUniversalNavigate } from './use-universal-navigate';

// ---------------------------------------------------------------------------
// Environment Detection
// ---------------------------------------------------------------------------

/**
 * Determines if we're running in a React Native environment.
 * This controls whether we render <a> or TouchableOpacity.
 */
function isNativeRuntime(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    navigator.product === 'ReactNative'
  );
}

// ---------------------------------------------------------------------------
// Web Link Component
// ---------------------------------------------------------------------------

/**
 * Web implementation: renders a semantic <a> tag.
 *
 * We intercept the click event to use the universal navigator
 * for client-side navigation, while preserving modifier-key behavior
 * (Ctrl+Click, Cmd+Click) for opening in new tabs.
 */
function WebLink({
  href,
  children,
  className,
  style,
  accessibilityLabel,
}: UniversalLinkProps): React.JSX.Element {
  const nav = useUniversalNavigate();

  function handleClick(event: React.MouseEvent<HTMLAnchorElement>): void {
    /**
     * Preserve native browser behavior for modifier-key clicks.
     * Users expect Ctrl+Click / Cmd+Click to open in a new tab,
     * and middle-click to open in a new background tab.
     */
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }

    /**
     * Prevent the default <a> tag navigation.
     * We'll handle it via the universal navigator for SPA behavior.
     */
    event.preventDefault();
    nav.to(href);
  }

  return React.createElement(
    'a',
    {
      href,
      onClick: handleClick,
      className,
      style,
      'aria-label': accessibilityLabel,
    },
    children
  );
}

// ---------------------------------------------------------------------------
// Native Link Component
// ---------------------------------------------------------------------------

/**
 * Native implementation: renders a TouchableOpacity with Text.
 *
 * Uses dynamic require() to import React Native modules only when
 * actually running in a native environment. This prevents bundler
 * errors in web-only projects.
 */
function NativeLink({
  href,
  children,
  style,
  accessibilityLabel,
}: UniversalLinkProps): React.JSX.Element {
  const nav = useUniversalNavigate();

  /**
   * Dynamic require inside the function body to prevent bundler
   * static analysis from pulling in react-native in web builds.
   */
  try {
    const { TouchableOpacity } = require('react-native') as {
      TouchableOpacity: React.ComponentType<{
        onPress: () => void;
        style?: Record<string, string | number>;
        accessibilityLabel?: string;
        accessibilityRole: string;
        children?: React.ReactNode;
      }>;
    };

    return React.createElement(
      TouchableOpacity,
      {
        onPress: () => nav.to(href),
        style: style as Record<string, string | number> | undefined,
        accessibilityLabel,
        accessibilityRole: 'link',
      },
      children
    );
  } catch {
    /**
     * Fallback if react-native module isn't available.
     * This shouldn't happen in a properly configured native project.
     */
    return React.createElement(
      'span',
      {
        onClick: () => nav.to(href),
        style: { ...style, cursor: 'pointer' },
        role: 'link',
        'aria-label': accessibilityLabel,
        tabIndex: 0,
      },
      children
    );
  }
}

// ---------------------------------------------------------------------------
// Public Component
// ---------------------------------------------------------------------------

/**
 * Universal link component that renders the correct element for the platform.
 *
 * Usage:
 * ```tsx
 * <UniversalLink href="/user/42" className="profile-link">
 *   View Profile
 * </UniversalLink>
 * ```
 *
 * On Web: Renders <a href="/user/42"> with client-side navigation interception
 * On Native: Renders <TouchableOpacity> with navigation.navigate()
 */
export function UniversalLink(props: UniversalLinkProps): React.JSX.Element {
  if (isNativeRuntime()) {
    return NativeLink(props);
  }
  return WebLink(props);
}

UniversalLink.displayName = 'UniversalLink';
