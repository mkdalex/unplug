/**
 * Unplug - Things you picked
 *
 * Keeps one <style> on the page in step with the rules the picker saved for
 * this site (_customHides in storage).
 */

/* exported unplugPicked */

const unplugPicked = (function () {
  "use strict";

  const STYLE_ID = "unplug-custom-style";
  const site = unplugSiteForHost(location.hostname);
  const isValidSelector = unplugSelectorValidator();
  let rules = [];
  let revealed = null; // a rule left out while the popup points at it

  // One style rule per selector, so one the browser doesn't understand only
  // loses itself. Each is wrapped so it can't hide Unplug's own UI, and does
  // nothing while the site is paused. The selectors were checked when they
  // were read (one plain style rule each), so they can't break out of the
  // wrapper.
  function paint() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      style.setAttribute("data-unplug-ui", "");
      (document.head || document.documentElement).appendChild(style);
    }
    const css = rules
      .filter((r) => r.enabled && r.id !== revealed)
      .map((r) => `html:not([data-unplug-paused="true"]) :is(${r.selector}):not([data-unplug-ui]):not([data-unplug-ui] *) { display: none !important; }`)
      .join("\n");
    if (style.textContent !== css) style.textContent = css;
  }

  function load() {
    return browser.storage.local.get({ _customHides: {} }).then(
      (data) => {
        const all = unplugIsPlainObject(data._customHides) ? data._customHides : {};
        rules = unplugSanitizeRules(all[site.id], { isValidSelector });
        paint();
      },
      (e) => {
        if (unplugAlive()) console.error("Unplug couldn't read the things you picked.", e);
      }
    );
  }

  if (site) {
    browser.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes._customHides) load();
    });
    load();
  }

  return {
    site,
    list: () => rules,
    add: (rule) => unplugChangeRules(site.id, (list) => list.concat(rule)).then(load),
    remove: (id) => unplugChangeRules(site.id, (list) => list.filter((r) => !r || r.id !== id)).then(load),
    // Shows what one rule hides, for as long as the popup points at it.
    reveal(id) {
      if (id === revealed) return;
      revealed = id;
      paint();
    },
  };
})();
