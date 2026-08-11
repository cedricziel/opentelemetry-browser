/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * These are local working definitions, not a copy of semantic-conventions
 * definitions: semantic-conventions currently defines no frustration-signal
 * events, and no generic browser click event either (the proposal for one,
 * open-telemetry/semantic-conventions#2992, was closed as stale in favor of
 * reusing `app.*` attributes). Defining local working definitions ahead of
 * semantic-conventions is this repository's documented practice for
 * exactly this situation — see `docs/browser-observability-model.md` for
 * the three events defined here and their status, and
 * @see https://github.com/open-telemetry/opentelemetry-js/tree/main/semantic-conventions#unstable-semconv
 * for the general pattern this file otherwise follows.
 */

export const RAGE_CLICK_EVENT_NAME = 'browser.frustration_signal.rage_click';
export const DEAD_CLICK_EVENT_NAME = 'browser.frustration_signal.dead_click';
export const ERROR_CLICK_EVENT_NAME = 'browser.frustration_signal.error_click';

// ATTR_CSS_SELECTOR, ATTR_TAG_NAME, ATTR_PAGE_X, and ATTR_PAGE_Y are shared,
// byte-identical with `user-action/semconv.ts`; see
// `#utils/clickAttributes.ts` for the single source of truth.
export {
  ATTR_CSS_SELECTOR,
  ATTR_PAGE_X,
  ATTR_PAGE_Y,
  ATTR_TAG_NAME,
} from '#utils';

/**
 * Number of clicks that make up a rage click cluster.
 *
 * @example 4
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_FRUSTRATION_CLICK_COUNT =
  'browser.frustration_signal.click_count';

/**
 * Duration, in milliseconds, between the first and last click of a rage click cluster.
 *
 * @example 640
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_FRUSTRATION_DURATION = 'browser.frustration_signal.duration';
