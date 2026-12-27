/**
 * Unplug - Calm card
 *
 * What takes a hidden feed's place. A blank page reads as "the site broke",
 * so instead there's a short note, a search box for whatever you came for, a
 * few places worth going and a way to see the feed for a few minutes.
 *
 *   unplugCalmCard({
 *     id,        // data-unplug-card value; the site CSS keys off it
 *     when,      // () => whether the card belongs on the page right now
 *     anchor,    // () => the element the card goes in front of
 *     title, text,
 *     search,    // { placeholder, url: (query) => url }
 *     links,     // [{ label, href }]
 *     peek,      // { key, minutes, label } - shows that setting's element
 *   })
 *
 * Returns { sync }, which lib/site-runtime.js calls after every scan to keep
 * the card where it belongs. Whether it's actually displayed is up to the
 * site's CSS, using the same conditions as the rule that hides the feed, so
 * the two can never disagree.
 *
 * Built in a shadow root, so the site's styles can't reach in. It takes the
 * site's font, and picks light or dark text from how bright the page behind
 * it is - inheriting the text colour doesn't work, since YouTube colours each
 * element separately and leaves the inherited colour black even in its dark
 * theme. No innerHTML anywhere: YouTube enforces Trusted Types.
 *
 * The shadow root is closed and the peek button only listens to real clicks,
 * so a page can't bring its own feed back by pressing the button itself.
 */

/* exported unplugCalmCard, unplugMarkSvg */

const UNPLUG_SVG_NS = "http://www.w3.org/2000/svg";

function unplugSvg(tag, attrs, children) {
  const el = document.createElementNS(UNPLUG_SVG_NS, tag);
  for (const k of Object.keys(attrs || {})) el.setAttribute(k, attrs[k]);
  for (const c of children || []) el.appendChild(c);
  return el;
}

// The extension icon, drawn small: a white plug on the indigo tile.
function unplugMarkSvg(size) {
  const id = "unplug-tile-" + Math.random().toString(36).slice(2, 8);
  return unplugSvg("svg", { viewBox: "0 0 128 128", width: String(size), height: String(size), "aria-hidden": "true", class: "mark" }, [
    unplugSvg("defs", {}, [
      unplugSvg("linearGradient", { id, x1: "12", y1: "6", x2: "116", y2: "122", gradientUnits: "userSpaceOnUse" }, [
        unplugSvg("stop", { offset: "0", "stop-color": "#7f8cff" }),
        unplugSvg("stop", { offset: "1", "stop-color": "#4a4ed8" }),
      ]),
    ]),
    unplugSvg("rect", { width: "128", height: "128", rx: "30", fill: "url(#" + id + ")" }),
    unplugSvg("g", { fill: "#fff" }, [
      unplugSvg("rect", { x: "43", y: "16", width: "13", height: "30", rx: "6.5" }),
      unplugSvg("rect", { x: "72", y: "16", width: "13", height: "30", rx: "6.5" }),
      unplugSvg("path", { d: "M33 42h62a5 5 0 0 1 5 5v7a36 36 0 0 1-72 0v-7a5 5 0 0 1 5-5z" }),
      unplugSvg("rect", { x: "57.5", y: "84", width: "13", height: "29", rx: "6.5" }),
    ]),
  ]);
}

const UNPLUG_CARD_CSS = `
*, *::before, *::after { box-sizing: border-box; }
.card { max-width: 560px; margin: 0 auto; text-align: center; font-family: inherit; color: inherit; }
.mark { display: block; margin: 0 auto 16px; border-radius: 10px; }
h2 { margin: 0; font-size: 22px; line-height: 1.25; font-weight: 600; letter-spacing: -0.01em; }
p { margin: 0; }
.text { margin-top: 6px; font-size: 14px; line-height: 1.45; color: color-mix(in srgb, currentColor 66%, transparent); }
form {
  display: flex; align-items: center; gap: 10px;
  height: 50px; margin: 24px 0 0; padding: 0 6px 0 18px;
  border-radius: 25px;
  border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
  background: color-mix(in srgb, currentColor 4%, transparent);
  transition: border-color .15s, box-shadow .15s;
}
form:focus-within { border-color: #6f7cff; box-shadow: 0 0 0 3px color-mix(in srgb, #6f7cff 30%, transparent); }
form svg { flex: none; opacity: .55; }
input {
  flex: 1; min-width: 0; height: 100%;
  border: 0; outline: 0; background: transparent;
  color: inherit; font: inherit; font-size: 15px;
}
input::placeholder { color: color-mix(in srgb, currentColor 52%, transparent); opacity: 1; }
input::-webkit-search-cancel-button { display: none; }
.go {
  flex: none; height: 38px; padding: 0 18px;
  border: 0; border-radius: 19px;
  background: #5463ec; color: #fff;
  font: inherit; font-size: 14px; font-weight: 600; cursor: pointer;
}
.go:hover { background: #4553df; }
ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
a {
  display: inline-block; padding: 8px 15px; border-radius: 18px;
  background: color-mix(in srgb, currentColor 7%, transparent);
  color: inherit; font-size: 13.5px; text-decoration: none;
}
a:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
.peek {
  margin: 28px 0 0; padding: 4px 6px; border: 0; background: none; cursor: pointer;
  color: color-mix(in srgb, currentColor 62%, transparent);
  font: inherit; font-size: 13px;
  text-decoration: underline; text-underline-offset: 3px;
  text-decoration-color: color-mix(in srgb, currentColor 30%, transparent);
}
.peek:hover { color: inherit; }
.by { margin-top: 14px; font-size: 11.5px; color: color-mix(in srgb, currentColor 45%, transparent); }
a:focus-visible, button:focus-visible { outline: 2px solid #6f7cff; outline-offset: 2px; }
@media (prefers-reduced-motion: no-preference) {
  .card { animation: unplug-in .4s ease-out; }
  @keyframes unplug-in { from { opacity: 0; transform: translateY(6px); } }
}
`;

// The colour behind an element: the first ancestor with a mostly opaque
// background, else the page's. Returns [r, g, b] or null.
function unplugBackdrop(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/.exec(getComputedStyle(e).backgroundColor);
    if (!m) continue;
    const alpha = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : Number(m[4]);
    if (alpha > 0.5) return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return null;
}

function unplugCalmCard(spec) {
  let host = null;
  let inkCheckedAt = 0;

  // Light text on a dark page, dark text on a light one. Re-checked now and
  // then, since the site's theme can be switched while the card is up.
  function paintInk() {
    const now = Date.now();
    if (now - inkCheckedAt < 1500) return;
    inkCheckedAt = now;
    const bg = unplugBackdrop(host.parentElement);
    const dark = bg ? 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] < 128 : matchMedia("(prefers-color-scheme: dark)").matches;
    const ink = dark ? "#f1f1f1" : "#0f0f0f";
    if (host.style.getPropertyValue("color") !== ink) host.style.setProperty("color", ink, "important");
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function build() {
    host = document.createElement("div");
    host.setAttribute("data-unplug-card", spec.id);
    // Unplug's own UI: the picker never offers it as something to hide.
    host.setAttribute("data-unplug-ui", "");
    // Layout goes on the element itself, marked important: the site's own
    // styles reach the host (YouTube's zeroed its padding) but not inline
    // important ones. Whether it's displayed at all stays with the site CSS.
    for (const [prop, value] of [
      ["box-sizing", "border-box"],
      ["width", "100%"],
      ["margin", "0"],
      ["padding", "clamp(28px, 10vh, 110px) 16px 48px"],
    ]) {
      host.style.setProperty(prop, value, "important");
    }
    const shadow = host.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = UNPLUG_CARD_CSS;

    const card = el("div", "card");
    card.setAttribute("role", "region");
    card.setAttribute("aria-label", spec.title);
    card.append(unplugMarkSvg(40), el("h2", "", spec.title));
    if (spec.text) card.appendChild(el("p", "text", spec.text));

    if (spec.search) {
      const form = document.createElement("form");
      form.setAttribute("role", "search");
      const input = document.createElement("input");
      input.type = "search";
      input.placeholder = spec.search.placeholder;
      input.setAttribute("aria-label", spec.search.placeholder);
      input.autocomplete = "off";
      // Keys typed here are for the box, not the site's keyboard shortcuts
      // ("/" jumping to its own search, "k" pausing a video). The shadow root
      // hides that this is a text field from the site's handlers.
      for (const type of ["keydown", "keypress", "keyup"]) {
        input.addEventListener(type, (e) => e.stopPropagation());
      }
      const go = el("button", "go", "Search");
      go.type = "submit";
      form.append(
        unplugSvg("svg", { viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "aria-hidden": "true" }, [
          unplugSvg("circle", { cx: "10.5", cy: "10.5", r: "6.5" }),
          unplugSvg("path", { d: "M15.5 15.5 20 20" }),
        ]),
        input,
        go
      );
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (q) location.assign(spec.search.url(q));
        else input.focus();
      });
      card.appendChild(form);
    }

    if (spec.links && spec.links.length) {
      const list = document.createElement("ul");
      for (const link of spec.links) {
        const li = document.createElement("li");
        const a = el("a", "", link.label);
        a.href = link.href;
        li.appendChild(a);
        list.appendChild(li);
      }
      card.appendChild(list);
    }

    if (spec.peek) {
      const peek = el("button", "peek", spec.peek.label);
      peek.type = "button";
      peek.addEventListener("click", (e) => {
        if (e.isTrusted && unplugAlive()) unplugSetPeek(spec.peek.key, spec.peek.minutes);
      });
      card.appendChild(peek);
    }

    card.appendChild(el("p", "by", "Hidden by Unplug"));
    shadow.append(style, card);
  }

  function sync() {
    const anchor = spec.when() ? spec.anchor() : null;
    if (!anchor || !anchor.parentNode) {
      if (host && host.isConnected) host.remove();
      return;
    }
    if (!host) build();
    if (host.parentNode !== anchor.parentNode || host.nextSibling !== anchor) {
      anchor.parentNode.insertBefore(host, anchor);
    }
    paintInk();
  }

  return { sync };
}
