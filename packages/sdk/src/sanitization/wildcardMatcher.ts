/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

const REGEXP_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;

/**
 * Compiles a wildcard pattern (using `*` to match any sequence of
 * characters) into a case-insensitive, fully-anchored RegExp.
 *
 * Modeled after the `WildcardMatcher` used across Elastic's APM agents (see
 * https://github.com/elastic/apm/blob/main/specs/agents/sanitization.md),
 * which use the same `*`-only glob syntax for the `sanitize_field_names`
 * configuration.
 */
export function compileWildcardPattern(pattern: string): RegExp {
  const escaped = pattern
    .split('*')
    .map((literal) => literal.replace(REGEXP_SPECIAL_CHARS, '\\$&'))
    .join('.*');
  return new RegExp(`^${escaped}$`, 'i');
}

/**
 * Returns whether `value` matches at least one of the given wildcard
 * patterns.
 */
export function matchesAnyPattern(
  value: string,
  patterns: readonly string[],
): boolean {
  return patterns.some((pattern) =>
    compileWildcardPattern(pattern).test(value),
  );
}
