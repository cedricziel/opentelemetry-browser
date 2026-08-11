/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { LogRecord } from '@opentelemetry/api-logs';
import type { InstrumentationConfig } from '@opentelemetry/instrumentation';

export type FrustrationSignal = 'rage_click' | 'dead_click' | 'error_click';

export type ApplyCustomLogRecordDataFunction = (logRecord: LogRecord) => void;

/**
 * FrustrationSignalsInstrumentation Configuration
 */
export interface FrustrationSignalsInstrumentationConfig
  extends InstrumentationConfig {
  /**
   * Which frustration signals to automatically capture.
   *
   * @defaultValue ['rage_click', 'dead_click', 'error_click']
   */
  signals?: FrustrationSignal[];
  /**
   * Minimum number of clicks on the same target, within `rageClickMaxIntervalMs`
   * of each other, required to consider the cluster a rage click.
   *
   * @defaultValue 3
   */
  rageClickMinClicks?: number;
  /**
   * Maximum time, in milliseconds, between two consecutive clicks for them to
   * be considered part of the same rage click cluster.
   *
   * @defaultValue 1000
   */
  rageClickMaxIntervalMs?: number;
  /**
   * Time, in milliseconds, to wait after a click for page activity (a DOM
   * mutation, a scroll, or a focus change) before considering it a dead
   * click.
   *
   * @defaultValue 500
   */
  deadClickTimeoutMs?: number;
  /**
   * Time, in milliseconds, after a click during which an uncaught error or
   * unhandled promise rejection is attributed to that click.
   *
   * @defaultValue 1000
   */
  errorClickTimeoutMs?: number;
  /** Hook to modify log records before they are emitted. */
  applyCustomLogRecordData?: ApplyCustomLogRecordDataFunction;
}
