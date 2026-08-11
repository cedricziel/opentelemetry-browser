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
 * The OpenTelemetry trace SDK specification requires that a span not be
 * modified in `onEnd` (it only receives a `ReadableSpan`, whose `attributes`
 * are read-only). Sanitization therefore runs in `onEnding`, an optional
 * hook `@opentelemetry/sdk-trace` (>=2.10.0, the version this package
 * already requires) calls with the still-mutable `Span` right before
 * `onEnd`, specifically so processors can rewrite attributes prior to
 * export. It also runs late enough to catch attributes set after the span
 * started (e.g. a response status code set right before `span.end()`),
 * which is when most instrumentations attach the bulk of a span's
 * attributes.
 *
 * `onEnding` is marked experimental by `@opentelemetry/sdk-trace` and may
 * change in a minor release. `onEnd` is kept as a documented no-op rather
 * than a mutation fallback, since mutating a `ReadableSpan` there is exactly
 * the unsupported behavior this class avoids.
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
    // no-op: attributes are sanitized in onEnding, see class docs.
  }

  /**
   * Called when a {@link Span} is ending, while it is still mutable, if the
   * `span.isRecording()` returns true.
   * @param span the Span that is ending.
   */
  onEnding(span: Span): void {
    const sanitized = sanitizeAttributes(
      span.attributes as Record<string, unknown>,
      this._config,
    );
    span.setAttributes(sanitized as Attributes);
  }

  /**
   * Called when a {@link ReadableSpan} is ended, if the `span.isRecording()`
   * returns true.
   * @param span the Span that just ended.
   */
  onEnd(_span: ReadableSpan): void {
    // no-op: mutating a ReadableSpan here is unsupported, see class docs.
  }

  /**
   * Shuts down the processor. Called when SDK is shut down. This is an
   * opportunity for processor to do any cleanup required.
   */
  async shutdown(): Promise<void> {}
}
