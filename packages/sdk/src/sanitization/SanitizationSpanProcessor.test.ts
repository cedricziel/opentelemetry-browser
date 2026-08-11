/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Span } from '@opentelemetry/sdk-trace';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { describe, expect, it } from 'vitest';
import { SanitizationSpanProcessor } from './SanitizationSpanProcessor.ts';

describe('SanitizationSpanProcessor', () => {
  it('redacts span attribute values whose key matches a default key pattern, including ones set after start', () => {
    const exporter = new InMemorySpanExporter();
    const processor = new SanitizationSpanProcessor();
    const provider = new TracerProvider({
      spanProcessors: [processor, new SimpleSpanProcessor({ exporter })],
    });

    const span = provider
      .getTracer('sanitization-testing')
      .startSpan('test-span');
    span.setAttribute('password', 'hunter2');
    span.setAttribute('http.response.status_code', 200);
    span.end();

    const exportedSpan = exporter.getFinishedSpans()[0];
    expect(exportedSpan?.attributes).toEqual({
      password: '[REDACTED]',
      'http.response.status_code': 200,
    });
  });

  it('applies a custom configuration', () => {
    const exporter = new InMemorySpanExporter();
    const processor = new SanitizationSpanProcessor({
      keyPatterns: ['*custom-secret*'],
      exemptKeys: [],
      valuePatterns: [],
    });
    const provider = new TracerProvider({
      spanProcessors: [processor, new SimpleSpanProcessor({ exporter })],
    });

    const span = provider
      .getTracer('sanitization-testing')
      .startSpan('test-span');
    span.setAttribute('password', 'hunter2');
    span.setAttribute('x-custom-secret', 'shh');
    span.end();

    const exportedSpan = exporter.getFinishedSpans()[0];
    expect(exportedSpan?.attributes).toEqual({
      password: 'hunter2',
      'x-custom-secret': '[REDACTED]',
    });
  });

  it('is a no-op when there are no attributes', () => {
    const exporter = new InMemorySpanExporter();
    const processor = new SanitizationSpanProcessor();
    const provider = new TracerProvider({
      spanProcessors: [processor, new SimpleSpanProcessor({ exporter })],
    });

    provider.getTracer('sanitization-testing').startSpan('test-span').end();

    const exportedSpan = exporter.getFinishedSpans()[0];
    expect(exportedSpan?.attributes).toEqual({});
  });

  it('forceFlush is a no-op and does not throw error', async () => {
    const processor = new SanitizationSpanProcessor();
    await expect(processor.forceFlush()).resolves.toBeUndefined();
  });

  it('onStart is a no-op and does not throw error', () => {
    const provider = new TracerProvider();
    const span = provider
      .getTracer('sanitization-testing')
      .startSpan('test-span') as Span;
    const processor = new SanitizationSpanProcessor();

    // biome-ignore lint/suspicious/noExplicitAny: ROOT_CONTEXT import not needed for this assertion
    expect(() => processor.onStart(span, undefined as any)).not.toThrow();
  });

  it('onEnd does not mutate the span (mutating a ReadableSpan in onEnd is unsupported)', () => {
    const provider = new TracerProvider();
    const span = provider
      .getTracer('sanitization-testing')
      .startSpan('test-span') as Span;
    span.setAttribute('password', 'hunter2');
    const processor = new SanitizationSpanProcessor();

    processor.onEnd(span);

    expect(span.attributes).toEqual({ password: 'hunter2' });
  });

  it('onEnding redacts attributes on the still-mutable span before onEnd', () => {
    const provider = new TracerProvider();
    const span = provider
      .getTracer('sanitization-testing')
      .startSpan('test-span') as Span;
    span.setAttribute('password', 'hunter2');
    span.setAttribute('http.response.status_code', 200);
    const processor = new SanitizationSpanProcessor();

    processor.onEnding(span);

    expect(span.attributes).toEqual({
      password: '[REDACTED]',
      'http.response.status_code': 200,
    });
  });

  it('shutdown is a no-op and does not throw error', async () => {
    const processor = new SanitizationSpanProcessor();
    await expect(processor.shutdown()).resolves.toBeUndefined();
  });
});
