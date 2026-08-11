/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * This file contains a copy of unstable semantic convention definitions
 * used by this package.
 * @see https://github.com/open-telemetry/opentelemetry-js/tree/main/semantic-conventions#unstable-semconv
 */

export const RAGE_CLICK_EVENT_NAME = 'browser.frustration_signal.rage_click';
export const DEAD_CLICK_EVENT_NAME = 'browser.frustration_signal.dead_click';
export const ERROR_CLICK_EVENT_NAME = 'browser.frustration_signal.error_click';

/**
 * @example "#main > div:nth-child(2) > button.submit"
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_CSS_SELECTOR = 'browser.css_selector';

/**
 * @example "BUTTON"
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_TAG_NAME = 'browser.tag_name';

/**
 * @example 10
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_PAGE_X = 'browser.page.x';

/**
 * @example 10
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_PAGE_Y = 'browser.page.y';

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
