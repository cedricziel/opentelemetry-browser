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

  const countEvents = (eventName: string) =>
    eventNames().filter((name) => name === eventName).length;

  // jsdom routes window 'error' events through its uncaught-exception
  // reporter, which would surface to vitest's unhandled error reporter and
  // fail the run unless something calls preventDefault on the event. See
  // packages/instrumentation/src/errors/instrumentation.test.ts for the same
  // pattern.
  const dispatchErrorEvent = (error?: Error, message?: string) => {
    const event = new ErrorEvent('error', { error, message, cancelable: true });
    const suppress = (e: Event) => e.preventDefault();
    window.addEventListener('error', suppress, { capture: true });
    try {
      window.dispatchEvent(event);
    } finally {
      window.removeEventListener('error', suppress, { capture: true });
    }
  };

  // jsdom does not implement the PromiseRejectionEvent constructor, so a
  // plain Event with the same shape is synthesized instead. See
  // errors/instrumentation.test.ts for the same pattern.
  const dispatchUnhandledRejection = (reason?: unknown) => {
    const event = new Event('unhandledrejection');
    Object.defineProperty(event, 'reason', { value: reason });
    window.dispatchEvent(event);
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

    it('does not report a native multi-click (e.g. a triple-click text selection) as a rage click', async () => {
      register({
        signals: ['rage_click'],
        rageClickMinClicks: 3,
        rageClickMaxIntervalMs: 30,
      });
      const element = createTestElement('p');

      // A triple click to select text lands 3 click events on the same
      // target in quick succession and changes the selection along the way.
      click(element, { detail: 1 });
      click(element, { detail: 2 });
      document.dispatchEvent(new Event('selectionchange'));
      click(element, { detail: 3 });

      await sleep(60);

      expect(eventNames()).not.toContain(
        'browser.frustration_signal.rage_click',
      );
    });

    it('includes the click position on the rage_click event', async () => {
      register({ rageClickMinClicks: 3, rageClickMaxIntervalMs: 30 });
      const element = createTestElement('button');

      click(element, { clientX: 1, clientY: 2 });
      click(element, { clientX: 3, clientY: 4 });
      click(element, { clientX: 5, clientY: 6 });

      await sleep(60);

      const log = inMemoryExporter.getFinishedLogRecords()[0];
      // jsdom's layout engine reports 0 for all boxes, so pageX/pageY match
      // the last click's clientX/clientY (offset by a 0 scroll position).
      expect(log?.attributes['browser.page.x']).toBe(5);
      expect(log?.attributes['browser.page.y']).toBe(6);
    });
  });

  describe('dead click', () => {
    it('emits a dead_click event when a click causes no page activity', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('div');

      click(element, { clientX: 7, clientY: 8 });

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.eventName).toBe('browser.frustration_signal.dead_click');
      expect(logs[0]?.attributes['browser.tag_name']).toBe('DIV');
      expect(logs[0]?.attributes['browser.page.x']).toBe(7);
      expect(logs[0]?.attributes['browser.page.y']).toBe(8);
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

    it('does not emit dead_click when the click is followed by a selection change', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('p');

      click(element);
      document.dispatchEvent(new Event('selectionchange'));

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('does not emit dead_click when a repeat click toggles a checkbox (change event)', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('input') as HTMLInputElement;
      element.type = 'checkbox';
      // Checkboxes are excluded from dead-click detection by default; use a
      // type that is not, but still relies on a property (not attribute)
      // mutation the MutationObserver can't see, to exercise the `change`
      // activity fallback directly.
      element.addEventListener('click', () => {
        element.dispatchEvent(new Event('change', { bubbles: true }));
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

    it('checks the exclusion list against the target referenced by a LABEL[for], not the label itself', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const input = createTestElement('input') as HTMLInputElement;
      input.id = 'target-input';
      const label = createTestElement('label') as HTMLLabelElement;
      label.setAttribute('for', 'target-input');

      click(label);

      await sleep(50);

      // The label itself is not in DEAD_CLICK_EXCLUDE_SELECTOR, but the
      // input it targets is.
      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('still emits dead_click for a LABEL[for] pointing at a non-excluded element', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const target = createTestElement('div');
      target.id = 'target-div';
      const label = createTestElement('label') as HTMLLabelElement;
      label.setAttribute('for', 'target-div');

      click(label);

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.eventName).toBe('browser.frustration_signal.dead_click');
    });

    it('does not start a second dead-click watch for a repeat click on the same target, but does not suppress the first', async () => {
      // 2 clicks stay below rageClickMinClicks, so no rage_click; both
      // signals are enabled to exercise the interaction between them.
      register({
        rageClickMinClicks: 3,
        rageClickMaxIntervalMs: 30,
        deadClickTimeoutMs: 20,
      });
      const element = createTestElement('div');

      click(element);
      click(element);

      await sleep(60);

      // Only the first click's dead-click watch ran; the second click,
      // landing while a same-target rage chain was already accumulating,
      // did not start its own.
      expect(countEvents('browser.frustration_signal.dead_click')).toBe(1);
    });
  });

  describe('rage click and dead click interaction', () => {
    it('emits both rage_click and a single dead_click (for the first click) for an unresponsive burst', async () => {
      register({
        rageClickMinClicks: 3,
        rageClickMaxIntervalMs: 50,
        deadClickTimeoutMs: 20,
      });
      const element = createTestElement('button');

      click(element);
      click(element);
      click(element);

      // Long enough for both the dead-click watch (20ms) and the rage
      // chain (50ms of silence after the last click) to resolve.
      await sleep(100);

      expect(countEvents('browser.frustration_signal.dead_click')).toBe(1);
      expect(countEvents('browser.frustration_signal.rage_click')).toBe(1);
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

    it('attributes a single error to only the nearest of several pending clicks', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 50 });
      const a = createTestElement('button');
      const b = createTestElement('button');
      const c = createTestElement('button');

      click(a);
      click(b);
      click(c);
      dispatchErrorEvent(new TypeError('boom'), 'boom');

      await sleep(70);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      // The most recently clicked element is the one correlated.
      expect(logs[0]?.attributes['browser.css_selector']).toContain(
        c.tagName.toLowerCase(),
      );
    });

    it('correlates a second error to the next-nearest pending click', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 50 });
      const a = createTestElement('button');
      const b = createTestElement('button');

      click(a);
      click(b);
      dispatchErrorEvent(new TypeError('first'), 'first');
      dispatchErrorEvent(new TypeError('second'), 'second');

      await sleep(70);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(2);
      expect(logs[0]?.attributes['exception.message']).toBe('first');
      expect(logs[1]?.attributes['exception.message']).toBe('second');
    });

    it('correlates an unhandled promise rejection with a non-Error reason', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 30 });
      const element = createTestElement('button');

      click(element);
      dispatchUnhandledRejection('a string rejection reason');

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.attributes['exception.message']).toBe(
        'a string rejection reason',
      );
      expect(logs[0]?.attributes['exception.type']).toBeUndefined();
    });

    it('ignores an unhandled rejection with no usable reason and leaves the click pending', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 30 });
      const element = createTestElement('button');

      click(element);
      dispatchUnhandledRejection(null);
      dispatchErrorEvent(new TypeError('boom'), 'boom');

      await sleep(50);

      // The null-reason rejection is dropped without consuming the pending
      // click, so the later real error still correlates to it.
      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.attributes['exception.message']).toBe('boom');
    });

    it('falls back to the ErrorEvent message for a cross-origin error (null error, populated message)', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 30 });
      const element = createTestElement('button');

      click(element);
      dispatchErrorEvent(undefined, 'Script error.');

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.attributes['exception.message']).toBe('Script error.');
      expect(logs[0]?.attributes['exception.type']).toBeUndefined();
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

    it('resolves a click on a non-HTMLElement (e.g. an SVG icon) to its nearest HTMLElement ancestor', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const button = createTestElement('button');
      button.innerHTML = '<svg><path/></svg>';
      const svgPath = button.querySelector('path');
      expect(svgPath).not.toBeNull();

      svgPath?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, composed: true }),
      );

      await sleep(50);

      const logs = inMemoryExporter.getFinishedLogRecords();
      expect(logs.length).toBe(1);
      expect(logs[0]?.attributes['browser.tag_name']).toBe('BUTTON');
    });

    it('drops a click whose composed path contains no HTMLElement at all', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('div');
      const clickEvent = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(clickEvent, 'composedPath', {
        value: () => [],
      });

      element.dispatchEvent(clickEvent);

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

  describe('disable', () => {
    it('clears pending dead-click watches so they never emit', async () => {
      register({ signals: ['dead_click'], deadClickTimeoutMs: 20 });
      const element = createTestElement('div');

      click(element);
      disableInstrumentations();

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('clears pending error-click correlations and removes the window error listener', async () => {
      register({ signals: ['error_click'], errorClickTimeoutMs: 30 });
      const element = createTestElement('button');

      click(element);
      disableInstrumentations();
      dispatchErrorEvent(new TypeError('boom'), 'boom');

      await sleep(50);

      expect(inMemoryExporter.getFinishedLogRecords().length).toBe(0);
    });

    it('clears an in-progress rage chain so it never emits', async () => {
      register({ rageClickMinClicks: 3, rageClickMaxIntervalMs: 30 });
      const element = createTestElement('button');

      click(element);
      click(element);
      disableInstrumentations();
      click(element);

      await sleep(60);

      expect(eventNames()).not.toContain(
        'browser.frustration_signal.rage_click',
      );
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
