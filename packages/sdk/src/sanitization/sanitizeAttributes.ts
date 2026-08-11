/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ValuePattern } from './defaultPatterns.ts';
import {
  DEFAULT_EXEMPT_KEYS,
  DEFAULT_SANITIZE_KEY_PATTERNS,
  DEFAULT_VALUE_PATTERNS,
} from './defaultPatterns.ts';
import type { SanitizationConfig } from './types.ts';
import { compileWildcardPattern } from './wildcardMatcher.ts';

const REDACTED = '[REDACTED]';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function sanitizeStringValue(
  value: string,
  valuePatterns: readonly ValuePattern[],
): string {
  return valuePatterns.reduce(
    (current, { pattern, replacement }) =>
      current.replace(pattern, replacement),
    value,
  );
}

function sanitizeValue(
  value: unknown,
  valuePatterns: readonly ValuePattern[],
): unknown {
  if (typeof value === 'string') {
    return sanitizeStringValue(value, valuePatterns);
  }
  // OpenTelemetry represents some attributes (e.g. HTTP headers) as arrays
  // of strings; scan each string element without touching the array shape
  // or any non-string elements.
  if (Array.isArray(value)) {
    return value.map((element) =>
      typeof element === 'string'
        ? sanitizeStringValue(element, valuePatterns)
        : element,
    );
  }
  return value;
}

function sanitizeAttributesWithCompiledPatterns(
  attributes: Record<string, unknown>,
  compiledKeyPatterns: readonly RegExp[],
  exemptKeys: readonly string[],
  valuePatterns: readonly ValuePattern[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(attributes)) {
    if (exemptKeys.includes(key)) {
      result[key] = value;
    } else if (compiledKeyPatterns.some((pattern) => pattern.test(key))) {
      result[key] = REDACTED;
    } else if (isPlainObject(value)) {
      result[key] = sanitizeAttributesWithCompiledPatterns(
        value,
        compiledKeyPatterns,
        exemptKeys,
        valuePatterns,
      );
    } else {
      result[key] = sanitizeValue(value, valuePatterns);
    }
  }

  return result;
}

/**
 * Returns a sanitized copy of `attributes`: values whose key matches a
 * `keyPatterns` entry are fully replaced with `[REDACTED]`, and string
 * values (including string array elements, e.g. captured HTTP headers) are
 * scanned for `valuePatterns` matches (only the matched substring is
 * replaced). Object-valued attributes (e.g. a captured map of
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
  // Compiled once per call (not once per attribute key) since the pattern
  // list is fixed for the duration of this call, including recursive calls
  // into nested object attributes.
  const compiledKeyPatterns = keyPatterns.map(compileWildcardPattern);

  return sanitizeAttributesWithCompiledPatterns(
    attributes,
    compiledKeyPatterns,
    exemptKeys,
    valuePatterns,
  ) as T;
}
