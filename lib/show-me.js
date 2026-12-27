/**
 * Unplug - Show me
 *
 * The page's answer to "what does this button do?". While the popup is open
 * it holds a port to this script, which tells it how many things each switch
 * hides on this page, and outlines them while you point at the switch. What's
 * hidden comes back for as long as you're pointing at it.
 *
 *   popup -> page   { selectors: { key: { css, hides } } }   first, and once
 *                   { show: { keys, as } }, { show: { rule } } or { show: null }
 *                   `as` is what they're after, for the colour
 *   page -> popup   { counts: { key: n }, rules: { id: n }, total,
 *                     broken: [key], settled, lang }
 *                   `broken` are switches whose script gave up on this page,
 *                   `settled` is whether it has had the time to fill up
 *
 * `page` is what lib/site-runtime.js lends it:
 *   everything(fn)   runs fn with nothing hidden, and hides it all again
 *                    before the browser gets to draw. fn may only ask about
 *                    style: asking for sizes would lay the page out twice.
 *   isOn(key), isPaused()   how things are, whatever is being revealed
 *   isIdle(key)      whether what it hides only gets found while it's on
 *   broken()         switches whose script failed here
 *   age()            how long the page has been at this address, in ms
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
      return Array.from(document.querySelectorAll(css));
    } catch (e) {
      return [];
    }
  };

  // An empty placeholder isn't something you'd notice was gone.
  const MEDIA = "img, svg, video, canvas, iframe, button, input";
  const isSomething = (el) => el.matches(MEDIA) || !!el.textContent.trim() || !!el.querySelector(MEDIA) || !!el.shadowRoot;

  function survey() {
    const counts = {};
    const rules = {};
    const gone = [];
    page.everything(() => {
      const present = (css) => unplugOutermost(find(css)).filter((el) => unplugShown(el) && isSomething(el));
      for (const key of Object.keys(selectors)) {
        const here = present(selectors[key].css);
        // Nothing found, but nobody looked: no answer beats a wrong one.
        if (!here.length && page.isIdle(key)) continue;
        counts[key] = here.length;
        if (selectors[key].hides && page.isOn(key)) gone.push(...here);
      }
      for (const rule of unplugPicked.list()) {
        const here = present(rule.selector);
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
    port.postMessage(Object.assign(survey(), { broken: page.broken(), settled, lang: document.documentElement.lang }));
  }

  function show(what) {
    const keys = ((what && what.keys) || []).filter((k) => selectors[k]);
    const rule = unplugPicked.list().find((r) => what && r.id === what.rule);
    page.reveal(keys);
    unplugPicked.reveal(rule ? rule.id : null);
    const css = rule ? rule.selector : keys.map((k) => selectors[k].css).join(", ");
    if (!css) {
      if (outlines) outlines.clear();
      outlines = null;
      return;
    }
    outlines = outlines || unplugOutlines();
    outlines.show(find(css).filter(unplugShown), what.as || "plain");
  }

  function hangUp() {
    port = null;
    clearTimeout(timer);
    clearTimeout(settling);
    show(null);
    page.watch(false);
  }

  browser.runtime.onConnect.addListener((p) => {
    if (p.name !== "unplug:popup") return;
    if (port) port.disconnect();
    port = p;
    p.onDisconnect.addListener(() => {
      if (port === p) hangUp();
    });
    p.onMessage.addListener((msg) => {
      if (port !== p || !msg) return;
      if (unplugIsPlainObject(msg.selectors)) {
        selectors = msg.selectors;
        page.watch(true);
        report();
      }
      if ("show" in msg) show(msg.show);
    });
  });

  return {
    // A setting changed, or the page did: count again, at most once a second.
    refresh() {
      if (port && !timer) timer = setTimeout(report, 1000);
    },
  };
}
