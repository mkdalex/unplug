/**
 * Unplug - Show me
 *
 * The page's answer to "what does this button do?". While the popup is open
 * it holds a port to this script, which tells it how many things each switch
 * hides on this page, and outlines them while you point at the switch. What's
 * hidden comes back for as long as you're pointing at it.
 *
 * It also tells the picker which switch hides something, if there is one. The
 * popup starts the picker, so by then it has said what they all hide.
 *
 *   popup -> page   { selectors: { key: { css, whole, inside, hides } } }
 *                   first, and once; see lib/selectors.js
 *                   { show: { keys, as } }, { show: { rule } } or { show: null }
 *                   `as` is what they're after, for the colour
 *   page -> popup   { counts: { key: n }, rules: { id: n }, total,
 *                     broken: [key], settled, lang, path }
 *                   `broken` are switches whose script gave up on this page,
 *                   `settled` is whether it has had the time to fill up,
 *                   `path` is where it is by now
 *
 * `page` is what lib/site-runtime.js lends it:
 *   everything(fn)   runs fn with nothing hidden, and hides it all again
 *                    before the browser gets to draw. fn may only ask about
 *                    style: asking for sizes would lay the page out twice.
 *   inFront()        whether this is the page you're looking at. On LinkedIn
 *                    there can be one under it, which shouldn't answer
 *   isOn(key), isPaused()   how things are, whatever is being revealed
 *   isIdle(key)      whether what it hides only gets found while it's on
 *   broken()         switches whose script failed here
 *   path(), age()    the page's address, and for how long it has had it, in ms
 *   reveal(keys)     stops hiding what these settings hide, until reveal([])
 *   watch(on)        keeps the marks of switched-off settings up to date too
 */

/* exported unplugShowMe */

function unplugShowMe(page) {
  let port = null;
  let selectors = {};
  let outlines = null;
  let timer = null;
  let settling = null;

  const find = (css) => {
    try {
      return css ? Array.from(document.querySelectorAll(css)) : [];
    } catch (e) {
      return [];
    }
  };

  // Everything a switch is about, also in the components' shadow roots.
  function findFor(key, by = "css") {
    const within = ([component, part]) =>
      find(component).flatMap((el) => (el.shadowRoot ? Array.from(el.shadowRoot.querySelectorAll(`[part~="${part}"]`)) : []));
    return find(selectors[key][by]).concat(selectors[key].inside.flatMap(within));
  }

  // An empty placeholder isn't something you'd notice was gone. A red dot is,
  // with nothing in it at all.
  const MEDIA = "img, svg, video, canvas, iframe, button, input";
  const isDot = (el) => !el.firstElementChild && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)";
  const isSomething = (el) => el.matches(MEDIA) || !!el.textContent.trim() || !!el.querySelector(MEDIA) || !!el.shadowRoot || isDot(el);

  function survey() {
    const counts = {};
    const rules = {};
    const gone = [];
    page.everything(() => {
      const present = (elements) => unplugOutermost(elements).filter((el) => unplugShown(el) && isSomething(el));
      for (const key of Object.keys(selectors)) {
        const here = present(findFor(key));
        // Nothing found, but nobody looked: no answer beats a wrong one.
        if (!here.length && page.isIdle(key)) continue;
        counts[key] = here.length;
        if (selectors[key].hides && page.isOn(key)) gone.push(...here);
      }
      for (const rule of unplugPicked.list()) {
        const here = present(find(rule.selector));
        rules[rule.id] = here.length;
        if (rule.enabled && !page.isPaused()) gone.push(...here);
      }
    });
    return { counts, rules, total: unplugOutermost(gone).length };
  }

  // These sites fill their pages bit by bit. Until this long after it opened,
  // what isn't on the page may just not be there yet.
  const SETTLED_AFTER = 5000;

  function report() {
    clearTimeout(timer);
    clearTimeout(settling);
    timer = null;
    if (!port) return;
    const wait = SETTLED_AFTER - page.age();
    if (wait > 0) settling = setTimeout(report, wait + 50);
    const settled = wait <= 0 && document.readyState === "complete";
    port.postMessage(Object.assign(survey(), { broken: page.broken(), settled, lang: document.documentElement.lang, path: page.path() }));
  }

  function show(what) {
    const keys = ((what && what.keys) || []).filter((k) => selectors[k]);
    const rule = unplugPicked.list().find((r) => what && r.id === what.rule);
    page.reveal(keys);
    unplugPicked.reveal(rule ? rule.id : null);
    if (!rule && !keys.length) {
      if (outlines) outlines.clear();
      outlines = null;
      return;
    }
    outlines = outlines || unplugOutlines();
    const things = rule ? find(rule.selector) : keys.flatMap((key) => findFor(key));
    outlines.show(things.filter((el) => unplugShown(el) && isSomething(el)), what.as || "plain");
  }

  function hangUp() {
    port = null;
    clearTimeout(timer);
    clearTimeout(settling);
    show(null);
    page.watch(picking);
  }

  // ── For the picker ──

  let picking = false;
  let known = { at: -Infinity, list: [] };

  // What the switches that are off would hide here. The picker asks whenever
  // the pointer moves, so an answer is good for half a second.
  function knownThings() {
    if (performance.now() - known.at > 500) {
      const off = Object.keys(selectors).filter((key) => selectors[key].hides && !page.isOn(key));
      known = { at: performance.now(), list: off.map((key) => ({ key, elements: findFor(key, "whole").filter(unplugShown) })) };
    }
    return known.list;
  }

  // The switch that hides this very thing, or something around or inside it
  // that's hardly bigger or smaller: { key, elements }. The closest fit wins.
  function switchFor(el) {
    const own = unplugArea(el);
    let best = null;
    let closest = 1.2;
    for (const it of knownThings()) {
      for (const e of it.elements) {
        if (e !== el && !e.contains(el) && !el.contains(e)) continue;
        const other = unplugArea(e);
        const fit = Math.max(own, other) / Math.min(own, other);
        if (fit > closest || (best && fit === closest) || !(own && other)) continue;
        closest = fit;
        best = it;
      }
    }
    return best;
  }

  browser.runtime.onConnect.addListener((p) => {
    if (p.name !== "unplug:popup" || !page.inFront()) return;
    if (port) port.disconnect();
    port = p;
    p.onDisconnect.addListener(() => {
      if (port === p) hangUp();
    });
    p.onMessage.addListener((msg) => {
      if (port !== p || !msg) return;
      if (unplugIsPlainObject(msg.selectors)) {
        selectors = msg.selectors;
        known.at = -Infinity;
        page.watch(true);
        report();
      }
      if ("show" in msg) show(msg.show);
    });
  });

  return {
    inFront: page.inFront,
    // A setting changed, or the page did: count again, at most once a second.
    refresh() {
      if (port && !timer) timer = setTimeout(report, 1000);
    },
    switchFor,
    // The picker needs the marks as much as the popup does, and outlives it.
    picking(on) {
      picking = on;
      page.watch(on || !!port);
    },
  };
}
