/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * This file contains a copy of unstable semantic convention definitions
 * used by this package.
 * @see https://github.com/open-telemetry/opentelemetry-js/tree/main/semantic-conventions#unstable-semconv
 *
 * ATTR_CSS_SELECTOR, ATTR_TAG_NAME, ATTR_PAGE_X, and ATTR_PAGE_Y are not
 * semantic-conventions definitions either (see `#utils/clickAttributes.ts`
 * for why) but are re-exported from there instead of duplicated here, since
 * `frustration-signals` needs the exact same four constants.
 */

export const CLICK_EVENT_NAME = 'browser.user_action.click';

/**
 * @example left
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_MOUSE_EVENT_BUTTON = 'browser.mouse_event.button';

export {
  ATTR_CSS_SELECTOR,
  ATTR_PAGE_X,
  ATTR_PAGE_Y,
  ATTR_TAG_NAME,
} from '#utils';

/**
 * @example {"id": "123", "name": "Name"}
 *
 * @experimental This attribute is experimental and is subject to breaking changes in minor releases of `@opentelemetry/semantic-conventions`.
 */
export const ATTR_TAGS = 'browser.element.attributes';
