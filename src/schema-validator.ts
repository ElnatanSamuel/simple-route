/**
 * ============================================================================
 * SIROU - Schema Validator
 * ============================================================================
 *
 * Enforces strict validation of the routes-schema.json manifest.
 * Every field is validated for type, format, and semantic correctness.
 * No permissive parsing — invalid schemas fail fast with descriptive errors.
 */

import type { RouteSchemaEntry, RouteSchema } from './types';

// ---------------------------------------------------------------------------
// Validation Error Collection
// ---------------------------------------------------------------------------

export class SchemaValidationError extends Error {
  public readonly errors: readonly string[];

  constructor(errors: readonly string[]) {
    const message = `Schema validation failed with ${errors.length} error(s):\n${errors.map((e, i) => `  ${i + 1}. ${e}`).join('\n')}`;
    super(message);
    this.name = 'SchemaValidationError';
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------
// Path Pattern Validation
// ---------------------------------------------------------------------------

/**
 * Valid path patterns:
 * - Must start with "/" or be exactly "*"
 * - Dynamic segments use colon prefix: /:param
 * - No consecutive slashes
 * - No trailing slash (except root "/")
 * - No query strings or hash fragments in the path definition
 */
const PATH_PATTERN = /^(\*|\/(?:[a-zA-Z0-9_-]+|:[a-zA-Z][a-zA-Z0-9_]*)(?:\/(?:[a-zA-Z0-9_-]+|:[a-zA-Z][a-zA-Z0-9_]*))*\/?)$/;

function validatePath(path: unknown, index: number): string[] {
  const errors: string[] = [];

  if (typeof path !== 'string') {
    errors.push(`Route[${index}].path must be a string, got ${typeof path}`);
    return errors;
  }

  if (path.length === 0) {
    errors.push(`Route[${index}].path must not be empty`);
    return errors;
  }

  /* Root path "/" is always valid */
  if (path === '/') {
    return errors;
  }

  /* Wildcard catch-all is always valid */
  if (path === '*') {
    return errors;
  }

  /* Check for query strings or fragments embedded in the path definition */
  if (path.includes('?') || path.includes('#')) {
    errors.push(`Route[${index}].path must not contain query strings or hash fragments: "${path}"`);
  }

  /* Check for consecutive slashes which indicate a malformed path */
  if (path.includes('//')) {
    errors.push(`Route[${index}].path must not contain consecutive slashes: "${path}"`);
  }

  /* Validate against the structural pattern regex */
  if (!PATH_PATTERN.test(path)) {
    errors.push(`Route[${index}].path has invalid format: "${path}". Paths must start with "/" and contain only alphanumeric segments or :param dynamic segments.`);
  }

  return errors;
}

// ---------------------------------------------------------------------------
// File Path Validation
// ---------------------------------------------------------------------------

function validateFilePath(filePath: unknown, index: number): string[] {
  const errors: string[] = [];

  if (typeof filePath !== 'string') {
    errors.push(`Route[${index}].filePath must be a string, got ${typeof filePath}`);
    return errors;
  }

  if (filePath.length === 0) {
    errors.push(`Route[${index}].filePath must not be empty`);
    return errors;
  }

  /* File paths should be relative, starting with ./ or ../ */
  if (!filePath.startsWith('./') && !filePath.startsWith('../')) {
    errors.push(`Route[${index}].filePath must be a relative path starting with "./" or "../": "${filePath}"`);
  }

  /* Block absolute paths for security — forces project-relative imports */
  if (filePath.startsWith('/')) {
    errors.push(`Route[${index}].filePath must not be an absolute path: "${filePath}"`);
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Component Key Validation
// ---------------------------------------------------------------------------

/**
 * Component keys must be valid JavaScript identifiers.
 * PascalCase is enforced as a convention for React components.
 */
const COMPONENT_KEY_PATTERN = /^[A-Z][a-zA-Z0-9]*$/;

function validateComponentKey(key: unknown, index: number, seenKeys: Set<string>): string[] {
  const errors: string[] = [];

  if (typeof key !== 'string') {
    errors.push(`Route[${index}].componentKey must be a string, got ${typeof key}`);
    return errors;
  }

  if (key.length === 0) {
    errors.push(`Route[${index}].componentKey must not be empty`);
    return errors;
  }

  if (!COMPONENT_KEY_PATTERN.test(key)) {
    errors.push(`Route[${index}].componentKey must be PascalCase (start with uppercase, alphanumeric only): "${key}"`);
  }

  /* Enforce uniqueness — duplicate keys would create ambiguous registry entries */
  if (seenKeys.has(key)) {
    errors.push(`Route[${index}].componentKey "${key}" is a duplicate. Each route must have a unique componentKey.`);
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Auth Fields Validation
// ---------------------------------------------------------------------------

function validateAuthFields(entry: Record<string, unknown>, index: number): string[] {
  const errors: string[] = [];

  if ('requireAuth' in entry && typeof entry['requireAuth'] !== 'boolean') {
    errors.push(`Route[${index}].requireAuth must be a boolean, got ${typeof entry['requireAuth']}`);
  }

  if ('allowedRoles' in entry) {
    const roles = entry['allowedRoles'];
    if (!Array.isArray(roles)) {
      errors.push(`Route[${index}].allowedRoles must be an array, got ${typeof roles}`);
    } else {
      for (let r = 0; r < roles.length; r++) {
        if (typeof roles[r] !== 'string') {
          errors.push(`Route[${index}].allowedRoles[${r}] must be a string, got ${typeof roles[r]}`);
        } else if ((roles[r] as string).length === 0) {
          errors.push(`Route[${index}].allowedRoles[${r}] must not be empty`);
        }
      }

      /* Warn if allowedRoles is set but requireAuth is not true */
      if (entry['requireAuth'] !== true && roles.length > 0) {
        errors.push(`Route[${index}].allowedRoles is set but requireAuth is not true. Roles are only enforced when requireAuth is true.`);
      }
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Single Entry Validation
// ---------------------------------------------------------------------------

function validateEntry(raw: unknown, index: number, seenKeys: Set<string>, seenPaths: Set<string>): string[] {
  const errors: string[] = [];

  if (raw === null || typeof raw !== 'object') {
    errors.push(`Route[${index}] must be a non-null object, got ${raw === null ? 'null' : typeof raw}`);
    return errors;
  }

  const entry = raw as Record<string, unknown>;

  /* Validate required fields exist */
  const requiredFields = ['path', 'filePath', 'componentKey'] as const;
  for (const field of requiredFields) {
    if (!(field in entry)) {
      errors.push(`Route[${index}] is missing required field: "${field}"`);
    }
  }

  /* Validate known optional fields — reject unknown keys to prevent typos */
  const knownFields = new Set(['path', 'filePath', 'componentKey', 'requireAuth', 'allowedRoles']);
  for (const key of Object.keys(entry)) {
    if (!knownFields.has(key)) {
      errors.push(`Route[${index}] has unknown field: "${key}". Only ${[...knownFields].join(', ')} are permitted.`);
    }
  }

  /* Validate individual fields */
  errors.push(...validatePath(entry['path'], index));
  errors.push(...validateFilePath(entry['filePath'], index));
  errors.push(...validateComponentKey(entry['componentKey'], index, seenKeys));
  errors.push(...validateAuthFields(entry, index));

  /* Track seen keys and paths for uniqueness enforcement */
  if (typeof entry['componentKey'] === 'string') {
    seenKeys.add(entry['componentKey']);
  }

  if (typeof entry['path'] === 'string') {
    if (seenPaths.has(entry['path'] as string)) {
      errors.push(`Route[${index}].path "${entry['path'] as string}" is a duplicate. Each route must have a unique path.`);
    }
    seenPaths.add(entry['path'] as string);
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validates a parsed JSON structure against the route schema contract.
 * Throws SchemaValidationError on any violations.
 * Returns a frozen, typed RouteSchema on success.
 */
export function validateSchema(raw: unknown): RouteSchema {
  const errors: string[] = [];

  /* Top-level must be an array */
  if (!Array.isArray(raw)) {
    throw new SchemaValidationError([
      `Schema must be a JSON array of route objects, got ${typeof raw}`,
    ]);
  }

  /* Must contain at least one route */
  if (raw.length === 0) {
    throw new SchemaValidationError([
      'Schema must contain at least one route entry',
    ]);
  }

  const seenKeys = new Set<string>();
  const seenPaths = new Set<string>();

  /* Validate each entry */
  for (let i = 0; i < raw.length; i++) {
    errors.push(...validateEntry(raw[i], i, seenKeys, seenPaths));
  }

  if (errors.length > 0) {
    throw new SchemaValidationError(errors);
  }

  /**
   * At this point, all entries are validated. Cast safely and freeze
   * the array to prevent runtime mutations.
   */
  const schema = raw as RouteSchemaEntry[];
  return Object.freeze(schema.map((entry) => Object.freeze({ ...entry })));
}

/**
 * Parses a raw JSON string and validates it as a RouteSchema.
 * Combines JSON.parse with schema validation in a single call.
 */
export function parseAndValidateSchema(jsonString: string): RouteSchema {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new SchemaValidationError([`Invalid JSON: ${message}`]);
  }
  return validateSchema(parsed);
}
