/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { LogRecordProcessor } from '@opentelemetry/sdk-logs';
import type { SpanProcessor } from '@opentelemetry/sdk-trace';
import { SanitizationLogRecordProcessor } from './SanitizationLogRecordProcessor.ts';
import { SanitizationSpanProcessor } from './SanitizationSpanProcessor.ts';
import type { SanitizationConfig } from './types.ts';

export function createSanitizationSpanProcessor(
  config?: SanitizationConfig,
): SpanProcessor {
  return new SanitizationSpanProcessor(config);
}

export function createSanitizationLogRecordProcessor(
  config?: SanitizationConfig,
): LogRecordProcessor {
  return new SanitizationLogRecordProcessor(config);
}
