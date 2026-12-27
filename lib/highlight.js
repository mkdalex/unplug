/**
 * Unplug - Drawing on the page
 *
 * What the picker and "show me" share: a layer above the page for Unplug's
 * own UI, and boxes around things without touching the things themselves. An
 * `outline` on the site's elements would ignore rounded corners, get cut off
 * by scrolling containers, and be a change to the site's own markup.
 */

/* exported unplugLayer, unplugOutlines, unplugRect, unplugShown, unplugOutermost */

// The shadow root is closed, so the site's styles can't change what's in here
// and its scripts can't press the buttons. Clicks in it stay in it: to a site,
// one outside its open menu would mean "close the menu".
function unplugLayer(css) {
  const host = document.createElement("div");
  host.setAttribute("data-unplug-ui", "");
  for (const [prop, value] of [
    ["all", "initial"],
    ["position", "fixed"],
    ["inset", "0"],
    ["z-index", "2147483647"],
    ["pointer-events", "none"],
  ]) {
    host.style.setProperty(prop, value, "important");
  }
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = css;
  root.appendChild(style);
  for (const type of ["click", "mousedown", "mouseup", "pointerdown", "pointerup"]) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  document.documentElement.appendChild(host);
  return { root, remove: () => host.remove() };
}

// Where an element is on screen. One with display: contents has no box of its
// own, so it's measured by what's inside.
function unplugRect(el) {
  const rect = el.getBoundingClientRect();
  if (rect.width || rect.height) return rect;
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
}

// Whether an element is on the page as far as the reader is concerned, on
// screen or further down. Goes by style alone, so it's safe to ask while
// lib/show-me.js has everything unhidden for a moment.
function unplugShown(el) {
  if (el.checkVisibility()) return true;
  return getComputedStyle(el).display === "contents" && Array.prototype.some.call(el.children, unplugShown);
}

// Drops elements that sit inside another one in the list.
function unplugOutermost(elements) {
  const all = new Set(elements);
  return Array.from(all).filter((el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (all.has(p)) return false;
    return true;
  });
}

const UNPLUG_OUTLINE_CSS = `
.box {
  position: fixed; box-sizing: border-box; border-radius: 6px;
  border: 2px solid var(--line); background: var(--fill);
}
.pick { --line: #7f8cff; --fill: rgba(111, 124, 255, .2); }
.show { --line: #ffc43d; --fill: rgba(255, 196, 61, .16); }
`;

// Boxes around whatever show() was last given, until clear(). `kind` is
// "pick" (about to be hidden) or "show" (what a switch is about).
function unplugOutlines(kind) {
  const MOST = 80; // a rule can match hundreds; only those on screen get a box
  let layer = null;
  let targets = [];
  let boxes = [];
  let frame = 0;

  function place() {
    let used = 0;
    for (const el of targets) {
      if (used === MOST) break;
      const r = unplugRect(el);
      if (!r.width || !r.height || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
      let box = boxes[used];
      if (!box) {
        box = document.createElement("div");
        box.className = "box " + kind;
        boxes.push(box);
        layer.root.appendChild(box);
      }
      box.style.cssText = `left:${r.left - 2}px;top:${r.top - 2}px;width:${r.width + 4}px;height:${r.height + 4}px`;
      used++;
    }
    for (const box of boxes.slice(used)) box.style.cssText = "display:none";
  }

  // Follows scrolling, pictures loading and anything else that moves things.
  function follow() {
    place();
    frame = requestAnimationFrame(follow);
  }

  return {
    show(elements) {
      targets = unplugOutermost(elements);
      if (!layer) layer = unplugLayer(UNPLUG_OUTLINE_CSS);
      place();
      if (!frame) frame = requestAnimationFrame(follow);
    },
    clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      targets = [];
      boxes = [];
      if (layer) layer.remove();
      layer = null;
    },
  };
}
