/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Attributes, Context } from '@opentelemetry/api';
import type {
  ReadableSpan,
  Span,
  SpanProcessor,
} from '@opentelemetry/sdk-trace';
import { sanitizeAttributes } from './sanitizeAttributes.ts';
import type { SanitizationConfig } from './types.ts';

/**
 * SanitizationSpanProcessor is a {@link SpanProcessor} that redacts
 * sensitive span attributes (secrets, tokens, credentials) before they
 * reach downstream processors/exporters. See {@link sanitizeAttributes} for
 * the redaction rules.
 *
 * Runs in `onEnd` rather than `onStart` so it also catches attributes set
 * after the span started (e.g. a response status code set right before
 * `span.end()`), which is when most instrumentations attach the bulk of a
 * span's attributes.
 */
export class SanitizationSpanProcessor implements SpanProcessor {
  private _config: SanitizationConfig;

  constructor(config: SanitizationConfig = {}) {
    this._config = config;
  }

  /**
   * Forces to export all finished spans
   */
  async forceFlush(): Promise<void> {}

  /**
   * Called when a {@link Span} is started, if the `span.isRecording()`
   * returns true.
   * @param span the Span that just started.
   */
  onStart(_span: Span, _parentContext: Context): void {
    // no-op: attributes are sanitized in onEnd, see class docs.
  }

  /**
   * Called when a {@link ReadableSpan} is ended, if the `span.isRecording()`
   * returns true.
   * @param span the Span that just ended.
   */
  onEnd(span: ReadableSpan): void {
    const attributes = span.attributes as Attributes;
    const sanitized = sanitizeAttributes(
      attributes as Record<string, unknown>,
      this._config,
    );
    Object.assign(attributes, sanitized);
  }

  /**
   * Shuts down the processor. Called when SDK is shut down. This is an
   * opportunity for processor to do any cleanup required.
   */
  async shutdown(): Promise<void> {}
}
