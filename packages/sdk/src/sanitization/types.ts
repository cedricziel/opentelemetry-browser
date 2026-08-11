/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ValuePattern } from './defaultPatterns.ts';

export interface SanitizationConfig {
  /**
   * Wildcard patterns (using `*` to match any sequence of characters, e.g.
   * `*token*`) matched case-insensitively against attribute keys. A match
   * replaces the attribute's value with `[REDACTED]`; the key is kept.
   *
   * @defaultValue {@link DEFAULT_SANITIZE_KEY_PATTERNS}
   */
  keyPatterns?: readonly string[];
  /**
   * Attribute keys that are never redacted, even if they match a
   * `keyPatterns` entry.
   *
   * @defaultValue {@link DEFAULT_EXEMPT_KEYS}
   */
  exemptKeys?: readonly string[];
  /**
   * Regular expression patterns matched against string attribute values,
   * regardless of key. Only the matched substring is replaced, so the rest
   * of the value (e.g. a URL's path) is kept intact.
   *
   * @defaultValue {@link DEFAULT_VALUE_PATTERNS}
   */
  valuePatterns?: readonly ValuePattern[];
}
