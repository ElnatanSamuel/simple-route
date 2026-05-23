import { validateSchema, parseAndValidateSchema, SchemaValidationError } from '../src/schema-validator';

describe('Schema Validator', () => {
  test('validates valid schema correctly', () => {
    const schema = [
      {
        path: '/',
        filePath: './src/views/Home',
        componentKey: 'Home',
      },
      {
        path: '/user/:id',
        filePath: './src/views/UserProfile',
        componentKey: 'UserProfile',
        requireAuth: true,
        allowedRoles: ['admin', 'user'],
      },
    ];

    const validated = validateSchema(schema);
    expect(validated).toHaveLength(2);
    expect(validated[0]?.componentKey).toBe('Home');
    expect(validated[1]?.requireAuth).toBe(true);
    expect(Object.isFrozen(validated)).toBe(true);
    expect(Object.isFrozen(validated[0])).toBe(true);
  });

  test('throws SchemaValidationError on empty schema', () => {
    expect(() => validateSchema([])).toThrow(SchemaValidationError);
    try {
      validateSchema([]);
    } catch (e) {
      const err = e as SchemaValidationError;
      expect(err.errors[0]).toContain('Schema must contain at least one route entry');
    }
  });

  test('throws on duplicate path or componentKey', () => {
    const schema = [
      {
        path: '/',
        filePath: './src/views/Home',
        componentKey: 'Home',
      },
      {
        path: '/',
        filePath: './src/views/Dashboard',
        componentKey: 'Dashboard',
      },
    ];

    expect(() => validateSchema(schema)).toThrow(SchemaValidationError);
  });

  test('throws on malformed path or relative filePath', () => {
    const schema = [
      {
        path: 'no-leading-slash',
        filePath: '/absolute/path',
        componentKey: 'home', // lowercase PascalCase violation
      },
    ];

    expect(() => validateSchema(schema)).toThrow(SchemaValidationError);
  });

  test('throws on roles without requireAuth', () => {
    const schema = [
      {
        path: '/admin',
        filePath: './src/views/Admin',
        componentKey: 'Admin',
        allowedRoles: ['admin'],
      },
    ];

    expect(() => validateSchema(schema)).toThrow(SchemaValidationError);
  });

  test('parseAndValidateSchema handles JSON parsing errors', () => {
    expect(() => parseAndValidateSchema('{invalid-json}')).toThrow(SchemaValidationError);
  });
});
