/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { sanitizeAttributes } from './sanitizeAttributes.ts';

describe('sanitizeAttributes', () => {
  it('redacts the value of an attribute whose key matches a default key pattern', () => {
    const result = sanitizeAttributes({ password: 'hunter2', 'user.id': '42' });
    expect(result).toEqual({ password: '[REDACTED]', 'user.id': '42' });
  });

  it('matches key patterns case-insensitively', () => {
    const result = sanitizeAttributes({ API_KEY: 'abc123' });
    expect(result.API_KEY).toBe('[REDACTED]');
  });

  it('matches the default no-wildcard-in-spec patterns against a namespaced key, not just a bare one', () => {
    const result = sanitizeAttributes({
      'user.password': 'hunter2',
      'form.passwd': 'hunter2',
      'login.pwd': 'hunter2',
      'app.secret': 'shh',
      'http.request.header.cookie': 'session=abc',
      'http.response.header.set-cookie': 'session=abc',
    });
    expect(result).toEqual({
      'user.password': '[REDACTED]',
      'form.passwd': '[REDACTED]',
      'login.pwd': '[REDACTED]',
      'app.secret': '[REDACTED]',
      'http.request.header.cookie': '[REDACTED]',
      'http.response.header.set-cookie': '[REDACTED]',
    });
  });

  it('does not redact exempt keys even if they match a default key pattern', () => {
    // *session* is one of the default key patterns; session.id must stay
    // readable via DEFAULT_EXEMPT_KEYS, checked before pattern matching.
    const result = sanitizeAttributes({ 'session.id': 'sess-123' });
    expect(result['session.id']).toBe('sess-123');
  });

  it('leaves attributes whose key matches no pattern untouched', () => {
    const result = sanitizeAttributes({ 'http.request.method': 'GET' });
    expect(result).toEqual({ 'http.request.method': 'GET' });
  });

  it('redacts a sensitive query parameter embedded in a URL without touching the rest of it', () => {
    const result = sanitizeAttributes({
      'url.full': 'https://example.com/path?api_key=abc123&foo=bar',
    });
    expect(result['url.full']).toBe(
      'https://example.com/path?api_key=REDACTED&foo=bar',
    );
  });

  it('redacts a sensitive query parameter in a bare query string (no leading "?", e.g. url.query)', () => {
    const result = sanitizeAttributes({
      'url.query': 'api_key=SECRET1&access_token=SECRET2',
    });
    expect(result['url.query']).toBe('api_key=REDACTED&access_token=REDACTED');
  });

  it('redacts the cloud-signed-URL query parameters named by the OpenTelemetry url attribute registry', () => {
    const result = sanitizeAttributes({
      'url.full':
        'https://bucket.s3.amazonaws.com/key?X-Amz-Signature=abc&X-Amz-Credential=def&X-Amz-Security-Token=ghi&sig=jkl&X-Goog-Signature=mno',
    });
    expect(result['url.full']).toBe(
      'https://bucket.s3.amazonaws.com/key?X-Amz-Signature=REDACTED&X-Amz-Credential=REDACTED&X-Amz-Security-Token=REDACTED&sig=REDACTED&X-Goog-Signature=REDACTED',
    );
  });

  it('redacts an Authorization header style value embedded in a non-matching key', () => {
    const result = sanitizeAttributes({
      'log.body': 'forwarding request with header Bearer abcdef123456',
    });
    expect(result['log.body']).toBe(
      'forwarding request with header Bearer REDACTED',
    );
  });

  it('redacts credentials embedded in a URL as REDACTED:REDACTED, matching the OpenTelemetry url.full guidance', () => {
    const result = sanitizeAttributes({
      'url.full': 'https://user:pass@example.com/path',
    });
    expect(result['url.full']).toBe(
      'https://REDACTED:REDACTED@example.com/path',
    );
  });

  it('leaves non-string, non-array attribute values untouched', () => {
    const result = sanitizeAttributes({
      'http.response.status_code': 200,
      'browser.navigation.same_document': true,
    });
    expect(result).toEqual({
      'http.response.status_code': 200,
      'browser.navigation.same_document': true,
    });
  });

  it('scans string elements of an array-valued attribute for value pattern matches', () => {
    const result = sanitizeAttributes({
      'http.request.header.x-forwarded-for': [
        'https://user:pw@x.test/p?token=SECRET',
        '10.0.0.1',
      ],
      'some.numbers': [1, 2, 3],
    });
    expect(result).toEqual({
      'http.request.header.x-forwarded-for': [
        'https://REDACTED:REDACTED@x.test/p?token=REDACTED',
        '10.0.0.1',
      ],
      'some.numbers': [1, 2, 3],
    });
  });

  it('recurses one level into nested object attribute values', () => {
    const result = sanitizeAttributes({
      'browser.element.attributes': { 'user-id': '123', password: 'hunter2' },
    });
    expect(result['browser.element.attributes']).toEqual({
      'user-id': '123',
      password: '[REDACTED]',
    });
  });

  it('fully overrides the default key patterns when keyPatterns is provided', () => {
    const result = sanitizeAttributes(
      { password: 'hunter2', 'x-custom-secret': 'shh' },
      { keyPatterns: ['*custom-secret*'] },
    );
    expect(result.password).toBe('hunter2');
    expect(result['x-custom-secret']).toBe('[REDACTED]');
  });

  it('fully overrides the default value patterns when valuePatterns is provided', () => {
    const result = sanitizeAttributes(
      { 'url.full': 'https://example.com/path?api_key=abc123' },
      { valuePatterns: [] },
    );
    expect(result['url.full']).toBe('https://example.com/path?api_key=abc123');
  });

  it('does not mutate the input object', () => {
    const input = { password: 'hunter2' };
    sanitizeAttributes(input);
    expect(input).toEqual({ password: 'hunter2' });
  });
});
