/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import { describe, expect, it } from 'vitest';
import { SanitizationLogRecordProcessor } from './SanitizationLogRecordProcessor.ts';

describe('SanitizationLogRecordProcessor', () => {
  it('redacts attribute values whose key matches a default key pattern', () => {
    const exporter = new InMemoryLogRecordExporter();
    const processor = new SanitizationLogRecordProcessor();
    const provider = new LoggerProvider({
      processors: [processor, new SimpleLogRecordProcessor({ exporter })],
    });

    provider.getLogger('sanitization-testing').emit({
      body: 'test',
      attributes: { password: 'hunter2', 'user.id': '42' },
    });

    const logRecord = exporter.getFinishedLogRecords()[0];
    expect(logRecord?.attributes).toEqual({
      password: '[REDACTED]',
      'user.id': '42',
    });
  });

  it('applies a custom configuration', () => {
    const exporter = new InMemoryLogRecordExporter();
    const processor = new SanitizationLogRecordProcessor({
      keyPatterns: ['*custom-secret*'],
      exemptKeys: [],
      valuePatterns: [],
    });
    const provider = new LoggerProvider({
      processors: [processor, new SimpleLogRecordProcessor({ exporter })],
    });

    provider.getLogger('sanitization-testing').emit({
      body: 'test',
      attributes: { password: 'hunter2', 'x-custom-secret': 'shh' },
    });

    const logRecord = exporter.getFinishedLogRecords()[0];
    expect(logRecord?.attributes).toEqual({
      password: 'hunter2',
      'x-custom-secret': '[REDACTED]',
    });
  });

  it('is a no-op when there are no attributes', () => {
    const exporter = new InMemoryLogRecordExporter();
    const processor = new SanitizationLogRecordProcessor();
    const provider = new LoggerProvider({
      processors: [processor, new SimpleLogRecordProcessor({ exporter })],
    });

    provider.getLogger('sanitization-testing').emit({ body: 'test' });

    const logRecord = exporter.getFinishedLogRecords()[0];
    expect(logRecord?.attributes).toEqual({});
  });

  it('forceFlush is a no-op and does not throw error', async () => {
    const processor = new SanitizationLogRecordProcessor();
    await expect(processor.forceFlush()).resolves.toBeUndefined();
  });

  it('shutdown is a no-op and does not throw error', async () => {
    const processor = new SanitizationLogRecordProcessor();
    await expect(processor.shutdown()).resolves.toBeUndefined();
  });
});
