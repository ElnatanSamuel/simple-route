import { isSafeKey, sanitizeObject, sanitizeString, containsCodeInjectionVector } from '../src/utils/sanitizer';
import { parseQuery, parseUrlQuery } from '../src/utils/query-parser';
import { tokenizePath, compilePath, matchPath, slugArrayToPath } from '../src/utils/path-matcher';

describe('Sanitizer Utilities', () => {
  test('isSafeKey identifies prototype pollution vectors', () => {
    expect(isSafeKey('__proto__')).toBe(false);
    expect(isSafeKey('constructor')).toBe(false);
    expect(isSafeKey('prototype')).toBe(false);
    expect(isSafeKey('toString')).toBe(false);
    expect(isSafeKey('safeKey')).toBe(true);
  });

  test('sanitizeObject strips unsafe keys', () => {
    const maliciousInput = {
      safe: 'value',
      __proto__: { polluted: true },
      constructor: 'malicious',
    };
    const clean = sanitizeObject(maliciousInput);
    expect(clean.safe).toBe('value');
    expect('__proto__' in clean).toBe(false);
    expect('constructor' in clean).toBe(false);
    expect(Object.getPrototypeOf(clean)).toBeNull(); // clean has null prototype
  });

  test('sanitizeString strips null bytes and control chars', () => {
    expect(sanitizeString('hello\x00world')).toBe('helloworld');
    expect(sanitizeString('hello\x08world')).toBe('helloworld');
    expect(sanitizeString('hello\nworld')).toBe('hello\nworld'); // preserves newline
  });

  test('containsCodeInjectionVector detects suspicious patterns', () => {
    expect(containsCodeInjectionVector('eval(someCode)')).toBe(true);
    expect(containsCodeInjectionVector('new Function("code")')).toBe(true);
    expect(containsCodeInjectionVector('javascript:alert(1)')).toBe(true);
    expect(containsCodeInjectionVector('regular string')).toBe(false);
  });
});

describe('URL Query Parser', () => {
  test('parseQuery handles basic query strings', () => {
    const q = parseQuery('?a=1&b=2');
    expect(q.a).toBe('1');
    expect(q.b).toBe('2');
    expect(Object.getPrototypeOf(q)).toBeNull();
  });

  test('parseQuery defends against prototype pollution', () => {
    const q = parseQuery('?__proto__[polluted]=true&a=1');
    expect(q.a).toBe('1');
    expect('__proto__' in q).toBe(false);
  });

  test('parseQuery drops code injection payloads', () => {
    const q = parseQuery('?payload=javascript:alert(1)&a=1');
    expect(q.a).toBe('1');
    expect(q.payload).toBeUndefined();
  });

  test('parseUrlQuery extracts queries correctly', () => {
    const q = parseUrlQuery('https://example.com/path?a=1&b=2#hash');
    expect(q.a).toBe('1');
    expect(q.b).toBe('2');
  });
});

describe('Path Matching Engine', () => {
  test('tokenizePath parses paths', () => {
    const tokens = tokenizePath('/user/:id');
    expect(tokens).toEqual([
      { type: 'static', value: 'user' },
      { type: 'param', name: 'id' },
    ]);
  });

  test('compilePath matches correct paths and extracts params', () => {
    const compiled = compilePath('/user/:id/posts/:postId');
    const match = matchPath(compiled, '/user/42/posts/100');
    expect(match.matched).toBe(true);
    expect(match.params.id).toBe('42');
    expect(match.params.postId).toBe('100');
  });

  test('compilePath rejects non-matching paths', () => {
    const compiled = compilePath('/user/:id');
    const match = matchPath(compiled, '/other/42');
    expect(match.matched).toBe(false);
  });

  test('slugArrayToPath converts Next.js slugs', () => {
    expect(slugArrayToPath([])).toBe('/');
    expect(slugArrayToPath(['user', '42'])).toBe('/user/42');
  });
});
