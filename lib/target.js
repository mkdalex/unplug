/**
 * Unplug - Aiming the picker
 *
 * Works out what someone pointing at the page means, and writes a CSS
 * selector that finds it again tomorrow - and nothing else. A selector that's
 * too loose takes other things with it, often on pages that aren't open right
 * now, where nobody can connect it to a click made last week. So whenever
 * there's a doubt, this picks the smaller thing.
 *
 *   unplugTarget.aim(x, y)     what's being pointed at: { el, inner, sealed }
 *   unplugTarget.steps(el, hasSwitch)   the sizes worth offering, smallest first
 *   unplugTarget.startAt(sizes, hasSwitch)   which of those to start with
 *   unplugTarget.standsAlone(el)   whether it has a name of its own
 *   unplugTarget.options(el)   { only, all }, each { selector, tier, elements }
 *   unplugTarget.name(el)      what to call it: { text, quoted }
 *
 * A tier says how long a selector is likely to last: 1 and 2 go by names a
 * person gave things, 4 by position. (Rules saved by older versions can have a
 * 3: a class name, whatever it looked like.)
 */

/* exported unplugTarget */

const unplugTarget = (function () {
  "use strict";

  // ── Names worth trusting ─────────────────────────────────────────────────────

  // Whether a name was chosen by a person, and so is likely to last.
  // "video-title" and "AppTabBar_Home_Link" were; "css-175oi2r", "ember482" and
  // "t3_1abc9d" came out of a build step or a database.
  function steadyName(name) {
    if (!name || name.length > 60 || !/[a-z]{3}/i.test(name) || name.includes(":")) return false;
    if (/^(css|r|sc|jss|emotion|svelte)-[a-z0-9]+$/i.test(name)) return false;
    const words = name.split(/[^A-Za-z0-9]+|(?<=[a-z])(?=[A-Z])/).filter(Boolean);
    // Letters and digits run together, or a long number.
    if (words.some((w) => (/\d/.test(w) && /[a-z]/i.test(w) && w.length > 3) || /^\d{3,}$/.test(w))) return false;
    // Random letters change case every step, which makes for very short words.
    const letters = words.filter((w) => /^[a-z]+$/i.test(w));
    return letters.length > 0 && letters.join("").length / letters.length >= 3;
  }

  // Whether an address names a part of the site ("/feed/subscriptions") rather
  // than a post, a video or a person.
  function steadyPath(href, base) {
    let url;
    try {
      url = new URL(href, base);
    } catch (e) {
      return false;
    }
    if (url.origin !== new URL(base).origin) return false;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length > 4 || !parts.every((p) => /^[a-z]{1,2}$/.test(p) || (/^[a-z]/i.test(p) && steadyName(p)))) return false;
    // "/playlist?list=WL" is Watch later; longer values are ids and searches.
    // (Not searchParams.values(): that's empty in Firefox, for an extension.)
    return [...url.searchParams].every(([, value]) => value.length <= 3);
  }

  // A value as a CSS string: quotes and backslashes escaped, control characters
  // as code points. A raw newline would end the string and break the selector.
  function cssString(value) {
    const safe = String(value).replace(/[\0-\x1f\x7f"\\]/g, (ch) => {
      if (ch === '"' || ch === "\\") return "\\" + ch;
      return ch === "\0" ? "\\fffd " : "\\" + ch.charCodeAt(0).toString(16) + " ";
    });
    return '"' + safe + '"';
  }

  // Posts, videos and comments. The links and labels in here belong to whatever
  // is showing at the moment, so they say nothing about which part of the site
  // something is.
  const CONTENT =
    'article, [role="article"], [data-testid="cellInnerDiv"], ytd-rich-item-renderer, ytd-video-renderer, ' +
    "ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer, yt-lockup-view-model, " +
    "ytm-shorts-lockup-view-model, ytd-comment-thread-renderer, ytd-comment-view-model, shreddit-post, shreddit-comment";

  const inContent = (el) => !!el.closest(CONTENT);

  // Class names that say how something looks rather than what it is.
  const LOOKS =
    /^-?(m|p)[trblxyse]?$|^(w|h|size|min|max|gap|space|flex|grid|col|row|order|basis|grow|shrink|items|justify|content|self|place|block|inline|hidden|table|relative|absolute|fixed|sticky|static|top|right|bottom|left|inset|z|overflow|overscroll|truncate|text|font|leading|tracking|whitespace|break|list|underline|uppercase|lowercase|capitalize|italic|bg|border|rounded|shadow|opacity|ring|outline|fill|stroke|cursor|select|pointer|transition|duration|ease|animate|transform|scale|rotate|translate|sr|not|group|peer|object|aspect|float|clear|visible|invisible|isolate|box|align|style|sm|md|lg|xl|xs|hover|focus|active|disabled|dark|light|bold|medium|small|large)$/;

  function meaningfulClass(el) {
    const found = Array.from(el.classList).filter((c) => {
      if (!steadyName(c) || LOOKS.test(c.split("-")[0])) return false;
      // YouTube tags everything in a component with the component's name.
      return !(c.includes("-") && (c === el.localName || el.closest(CSS.escape(c))));
    });
    return found.sort((a, b) => b.length - a.length)[0] || null;
  }

  // Tags that say what something is, inside a component.
  const TELLING = /^(h[1-6]|header|footer|nav|aside|video|form|time|textarea|table)$/;

  // What kind of thing an element is. `loose` names aren't unique on these
  // sites - YouTube has dozens of #contents - so they need tying to a place.
  function kindName(el) {
    const testid = el.getAttribute("data-testid");
    if (steadyName(testid)) return { css: "[data-testid=" + cssString(testid) + "]", tier: 1 };
    if (steadyName(el.id)) return { css: "#" + CSS.escape(el.id), tier: 1, loose: true };
    if (el.localName.includes("-")) return { css: el.localName, tier: 2 };
    const cls = meaningfulClass(el);
    if (cls) return { css: el.localName + "." + CSS.escape(cls), tier: 2, loose: true };
    return TELLING.test(el.localName) ? { css: el.localName, tier: 2, loose: true } : null;
  }

  // Which one it is, among others of its kind: a button by its label, a link by
  // where it goes. Labels with digits are counts and times, and a link's label
  // is only as good as its address.
  function ownMark(el) {
    const href = el.localName === "a" && el.getAttribute("href");
    if (href) return steadyPath(href, location.href) ? "[href=" + cssString(href) + "]" : null;
    const label = el.getAttribute("aria-label");
    return label && label.length <= 60 && !/\d/.test(label) ? "[aria-label=" + cssString(label) + "]" : null;
  }

  const labelled = (el) => {
    const mark = ownMark(el);
    if (!mark) return null;
    const css = el.localName + mark;
    // In a post, a label that appears once names the post ("Follow Jane Doe");
    // one that keeps coming back names the button ("Comment").
    if (inContent(el) && document.querySelectorAll(css).length < 2) return null;
    return { css, tier: 2 };
  };

  // What to call an element when it's the place something else is in: a
  // component goes by its tag there, which is steadier than any id it has.
  const placeName = (el) => (el.localName.includes("-") ? { css: el.localName, tier: 2 } : kindName(el) || labelled(el));

  // Failing all else: where it sits inside the nearest thing with a name.
  function positionName(el) {
    const path = [];
    for (let e = el, p = el.parentElement; p && path.length < 4; e = p, p = p.parentElement) {
      const same = Array.prototype.filter.call(p.children, (c) => c.localName === e.localName);
      path.unshift(e.localName + (same.length > 1 ? ":nth-of-type(" + (same.indexOf(e) + 1) + ")" : ""));
      const name = placeName(p);
      if (name) return { css: name.css + " > " + path.join(" > "), tier: 4, loose: true, from: p };
    }
    return null;
  }

  // ── Selectors ────────────────────────────────────────────────────────────────

  const shownMatches = (css) => Array.prototype.filter.call(document.querySelectorAll(css), unplugShown);

  // The components an element sits in. Two matches in different ones are
  // different things, whatever they're called.
  function homeOf(el) {
    const path = [];
    for (let p = el.parentElement; p; p = p.parentElement) if (p.localName.includes("-")) path.push(p.localName);
    return path.join(" ");
  }

  // Everything of the same kind as `el`, in the same kind of place.
  function likeIt(el) {
    let name = kindName(el);
    // On sites that generate their class names a button's label is the best
    // description of it there is.
    if (!name || name.loose || (inContent(el) && el.localName === "button")) name = labelled(el) || name;
    name = name || positionName(el);
    if (!name) return null;

    const start = (name.from || el).parentElement;
    const home = homeOf(el);
    const strangers = (found) => found.filter((e) => homeOf(e) !== home).length;
    let { css, tier } = name;
    let elements = shownMatches(css);
    let ties = 0;

    // Ties it to what it's in: the component, and what that component is in.
    // The same small ones turn up all over a site, and this page only shows
    // some of the places. More than that only if things from elsewhere still
    // match.
    function tie(wanted, solidOnly) {
      for (let p = start; p && p !== document.body && ties < 4; p = p.parentElement) {
        if (ties >= wanted && !strangers(elements)) return;
        const scope = placeName(p);
        // The app's outermost element is around everything there is.
        if (!scope || p.parentElement === document.body || (solidOnly && scope.loose)) continue;
        const next = scope.css + (p === start && !ties ? " > " : " ") + css;
        const found = shownMatches(next);
        if (!found.includes(el) || (ties >= wanted && strangers(found) === strangers(elements))) continue;
        css = next;
        elements = found;
        tier = Math.max(tier, scope.tier);
        ties++;
      }
    }
    tie(name.loose ? 2 : name.tier === 1 ? 0 : 1, true);
    if (!ties && name.loose) tie(1, false); // no components on this site
    return elements.includes(el) ? { selector: css, tier, elements } : null;
  }

  // `all` cut down to this one element, or null if nothing lasting sets it
  // apart. In a post or a video that's as it should be: "only this one" would
  // be about something that's gone tomorrow.
  function onlyIt(el, all) {
    if (inContent(el)) return null;
    const marks = [[ownMark(el), 2]];
    for (const inner of el.querySelectorAll("a[href], button, [role]")) {
      const mark = ownMark(inner);
      if (mark) {
        marks.push([":has(" + mark + ")", 2]);
        break;
      }
    }
    const same = Array.prototype.filter.call(el.parentElement.children, (c) => c.localName === el.localName);
    marks.push([":nth-of-type(" + (same.indexOf(el) + 1) + ")", 4]);

    for (const [mark, tier] of marks) {
      if (!mark || all.selector.includes(mark)) continue;
      const elements = shownMatches(all.selector + mark);
      if (elements.length === 1 && elements[0] === el) {
        return { selector: all.selector + mark, tier: Math.max(all.tier, tier), elements };
      }
    }
    return null;
  }

  function options(el) {
    const all = likeIt(el);
    if (!all) return null;
    if (all.elements.length === 1) return { only: all, all: null };
    return { only: onlyIt(el, all), all };
  }

  // ── What's being pointed at ──────────────────────────────────────────────────

  // Sites stretch an empty link over a whole post to make all of it clickable.
  // Pointing at the title underneath doesn't mean that link.
  function isEmptyOverlay(el) {
    if (el.shadowRoot || el.childElementCount || el.textContent.trim()) return false;
    if (/^(img|svg|video|canvas|input|textarea|select|button|iframe)$/.test(el.localName)) return false;
    const s = getComputedStyle(el);
    return s.backgroundImage === "none" && /, 0\)$|transparent/.test(s.backgroundColor);
  }

  function aim(x, y) {
    const stack = document.elementsFromPoint(x, y);
    if (!stack.length || stack[0].closest("[data-unplug-ui]")) return null;
    const el = stack.find((e) => !isEmptyOverlay(e)) || stack[0];
    if (el === document.documentElement || el === document.body) return null;

    // Reddit and YouTube keep some components' insides in a shadow root, where
    // no selector gets: it's the whole component or nothing. `inner` is what's
    // really under the pointer.
    let inner = el;
    while (inner && inner.shadowRoot) {
      const deeper = inner.shadowRoot.elementFromPoint(x, y);
      if (!deeper || deeper === inner) break;
      inner = deeper;
    }
    return { el, inner, sealed: inner !== el && unplugArea(inner) * 3 < unplugArea(el) };
  }

  const CONTROL =
    'a[href], button, input, select, textarea, summary, label, [role="button"], [role="link"], [role="tab"], ' +
    '[role="menuitem"], [role="switch"], [role="checkbox"], [role="option"]';

  // Pointing at a button's icon means the button, and at a bold word the text
  // it's in.
  function wholeThing(el) {
    const svg = el.closest("svg");
    if (svg) el = svg;
    const control = el.closest(CONTROL);
    // A link around a whole post is a control too, but not what's meant.
    if (control && (unplugArea(control) <= 40000 || unplugArea(control) <= unplugArea(el) * 1.5)) return control;
    while (getComputedStyle(el).display === "inline" && el.parentElement !== document.body) el = el.parentElement;
    return el;
  }

  // Holds more of the same on another page, even if there's just one now.
  const COLLECTION = /(s|list|group|container|menu|bar|row|grid|feed|column)$/i;

  // The outermost wrapper that holds just this and is about its size: hiding
  // that leaves no gap behind. An empty sibling counts as something else in
  // there, since on another page it may not be empty.
  function withoutGap(el) {
    let best = el;
    for (let e = el, p = el.parentElement; p && p !== document.body; e = p, p = p.parentElement) {
      if (unplugArea(p) > unplugArea(el) * 1.2 + 1) break;
      const others = Array.prototype.some.call(p.children, (c) => {
        if (c === e || /^(script|style|template|link|meta|noscript|dom-if|dom-repeat)$/.test(c.localName)) return false;
        return !/absolute|fixed/.test(getComputedStyle(c).position);
      });
      if (others || COLLECTION.test(p.id || p.getAttribute("data-testid") || "")) break;
      const name = kindName(p) || labelled(p);
      if (name && name.tier <= ((kindName(best) || labelled(best) || { tier: 5 }).tier)) best = p;
    }
    return best;
  }

  // What's being pointed at first, then each bigger thing around it that looks
  // different and can be told apart, or that Unplug has a switch for: on the
  // rebuilt X a post has no name of any kind.
  function steps(el, hasSwitch) {
    const found = [];
    let last = 0;
    for (let e = wholeThing(el); e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (unplugArea(e) <= last * 1.2 + 1) continue;
      const pick = withoutGap(e);
      if (found.includes(pick) || !(kindName(pick) || labelled(pick) || positionName(pick) || hasSwitch(pick))) continue;
      found.push(pick);
      last = unplugArea(pick);
      e = pick;
    }
    return found;
  }

  // Whether it's a thing by itself, like a menu's entry, and not just a part of
  // what's around it.
  const standsAlone = (el) => !!ownMark(el) && !inContent(el);

  // The smallest, unless it's part of something Unplug has a switch for:
  // pointing at an ad's headline means the ad, and at the title of a box the
  // box. But not at a button that stands alone, or at some part of something
  // as big as a feed.
  function startAt(sizes, hasSwitch) {
    const first = sizes[0];
    const most = standsAlone(first) ? unplugArea(first) * 2.5 : (innerWidth * innerHeight) / 2;
    return Math.max(0, sizes.findIndex((el) => (el === first || unplugArea(el) <= most) && hasSwitch(el)));
  }

  // What you'd call it: the words you can see - for something big, its title or
  // the first few things in it - or what a screen reader would say.
  function name(el) {
    const tidy = (s) => (s || "").replace(/\s+/g, " ").trim();
    const said = (e) => (e ? tidy(e.getAttribute("aria-label") || e.getAttribute("title") || e.alt || e.placeholder) : "");
    // "8:02" and "15K" are written on things, but aren't what they're called.
    const lines = (e) => (e ? (e.innerText || "").split("\n").map(tidy).filter((s) => /\p{L}{2}/u.test(s)) : []);
    const first = (css) => (el.matches(css) ? el : el.querySelector(css));
    const isMostly = (css) => !!first(css) && unplugArea(first(css)) * 2 > unplugArea(el);
    const just = (text) => ({ quoted: false, text });

    if (isMostly("video")) return just("video");
    const seen = lines(el);
    let text = seen.length > 3 ? lines(el.querySelector("h1, h2, h3, h4, [role=heading]"))[0] : "";
    if (!text && isMostly("img")) {
      text = said(el); // not the words on top of it: "LIVE", "Now playing"
      if (!text) return just("picture");
    }
    text = text || (seen.length > 3 ? seen.slice(0, 5).join(", ") : seen[0]) || said(el) || said(el.querySelector("[aria-label], [title], img[alt]"));
    if (text) return { quoted: true, text: text.length > 40 ? text.slice(0, 39).trimEnd() + "…" : text };
    if (first("button, [role=button]")) return just("button");
    return just(first("img, svg, canvas, video") ? "picture" : "part of the page");
  }

  return { aim, steps, startAt, standsAlone, options, name, steadyName, steadyPath, cssString };
})();
