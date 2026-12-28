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
 *     passes,        // [{ keys, run, acts, marks }]: run(true) is called
 *                    //   after page changes (batched) while any of those
 *                    //   settings is on, and run(false) when the last goes
 *                    //   off, to tidy up. `acts` is for one that does
 *                    //   something - goes to another page, fetches a
 *                    //   picture - rather than just marking elements for the
 *                    //   CSS; `marks` for one that does both
 *     onApply,       // optional: called after settings load or change,
 *                    //   with the keys whose value on the page changed
 *                    //   (null on first load)
 *     route,         // optional: pathname -> route name, mirrored onto
 *                    //   <html data-unplug-route> for route-scoped CSS
 *     address,       // optional: the Location to go by, if the page's own
 *     inFront,       //   isn't what the address bar says; and () => whether
 *                    //   this is the page you're looking at. For a site that
 *                    //   puts one page over another, in a frame
 *     cards,         // optional: unplugCalmCard()s to keep in place
 *   });
 *
 * The attributes carry what applies right now, not just what's stored: a
 * paused site, or a setting being peeked at, reads "false" until the pause
 * or peek ends - this file sets a timer for that, so it happens even with
 * the popup closed. Settings are read with unplugIsOn(key) from
 * lib/settings.js, which reads those attributes.
 */

/* exported unplugStartSite, unplugLabel, unplugMark, unplugMarks, unplugInside, unplugPresser, unplugAlive */

// Normalised label for matching UI text: aria-label wins (it's what the
// control is really called), digits are dropped so an unread count baked into
// the same element doesn't spoil the comparison.
function unplugLabel(el) {
  const text = (el.getAttribute && el.getAttribute("aria-label")) || el.textContent || "";
  return text.replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

// Puts `attr` on exactly the elements in `want` and takes it off the ones
// that had it last time and shouldn't now. These sites reuse elements - the
// tile that showed a Short shows an ordinary video after the next click - so a
// mark that's only ever added ends up hiding the wrong thing. Last pass's
// elements are remembered rather than looked up, so this doesn't walk the page.
const unplugMarked = new Map(); // attr -> Set of elements

function unplugMark(attr, want) {
  for (const el of unplugMarked.get(attr) || []) if (!want.has(el)) el.removeAttribute(attr);
  for (const el of want) {
    // Rewriting an attribute that's already there still costs style work.
    if (el.getAttribute(attr) !== "true") el.setAttribute(attr, "true");
  }
  unplugMarked.set(attr, want);
}

// For a pass that sorts what it finds into several marks: add() as it goes,
// done() at the end.
function unplugMarks(attrs) {
  const sets = new Map(attrs.map((attr) => [attr, new Set()]));
  return {
    add: (attr, el) => sets.get(attr).add(el),
    done: () => sets.forEach((els, attr) => unplugMark(attr, els)),
  };
}

// A pass for what components keep in their shadow root, like the buttons under
// a post on Reddit. The site's stylesheet can only reach what has a part in
// there: component::part(name). `find(root)` says what gets which, as
// { name: [elements] }.
//
// The page's observer doesn't hear about anything in there, so each root gets
// watched too. Nor does it hear when a component gets its root, which can take
// seconds, or until you scroll near it. While there are any without one this
// keeps looking: at first before every frame, so that nothing shows up only to
// vanish, and after a while four times a second. Others arrive with theirs, and
// ten scans a second would leave them in view for a moment. So it also looks
// before every frame that the page has changed in, which takes next to nothing.
function unplugInside(components, find) {
  const FRESH = 5000;
  const met = new WeakSet();
  let watched = new WeakSet();
  let freshUntil = 0;
  let frame = 0;
  let timer = 0;

  function name(root) {
    for (const [part, elements] of Object.entries(find(root))) {
      for (const el of root.querySelectorAll(`[part~="${part}"]`)) if (!elements.includes(el)) el.part.remove(part);
      for (const el of elements) if (!el.part.contains(part)) el.part.add(part);
    }
  }

  // Runs before the browser draws what changed.
  const observer = new MutationObserver((records) => {
    for (const root of new Set(records.map((r) => r.target.getRootNode()))) if (watched.has(root)) name(root);
  });

  const arrivals = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(() => look(true));
  });

  function look(on) {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    if (!on || !unplugAlive()) {
      observer.disconnect();
      arrivals.disconnect();
      watched = new WeakSet();
      return;
    }
    arrivals.observe(document, { childList: true, subtree: true });
    let waiting = false;
    for (const component of document.querySelectorAll(components)) {
      const root = component.shadowRoot;
      if (root && !watched.has(root)) {
        watched.add(root);
        observer.observe(root, { childList: true, subtree: true });
        name(root);
      } else if (!root) {
        waiting = true;
        if (!met.has(component)) freshUntil = performance.now() + FRESH;
        met.add(component);
      }
    }
    if (!waiting) return;
    if (performance.now() < freshUntil) frame = requestAnimationFrame(() => look(true));
    else timer = setTimeout(() => look(true), 250);
  }
  return look;
}

// For a control the site keeps switching back: autoplay, the For You tab.
// find() returns what to press, or null when things are as they should be.
//
// Sites take a moment to react, and one that has changed may never react, so
// presses are `every` ms apart and stop after `tries` that did nothing, until
// subject() - the video, the page - changes. While the page is still loading
// nothing may be listening yet, so those don't count. Checking back goes by a
// timer: a quiet page might never prompt another scan.
//
// `yours` (optional) says what holds the control. Somebody who presses
// something in there themselves has made up their mind, and is left alone until
// the subject changes.
function unplugPresser({ find, every, tries, subject, yours }) {
  let current;
  let left = tries;
  let timer = null;
  let decided = false;

  function note(e) {
    if (!e.isTrusted || e.key === "Tab" || !e.target.closest || !e.target.closest(yours)) return;
    decided = true;
    current = subject();
  }
  if (yours) for (const type of ["click", "keydown"]) document.addEventListener(type, note, true);

  return function press() {
    if (timer) return;
    const now = subject();
    if (now !== current) decided = false;
    const target = decided ? null : find();
    if (now !== current || !target) {
      current = now;
      left = tries;
    }
    if (!target || left <= 0) return;
    if (document.readyState !== "loading") left--;
    target.click();
    timer = setTimeout(() => {
      timer = null;
      press();
    }, every);
  };
}

// False once the extension has been reloaded, updated or removed while this
// page stayed open. The old content script keeps running in the page, but
// every browser.* call from it throws, so it should stop working instead.
function unplugAlive() {
  try {
    return !!(browser.runtime && browser.runtime.id);
  } catch (e) {
    return false;
  }
}

function unplugStartSite(config) {
  const site = config.site;
  const cards = config.cards || [];
  const place = config.address || location;
  const root = document.documentElement;
  const byKey = new Map(site.settings.map((s) => [s.key, s]));

  const values = unplugDefaults(site); // what's stored
  let pauseValue = false;
  let peeks = {};
  let shown = null; // attribute value per key, as last written
  let revealed = []; // settings the popup is pointing at (lib/show-me.js)
  let ready = false; // whether the stored settings are in
  let stopped = false;

  // ── Attributes, and spotting a second copy of Unplug ──
  //
  // Two installed copies - a test copy loaded next to the store version is
  // the usual way - write the same attributes, so whichever wrote last wins
  // and switching something off in either popup appears to do nothing. Our
  // own writes are counted; any other write to these attributes means
  // another copy is on the page, and the popup says so.

  const OWNER = "data-unplug-owner";
  const ownWrites = new Map();
  let otherCopy = false;

  // HTML lowercases attribute names, and mutation records report them that
  // way, so the bookkeeping uses lowercase too.
  function setAttr(name, value) {
    if (value === null ? !root.hasAttribute(name) : root.getAttribute(name) === value) return;
    const lower = name.toLowerCase();
    ownWrites.set(lower, (ownWrites.get(lower) || 0) + 1);
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }

  function noteOtherCopy() {
    if (otherCopy) return;
    otherCopy = true;
    console.warn(
      "Unplug: another copy of Unplug is running on this page. The two overwrite each " +
      "other's settings - turn one of them off on your browser's extensions page."
    );
  }

  const watched = [OWNER, "data-unplug-route", "data-unplug-paused"]
    .concat(site.settings.map((s) => "data-unplug-" + s.key))
    .map((name) => name.toLowerCase());
  const attrObserver = new MutationObserver((records) => {
    for (const r of records) {
      const n = ownWrites.get(r.attributeName) || 0;
      if (n > 0) ownWrites.set(r.attributeName, n - 1);
      else noteOtherCopy();
    }
  });
  attrObserver.observe(root, { attributes: true, attributeFilter: watched });

  const myId = browser.runtime.id;
  const previousOwner = root.getAttribute(OWNER);
  if (previousOwner && previousOwner !== myId) noteOtherCopy();
  setAttr(OWNER, myId);

  // ── Settings -> attributes ──

  let expiryTimer = null;

  // The toolbar icon is gray in a tab whose site is paused; only the
  // background script can change it. Each page load starts with the normal
  // icon, so there's nothing to report until a pause starts.
  let reportedPause = false;

  function reportPause(paused) {
    if (paused === reportedPause) return;
    reportedPause = paused;
    browser.runtime.sendMessage({ type: "unplug:paused", paused }).catch(() => {});
  }

  // Writes what applies right now and returns the keys whose value changed.
  function writeAttributes() {
    const now = Date.now();
    const o = unplugOverrides(site, pauseValue, peeks, now);
    const next = {};
    const changed = [];
    for (const s of site.settings) {
      const v = revealed.includes(s.key) ? "false" : String(unplugEffectiveValue(s, values[s.key], o));
      next[s.key] = v;
      if (!shown || shown[s.key] !== v) changed.push(s.key);
      // Unchanged attributes are left alone: rewriting <html> attributes
      // invalidates style for the whole page.
      setAttr("data-unplug-" + s.key, v);
    }
    setAttr("data-unplug-paused", o.paused ? "true" : null);
    reportPause(o.paused);
    shown = next;

    // Wake up when a pause or peek runs out. Timers in background tabs are
    // throttled, so coming back to the tab checks again too (below).
    clearTimeout(expiryTimer);
    expiryTimer = null;
    if (o.nextChange !== null) {
      const wait = Math.min(o.nextChange - now + 50, 2147483647);
      expiryTimer = setTimeout(() => apply(false), wait);
    }
    return changed;
  }

  // When the address last changed. Until it does, this is the page's start.
  let address = place.href;
  let arrivedAt = 0;

  function updateRoute() {
    if (place.href !== address) {
      address = place.href;
      arrivedAt = performance.now();
    }
    setAttr("data-unplug-route", (config.route && config.route(place.pathname)) || null);
  }

  function apply(first) {
    if (stopped) return;
    if (!unplugAlive()) {
      stop();
      return;
    }
    const changed = writeAttributes();
    if (!ready) return;
    if (config.onApply && (first || changed.length)) config.onApply(first ? null : changed);
    // Cards (and anything a scan marks) can depend on what just changed,
    // and attribute writes on <html> don't trigger the page observer.
    if (first || changed.length) schedule();
    showMe.refresh();
  }

  // ── What each switch does here, for the popup ──

  const overridesNow = () => unplugOverrides(site, pauseValue, peeks, Date.now());
  let watching = false; // the popup is open: keep every mark up to date

  const showMe = unplugShowMe({
    inFront: config.inFront || (() => true),
    isOn: (key) => unplugEffectiveValue(byKey.get(key), values[key], overridesNow()) === true,
    isPaused: () => overridesNow().paused,
    isIdle: (key) => !unplugIsOn(key) && passes.some((p) => p.acts && p.marks && p.keys.includes(key)),
    broken: () => passes.filter((p) => p.failed).flatMap((p) => p.keys),
    path: () => place.pathname,
    age: () => performance.now() - arrivedAt,
    everything(fn) {
      if (ready && !stopped) runPasses();
      for (const s of site.settings) if (s.type !== "select") setAttr("data-unplug-" + s.key, "false");
      setAttr("data-unplug-paused", "true");
      try {
        fn();
      } finally {
        writeAttributes();
      }
    },
    // Only the attributes: this ends as soon as the pointer moves on, so
    // nothing else should react to it. A scan may have come by in the
    // meantime, so afterwards there's another.
    reveal(keys) {
      if (keys.join() === revealed.join()) return;
      revealed = keys;
      writeAttributes();
      if (!keys.length) schedule();
    },
    watch(on) {
      watching = on;
      schedule();
    },
  });
  unplugPicker(showMe);

  // Defaults go on synchronously, before storage answers, so the CSS has
  // something to key off from the very first paint. Hiding is all they're
  // good for: redirecting a Short or switching autoplay off can't be taken
  // back, so that waits until it's known the user wants it. Storage can be
  // slow when the browser has just started, and Firefox puts an updated
  // Unplug into tabs that are already open, with the page long finished.
  updateRoute();
  writeAttributes();

  function load(first) {
    return unplugLoadSite(site)
      .then((data) => {
        Object.assign(values, data.values);
        pauseValue = data.pause;
        peeks = data.peeks;
      })
      .catch((e) => {
        // Carry on with what's already showing: the defaults, or on a page
        // that came back from the browser's memory, the settings it had.
        if (unplugAlive()) console.error("Unplug couldn't read your settings.", e);
      })
      .then(() => {
        ready = true;
        apply(first);
      });
  }
  load(true);

  // Going "back" can bring a page out of the browser's memory exactly as it
  // was left. Settings may have changed since, and the icon has been reset.
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted || stopped || !unplugAlive()) return;
    reportedPause = false;
    load(false);
  });

  // Only this site's own keys matter. Without the filter, a switch pressed for
  // one site made every open tab on the other three redo its work.
  function onStorageChanged(changes, area) {
    if (area !== "local") return;
    let relevant = false;
    for (const k of Object.keys(changes)) {
      const next = changes[k].newValue;
      if (byKey.has(k)) {
        if (!unplugIsValidValue(byKey.get(k), next)) {
          load(false); // taken out: what goes in its place is up to the level you picked
          return;
        }
        values[k] = next;
        relevant = true;
      } else if (k === site.disabledKey) {
        pauseValue = next;
        relevant = true;
      } else if (k === UNPLUG_PEEKS_KEY) {
        peeks = unplugIsPlainObject(next) ? next : {};
        relevant = true;
      }
    }
    if (relevant) apply(false);
  }
  browser.storage.onChanged.addListener(onStorageChanged);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) apply(false);
  });

  // The popup asks what's going on in this tab: whether Unplug is running
  // here at all (an answer means yes) and whether another copy is too.
  function onMessage(msg, sender, sendResponse) {
    if (!msg || msg.type !== "unplug:status") return false;
    sendResponse({ ok: true, site: site.id, otherCopy });
    return false;
  }
  browser.runtime.onMessage.addListener(onMessage);

  // ── Page scans ──
  //
  // These sites change their pages constantly, so mutations are batched: the
  // first one is dealt with before the next frame is drawn, and after that
  // ten scans a second is plenty. Going through requestAnimationFrame also
  // means background tabs don't scan at all.

  // Each pass stands alone: a site that changes in a way one of them can't
  // handle shouldn't take the others down with it.
  const passes = (config.passes || []).map((p) => Object.assign({ active: false, failed: false }, p));

  function runPasses() {
    for (const pass of passes) {
      const active = pass.keys.some(unplugIsOn) || (watching && !pass.acts);
      if (!active && !pass.active) continue;
      pass.active = active;
      try {
        pass.run(active);
      } catch (e) {
        if (!pass.failed) console.error("Unplug: " + pass.keys.join(", ") + " stopped working on this page.", e);
        pass.failed = true;
      }
    }
  }

  const SCAN_INTERVAL = 100;
  let scheduled = false;
  let lastRun = 0;

  function runScan() {
    scheduled = false;
    if (stopped || !ready || !document.body) return;
    if (!unplugAlive()) {
      stop();
      return;
    }
    lastRun = performance.now();
    updateRoute();
    runPasses();
    for (const card of cards) card.sync();
    showMe.refresh();
  }

  function schedule() {
    if (scheduled || stopped) return;
    scheduled = true;
    const wait = lastRun + SCAN_INTERVAL - performance.now();
    if (wait > 0) setTimeout(() => requestAnimationFrame(runScan), wait);
    else requestAnimationFrame(runScan);
  }

  // From the very start: a page can be in view for seconds before it has
  // finished loading.
  const pageObserver = new MutationObserver(schedule);
  pageObserver.observe(root, { childList: true, subtree: true });
  window.addEventListener("popstate", schedule);

  // An orphaned script (see unplugAlive) lets go of the page. What it
  // already hid stays hidden until the page is reloaded, which also starts
  // the new version.
  function stop() {
    stopped = true;
    clearTimeout(expiryTimer);
    pageObserver.disconnect();
    attrObserver.disconnect();
    window.removeEventListener("popstate", schedule);
    try {
      browser.storage.onChanged.removeListener(onStorageChanged);
      browser.runtime.onMessage.removeListener(onMessage);
    } catch (e) {
      /* the extension context is already gone */
    }
  }
}
