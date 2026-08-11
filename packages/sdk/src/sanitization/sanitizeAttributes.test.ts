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

  it('does not redact exempt keys even if they match a key pattern', () => {
    const result = sanitizeAttributes(
      { 'session.id': 'sess-123' },
      { keyPatterns: ['*session*'] },
    );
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
      'https://example.com/path?api_key=[REDACTED]&foo=bar',
    );
  });

  it('redacts an Authorization header style value embedded in a non-matching key', () => {
    const result = sanitizeAttributes({
      'log.body': 'forwarding request with header Bearer abcdef123456',
    });
    expect(result['log.body']).toBe(
      'forwarding request with header Bearer [REDACTED]',
    );
  });

  it('redacts credentials embedded in a URL', () => {
    const result = sanitizeAttributes({
      'url.full': 'https://user:pass@example.com/path',
    });
    expect(result['url.full']).toBe('https://[REDACTED]@example.com/path');
  });

  it('leaves non-string attribute values untouched', () => {
    const result = sanitizeAttributes({
      'http.response.status_code': 200,
      'browser.navigation.same_document': true,
      'some.list': [1, 2, 3],
    });
    expect(result).toEqual({
      'http.response.status_code': 200,
      'browser.navigation.same_document': true,
      'some.list': [1, 2, 3],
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
