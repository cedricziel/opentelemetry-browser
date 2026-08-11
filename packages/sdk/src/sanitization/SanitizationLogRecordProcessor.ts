/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Context } from '@opentelemetry/api';
import type { LogAttributes } from '@opentelemetry/api-logs';
import type { LogRecordProcessor, SdkLogRecord } from '@opentelemetry/sdk-logs';
import { sanitizeAttributes } from './sanitizeAttributes.ts';
import type { SanitizationConfig } from './types.ts';

/**
 * SanitizationLogRecordProcessor is a {@link LogRecordProcessor} that
 * redacts sensitive log record attributes (secrets, tokens, credentials)
 * before they reach downstream processors/exporters. See
 * {@link sanitizeAttributes} for the redaction rules.
 */
export class SanitizationLogRecordProcessor implements LogRecordProcessor {
  private _config: SanitizationConfig;

  constructor(config: SanitizationConfig = {}) {
    this._config = config;
  }

  onEmit(logRecord: SdkLogRecord, _context?: Context | undefined): void {
    const sanitized = sanitizeAttributes(
      logRecord.attributes as Record<string, unknown>,
      this._config,
    );
    logRecord.setAttributes(sanitized as LogAttributes);
  }

  /**
   * Forces to export all finished spans
   */
  async forceFlush(): Promise<void> {}

  /**
   * Shuts down the processor. Called when SDK is shut down. This is an
   * opportunity for processor to do any cleanup required.
   */
  async shutdown(): Promise<void> {}
}
