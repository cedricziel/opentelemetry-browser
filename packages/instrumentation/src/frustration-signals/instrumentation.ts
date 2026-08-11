/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { LogRecord } from '@opentelemetry/api-logs';
import { SeverityNumber } from '@opentelemetry/api-logs';
import {
  InstrumentationBase,
  safeExecuteInTheMiddle,
} from '@opentelemetry/instrumentation';
import {
  ATTR_EXCEPTION_MESSAGE,
  ATTR_EXCEPTION_STACKTRACE,
  ATTR_EXCEPTION_TYPE,
} from '@opentelemetry/semantic-conventions';
import { getElementCSSSelector } from '#utils';
import { version } from '../../package.json' with { type: 'json' };
import {
  ATTR_CSS_SELECTOR,
  ATTR_FRUSTRATION_CLICK_COUNT,
  ATTR_FRUSTRATION_DURATION,
  ATTR_PAGE_X,
  ATTR_PAGE_Y,
  ATTR_TAG_NAME,
  DEAD_CLICK_EVENT_NAME,
  ERROR_CLICK_EVENT_NAME,
  RAGE_CLICK_EVENT_NAME,
} from './semconv.ts';
import type {
  FrustrationSignal,
  FrustrationSignalsInstrumentationConfig,
} from './types.ts';

const DEFAULT_SIGNALS: FrustrationSignal[] = [
  'rage_click',
  'dead_click',
  'error_click',
];
const DEFAULT_RAGE_CLICK_MIN_CLICKS = 3;
const DEFAULT_RAGE_CLICK_MAX_INTERVAL_MS = 1000;
const DEFAULT_DEAD_CLICK_TIMEOUT_MS = 500;
const DEFAULT_ERROR_CLICK_TIMEOUT_MS = 1000;

/**
 * Elements for which the absence of a page reaction after a click is
 * expected, and therefore should not be considered a dead click: textual
 * inputs, textareas, selects, contenteditable regions, canvases (no generic
 * way to detect activity on them), and links that navigate on click.
 *
 * Adapted from Datadog's `browser-sdk`
 * (packages/browser-rum-core/src/domain/action/computeFrustration.ts).
 */
const DEAD_CLICK_EXCLUDE_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]),' +
  'textarea,' +
  'select,' +
  '[contenteditable],' +
  '[contenteditable] *,' +
  'canvas,' +
  'a[href],' +
  'a[href] *';

interface RageClickChain {
  target: HTMLElement;
  clickCount: number;
  firstTimestamp: number;
  lastEvent: MouseEvent;
  /** Set if a text selection changed while this chain was accumulating. */
  hadSelectionChange: boolean;
  timer: ReturnType<typeof setTimeout>;
  stopWatchingSelection: () => void;
}

interface PendingErrorClick {
  element: HTMLElement;
  event: MouseEvent;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * This class automatically instruments "frustration signals": browser
 * interactions that suggest a user is struggling with the page, such as
 * rapid repeated clicks (rage clicks), clicks with no visible effect (dead
 * clicks), and clicks immediately followed by a JavaScript error (error
 * clicks).
 *
 * Detection heuristics are a simplified adaptation of the ones used by
 * existing RUM agents (notably Datadog's `browser-sdk`), which take a more
 * involved approach (tracking page activity via mutation and performance
 * observers across a full click lifecycle). This implementation trades some
 * precision for a self-contained, dependency-free detector per signal:
 *
 * - The three signals are detected independently and are **not mutually
 *   exclusive**: a single interaction can legitimately emit more than one
 *   event, e.g. a rage click cluster whose first click also never produced
 *   a page reaction emits both `rage_click` and `dead_click` — the same way
 *   Datadog's own model tags one action with multiple frustration types
 *   rather than always reporting a single one. To avoid pure noise rather
 *   than signal, only the *first* click of an accumulating same-target
 *   sequence gets its own dead-click watch — the 2nd, 3rd, ... clicks of the
 *   same burst don't each additionally report `dead_click`.
 * - Dead click detection watches for page activity (DOM mutation, scroll,
 *   focus change, form control input/change, or text selection) via a
 *   single `document.body`-wide `MutationObserver` per watched click. It
 *   does not attempt to correlate *which* mutation was caused by the click,
 *   so on a busy page (background polling, animations, ads, ...) unrelated
 *   activity can mask a real dead click. A shared, click-scoped page
 *   activity tracker (as discussed for a different pair of instrumentations
 *   in open-telemetry/opentelemetry-browser#312) would remove this
 *   limitation, at the cost of the coupling this class currently avoids.
 * - Emitted at `SeverityNumber.WARN` (the other click-emitting
 *   instrumentation, `user-action`, uses `INFO`): a frustration signal is a
 *   heuristic indicator of a UX problem worth surfacing above a plain
 *   click, but — given the false-positive rate inherent to any of these
 *   heuristics — not severe enough to warrant `ERROR`.
 */
export class FrustrationSignalsInstrumentation extends InstrumentationBase<FrustrationSignalsInstrumentationConfig> {
  private declare _onClickHandler?: (event: MouseEvent) => void;
  private declare _onWindowErrorHandler?: (event: Event) => void;
  private declare _rageChain?: RageClickChain;
  private declare _pendingErrorClicks: PendingErrorClick[];
  private declare _cleanups: Set<() => void>;

  constructor(config: FrustrationSignalsInstrumentationConfig = {}) {
    super(
      '@opentelemetry/browser-instrumentation/frustration-signals',
      version,
      config,
    );
  }

  protected override init() {
    return [];
  }

  override enable(): void {
    this._cleanups ??= new Set();
    this._pendingErrorClicks ??= [];

    if (!this._onClickHandler) {
      this._onClickHandler = (event) => this._onClick(event);
    }
    document.addEventListener('click', this._onClickHandler, true);

    if (this._enabledSignals().has('error_click')) {
      if (!this._onWindowErrorHandler) {
        this._onWindowErrorHandler = (event) =>
          this._onWindowError(event as ErrorEvent | PromiseRejectionEvent);
      }
      window.addEventListener('error', this._onWindowErrorHandler);
      window.addEventListener('unhandledrejection', this._onWindowErrorHandler);
    }
  }

  override disable(): void {
    if (this._onClickHandler) {
      document.removeEventListener('click', this._onClickHandler, true);
    }
    if (this._onWindowErrorHandler) {
      window.removeEventListener('error', this._onWindowErrorHandler);
      window.removeEventListener(
        'unhandledrejection',
        this._onWindowErrorHandler,
      );
    }
    if (this._rageChain) {
      clearTimeout(this._rageChain.timer);
      this._rageChain.stopWatchingSelection();
      this._rageChain = undefined;
    }
    for (const pending of this._pendingErrorClicks ?? []) {
      clearTimeout(pending.timer);
    }
    this._pendingErrorClicks = [];
    for (const cleanup of this._cleanups ?? []) {
      cleanup();
    }
    this._cleanups?.clear();
  }

  private _enabledSignals(): Set<FrustrationSignal> {
    return new Set(this.getConfig().signals ?? DEFAULT_SIGNALS);
  }

  /**
   * Finds the nearest HTMLElement for a click, walking the composed path so
   * a click on a non-HTMLElement descendant (e.g. an SVG icon inside a
   * button) still resolves to its containing element instead of being
   * dropped.
   */
  private _resolveTargetElement(event: MouseEvent): HTMLElement | null {
    for (const node of event.composedPath()) {
      if (node instanceof HTMLElement) {
        return node;
      }
    }
    return null;
  }

  private _onClick(event: MouseEvent): void {
    const element = this._resolveTargetElement(event);

    if (!element) {
      return;
    }

    if (element.hasAttribute('disabled')) {
      return;
    }

    const signals = this._enabledSignals();
    // A same-target sequence is "continuing" once the rage chain already
    // holds at least one prior click for this element; used below to avoid
    // starting a redundant dead-click watch for every click in a burst.
    const isContinuingSameTargetSequence = this._rageChain?.target === element;

    if (signals.has('rage_click')) {
      this._trackRageClick(event, element);
    }
    if (signals.has('dead_click') && !isContinuingSameTargetSequence) {
      this._trackDeadClick(event, element);
    }
    if (signals.has('error_click')) {
      this._trackErrorClick(event, element);
    }
  }

  // --- Rage click -----------------------------------------------------

  private _trackRageClick(event: MouseEvent, element: HTMLElement): void {
    const maxIntervalMs =
      this.getConfig().rageClickMaxIntervalMs ??
      DEFAULT_RAGE_CLICK_MAX_INTERVAL_MS;

    if (this._rageChain && this._rageChain.target === element) {
      clearTimeout(this._rageChain.timer);
      this._rageChain.clickCount += 1;
      this._rageChain.lastEvent = event;
    } else {
      this._finalizeRageChain();

      const chain: RageClickChain = {
        target: element,
        clickCount: 1,
        firstTimestamp: event.timeStamp,
        lastEvent: event,
        hadSelectionChange: false,
        timer: setTimeout(() => {}, 0),
        stopWatchingSelection: () =>
          document.removeEventListener('selectionchange', onSelectionChange),
      };
      const onSelectionChange = () => {
        chain.hadSelectionChange = true;
      };
      document.addEventListener('selectionchange', onSelectionChange);

      this._rageChain = chain;
      clearTimeout(this._rageChain.timer);
    }

    this._rageChain.timer = setTimeout(() => {
      this._finalizeRageChain();
    }, maxIntervalMs);
  }

  private _finalizeRageChain(): void {
    const chain = this._rageChain;
    this._rageChain = undefined;
    if (!chain) {
      return;
    }
    clearTimeout(chain.timer);
    chain.stopWatchingSelection();

    // A native double/triple click sequence (e.g. selecting a paragraph of
    // text) lands multiple `click` events on the same target in quick
    // succession too, but it is not a sign of frustration. Matching
    // Datadog's own rage detection, a selection change during the burst
    // disqualifies it rather than gating on `event.detail`, since a
    // genuine same-spot rage click burst can *also* increment `detail`.
    if (chain.hadSelectionChange) {
      return;
    }

    const minClicks =
      this.getConfig().rageClickMinClicks ?? DEFAULT_RAGE_CLICK_MIN_CLICKS;
    if (chain.clickCount < minClicks) {
      return;
    }

    this._emit(
      RAGE_CLICK_EVENT_NAME,
      chain.target,
      {
        [ATTR_FRUSTRATION_CLICK_COUNT]: chain.clickCount,
        [ATTR_FRUSTRATION_DURATION]:
          chain.lastEvent.timeStamp - chain.firstTimestamp,
      },
      chain.lastEvent,
    );
  }

  // --- Dead click ------------------------------------------------------

  private _trackDeadClick(event: MouseEvent, element: HTMLElement): void {
    let target: Element | null = element;
    if (target.tagName === 'LABEL' && target.hasAttribute('for')) {
      target = document.getElementById(target.getAttribute('for') ?? '');
    }
    if (!target || target.matches(DEAD_CLICK_EXCLUDE_SELECTOR)) {
      return;
    }

    const timeoutMs =
      this.getConfig().deadClickTimeoutMs ?? DEFAULT_DEAD_CLICK_TIMEOUT_MS;
    const previousActiveElement = document.activeElement;
    let hadActivity = false;
    const markActivity = () => {
      hadActivity = true;
    };

    const observer = new MutationObserver(markActivity);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    window.addEventListener('scroll', markActivity, true);
    // Property changes (e.g. a checkbox's `checked` state) aren't observed
    // by the MutationObserver's `attributes` option, and text selection
    // isn't a DOM mutation at all; both are still evidence the click did
    // something.
    window.addEventListener('input', markActivity, true);
    window.addEventListener('change', markActivity, true);
    document.addEventListener('selectionchange', markActivity);

    const cleanup = () => {
      observer.disconnect();
      window.removeEventListener('scroll', markActivity, true);
      window.removeEventListener('input', markActivity, true);
      window.removeEventListener('change', markActivity, true);
      document.removeEventListener('selectionchange', markActivity);
      clearTimeout(timer);
      this._cleanups.delete(cleanup);
    };

    const timer = setTimeout(() => {
      const hasFocusChanged = document.activeElement !== previousActiveElement;
      cleanup();
      if (!hadActivity && !hasFocusChanged) {
        this._emit(DEAD_CLICK_EVENT_NAME, element, {}, event);
      }
    }, timeoutMs);

    this._cleanups.add(cleanup);
  }

  // --- Error click -------------------------------------------------------

  private _trackErrorClick(event: MouseEvent, element: HTMLElement): void {
    const timeoutMs =
      this.getConfig().errorClickTimeoutMs ?? DEFAULT_ERROR_CLICK_TIMEOUT_MS;

    const pending: PendingErrorClick = {
      element,
      event,
      timer: setTimeout(() => {
        const index = this._pendingErrorClicks.indexOf(pending);
        if (index !== -1) {
          this._pendingErrorClicks.splice(index, 1);
        }
        this._cleanups.delete(cleanup);
      }, timeoutMs),
    };
    const cleanup = () => clearTimeout(pending.timer);

    this._pendingErrorClicks.push(pending);
    this._cleanups.add(cleanup);
  }

  /**
   * Single window-wide error/unhandledrejection listener shared by every
   * pending click (rather than one listener pair per click), so one error
   * is attributed to exactly one click — the most recently clicked pending
   * one — instead of every click still awaiting correlation.
   *
   * This runs inside a global error listener, so an escaping throw would
   * re-trigger the listener and loop; the whole extraction and emit path is
   * therefore contained, matching `errors/instrumentation.ts`.
   */
  private _onWindowError(errorEvent: ErrorEvent | PromiseRejectionEvent): void {
    if (this._pendingErrorClicks.length === 0) {
      return;
    }

    safeExecuteInTheMiddle(
      () => {
        const isRejection = 'reason' in errorEvent;
        let error: unknown = isRejection ? errorEvent.reason : errorEvent.error;

        // Cross-origin scripts deliver an ErrorEvent with `error` null but
        // a populated `message` (the canonical "Script error." sanitized
        // message). Treat that message as a string error so this still
        // correlates instead of being silently dropped.
        if (
          error == null &&
          !isRejection &&
          typeof errorEvent.message === 'string' &&
          errorEvent.message.length > 0
        ) {
          error = errorEvent.message;
        }

        if (error == null) {
          this._diag.debug(
            isRejection
              ? 'ignored unhandledrejection event with no reason for error_click correlation'
              : 'ignored error event with no error and no message for error_click correlation',
          );
          return;
        }

        // Correlate to the most recently clicked pending click: the one
        // nearest in time to this error.
        const pending = this._pendingErrorClicks.pop();
        if (!pending) {
          return;
        }
        clearTimeout(pending.timer);

        const exceptionAttributes =
          typeof error === 'string'
            ? { [ATTR_EXCEPTION_MESSAGE]: error }
            : error instanceof Error
              ? {
                  [ATTR_EXCEPTION_TYPE]: error.name,
                  [ATTR_EXCEPTION_MESSAGE]: error.message,
                  [ATTR_EXCEPTION_STACKTRACE]: error.stack,
                }
              : { [ATTR_EXCEPTION_MESSAGE]: String(error) };

        this._emit(
          ERROR_CLICK_EVENT_NAME,
          pending.element,
          exceptionAttributes,
          pending.event,
        );
      },
      (err) => {
        if (err) {
          this._diag.error('failed to record error_click', err);
        }
      },
      true,
    );
  }

  // --- Shared ------------------------------------------------------------

  private _emit(
    eventName: string,
    element: HTMLElement,
    extraAttributes: Record<string, unknown> = {},
    positionEvent?: MouseEvent,
  ): void {
    const cssSelector = getElementCSSSelector(element, {
      useIdForTargetElement: true,
      useIdForAncestors: true,
    });

    const logRecord: LogRecord = {
      severityNumber: SeverityNumber.WARN,
      eventName,
      attributes: {
        [ATTR_TAG_NAME]: element.tagName,
        [ATTR_CSS_SELECTOR]: cssSelector,
        ...(positionEvent
          ? {
              [ATTR_PAGE_X]: positionEvent.pageX,
              [ATTR_PAGE_Y]: positionEvent.pageY,
            }
          : {}),
        ...extraAttributes,
      },
    };

    this._applyCustomLogRecordData(logRecord);
    this.logger.emit(logRecord);
  }

  private _applyCustomLogRecordData(logRecord: LogRecord): void {
    const applyCustomLogRecordData = this.getConfig().applyCustomLogRecordData;
    if (applyCustomLogRecordData) {
      safeExecuteInTheMiddle(
        () => applyCustomLogRecordData(logRecord),
        (error) => {
          if (error) {
            this._diag.error('applyCustomLogRecordData hook failed', error);
          }
        },
        true,
      );
    }
  }
}
