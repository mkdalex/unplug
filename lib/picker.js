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
 *
 * Pointing at something Unplug has a switch for flips that switch instead. It
 * knows the other places the site puts the thing, and keeps working when the
 * site changes. `showMe` (lib/show-me.js) says which switch that is.
 */

/* exported unplugPicker */

function unplugPicker(showMe) {
  const CSS_TEXT = `
.bar {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  box-sizing: border-box; width: max-content; max-width: min(660px, calc(100vw - 24px));
  padding: 14px 16px; border-radius: 8px;
  border: 1.5px solid #5d5d58; background: #151513; color: #f3f3ef;
  box-shadow: 0 14px 44px rgba(0, 0, 0, .5);
  font: 400 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  text-align: left;
}
.bar.top { bottom: auto; top: 24px; }
.bar.live { pointer-events: auto; }
.what { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.note { margin-top: 2px; font-size: 13px; color: #b0b0a8; }
.note.warn { color: #ffc61a; }
.row, .side { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.row { justify-content: space-between; column-gap: 20px; margin-top: 12px; }
button {
  height: 36px; padding: 0 14px; border-radius: 6px;
  border: 1.5px solid #5d5d58; background: transparent; color: inherit;
  font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer;
}
button:hover { border-color: #f3f3ef; }
button:disabled { opacity: .35; cursor: default; border-color: #5d5d58; }
button:focus-visible { outline: 2px solid #f3f3ef; outline-offset: 2px; }
.seg { display: flex; }
.seg button { border-radius: 0; margin-left: -1.5px; }
.seg button:first-child { border-radius: 6px 0 0 6px; margin-left: 0; }
.seg button:last-child { border-radius: 0 6px 6px 0; }
.seg button[aria-pressed="true"], .main { background: #f3f3ef; border-color: #f3f3ef; color: #151513; }
.main { font-weight: 600; }
.main:hover { background: #fff; }
kbd { font: inherit; font-size: 12px; opacity: .7; margin-left: 6px; }
.toast { display: flex; align-items: center; gap: 14px; padding: 10px 10px 10px 16px; pointer-events: auto; }
.toast button { border-color: transparent; text-decoration: underline; text-underline-offset: 3px; }
`;

  let layer = null;
  let bar = null;
  let outlines = null;
  let sizes = []; // once something is chosen: it, then the bigger things around it
  let size = 0;
  let options = null; // what hiding this size could mean: { only, all }, where
                      // `all` has a `key` if it's one of Unplug's switches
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

  // A switch goes by the name it has in the popup.
  const settingOf = (key) => unplugPicked.site.settings.find((s) => s.key === key);
  const nameOf = (key) => "“" + settingOf(key).short.replace(/"/g, "") + "”";

  function title() {
    if (choice().key) return `Hide ${nameOf(choice().key)}?`;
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
    if (choice().key) {
      const hint = settingOf(choice().key).hint || "Bring it back any time from the Unplug button.";
      return { warn: false, text: "Unplug has a switch for this. " + hint };
    }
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
        button("all", options.all.key ? "All of " + nameOf(options.all.key) : `All ${options.all.elements.length} like it`, () => pickWhich("all"), { pressed: which === "all" })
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
    outlines.show(choice().elements, "pick");
    dock(unplugRect(sizes[size]));
  }

  // ── Aiming, choosing, saving ──

  function start() {
    if (layer) return;
    dismissToast();
    layer = unplugLayer(CSS_TEXT);
    bar = el("div");
    layer.root.appendChild(bar);
    outlines = unplugOutlines();
    showMe.picking(true);
    showHint();
    for (const [type, fn] of LISTENERS) window.addEventListener(type, fn, true);
    window.focus(); // or the keys could go to another frame
  }

  function stop() {
    if (!layer) return;
    for (const [type, fn] of LISTENERS) window.removeEventListener(type, fn, true);
    cancelAnimationFrame(frame);
    frame = 0;
    outlines.clear();
    showMe.picking(false);
    layer.remove();
    layer = bar = outlines = options = pointer = null;
    sizes = [];
  }

  // Something the site seals off that Unplug has a switch for all the same,
  // like the votes under a post on Reddit.
  function sealedSwitch({ el, inner }) {
    for (let e = inner; e && e !== el; e = unplugAround(e)) if (showMe.switchFor(e)) return e;
    return null;
  }

  function whatsAt(x, y) {
    const aimed = unplugTarget.aim(x, y);
    if (!aimed) return null;
    const found = unplugTarget.steps(aimed.el, showMe.switchFor);
    const inside = sealedSwitch(aimed);
    if (inside) return { found: [inside, ...found], first: 0, sealed: false };
    return found.length ? { found, first: unplugTarget.startAt(found, showMe.switchFor), sealed: aimed.sealed } : null;
  }

  // The outline follows the pointer and shows what a click would choose.
  function aim() {
    frame = 0;
    if (!layer || sizes.length) return;
    const at = whatsAt(pointer.x, pointer.y);
    outlines.show(at ? [at.found[at.first]] : [], "pick");
    dock({ top: pointer.y - 8, bottom: pointer.y + 8 });
  }

  function choose(x, y) {
    const at = whatsAt(x, y);
    if (!at) return;
    sizes = at.found;
    sealed = at.sealed;
    setSize(at.first);
  }

  function setSize(to) {
    size = to;
    const thing = sizes[size];
    options = unplugTarget.options(thing);
    const known = showMe.switchFor(thing);
    if (known) {
      const more = unplugOutermost(known.elements).length > 1;
      options = { only: more && options ? options.only : null, all: known };
    }
    if (!options) {
      // Can't be told apart after all: the next size up can.
      sizes.splice(size, 1);
      if (!sizes.length) return showHint();
      return setSize(Math.min(size, sizes.length - 1));
    }
    // Where there's a switch, "only this" is for one of the different things it
    // covers: Gaming, among the links under Explore.
    const oneOfThem = !known || (unplugTarget.standsAlone(thing) && unplugLabel(thing) !== settingOf(known.key).short.toLowerCase());
    which = options.only && oneOfThem ? "only" : "all";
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
    const { key } = choice();
    if (key) {
      const flip = (on) => browser.storage.local.set({ [key]: on });
      stop();
      keep(flip(true), "Hid " + nameOf(key), () => flip(false));
      return;
    }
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
    keep(unplugPicked.add(rule), done, () => unplugPicked.remove(rule.id));
  }

  function keep(saving, done, undo) {
    saving.then(
      () => toast(done, "Undo", () => undo().catch(() => toast("That couldn't be undone. You can bring it back from the Unplug button."))),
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

  // The page doesn't get to see the pointer moving: a video that starts to
  // play, or a card that pops up, would cover what's being pointed at.
  function onHover(e) {
    if (e.isTrusted && !inOwnUi(e)) e.stopPropagation();
  }

  function onMove(e) {
    onHover(e);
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
  ].concat(
    ["over", "out", "enter", "leave"].flatMap((what) => [["pointer" + what, onHover], ["mouse" + what, onHover]]),
    [["mousemove", onHover]]
  );

  // The popup starts it. Answered through sendResponse: returning a promise
  // only works in Firefox and recent Chrome.
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== "unplug:enter-pick-mode" || !showMe.inFront()) return false;
    start();
    sendResponse({ ok: true });
    return false;
  });
}
