/**
 * ============================================================================
 * SIROU - Hardened URL Query Parser
 * ============================================================================
 *
 * Custom query string parser that produces sanitized, frozen parameter maps.
 * Explicitly rejects prototype pollution vectors and code injection attempts.
 *
 * This replaces any use of `querystring.parse()` or `URLSearchParams`
 * wrapping where untrusted input is involved, providing an additional
 * defense layer with prototype-pollution-safe output objects.
 */

import type { SanitizedQuery } from '../types';
import { isSafeKey, sanitizeString, containsCodeInjectionVector } from './sanitizer';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * Maximum number of query parameters to parse.
 * Prevents hash-collision DoS attacks against the parameter map.
 */
const MAX_PARAMS = 128;

/**
 * Maximum length for a single key or value string.
 * Prevents memory exhaustion from maliciously large inputs.
 */
const MAX_FIELD_LENGTH = 2048;

// ---------------------------------------------------------------------------
// Core Parser
// ---------------------------------------------------------------------------

/**
 * Parses a URL query string into a sanitized, frozen parameter map.
 *
 * Security guarantees:
 * - Output is created via Object.create(null) — no prototype chain
 * - All prototype pollution vector keys are dropped
 * - Null bytes and control characters are stripped from values
 * - Code injection patterns in values cause the entry to be dropped
 * - Parameter count is capped at MAX_PARAMS
 * - Individual field lengths are capped at MAX_FIELD_LENGTH
 *
 * @param queryString - Raw query string (with or without leading "?")
 * @returns Frozen, sanitized key-value map
 */
export function parseQuery(queryString: string): SanitizedQuery {
  /**
   * Object.create(null) ensures the result has no prototype chain.
   * Even if an attacker somehow injects "__proto__" as a key,
   * it would just be a regular property on this null-prototype object.
   */
  const result: Record<string, string> = Object.create(null) as Record<string, string>;

  /* Strip leading "?" if present */
  const normalized = queryString.startsWith('?') ? queryString.slice(1) : queryString;

  /* Early return for empty strings */
  if (normalized.length === 0) {
    return Object.freeze(result);
  }

  const pairs = normalized.split('&');
  let paramCount = 0;

  for (const pair of pairs) {
    /* Enforce parameter count limit */
    if (paramCount >= MAX_PARAMS) {
      break;
    }

    /* Skip empty segments (e.g., from "&&" in the query string) */
    if (pair.length === 0) {
      continue;
    }

    /* Split on first "=" only — values may contain "=" characters */
    const eqIndex = pair.indexOf('=');
    let rawKey: string;
    let rawValue: string;

    if (eqIndex === -1) {
      /* Bare key with no value (e.g., "?debug") — treat as empty string */
      rawKey = pair;
      rawValue = '';
    } else {
      rawKey = pair.slice(0, eqIndex);
      rawValue = pair.slice(eqIndex + 1);
    }

    /* Decode URI components safely */
    let key: string;
    let value: string;
    try {
      key = decodeURIComponent(rawKey);
      value = decodeURIComponent(rawValue);
    } catch {
      /**
       * Malformed percent-encoding — skip this parameter entirely.
       * This is common in fuzzing/attack payloads.
       */
      continue;
    }

    /* Enforce field length limits */
    if (key.length > MAX_FIELD_LENGTH || value.length > MAX_FIELD_LENGTH) {
      continue;
    }

    /* Drop prototype pollution vector keys */
    if (!isSafeKey(key)) {
      continue;
    }

    /* Sanitize the value string — strip control characters */
    value = sanitizeString(value);

    /* Drop entries with code injection patterns in values */
    if (containsCodeInjectionVector(value)) {
      continue;
    }

    /* First-write-wins: don't allow later parameters to overwrite earlier ones */
    if (!(key in result)) {
      result[key] = value;
      paramCount++;
    }
  }

  return Object.freeze(result);
}

/**
 * Extracts and parses the query string from a full URL.
 * If no query string is present, returns an empty frozen object.
 */
export function parseUrlQuery(url: string): SanitizedQuery {
  const questionIndex = url.indexOf('?');
  if (questionIndex === -1) {
    return Object.freeze(Object.create(null) as Record<string, string>);
  }

  /* Strip hash fragment if present after the query string */
  const hashIndex = url.indexOf('#', questionIndex);
  const queryPortion = hashIndex === -1
    ? url.slice(questionIndex + 1)
    : url.slice(questionIndex + 1, hashIndex);

  return parseQuery(queryPortion);
}
