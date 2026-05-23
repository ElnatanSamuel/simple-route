/**
 * ============================================================================
 * SIROU - Path Matching Engine (path-to-regexp implementation)
 * ============================================================================
 *
 * Industry-standard path-to-regexp compilation algorithm.
 * Converts URL path patterns like "/user/:id/posts/:postId" into
 * compiled regex matchers with named parameter extraction.
 *
 * This is used by:
 * - The Next.js adapter to match runtime URL arrays against schema paths
 * - The SecurityGuard to evaluate which route is currently active
 * - The compiler to validate path patterns at build time
 */

import type { PathToken, PathMatchResult, CompiledPath, RouteParams } from '../types';
import { sanitizeAndFreeze } from './sanitizer';

// ---------------------------------------------------------------------------
// Path Tokenizer
// ---------------------------------------------------------------------------

/**
 * Parses a path pattern string into an ordered array of typed tokens.
 * Each token is either a static segment, a dynamic parameter, or a wildcard.
 *
 * Examples:
 *   "/" → [{ type: "static", value: "" }]
 *   "/user/:id" → [{ type: "static", value: "user" }, { type: "param", name: "id" }]
 *   "*" → [{ type: "wildcard" }]
 */
export function tokenizePath(pattern: string): readonly PathToken[] {
  /* Wildcard catch-all is a special single-token pattern */
  if (pattern === '*') {
    return [{ type: 'wildcard' }];
  }

  const tokens: PathToken[] = [];

  /* Split on "/" and filter out empty segments (handles leading slash) */
  const segments = pattern.split('/').filter((s) => s.length > 0);

  for (const segment of segments) {
    if (segment.startsWith(':')) {
      /**
       * Dynamic parameter segment — extract the parameter name.
       * The colon prefix is stripped; the remainder is the key name.
       */
      const paramName = segment.slice(1);
      tokens.push({ type: 'param', name: paramName });
    } else {
      /* Static literal segment — must match exactly */
      tokens.push({ type: 'static', value: segment });
    }
  }

  return tokens;
}

// ---------------------------------------------------------------------------
// Path Compiler
// ---------------------------------------------------------------------------

/**
 * Compiles a path pattern into a regex with named capture groups.
 * The compiled output can be reused for multiple match operations.
 *
 * Compilation rules:
 * - Static segments become literal regex matches
 * - Dynamic params become named capture groups: ([^/]+)
 * - Wildcard (*) becomes a greedy catch-all: (.*)
 * - The pattern is anchored with ^ and $ for exact matching
 */
export function compilePath(pattern: string): CompiledPath {
  /* Wildcard catch-all — matches any path */
  if (pattern === '*') {
    return {
      pattern: /^.*$/,
      keys: [],
      source: pattern,
    };
  }

  const tokens = tokenizePath(pattern);
  const keys: string[] = [];
  let regexParts = '^';

  for (const token of tokens) {
    switch (token.type) {
      case 'static':
        /**
         * Static segments are escaped and matched literally.
         * Escape any regex-special characters in the segment value.
         */
        regexParts += `\\/${escapeRegex(token.value)}`;
        break;

      case 'param':
        /**
         * Dynamic parameter segments capture one path segment.
         * The [^/]+ pattern ensures we don't greedily match across slashes.
         */
        regexParts += '\\/([^/]+)';
        keys.push(token.name);
        break;

      case 'wildcard':
        /* Should not reach here — handled above */
        regexParts += '\\/(.*)';
        break;
    }
  }

  /* Handle root path "/" specifically */
  if (tokens.length === 0) {
    regexParts += '\\/?';
  }

  /* Anchor the end, allowing optional trailing slash */
  regexParts += '\\/?$';

  return {
    pattern: new RegExp(regexParts),
    keys,
    source: pattern,
  };
}

// ---------------------------------------------------------------------------
// Path Matcher
// ---------------------------------------------------------------------------

/**
 * Tests a concrete URL path against a compiled path pattern.
 * Returns a match result with extracted parameter values.
 *
 * @param compiled - The pre-compiled path pattern
 * @param urlPath - The concrete URL path to test (e.g., "/user/42")
 * @returns Match result with boolean flag and extracted params
 */
export function matchPath(compiled: CompiledPath, urlPath: string): PathMatchResult {
  const match = compiled.pattern.exec(urlPath);

  if (!match) {
    return {
      matched: false,
      params: Object.freeze(Object.create(null) as RouteParams),
    };
  }

  /**
   * Extract named parameters from capture groups.
   * match[0] is the full match; match[1..n] are the capture groups
   * corresponding to the keys array in order.
   */
  const rawParams: Record<string, string> = Object.create(null) as Record<string, string>;

  for (let i = 0; i < compiled.keys.length; i++) {
    const key = compiled.keys[i];
    const value = match[i + 1];
    if (key !== undefined && value !== undefined) {
      /* Decode URI component for the extracted param value */
      try {
        rawParams[key] = decodeURIComponent(value);
      } catch {
        /* If decoding fails, use the raw value */
        rawParams[key] = value;
      }
    }
  }

  /**
   * Sanitize and freeze the params to prevent prototype pollution
   * and ensure immutability downstream.
   */
  const params = sanitizeAndFreeze(rawParams);

  return {
    matched: true,
    params,
  };
}

/**
 * Convenience function that compiles and matches in a single call.
 * Use compilePath + matchPath separately when matching the same pattern
 * against multiple URLs for better performance.
 */
export function testPath(pattern: string, urlPath: string): PathMatchResult {
  const compiled = compilePath(pattern);
  return matchPath(compiled, urlPath);
}

// ---------------------------------------------------------------------------
// URL Path Segment Utilities
// ---------------------------------------------------------------------------

/**
 * Converts a Next.js slug array (from catch-all routes) back into
 * a standard URL path string for matching against schema patterns.
 *
 * Examples:
 *   [] → "/"
 *   ["user", "42"] → "/user/42"
 *   ["admin"] → "/admin"
 */
export function slugArrayToPath(slugs: readonly string[]): string {
  if (slugs.length === 0) {
    return '/';
  }
  return '/' + slugs.join('/');
}

/**
 * Finds the first matching route from a list of compiled paths.
 * Returns the index and match result, or -1 if no match is found.
 */
export function findMatchingRoute(
  compiledPaths: readonly CompiledPath[],
  urlPath: string
): { index: number; result: PathMatchResult } | null {
  for (let i = 0; i < compiledPaths.length; i++) {
    const compiled = compiledPaths[i];
    if (compiled === undefined) continue;
    const result = matchPath(compiled, urlPath);
    if (result.matched) {
      return { index: i, result };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

/**
 * Escapes special regex characters in a literal string.
 * Ensures static path segments don't accidentally create regex patterns.
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
