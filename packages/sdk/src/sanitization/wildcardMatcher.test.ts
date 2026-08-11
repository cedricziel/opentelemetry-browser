/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  compileWildcardPattern,
  matchesAnyPattern,
} from './wildcardMatcher.ts';

describe('compileWildcardPattern', () => {
  it('matches an exact, case-insensitive literal when there is no wildcard', () => {
    const re = compileWildcardPattern('password');
    expect(re.test('password')).toBe(true);
    expect(re.test('Password')).toBe(true);
    expect(re.test('password2')).toBe(false);
    expect(re.test('my_password')).toBe(false);
  });

  it('matches a leading wildcard as a suffix pattern', () => {
    const re = compileWildcardPattern('*key');
    expect(re.test('api_key')).toBe(true);
    expect(re.test('key')).toBe(true);
    expect(re.test('keys')).toBe(false);
  });

  it('matches a trailing wildcard as a prefix pattern', () => {
    const re = compileWildcardPattern('set-cookie*');
    expect(re.test('set-cookie')).toBe(true);
    expect(re.test('set-cookie-2')).toBe(true);
    expect(re.test('my-set-cookie')).toBe(false);
  });

  it('matches a pattern wrapped in wildcards as a substring pattern', () => {
    const re = compileWildcardPattern('*token*');
    expect(re.test('access_token_value')).toBe(true);
    expect(re.test('X-Auth-Token')).toBe(true);
    expect(re.test('unrelated')).toBe(false);
  });

  it('escapes regular expression metacharacters in the literal parts', () => {
    const re = compileWildcardPattern('x.y+z');
    expect(re.test('x.y+z')).toBe(true);
    expect(re.test('xzy+z')).toBe(false);
    expect(re.test('xAyBz')).toBe(false);
  });
});

describe('matchesAnyPattern', () => {
  it('returns true when the key matches at least one pattern', () => {
    expect(matchesAnyPattern('access_token', ['password', '*token*'])).toBe(
      true,
    );
  });

  it('returns false when the key matches none of the patterns', () => {
    expect(matchesAnyPattern('username', ['password', '*token*'])).toBe(false);
  });

  it('returns false for an empty pattern list', () => {
    expect(matchesAnyPattern('password', [])).toBe(false);
  });
});
