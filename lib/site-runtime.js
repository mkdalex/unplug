/**
 * Unplug - Content-Script Runtime
 *
 * Every site script needs the same plumbing: mirror its settings onto
 * data-unplug-* attributes on <html> (the CSS keys off those), keep them in
 * sync with storage, re-run its scan when the page changes, and know which
 * route of the single-page app it's on. This does all of that once, so each
 * site script only describes what is specific to its site.
 *
 *   unplugStartSite({
 *     site,          // entry from UNPLUG_SITES
 *     scan,          // optional: called after page mutations (batched)
 *     onApply,       // optional: called after settings load or change,
 *                    //   with the changed keys (null on first load)
 *     route,         // optional: pathname -> route name, mirrored onto
 *                    //   <html data-unplug-route> for route-scoped CSS
 *     minInterval,   // optional: minimum ms between scans (default: one
 *                    //   per animation frame)
 *   });
 *
 * Settings are read with unplugIsOn(key) from lib/settings.js, which reads
 * the attribute this runtime keeps current.
 */

/* exported unplugStartSite, unplugLabel */

// Normalised label for matching UI text: aria-label wins (it's what the
// control is really called), digits are dropped so an unread count baked into
// the same element doesn't spoil the comparison. `beforeComma` handles labels
// like "Home, 1 new notification".
function unplugLabel(el, opts) {
  const aria = (el.getAttribute && el.getAttribute("aria-label")) || "";
  let text = aria || el.textContent || "";
  if (opts && opts.beforeComma) text = text.split(",")[0];
  return text.replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function unplugStartSite(config) {
  const site = config.site;
  const root = document.documentElement;
  const values = unplugDefaults(site);
  const byKey = new Map(site.settings.map((s) => [s.key, s]));

  function writeAttributes() {
    for (const s of site.settings) {
      const v = values[s.key] != null ? values[s.key] : s.default;
      const name = "data-unplug-" + s.key;
      const str = String(v);
      // Unchanged attributes are left alone: rewriting <html> attributes
      // invalidates style for the whole page.
      if (root.getAttribute(name) !== str) root.setAttribute(name, str);
    }
  }

  function updateRoute() {
    const route = config.route ? config.route(location.pathname) : "";
    if (route) {
      if (root.getAttribute("data-unplug-route") !== route) root.setAttribute("data-unplug-route", route);
    } else if (root.hasAttribute("data-unplug-route")) {
      root.removeAttribute("data-unplug-route");
    }
  }

  function apply(changedKeys) {
    writeAttributes();
    if (config.onApply) config.onApply(changedKeys);
  }

  // Defaults go on synchronously, before storage answers, so the CSS has
  // something to key off from the very first paint.
  updateRoute();
  writeAttributes();

  browser.storage.local.get(unplugDefaults(site)).then((data) => {
    for (const s of site.settings) values[s.key] = data[s.key];
    apply(null);
  });

  // Only this site's own keys matter. Without the filter every write anywhere
  // in storage - the popup remembering which tab you had open, the clickbait
  // filter saving channel stats - made every open tab on every site redo its
  // work.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const changed = Object.keys(changes).filter((k) => byKey.has(k));
    if (!changed.length) return;
    for (const k of changed) {
      const next = changes[k].newValue;
      values[k] = next != null ? next : byKey.get(k).default;
    }
    apply(changed);
  });

  // ── Page scans ──
  //
  // Mutations are batched into at most one scan per animation frame (and no
  // more often than minInterval). rAF also means background tabs don't scan.

  const minInterval = config.minInterval || 0;
  let scheduled = false;
  let lastRun = 0;

  function runScan() {
    scheduled = false;
    lastRun = performance.now();
    updateRoute();
    if (config.scan) config.scan();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    const wait = lastRun + minInterval - performance.now();
    if (wait > 0) setTimeout(() => requestAnimationFrame(runScan), wait);
    else requestAnimationFrame(runScan);
  }

  function start() {
    runScan();
    new MutationObserver(schedule).observe(document.body || root, {
      childList: true,
      subtree: true,
    });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
  window.addEventListener("popstate", schedule);
}
