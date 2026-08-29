/**
 * Unplug - Browser API Shim
 *
 * Chrome (MV3) never defines a global `browser` object, only `chrome`.
 * Chrome's `chrome.*` APIs have returned Promises (no callback needed)
 * since Chrome 88, so aliasing `browser` to `chrome` is enough to let
 * every existing `browser.storage.*` / `browser.tabs.*` call in this
 * extension run unmodified on both Firefox and Chrome.
 */

if (typeof browser === "undefined") {
  globalThis.browser = chrome;
}
