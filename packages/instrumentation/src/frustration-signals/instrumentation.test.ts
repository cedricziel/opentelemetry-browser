/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import { SeverityNumber } from '@opentelemetry/api-logs';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import type { InMemoryLogRecordExporter } from '@opentelemetry/sdk-logs';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupTestLogExporter } from '#utils/test';
import { FrustrationSignalsInstrumentation } from './instrumentation.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('FrustrationSignalsInstrumentation', () => {
  let inMemoryExporter: InMemoryLogRecordExporter;
  let disableInstrumentations: () => void;
  let instrumentation: FrustrationSignalsInstrumentation;

  beforeAll(() => {
    inMemoryExporter = setupTestLogExporter();
  });

  beforeEach(() => {
    disableInstrumentations = () => {};
  });

  afterEach(() => {
    disableInstrumentations();
    inMemoryExporter.reset();
    document.body.innerHTML = '';
  });

  const register = (
    config: ConstructorParameters<
      typeof FrustrationSignalsInstrumentation
    >[0] = {},
  ) => {
    instrumentation = new FrustrationSignalsInstrumentation(config);
    disableInstrumentations = registerInstrumentations({
      instrumentations: [instrumentation],
    });
    return instrumentation;
  };

  const createTestElement = (tag = 'div') => {
    const element = document.createElement(tag);
    document.body.appendChild(element);
    return element;
  };

  const click = (element: Element, opts: MouseEventInit = {}) => {
    element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 10,
        clientY: 10,
        ...opts,
      }),
    );
  };

  const eventNames = (exporter: InMemoryLogRecordExporter = inMemoryExporter) =>
    exporter.getFinishedLogRecords().map((log) => log.eventName);

  // jsdom routes window 'error' events through its uncaught-exception
  // reporter, which would surface to vitest's unhandled error reporter and
  // fail the run unless something calls preventDefault on the event. See
  // packages/instrumentation/src/errors/instrumentation.test.ts for the same
  // pattern.
  const dispatchErrorEvent = (error: Error, message: string) => {
    const event = new ErrorEvent('error', { error, message, cancelable: true });
    const suppress = (e: Event) => e.preventDefault();
    window.addEventListener('error', suppress, { capture: true });
    try {
      window.dispatchEvent(event);
    } finally {
      window.removeEventListener('error', suppress, { capture: true });
    }
  };

  describe('rage click', () => {
    it('emits a rage_click event once >= rageClickMinClicks land on the same target within the interval', async () => {
      register({ rageClickMinClicks: 3, rageClickMaxIntervalMs: 30 });
      const element = createTestElement('button');

      click(element);
      click(element);
      click(element);

      await sleep(60);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);

      const log = logs[0];
      expect(log?.eventName).toBe('browser.frustration_signal.rage_click');
      expect(log?.severityNumber).toBe(SeverityNumber.WARN);
      expect(log?.attributes['browser.frustration_signal.click_count']).toBe(3);
      expect(log?.attributes['browser.tag_name']).toBe('BUTTON');
      expect(log?.attributes['browser.css_selector']).toBeDefined();
      expect(log?.attributes['browser.frustration_signal.duration']).toBeTypeOf(
        'number',
      );
    });

    it('does not emit rage_click when clicks stay below rageClickMinClicks', async () => {
      register({ rageClickMinClicks: 3, rageClickMaxIntervalMs: 30 });
      const element = createTestElement('button');

      click(element);
      click(element);

      await sleep(60);

      expect(eventNames()).not.toContain(
        'browser.frustration_signal.rage_click',
      );
    });

    it('does not group clicks landing on different targets into the same cluster', async () => {
      register({ rageClickMinClicks: 3, rageClickMaxIntervalMs: 30 });
      const a = createTestElement('button');
      const b = createTestElement('button');

      click(a);
      click(b);
      click(a);

      await sleep(60);

      expect(eventNames()).not.toContain(
        'browser.frustration_signal.rage_click',
      );
    });

    it('does not group clicks that are further apart than rageClickMaxIntervalMs', async () => {
      register({ rageClickMinClicks: 3, rageClickMaxIntervalMs: 20 });
      const element = createTestElement('button');

      click(element);
      await sleep(40);
      click(element);
      await sleep(40);
      click(element);

      await sleep(60);

      expect(eventNames()).not.toContain(
        'browser.frustration_signal.rage_click',
      );
    });
  });

  describe('dead click', () => {
    it('emits a dead_click event when a click causes no page activity', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('div');

      click(element);

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.eventName).toBe('browser.frustration_signal.dead_click');
      expect(logs[0]?.attributes['browser.tag_name']).toBe('DIV');
    });

    it('does not emit dead_click when the click is followed by a DOM mutation', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('div');
      element.addEventListener('click', () => {
        element.appendChild(document.createElement('span'));
      });

      click(element);

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('does not emit dead_click for elements where inactivity is expected (text inputs)', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('input');

      click(element);

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('does not emit dead_click for links with an href', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('a') as HTMLAnchorElement;
      element.href = '#test';

      click(element);

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });
  });

  describe('error click', () => {
    it('emits an error_click event when an error occurs shortly after a click', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 30 });
      const element = createTestElement('button');

      click(element);
      dispatchErrorEvent(new TypeError('boom'), 'boom');

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.eventName).toBe('browser.frustration_signal.error_click');
      expect(logs[0]?.attributes['exception.type']).toBe('TypeError');
      expect(logs[0]?.attributes['exception.message']).toBe('boom');
    });

    it('does not emit error_click when the error happens outside the click window', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 10 });
      const element = createTestElement('button');

      click(element);
      await sleep(40);
      dispatchErrorEvent(new TypeError('boom'), 'boom');

      await sleep(20);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });
  });

  describe('config', () => {
    it('only captures the configured signals', async () => {
      register({ signals: ['rage_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('div');

      click(element);

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('ignores clicks whose target is not an HTMLElement', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const textNode = document.createTextNode('hello');
      document.body.appendChild(textNode);

      textNode.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('ignores clicks on disabled elements', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('button');
      element.setAttribute('disabled', 'true');

      click(element);

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });
  });

  describe('applyCustomLogRecordData hook', () => {
    it('allows the hook to add custom attributes', async () => {
      register({
        signals: ['dead_click'],
        deadClickTimeoutMs: 20,
        applyCustomLogRecordData: (logRecord) => {
          logRecord.attributes = {
            ...logRecord.attributes,
            'custom.attribute': 'custom-value',
          };
        },
      });
      const element = createTestElement('div');

      click(element);

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.attributes['custom.attribute']).toBe('custom-value');
    });

    it('catches errors thrown by the hook and still emits', async () => {
      const inst = register({
        signals: ['dead_click'],
        deadClickTimeoutMs: 20,
        applyCustomLogRecordData: () => {
          throw new Error('hook boom');
        },
      });
      const diagErrorSpy = vi
        .spyOn(
          (inst as unknown as { _diag: { error: (...a: unknown[]) => void } })
            ._diag,
          'error',
        )
        .mockImplementation(() => {});
      const element = createTestElement('div');

      click(element);

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(1);
      expect(diagErrorSpy).toHaveBeenCalled();
    });
  });
});
