/**
 * Unplug - Element Picker
 *
 * Point at anything, click it, and it's gone from the site for good. While
 * you point, the outline shows exactly what a click will take; after the
 * click, everything that would go with it is outlined too, before anything
 * is saved.
 *
 * lib/target.js decides what's meant and writes the selector, lib/picked.js
 * keeps the rules. This is the part you see.
 */

(function () {
  "use strict";

  if (!unplugPicked.site) return;

  const CSS_TEXT = `
.bar {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  box-sizing: border-box; width: max-content; max-width: min(660px, calc(100vw - 24px));
  padding: 14px 16px; border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, .14); background: #17181d; color: #f4f4f7;
  box-shadow: 0 14px 44px rgba(0, 0, 0, .5);
  font: 400 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  text-align: left;
}
.bar.top { bottom: auto; top: 24px; }
.bar.live { pointer-events: auto; }
.what { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.note { margin-top: 2px; font-size: 13px; color: #b4b6c2; }
.note.warn { color: #f3ba74; }
.row, .side { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.row { justify-content: space-between; column-gap: 20px; margin-top: 12px; }
button {
  height: 36px; padding: 0 14px; border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, .18); background: transparent; color: inherit;
  font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer;
}
button:hover { background: rgba(255, 255, 255, .08); }
button:disabled { opacity: .35; cursor: default; background: transparent; }
button:focus-visible { outline: 2px solid #98a2ff; outline-offset: 2px; }
.seg { display: flex; }
.seg button { border-radius: 0; margin-left: -1px; }
.seg button:first-child { border-radius: 10px 0 0 10px; margin-left: 0; }
.seg button:last-child { border-radius: 0 10px 10px 0; }
.seg button[aria-pressed="true"] { background: #f4f4f7; border-color: #f4f4f7; color: #17181d; }
.main { background: #5b69f0; border-color: #5b69f0; color: #fff; font-weight: 600; }
.main:hover { background: #6b78f5; }
kbd { font: inherit; font-size: 12px; opacity: .7; margin-left: 6px; }
.toast { display: flex; align-items: center; gap: 14px; padding: 10px 10px 10px 16px; pointer-events: auto; }
.toast button { border-color: transparent; color: #a9b2ff; }
`;

  let layer = null;
  let bar = null;
  let outlines = null;
  let sizes = []; // once something is chosen: it, then the bigger things around it
  let size = 0;
  let options = null; // what hiding this size could mean: { only, all }
  let which = "only";
  let sealed = false;
  let pointer = null;
  let frame = 0;

  const choice = () => options[which];

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function button(id, text, onClick, { cls = "", key = "", disabled = false, pressed } = {}) {
    const b = el("button", cls, text);
    b.type = "button";
    b.dataset.id = id;
    b.disabled = disabled;
    if (key) b.appendChild(el("kbd", "", key));
    if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
    b.addEventListener("click", (e) => {
      if (e.isTrusted) onClick();
    });
    return b;
  }

  // ── The bar ──
  //
  // Stays in one place while you try sizes, so the buttons don't move away
  // from under the pointer - at the bottom, or at the top when the thing
  // being hidden is down there.

  function dock(rect) {
    const height = bar.offsetHeight + 48;
    const coversBottom = rect.bottom > innerHeight - height;
    const coversTop = rect.top < height;
    if (coversBottom !== coversTop) bar.classList.toggle("top", coversBottom);
  }

  function showHint() {
    bar.className = "bar";
    bar.setAttribute("role", "status");
    bar.replaceChildren(el("div", "what", "Click what you want gone"), el("div", "note", "Esc to cancel"));
  }

  const quote = (called) => (called.quoted ? "“" + called.text + "”" : "this " + called.text);

  function title() {
    const called = quote(unplugTarget.name(sizes[size]));
    return which === "all" ? `Hide all ${options.all.elements.length} like ${called}?` : `Hide ${called}?`;
  }

  // Everything on screen that would go, as a share of the window.
  function shareOfScreen() {
    let seen = 0;
    for (const e of unplugOutermost(choice().elements)) {
      const r = unplugRect(e);
      seen += Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    }
    return seen / (innerWidth * innerHeight);
  }

  function note() {
    const site = unplugPicked.site.label;
    if (sealed && size === 0) return { warn: true, text: site + " seals off what's inside this, so it's all of it or nothing." };
    if (shareOfScreen() > 0.6) return { warn: true, text: "That's most of what you're looking at." };
    if (choice().tier >= 4) return { warn: true, text: `${site} gives this no name of its own, so it could come back when they change things.` };
    return { warn: false, text: `Goes from every page on ${site}. Bring it back any time from the Unplug button.` };
  }

  function render() {
    const n = note();
    // Someone going by keyboard keeps their place; after a mouse click, Enter
    // still means "Hide".
    const focused = layer.root.querySelector("button:focus-visible");
    const place = focused ? focused.dataset.id : "";
    const row = el("div", "row");
    const sizing = el("div", "side");
    const end = el("div", "side");
    if (options.all && options.only) {
      const seg = el("div", "seg");
      seg.setAttribute("role", "group");
      seg.setAttribute("aria-label", "How many");
      seg.append(
        button("only", "Only this", () => pickWhich("only"), { pressed: which === "only" }),
        button("all", `All ${options.all.elements.length} like it`, () => pickWhich("all"), { pressed: which === "all" })
      );
      sizing.appendChild(seg);
    }
    sizing.append(
      button("smaller", "Smaller", () => resize(-1), { disabled: size === 0, key: "↓" }),
      button("bigger", "Bigger", () => resize(1), { disabled: size === sizes.length - 1, key: "↑" })
    );
    end.append(
      button("cancel", "Cancel", stop, { key: "Esc" }),
      button("hide", "Hide", save, { cls: "main", key: "↵" })
    );
    row.append(sizing, end);
    bar.classList.add("live");
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", "Hide something on this page");
    const what = el("div", "what", title());
    what.setAttribute("aria-live", "polite");
    bar.replaceChildren(what, el("div", "note" + (n.warn ? " warn" : ""), n.text), row);
    const again = place && bar.querySelector(`button[data-id="${place}"]:enabled`);
    if (again) again.focus();
    outlines.show(choice().elements);
    dock(unplugRect(sizes[size]));
  }

  // ── Aiming, choosing, saving ──

  function start() {
    if (layer) return;
    dismissToast();
    layer = unplugLayer(CSS_TEXT);
    bar = el("div");
    layer.root.appendChild(bar);
    outlines = unplugOutlines("pick");
    showHint();
    for (const [type, fn] of LISTENERS) window.addEventListener(type, fn, true);
  }

  function stop() {
    if (!layer) return;
    for (const [type, fn] of LISTENERS) window.removeEventListener(type, fn, true);
    cancelAnimationFrame(frame);
    frame = 0;
    outlines.clear();
    layer.remove();
    layer = bar = outlines = options = pointer = null;
    sizes = [];
  }

  // The outline follows the pointer and shows what a click would choose.
  function aim() {
    frame = 0;
    if (!layer || sizes.length) return;
    const aimed = unplugTarget.aim(pointer.x, pointer.y);
    const target = aimed && unplugTarget.steps(aimed.el)[0];
    outlines.show(target ? [target] : []);
    dock({ top: pointer.y - 8, bottom: pointer.y + 8 });
  }

  function choose(x, y) {
    const aimed = unplugTarget.aim(x, y);
    const found = aimed ? unplugTarget.steps(aimed.el) : [];
    if (!found.length) return;
    sizes = found;
    sealed = aimed.sealed;
    setSize(0);
  }

  function setSize(to) {
    size = to;
    options = unplugTarget.options(sizes[size]);
    if (!options) {
      // Can't be told apart after all: the next size up can.
      sizes.splice(size, 1);
      if (!sizes.length) return showHint();
      return setSize(Math.min(size, sizes.length - 1));
    }
    which = options.only ? "only" : "all";
    render();
  }

  function resize(by) {
    if (!sizes[size].isConnected) return stop(); // the page moved on
    if (sizes[size + by]) setSize(size + by);
  }

  function pickWhich(to) {
    if (!options.only || !options.all) return;
    which = to;
    render();
  }

  function save() {
    if (!sizes.length || !sizes[size].isConnected) return stop();
    const called = unplugTarget.name(sizes[size]);
    const label = (which === "all" ? "All like " : "") + (called.quoted && which === "all" ? "“" + called.text + "”" : called.text);
    const rule = {
      id: crypto.randomUUID(),
      selector: choice().selector,
      tier: choice().tier,
      label: label[0].toUpperCase() + label.slice(1),
      enabled: true,
      createdAt: Date.now(),
    };
    const done = which === "all" ? `Hid all ${choice().elements.length} like ${quote(called)}` : `Hid ${quote(called)}`;
    stop();
    unplugPicked.add(rule).then(
      () => toast(done, "Undo", () => unplugPicked.remove(rule.id).catch(() => toast("That couldn't be undone. You can remove it from the Unplug button."))),
      () => toast("That couldn't be saved. Reload the page and try again.")
    );
  }

  // ── Undo ──
  //
  // Right where it happened: much cheaper than finding the rule in a list.

  let toastLayer = null;
  let toastTimer = null;

  function toast(text, action, run) {
    dismissToast();
    toastLayer = unplugLayer(CSS_TEXT);
    const box = el("div", "bar toast");
    box.setAttribute("role", "status");
    box.appendChild(el("span", "", text));
    if (action) {
      box.appendChild(
        button("action", action, () => {
          dismissToast();
          run();
        })
      );
    }
    toastLayer.root.appendChild(box);
    toastTimer = setTimeout(dismissToast, 8000);
  }

  function dismissToast() {
    clearTimeout(toastTimer);
    if (toastLayer) toastLayer.remove();
    toastLayer = null;
  }

  // ── Input ──
  //
  // Only what the user really does counts: a page can make up events, and
  // must not be able to hide things or confirm a choice.

  const inOwnUi = (e) => e.target instanceof Element && !!e.target.closest("[data-unplug-ui]");

  function swallow(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  function onMove(e) {
    if (!e.isTrusted || inOwnUi(e)) return;
    pointer = { x: e.clientX, y: e.clientY };
    if (!sizes.length && !frame) frame = requestAnimationFrame(aim);
  }

  function onClick(e) {
    if (!e.isTrusted || inOwnUi(e)) return;
    swallow(e);
    choose(e.clientX, e.clientY);
  }

  function onPress(e) {
    if (e.isTrusted && !inOwnUi(e)) swallow(e);
  }

  const KEYS = {
    Escape: stop,
    Enter: save,
    ArrowUp: () => resize(1),
    ArrowDown: () => resize(-1),
    ArrowLeft: () => pickWhich("only"),
    ArrowRight: () => pickWhich("all"),
  };

  function onKey(e) {
    if (!e.isTrusted || !Object.hasOwn(KEYS, e.key)) return;
    if (!sizes.length && e.key !== "Escape") return;
    // On one of the bar's own buttons, Enter presses that button.
    if (e.key === "Enter" && layer.root.querySelector("button:focus-visible")) return;
    swallow(e);
    KEYS[e.key]();
  }

  const LISTENERS = [
    ["pointermove", onMove],
    ["click", onClick],
    ["keydown", onKey],
    ["mousedown", onPress],
    ["pointerdown", onPress],
    ["mouseup", onPress],
    ["pointerup", onPress],
    ["auxclick", onPress],
    ["contextmenu", onPress],
  ];

  // The popup starts it. Answered through sendResponse: returning a promise
  // only works in Firefox and recent Chrome.
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== "unplug:enter-pick-mode") return false;
    start();
    sendResponse({ ok: true });
    return false;
  });
})();
