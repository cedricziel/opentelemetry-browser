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
 * (https://github.com/elastic/apm/blob/main/specs/agents/sanitization.md):
 * `password, passwd, pwd, secret, *key, *token*, *session*, *credit*,
 * *card*, *auth*, set-cookie, *principal*`.
 *
 * `session.id` is exempt regardless of `*session*` matching it — see
 * {@link DEFAULT_EXEMPT_KEYS}, checked before key patterns — so this SDK's
 * own session tracking (`@opentelemetry/browser-sdk/session`) is unaffected.
 *
 * Unlike Elastic's agents, which match this list against flat HTTP
 * header/form field names, this SDK matches it against OpenTelemetry
 * attribute keys, which are dot-namespaced (e.g.
 * `http.request.header.cookie`, `user.password`). The literal (no-wildcard)
 * entries from the spec — `password`, `passwd`, `pwd`, `secret`,
 * `set-cookie` — are therefore adapted here to a leading-wildcard suffix
 * match (`*password`, ...) so they still catch a sensitive field nested
 * under a namespace, not just a bare top-level key.
 */
export const DEFAULT_SANITIZE_KEY_PATTERNS: readonly string[] = [
  '*password',
  '*passwd',
  '*pwd',
  '*secret',
  '*key',
  '*token*',
  '*session*',
  '*credit*',
  '*card*',
  '*auth*',
  '*set-cookie',
  '*cookie',
  '*principal*',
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
 * Query string parameter names the OpenTelemetry semantic conventions'
 * `url` attribute registry names as redaction candidates for signed-URL
 * credentials, plus the common auth/token/secret parameter names used by
 * typical (non-cloud-signed) APIs.
 *
 * @see https://opentelemetry.io/docs/specs/semconv/registry/attributes/url/
 */
const SENSITIVE_QUERY_PARAM_NAMES = [
  // OpenTelemetry semconv url registry: cloud-signed URL credentials.
  'X-Amz-Signature',
  'X-Amz-Credential',
  'X-Amz-Security-Token',
  'sig',
  'X-Goog-Signature',
  // Common application-level auth/token/secret parameter names.
  'api[_-]?key',
  'access[_-]?token',
  'refresh[_-]?token',
  'client[_-]?secret',
  'token',
  'password',
  'secret',
  'auth',
].join('|');

/**
 * Default value-scanning patterns, applied to string attribute values
 * regardless of their key. Unlike `keyPatterns`, these only redact the
 * matched substring, keeping the rest of the value intact (e.g. a URL keeps
 * its path, only the sensitive query parameter is redacted).
 *
 * The replacement string and the `user:pass@` credential format follow the
 * OpenTelemetry semantic conventions' `url` attribute registry guidance
 * (bare `REDACTED`, `https://REDACTED:REDACTED@host`), matching the
 * convention this repo's own `defaultSanitizeUrl`
 * (`@opentelemetry/browser-instrumentation`'s navigation instrumentation)
 * already uses.
 */
export const DEFAULT_VALUE_PATTERNS: readonly ValuePattern[] = [
  {
    name: 'url-credentials',
    pattern: /\/\/[^/\s@]+@/g,
    replacement: '//REDACTED:REDACTED@',
  },
  {
    name: 'url-sensitive-query-param',
    // Matches a leading `?`/`&`, or the start of a bare query string (e.g.
    // the `url.query` attribute, which never carries the leading `?`).
    pattern: new RegExp(
      `((?:^|[?&])(?:${SENSITIVE_QUERY_PARAM_NAMES})=)[^&#\\s]+`,
      'gi',
    ),
    replacement: '$1REDACTED',
  },
  {
    name: 'authorization-header-value',
    pattern: /((?:Bearer|Basic)\s+)\S+/gi,
    replacement: '$1REDACTED',
  },
];
