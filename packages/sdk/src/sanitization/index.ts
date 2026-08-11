/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

export type { ValuePattern } from './defaultPatterns.ts';
export {
  DEFAULT_EXEMPT_KEYS,
  DEFAULT_SANITIZE_KEY_PATTERNS,
  DEFAULT_VALUE_PATTERNS,
} from './defaultPatterns.ts';
export { SanitizationLogRecordProcessor } from './SanitizationLogRecordProcessor.ts';
export { SanitizationSpanProcessor } from './SanitizationSpanProcessor.ts';
export { sanitizeAttributes } from './sanitizeAttributes.ts';
export type { SanitizationConfig } from './types.ts';
export {
  createSanitizationLogRecordProcessor,
  createSanitizationSpanProcessor,
} from './utils.ts';
export {
  compileWildcardPattern,
  matchesAnyPattern,
} from './wildcardMatcher.ts';
