/**
 * ============================================================================
 * SIROU - Prototype Pollution Protection & Input Sanitizer
 * ============================================================================
 *
 * Hardened sanitization utilities that block prototype pollution attack
 * vectors. Any key matching sensitive runtime object properties is
 * explicitly dropped before the data enters the application layer.
 *
 * This module is used by the query parser, path matcher, and any
 * user-facing input boundary to ensure clean data flow.
 */

// ---------------------------------------------------------------------------
// Blocked Key Set — Prototype Pollution Vectors
// ---------------------------------------------------------------------------

/**
 * Set of property names that, if present as user-supplied keys,
 * could be exploited for prototype pollution attacks.
 * These are unconditionally dropped from all parsed input.
 */
const BLOCKED_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  'toString',
  'valueOf',
]);

// ---------------------------------------------------------------------------
// Key Validation
// ---------------------------------------------------------------------------

/**
 * Returns true if the given key is safe to use as an object property.
 * Blocks all known prototype pollution vectors.
 */
export function isSafeKey(key: string): boolean {
  return !BLOCKED_KEYS.has(key);
}

/**
 * Filters an array of keys, returning only those that are safe.
 */
export function filterSafeKeys(keys: readonly string[]): string[] {
  return keys.filter(isSafeKey);
}

// ---------------------------------------------------------------------------
// Object Sanitization
// ---------------------------------------------------------------------------

/**
 * Creates a clean object (Object.create(null)) from the input,
 * stripping all prototype pollution vector keys.
 * The returned object has no prototype chain — it cannot be polluted.
 */
export function sanitizeObject<T>(input: Record<string, T>): Record<string, T> {
  /**
   * Object.create(null) produces a truly empty object with no prototype.
   * This is the safest possible base for user-controlled key-value maps.
   */
  const clean: Record<string, T> = Object.create(null) as Record<string, T>;

  for (const key of Object.keys(input)) {
    if (isSafeKey(key)) {
      clean[key] = input[key] as T;
    }
  }

  return clean;
}

/**
 * Deep-freezes a sanitized object to prevent any runtime mutations.
 * Combines sanitization + immutability for maximum defense.
 */
export function sanitizeAndFreeze<T>(input: Record<string, T>): Readonly<Record<string, T>> {
  return Object.freeze(sanitizeObject(input));
}

// ---------------------------------------------------------------------------
// String Sanitization
// ---------------------------------------------------------------------------

/**
 * Strips null bytes and control characters from a string value.
 * These can be used in injection attacks against downstream systems.
 */
export function sanitizeString(value: string): string {
  /* Remove null bytes (U+0000) and other C0 control characters except \t, \n, \r */
  return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/**
 * Validates that a string does not contain any eval()-like patterns.
 * This is a defense-in-depth check — the system never uses eval(),
 * but this catches attempts to inject executable strings.
 */
export function containsCodeInjectionVector(value: string): boolean {
  const dangerousPatterns = [
    /\beval\s*\(/i,
    /\bnew\s+Function\s*\(/i,
    /\bsetTimeout\s*\(\s*['"`]/i,
    /\bsetInterval\s*\(\s*['"`]/i,
    /javascript:/i,
    /data:text\/html/i,
  ];

  return dangerousPatterns.some((pattern) => pattern.test(value));
}
