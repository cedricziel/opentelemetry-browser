/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Default wildcard patterns matched against attribute *keys*. A matching
 * attribute has its value replaced with `[REDACTED]`; the key itself is
 * kept.
 *
 * This is the minimum default set required by Elastic's cross-agent
 * `sanitize_field_names` specification
 * (https://github.com/elastic/apm/blob/main/specs/agents/sanitization.md),
 * which several RUM/APM agents (including `apm-agent-nodejs`) ship as their
 * default deny-list.
 *
 * `*session*` and `*principal*` from the spec's list are intentionally left
 * out of the default here: this SDK's own session tracking
 * (`@opentelemetry/browser-sdk/session`) sets a `session.id` attribute that
 * a `*session*` pattern would otherwise redact by default. Add them back via
 * `keyPatterns` if you don't use that feature.
 */
export const DEFAULT_SANITIZE_KEY_PATTERNS: readonly string[] = [
  'password',
  'passwd',
  'pwd',
  'secret',
  '*key',
  '*token*',
  '*credit*',
  '*card*',
  '*auth*',
  'set-cookie',
  'cookie',
];

/**
 * Attribute keys that are never redacted, even if they match a
 * `keyPatterns` entry. Overridable via `exemptKeys`.
 */
export const DEFAULT_EXEMPT_KEYS: readonly string[] = ['session.id'];

export interface ValuePattern {
  /** Name reported in diagnostics; has no effect on matching. */
  name: string;
  /** Global regular expression matched against string attribute values. */
  pattern: RegExp;
  /**
   * Replacement passed to `String.prototype.replace`. Use `$1`/`$<name>` to
   * keep capture groups (e.g. a non-sensitive key alongside a redacted
   * value) intact.
   */
  replacement: string;
}

/**
 * Default value-scanning patterns, applied to string attribute values
 * regardless of their key. Unlike `keyPatterns`, these only redact the
 * matched substring, keeping the rest of the value intact (e.g. a URL keeps
 * its path, only the sensitive query parameter is redacted).
 */
export const DEFAULT_VALUE_PATTERNS: readonly ValuePattern[] = [
  {
    name: 'url-credentials',
    pattern: /\/\/[^/\s@]+@/g,
    replacement: '//[REDACTED]@',
  },
  {
    name: 'url-sensitive-query-param',
    pattern:
      /([?&](?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|token|password|secret|auth)=)[^&#\s]+/gi,
    replacement: '$1[REDACTED]',
  },
  {
    name: 'authorization-header-value',
    pattern: /((?:Bearer|Basic)\s+)\S+/gi,
    replacement: '$1[REDACTED]',
  },
];
