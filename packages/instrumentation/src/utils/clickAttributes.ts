/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * Local working definitions for click-related attributes shared by more
 * than one instrumentation in this package (currently `user-action` and
 * `frustration-signals`). Semantic conventions defines no attributes for
 * either package yet — see the header comment in each package's
 * `semconv.ts` for the status of the events themselves — so these are not a
 * copy of an upstream definition, just a single source of truth for two
 * packages that would otherwise define byte-identical constants.
 */

/**
 * @example "#main > div:nth-child(2) > button.submit"
 *
 * @experimental Not defined by any semantic conventions release; subject to
 * change.
 */
export const ATTR_CSS_SELECTOR = 'browser.css_selector';

/**
 * @example "BUTTON"
 *
 * @experimental Not defined by any semantic conventions release; subject to
 * change.
 */
export const ATTR_TAG_NAME = 'browser.tag_name';

/**
 * @example 10
 *
 * @experimental Not defined by any semantic conventions release; subject to
 * change.
 */
export const ATTR_PAGE_X = 'browser.page.x';

/**
 * @example 10
 *
 * @experimental Not defined by any semantic conventions release; subject to
 * change.
 */
export const ATTR_PAGE_Y = 'browser.page.y';
