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
  clicks: MouseEvent[];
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
 * precision for a self-contained, dependency-free detector per signal.
 */
export class FrustrationSignalsInstrumentation extends InstrumentationBase<FrustrationSignalsInstrumentationConfig> {
  private declare _onClickHandler?: (event: MouseEvent) => void;
  private declare _rageChain?: RageClickChain;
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
    if (!this._onClickHandler) {
      this._onClickHandler = (event) => this._onClick(event);
    }
    document.addEventListener('click', this._onClickHandler, true);
  }

  override disable(): void {
    if (this._onClickHandler) {
      document.removeEventListener('click', this._onClickHandler, true);
    }
    if (this._rageChain) {
      clearTimeout(this._rageChain.timer);
      this._rageChain = undefined;
    }
    for (const cleanup of this._cleanups ?? []) {
      cleanup();
    }
    this._cleanups?.clear();
  }

  private _enabledSignals(): Set<FrustrationSignal> {
    return new Set(this.getConfig().signals ?? DEFAULT_SIGNALS);
  }

  private _onClick(event: MouseEvent): void {
    const element = event.target;

    if (!(element instanceof HTMLElement)) {
      return;
    }

    if (element.hasAttribute('disabled')) {
      return;
    }

    const signals = this._enabledSignals();

    if (signals.has('rage_click')) {
      this._trackRageClick(event, element);
    }
    if (signals.has('dead_click')) {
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
      this._rageChain.clicks.push(event);
    } else {
      this._finalizeRageChain();
      this._rageChain = {
        target: element,
        clicks: [event],
        timer: setTimeout(() => {}, 0),
      };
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

    const minClicks =
      this.getConfig().rageClickMinClicks ?? DEFAULT_RAGE_CLICK_MIN_CLICKS;
    if (chain.clicks.length < minClicks) {
      return;
    }

    const firstClick = chain.clicks[0];
    const lastClick = chain.clicks[chain.clicks.length - 1];
    if (!firstClick || !lastClick) {
      return;
    }

    this._emit(
      RAGE_CLICK_EVENT_NAME,
      chain.target,
      {
        [ATTR_FRUSTRATION_CLICK_COUNT]: chain.clicks.length,
        [ATTR_FRUSTRATION_DURATION]: lastClick.timeStamp - firstClick.timeStamp,
      },
      lastClick,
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

    const cleanup = () => {
      observer.disconnect();
      window.removeEventListener('scroll', markActivity, true);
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

    const onError = (errorEvent: ErrorEvent | PromiseRejectionEvent) => {
      cleanup();
      this._emitErrorClick(element, event, errorEvent);
    };

    const cleanup = () => {
      window.removeEventListener('error', onError as EventListener);
      window.removeEventListener(
        'unhandledrejection',
        onError as EventListener,
      );
      clearTimeout(timer);
      this._cleanups.delete(cleanup);
    };

    window.addEventListener('error', onError as EventListener);
    window.addEventListener('unhandledrejection', onError as EventListener);

    const timer = setTimeout(cleanup, timeoutMs);
    this._cleanups.add(cleanup);
  }

  private _emitErrorClick(
    element: HTMLElement,
    clickEvent: MouseEvent,
    errorEvent: ErrorEvent | PromiseRejectionEvent,
  ): void {
    const isRejection = 'reason' in errorEvent;
    const error: unknown = isRejection ? errorEvent.reason : errorEvent.error;

    const exceptionAttributes =
      error instanceof Error
        ? {
            [ATTR_EXCEPTION_TYPE]: error.name,
            [ATTR_EXCEPTION_MESSAGE]: error.message,
            [ATTR_EXCEPTION_STACKTRACE]: error.stack,
          }
        : {
            [ATTR_EXCEPTION_MESSAGE]: String(error ?? errorEvent),
          };

    this._emit(
      ERROR_CLICK_EVENT_NAME,
      element,
      exceptionAttributes,
      clickEvent,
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
