/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_EXEMPT_KEYS,
  DEFAULT_SANITIZE_KEY_PATTERNS,
  DEFAULT_VALUE_PATTERNS,
} from './defaultPatterns.ts';
import type { SanitizationConfig } from './types.ts';
import { matchesAnyPattern } from './wildcardMatcher.ts';

const REDACTED = '[REDACTED]';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function sanitizeValue(
  value: unknown,
  valuePatterns: SanitizationConfig['valuePatterns'],
): unknown {
  if (typeof value === 'string') {
    return (valuePatterns ?? []).reduce(
      (current, { pattern, replacement }) =>
        current.replace(pattern, replacement),
      value,
    );
  }
  return value;
}

/**
 * Returns a sanitized copy of `attributes`: values whose key matches a
 * `keyPatterns` entry are fully replaced with `[REDACTED]`, and string
 * values are scanned for `valuePatterns` matches (only the matched
 * substring is replaced). Object-valued attributes (e.g. a captured map of
 * `data-otel-*` element attributes) are sanitized one level deep. The input
 * is never mutated.
 */
export function sanitizeAttributes<T extends Record<string, unknown>>(
  attributes: T,
  config: SanitizationConfig = {},
): T {
  const keyPatterns = config.keyPatterns ?? DEFAULT_SANITIZE_KEY_PATTERNS;
  const exemptKeys = config.exemptKeys ?? DEFAULT_EXEMPT_KEYS;
  const valuePatterns = config.valuePatterns ?? DEFAULT_VALUE_PATTERNS;

  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(attributes)) {
    if (exemptKeys.includes(key)) {
      result[key] = value;
    } else if (matchesAnyPattern(key, keyPatterns)) {
      result[key] = REDACTED;
    } else if (isPlainObject(value)) {
      result[key] = sanitizeAttributes(value, config);
    } else {
      result[key] = sanitizeValue(value, valuePatterns);
    }
  }

  return result as T;
}
