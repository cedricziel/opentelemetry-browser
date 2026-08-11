/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { SanitizationLogRecordProcessor } from './SanitizationLogRecordProcessor.ts';
import { SanitizationSpanProcessor } from './SanitizationSpanProcessor.ts';
import {
  createSanitizationLogRecordProcessor,
  createSanitizationSpanProcessor,
} from './utils.ts';

describe('createSanitizationSpanProcessor', () => {
  it('returns an instance of a SanitizationSpanProcessor', () => {
    const processor = createSanitizationSpanProcessor();
    expect(processor).toBeInstanceOf(SanitizationSpanProcessor);
  });
});

describe('createSanitizationLogRecordProcessor', () => {
  it('returns an instance of a SanitizationLogRecordProcessor', () => {
    const processor = createSanitizationLogRecordProcessor();
    expect(processor).toBeInstanceOf(SanitizationLogRecordProcessor);
  });
});
