/**
 * Unplug - Element Picker
 *
 * Lets the user click any element on the page and have Unplug hide it
 * forever via a generated CSS selector, stored per-site in
 * browser.storage.local under `_customHides`. Shared between every
 * site's content-script bundle - fully site-agnostic.
 *
 * Selector generation prefers stable identifiers (id, custom-element
 * tag name + a non-content-derived attribute) over class names, since
 * YouTube/Reddit's compiled class names churn on every deploy while
 * their custom-element tag names (ytd-*, shreddit-*) are the actual
 * shadow-DOM host boundary and are what the extension's own hand-written
 * CSS already targets successfully.
 */

(function () {
  "use strict";

  const SITE = unplugSiteForHost(location.hostname);
  if (!SITE) return;
  const SITE_ID = SITE.id;
  const DISABLED_KEY = SITE.disabledKey;
  const STYLE_ID = "unplug-custom-style";
  const MATCH_WARNING_THRESHOLD = 30;
  const UI_ATTR = "data-unplug-ui"; // marks Unplug's own on-page UI
  const isValidSelector = unplugSelectorValidator();

  // ── Shadow DOM helpers ────────────────────────────────────────────────

  // document.elementFromPoint doesn't reliably pierce shadow roots across
  // browsers, so walk down manually.
  function deepElementFromPoint(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    // Unplug's own UI (a leftover undo toast, say) is never a pick target.
    if (el && el.closest && el.closest("[" + UI_ATTR + "]")) return null;
    return el;
  }

  // A selector in a top-level <style> tag can never match anything inside
  // a shadow root - hoist out to the shadow host, which is the actual
  // element the encapsulation boundary lets us target from outside.
  function escapeShadow(el) {
    while (el && el.getRootNode() instanceof ShadowRoot) {
      el = el.getRootNode().host;
    }
    return el;
  }

  function parentInLightDom(el) {
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  function buildAncestorChain(el) {
    const chain = [];
    let node = escapeShadow(el);
    while (node && node !== document.body && node !== document.documentElement) {
      chain.push(node);
      const parent = parentInLightDom(node);
      node = parent ? escapeShadow(parent) : null;
    }
    return chain;
  }

  // ── Selector generation ─────────────────────────────────────────────

  function isRepeatedSibling(el) {
    const parent = el.parentElement;
    if (!parent) return false;
    let count = 0;
    for (const sib of parent.children) {
      if (sib.tagName === el.tagName && ++count > 1) return true;
    }
    return false;
  }

  function hashLike(id) {
    return /^[a-f0-9]{6,}$/i.test(id) || /\d{4,}/.test(id);
  }

  // A syntactically "clean" id can still be a single-instance dead rule
  // (e.g. a Reddit fullname) - the sibling check catches what a
  // hash-format regex alone would miss.
  function isStableId(el) {
    return !!el.id && !hashLike(el.id) && !isRepeatedSibling(el);
  }

  function isCustomElement(el) {
    return el.tagName.toLowerCase().includes("-");
  }

  const STABLE_ATTRS = ["data-testid", "role"];

  function findStableAttr(el) {
    for (const attr of STABLE_ATTRS) {
      const val = el.getAttribute(attr);
      if (val) return `[${attr}="${cssAttrEscape(val)}"]`;
    }
    // aria-label is often content-derived (view counts, timestamps) -
    // reject anything with a digit in it.
    const ariaLabel = el.getAttribute("aria-label");
    if (ariaLabel && !/\d/.test(ariaLabel)) {
      return `[aria-label="${cssAttrEscape(ariaLabel)}"]`;
    }
    return null;
  }

  // Serialises a value for use inside a double-quoted CSS string: quotes and
  // backslashes escaped, control characters (a newline in an aria-label, say)
  // as code-point escapes - a raw newline would end the string and break the
  // whole selector.
  function cssAttrEscape(str) {
    return String(str).replace(/[\0-\x1f\x7f"\\]/g, (ch) => {
      if (ch === '"' || ch === "\\") return "\\" + ch;
      if (ch === "\0") return "\\fffd ";
      return "\\" + ch.charCodeAt(0).toString(16) + " ";
    });
  }

  // Generates a selector for exactly `el` - no ancestor climbing here,
  // that's handled separately by pickBestIndex/widen/narrow so the
  // highlighted target always matches what the selector actually hits.
  function generateSelector(el) {
    el = escapeShadow(el);

    if (isStableId(el)) {
      return { selector: "#" + CSS.escape(el.id), tier: 1 };
    }

    if (isCustomElement(el)) {
      const attrSel = findStableAttr(el);
      if (attrSel) {
        return { selector: el.tagName.toLowerCase() + attrSel, tier: 2 };
      }
      // No qualifying attribute - a bare tag selector would hide every
      // instance of this component, so don't emit one. Fall through.
    }

    const parent = parentInLightDom(el);
    if (parent && isCustomElement(parent)) {
      const siblings = Array.prototype.filter.call(parent.children, (c) => c.tagName === el.tagName);
      const nth = siblings.indexOf(el) + 1;
      if (nth > 0) {
        return {
          selector: `${parent.tagName.toLowerCase()} > ${el.tagName.toLowerCase()}:nth-of-type(${nth})`,
          tier: 3,
        };
      }
    }

    if (el.classList.length) {
      const classSel = "." + Array.from(el.classList).map((c) => CSS.escape(c)).join(".");
      return { selector: el.tagName.toLowerCase() + classSel, tier: 4 };
    }

    // Nothing identifies this element beyond its tag, and a bare tag
    // selector would hide every one of them on the site. Tier 5 means "can't
    // save this one" - the toolbar asks for a wider pick instead.
    return { selector: el.tagName.toLowerCase(), tier: 5 };
  }

  // Picks a sensible default lock target: the narrowest element in the
  // chain (starting from the clicked leaf) that gets a stable (tier 1-2)
  // selector, so a single click on part of a card jumps straight to the
  // whole stable card instead of a fragile leaf-node selector.
  function pickBestIndex(chain) {
    for (let i = 0; i < chain.length; i++) {
      if (generateSelector(chain[i]).tier <= 2) return i;
    }
    return 0;
  }

  function countMatches(selector) {
    try {
      return document.querySelectorAll(selector).length;
    } catch {
      return 0;
    }
  }

  // ── State ────────────────────────────────────────────────────────────

  let mode = "idle"; // "idle" | "hovering" | "locked"
  let chain = [];
  let chainIndex = 0;
  let overlayEl = null;
  let highlightEl = null;
  let toolbarEl = null;
  let bannerEl = null;
  let scrollPending = false;
  let draggedPosition = null; // {left, top} - sticks across widen/narrow within one lock
  let dragState = null;
  let bulkConfirm = null; // selector the user has been warned about once

  function isInsidePickerUi(e) {
    if (!overlayEl || typeof e.composedPath !== "function") return false;
    return e.composedPath().includes(overlayEl);
  }

  // ── Overlay / highlight / toolbar rendering ─────────────────────────

  function renderOverlay() {
    overlayEl = document.createElement("div");
    overlayEl.id = "unplug-picker-overlay";
    overlayEl.setAttribute(UI_ATTR, "");
    Object.assign(overlayEl.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483647",
      pointerEvents: "none",
    });

    highlightEl = document.createElement("div");
    highlightEl.id = "unplug-picker-highlight";
    Object.assign(highlightEl.style, {
      position: "fixed",
      border: "2px solid #4a6cf7",
      background: "rgba(74, 108, 247, 0.15)",
      borderRadius: "4px",
      pointerEvents: "none",
      display: "none",
      boxSizing: "border-box",
    });

    bannerEl = document.createElement("div");
    bannerEl.id = "unplug-picker-banner";
    Object.assign(bannerEl.style, {
      position: "fixed",
      top: "16px",
      left: "50%",
      transform: "translateX(-50%)",
      background: "#1a1a2e",
      border: "1px solid #4a6cf7",
      borderRadius: "8px",
      padding: "8px 14px",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      fontSize: "12px",
      fontWeight: "600",
      color: "#fff",
      boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
      pointerEvents: "none",
      whiteSpace: "nowrap",
    });
    bannerEl.textContent = "🎯 Click anything on the page to hide it  ·  Esc to cancel";
    bannerEl.setAttribute("role", "status");

    overlayEl.appendChild(highlightEl);
    overlayEl.appendChild(bannerEl);
    document.documentElement.appendChild(overlayEl);
  }

  function destroyOverlay() {
    destroyToolbar();
    if (overlayEl) overlayEl.remove();
    overlayEl = null;
    highlightEl = null;
    bannerEl = null;
  }

  function updateBannerVisibility() {
    if (bannerEl) bannerEl.style.display = mode === "hovering" ? "block" : "none";
  }

  function updateHighlight(el) {
    if (!highlightEl) return;
    const rect = el.getBoundingClientRect();
    Object.assign(highlightEl.style, {
      display: "block",
      top: rect.top + "px",
      left: rect.left + "px",
      width: rect.width + "px",
      height: rect.height + "px",
    });
  }

  function destroyToolbar() {
    if (toolbarEl) toolbarEl.remove();
    toolbarEl = null;
  }

  function makeToolbarButton(text, handler, disabled) {
    const btn = document.createElement("button");
    btn.textContent = text;
    btn.disabled = !!disabled;
    Object.assign(btn.style, {
      background: "transparent",
      border: "1px solid #3a3a5a",
      borderRadius: "6px",
      color: "#ccc",
      fontSize: "13px",
      fontWeight: "700",
      padding: "7px 14px",
      cursor: disabled ? "default" : "pointer",
      opacity: disabled ? "0.4" : "1",
      whiteSpace: "nowrap",
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      handler();
    });
    return btn;
  }

  function renderToolbar(el, info) {
    destroyToolbar();

    toolbarEl = document.createElement("div");
    toolbarEl.id = "unplug-picker-toolbar";
    Object.assign(toolbarEl.style, {
      position: "fixed",
      pointerEvents: "auto",
      background: "#1a1a2e",
      border: "1px solid #3a3a5a",
      borderRadius: "10px",
      padding: "12px 14px",
      display: "flex",
      flexDirection: "column",
      gap: "4px",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      fontSize: "14px",
      color: "#e0e0e0",
      boxShadow: "0 6px 20px rgba(0,0,0,0.5)",
      cursor: "grab",
    });
    toolbarEl.addEventListener("pointerdown", onToolbarDragStart);

    const topRow = document.createElement("div");
    Object.assign(topRow.style, { display: "flex", alignItems: "center", gap: "10px" });
    toolbarEl.appendChild(topRow);

    const count = countMatches(info.selector);
    const countText = count === 1 ? "1 match" : count + " matches";
    const label = document.createElement("span");
    label.textContent = el.tagName.toLowerCase() + " · " + countText;
    label.style.color = count > MATCH_WARNING_THRESHOLD ? "#e74a4a" : "#ccc";
    label.style.fontWeight = "700";
    label.style.whiteSpace = "nowrap";
    topRow.appendChild(label);

    if (info.tier >= 3 && info.tier < 5) {
      const warn = document.createElement("span");
      warn.textContent = "⚠ may break on update";
      warn.style.color = "#e0a04a";
      warn.style.fontSize = "12px";
      warn.style.whiteSpace = "nowrap";
      topRow.appendChild(warn);
    }

    // "In" = zoom in to a smaller/more specific element, "Out" = zoom out
    // to a bigger containing one - more intuitive than narrow/widen.
    topRow.appendChild(makeToolbarButton("− In", narrow, chainIndex === 0));
    topRow.appendChild(makeToolbarButton("+ Out", widen, chainIndex === chain.length - 1));

    const state = hideState(info, count);
    const hideBtn = makeToolbarButton(state.label, confirmHide, !state.allowed);
    if (state.allowed) {
      hideBtn.style.background = state.bulk ? "#c43c3c" : "#4a6cf7";
      hideBtn.style.borderColor = state.bulk ? "#c43c3c" : "#4a6cf7";
      hideBtn.style.color = "#fff";
    }
    topRow.appendChild(hideBtn);

    topRow.appendChild(makeToolbarButton("Cancel", cancel));

    const scope = document.createElement("div");
    scope.textContent =
      state.note ||
      "Applies across all of " + location.hostname.replace(/^www\./, "") +
        "  ·  Enter hides  ·  ↑ ↓ bigger / smaller";
    Object.assign(scope.style, { fontSize: "11px", color: state.note ? "#e0a04a" : "#8b8fb0" });
    toolbarEl.appendChild(scope);

    overlayEl.appendChild(toolbarEl);
    if (draggedPosition) {
      toolbarEl.style.left = draggedPosition.left + "px";
      toolbarEl.style.top = draggedPosition.top + "px";
    } else {
      positionToolbar(el);
    }
  }

  function onToolbarDragStart(e) {
    if (e.target.closest("button")) return; // let button clicks through untouched
    e.preventDefault();
    e.stopPropagation();
    const rect = toolbarEl.getBoundingClientRect();
    dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    toolbarEl.style.cursor = "grabbing";
    window.addEventListener("pointermove", onToolbarDragMove, true);
    window.addEventListener("pointerup", onToolbarDragEnd, true);
  }

  function onToolbarDragMove(e) {
    if (!dragState || !toolbarEl) return;
    e.preventDefault();
    e.stopPropagation();
    const tbRect = toolbarEl.getBoundingClientRect();
    const left = Math.max(4, Math.min(e.clientX - dragState.dx, window.innerWidth - tbRect.width - 4));
    const top = Math.max(4, Math.min(e.clientY - dragState.dy, window.innerHeight - tbRect.height - 4));
    toolbarEl.style.left = left + "px";
    toolbarEl.style.top = top + "px";
    draggedPosition = { left, top };
  }

  const SNAP_THRESHOLD = 28;

  // "Smart attach": dropping near the selected element's natural spot
  // snaps cleanly back to auto-follow; dropping near a screen edge snaps
  // flush to it (like window snapping); anywhere else, it just stays put.
  function snapToolbar() {
    if (!toolbarEl) return;
    const tbRect = toolbarEl.getBoundingClientRect();
    const target = chain[chainIndex];

    if (mode === "locked" && target && document.body.contains(target)) {
      const elRect = target.getBoundingClientRect();
      let naturalTop = elRect.bottom + 8;
      if (naturalTop + tbRect.height > window.innerHeight) naturalTop = elRect.top - tbRect.height - 8;
      naturalTop = Math.max(4, Math.min(naturalTop, window.innerHeight - tbRect.height - 4));
      const naturalLeft = Math.max(4, Math.min(elRect.left, window.innerWidth - tbRect.width - 4));

      if (Math.abs(tbRect.top - naturalTop) < SNAP_THRESHOLD && Math.abs(tbRect.left - naturalLeft) < SNAP_THRESHOLD) {
        toolbarEl.style.top = naturalTop + "px";
        toolbarEl.style.left = naturalLeft + "px";
        draggedPosition = null; // back to auto-follow on future widen/narrow
        return;
      }
    }

    let left = tbRect.left;
    let top = tbRect.top;
    if (left < SNAP_THRESHOLD) left = 4;
    if (top < SNAP_THRESHOLD) top = 4;
    if (window.innerWidth - (left + tbRect.width) < SNAP_THRESHOLD) left = window.innerWidth - tbRect.width - 4;
    if (window.innerHeight - (top + tbRect.height) < SNAP_THRESHOLD) top = window.innerHeight - tbRect.height - 4;

    toolbarEl.style.left = left + "px";
    toolbarEl.style.top = top + "px";
    draggedPosition = { left, top };
  }

  function onToolbarDragEnd() {
    dragState = null;
    if (toolbarEl) {
      toolbarEl.style.cursor = "grab";
      snapToolbar();
    }
    window.removeEventListener("pointermove", onToolbarDragMove, true);
    window.removeEventListener("pointerup", onToolbarDragEnd, true);
  }

  function positionToolbar(el) {
    if (!toolbarEl) return;
    const rect = el.getBoundingClientRect();
    const tbRect = toolbarEl.getBoundingClientRect();
    let top = rect.bottom + 8;
    if (top + tbRect.height > window.innerHeight) {
      top = rect.top - tbRect.height - 8;
    }
    top = Math.max(4, Math.min(top, window.innerHeight - tbRect.height - 4));
    const left = Math.max(4, Math.min(rect.left, window.innerWidth - tbRect.width - 4));
    toolbarEl.style.top = top + "px";
    toolbarEl.style.left = left + "px";
  }

  // ── State machine actions ───────────────────────────────────────────

  function enterPickMode() {
    if (mode !== "idle") return;
    mode = "hovering";
    renderOverlay();
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("mousedown", onSuppressed, true);
    window.addEventListener("pointerdown", onSuppressed, true);
    window.addEventListener("mouseup", onSuppressed, true);
    window.addEventListener("pointerup", onSuppressed, true);
    window.addEventListener("auxclick", onSuppressed, true);
    window.addEventListener("contextmenu", onSuppressed, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
  }

  function exitPickMode() {
    mode = "idle";
    chain = [];
    chainIndex = 0;
    draggedPosition = null;
    bulkConfirm = null;
    dragState = null;
    destroyOverlay();
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("mousedown", onSuppressed, true);
    window.removeEventListener("pointerdown", onSuppressed, true);
    window.removeEventListener("mouseup", onSuppressed, true);
    window.removeEventListener("pointerup", onSuppressed, true);
    window.removeEventListener("auxclick", onSuppressed, true);
    window.removeEventListener("contextmenu", onSuppressed, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("scroll", onScroll, true);
  }

  function lockCandidate(x, y) {
    const el = deepElementFromPoint(x, y);
    if (!el) return;
    chain = buildAncestorChain(el);
    if (!chain.length) return;
    chainIndex = pickBestIndex(chain);
    draggedPosition = null;
    bulkConfirm = null;
    mode = "locked";
    updateBannerVisibility();
    renderLocked();
  }

  function unlock() {
    mode = "hovering";
    chain = [];
    chainIndex = 0;
    draggedPosition = null;
    bulkConfirm = null;
    destroyToolbar();
    updateBannerVisibility();
  }

  function renderLocked() {
    const target = chain[chainIndex];
    updateHighlight(target);
    renderToolbar(target, generateSelector(target));
  }

  function widen() {
    if (mode !== "locked") return;
    if (!document.body.contains(chain[chainIndex])) return cancel();
    if (chainIndex < chain.length - 1) chainIndex++;
    bulkConfirm = null;
    renderLocked();
  }

  function narrow() {
    if (mode !== "locked") return;
    if (!document.body.contains(chain[chainIndex])) return cancel();
    if (chainIndex > 0) chainIndex--;
    bulkConfirm = null;
    renderLocked();
  }

  // Leads with the actual captured text - a raw tag name as the primary
  // label reads as developer output leaking into user-facing UI. The tag
  // only shows up as a last-resort fallback when there's no text at all.
  function buildLabel(el) {
    const text = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
    if (text) return text;
    const aria = el.getAttribute("aria-label");
    if (aria) return aria;
    return "an element (" + el.tagName.toLowerCase() + ")";
  }

  // Whether the current pick can be saved, and how the Hide button reads.
  // Selectors that match nothing, or only a bare tag, can't be saved; ones
  // matching a lot of the page need a second click.
  function hideState(info, count) {
    if (info.tier >= 5) {
      return { allowed: false, label: "Hide", note: "Too generic to hide safely - use + Out to pick what contains it" };
    }
    if (count === 0) {
      return { allowed: false, label: "Hide", note: "Couldn't build a selector that finds this again - try + Out" };
    }
    if (count > MATCH_WARNING_THRESHOLD) {
      const armed = bulkConfirm === info.selector;
      return {
        allowed: true,
        bulk: true,
        armed,
        label: armed ? "Hide all " + count : "Hide",
        note: armed
          ? "This hides all " + count + " matches across the site - click again to confirm"
          : "Matches " + count + " elements - that's a lot",
      };
    }
    return { allowed: true, label: "Hide" };
  }

  function confirmHide() {
    if (mode !== "locked") return;
    const target = chain[chainIndex];
    if (!document.body.contains(target)) return cancel();
    const info = generateSelector(target);
    const state = hideState(info, countMatches(info.selector));
    if (!state.allowed) return;
    if (state.bulk && !state.armed) {
      bulkConfirm = info.selector;
      renderLocked();
      return;
    }
    bulkConfirm = null;
    const { selector, tier } = info;
    const rule = {
      id: crypto.randomUUID(),
      selector,
      tier,
      label: buildLabel(target),
      enabled: true,
      createdAt: Date.now(),
    };
    saveCustomHide(rule).then(() => {
      applyCustomHides();
      showUndoToast(rule);
      exitPickMode();
    });
  }

  // A picker on a fragile site means someone will hide the wrong node and
  // break the page - a transient on-page "Undo" is much cheaper to reach
  // for than reopening the popup and finding the rule in a list.
  let undoToastEl = null;
  let undoToastTimeout = null;

  function showUndoToast(rule) {
    if (undoToastEl) undoToastEl.remove();
    clearTimeout(undoToastTimeout);

    undoToastEl = document.createElement("div");
    undoToastEl.id = "unplug-undo-toast";
    undoToastEl.setAttribute(UI_ATTR, "");
    undoToastEl.setAttribute("role", "status");
    Object.assign(undoToastEl.style, {
      position: "fixed",
      bottom: "20px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "2147483647",
      background: "#1a1a2e",
      border: "1px solid #3a3a5a",
      borderRadius: "8px",
      padding: "10px 12px",
      display: "flex",
      alignItems: "center",
      gap: "10px",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      fontSize: "13px",
      color: "#e0e0e0",
      boxShadow: "0 6px 20px rgba(0,0,0,0.5)",
    });

    const text = document.createElement("span");
    text.textContent = "Hid " + rule.label.slice(0, 30);
    undoToastEl.appendChild(text);

    const undoBtn = document.createElement("button");
    undoBtn.textContent = "Undo";
    Object.assign(undoBtn.style, {
      background: "none",
      border: "none",
      color: "#7a9cff",
      fontWeight: "700",
      fontSize: "13px",
      cursor: "pointer",
      padding: "0",
    });
    undoBtn.addEventListener("click", () => {
      removeCustomHide(rule.id).then(applyCustomHides);
      dismissUndoToast();
    });
    undoToastEl.appendChild(undoBtn);

    document.documentElement.appendChild(undoToastEl);
    undoToastTimeout = setTimeout(dismissUndoToast, 6000);
  }

  function dismissUndoToast() {
    clearTimeout(undoToastTimeout);
    undoToastTimeout = null;
    if (undoToastEl) {
      undoToastEl.remove();
      undoToastEl = null;
    }
  }

  function cancel() {
    exitPickMode();
  }

  // ── Event handlers ──────────────────────────────────────────────────

  function onPointerMove(e) {
    if (mode !== "hovering" || isInsidePickerUi(e)) return;
    e.stopPropagation();
    const el = deepElementFromPoint(e.clientX, e.clientY);
    if (el) updateHighlight(el);
  }

  function onClick(e) {
    if (isInsidePickerUi(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (mode === "hovering") lockCandidate(e.clientX, e.clientY);
    else if (mode === "locked") unlock();
  }

  function onSuppressed(e) {
    if (isInsidePickerUi(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  // Esc cancels at any point; once something is locked, Enter hides it and
  // the arrow keys (or + / -) walk out to bigger containers and back in.
  function onKeyDown(e) {
    let action = null;
    if (e.key === "Escape") action = cancel;
    else if (mode === "locked") {
      if (e.key === "Enter") action = confirmHide;
      else if (e.key === "ArrowUp" || e.key === "+" || e.key === "=") action = widen;
      else if (e.key === "ArrowDown" || e.key === "-") action = narrow;
    }
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  }

  function onScroll() {
    if (mode !== "locked" || scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(() => {
      scrollPending = false;
      if (mode !== "locked") return;
      if (!document.body.contains(chain[chainIndex])) return cancel();
      updateHighlight(chain[chainIndex]);
      positionToolbar(chain[chainIndex]);
    });
  }

  // ── Storage ──────────────────────────────────────────────────────────

  // The raw stored object, tolerating anything an old import left behind.
  function loadCustomHides() {
    return browser.storage.local
      .get({ _customHides: {} })
      .then((data) => (unplugIsPlainObject(data._customHides) ? data._customHides : {}));
  }

  // This site's rules, validated - what actually gets applied.
  function loadSiteRules() {
    return loadCustomHides().then((all) => unplugSanitizeRules(all[SITE_ID], { isValidSelector }));
  }

  function saveCustomHide(rule) {
    return loadCustomHides().then((all) => {
      const list = Array.isArray(all[SITE_ID]) ? all[SITE_ID].slice() : [];
      list.push(rule);
      all[SITE_ID] = list;
      return browser.storage.local.set({ _customHides: all });
    });
  }

  function removeCustomHide(id) {
    return loadCustomHides().then((all) => {
      const list = Array.isArray(all[SITE_ID]) ? all[SITE_ID] : [];
      all[SITE_ID] = list.filter((r) => !r || r.id !== id);
      return browser.storage.local.set({ _customHides: all });
    });
  }

  function isSiteDisabled() {
    return browser.storage.local.get({ [DISABLED_KEY]: false }).then((d) => !!d[DISABLED_KEY]);
  }

  // While previewRuleId is set, that one rule is left out of the hide
  // style entirely, so its matches fall back to their natural layout/
  // display - simpler and more correct than trying to `revert` display
  // back to whatever the site's own CSS would have used.
  let previewRuleId = null;

  // One rule per selector, so a selector the browser rejects only loses
  // itself - joined into a single comma list, one bad entry used to switch
  // off every custom hide on the site. Each is wrapped so it can never hide
  // Unplug's own on-page UI. Selectors were validated on load (one plain
  // style rule each), so the wrapper can't be escaped.
  function applyCustomHides() {
    Promise.all([loadSiteRules(), isSiteDisabled()]).then(([rules, disabled]) => {
      // enabled is absent on rules picked before this field existed -
      // sanitising treats that as on.
      let active = disabled ? [] : rules.filter((r) => r.enabled);
      if (previewRuleId) active = active.filter((r) => r.id !== previewRuleId);
      let style = document.getElementById(STYLE_ID);
      if (!style) {
        style = document.createElement("style");
        style.id = STYLE_ID;
        style.setAttribute(UI_ATTR, "");
        (document.head || document.documentElement).appendChild(style);
      }
      const css = active
        .map(
          (r) =>
            ":is(" + r.selector + "):not([" + UI_ATTR + "]):not([" + UI_ATTR + "] *) " +
            "{ display: none !important; }"
        )
        .join("\n");
      if (style.textContent !== css) style.textContent = css;
    });
  }

  // ── Hover preview (from the popup's Custom Hides list) ──────────────
  //
  // Draws position-synced overlay boxes (same technique as the live
  // picker's highlight) rather than an `outline` on the real elements -
  // outline ignores border-radius and can look like a stark bar across
  // wide/rounded elements, and can get visually clipped by an
  // overflow:hidden ancestor. A fixed-position box avoids both.

  let previewTimeout = null;
  let previewOverlayRoot = null;
  let previewTargets = []; // [{ el, box }]
  let previewScrollPending = false;
  let previewKeyframesInjected = false;

  function ensurePreviewKeyframes() {
    if (previewKeyframesInjected) return;
    previewKeyframesInjected = true;
    const style = document.createElement("style");
    style.textContent =
      "@keyframes unplug-preview-pulse {\n" +
      "  0%, 100% { box-shadow: 0 0 0 2px rgba(255,212,0,0.85), 0 0 14px 3px rgba(255,212,0,0.45); }\n" +
      "  50% { box-shadow: 0 0 0 2px rgba(255,212,0,0.35), 0 0 8px 2px rgba(255,212,0,0.15); }\n" +
      "}\n";
    (document.head || document.documentElement).appendChild(style);
  }

  function positionPreviewBoxes() {
    for (const { el, box } of previewTargets) {
      const rect = el.getBoundingClientRect();
      Object.assign(box.style, {
        top: rect.top + "px",
        left: rect.left + "px",
        width: rect.width + "px",
        height: rect.height + "px",
      });
    }
  }

  function onPreviewScroll() {
    if (previewScrollPending) return;
    previewScrollPending = true;
    requestAnimationFrame(() => {
      previewScrollPending = false;
      positionPreviewBoxes();
    });
  }

  function removePreviewOverlay() {
    window.removeEventListener("scroll", onPreviewScroll, true);
    if (previewOverlayRoot) previewOverlayRoot.remove();
    previewOverlayRoot = null;
    previewTargets = [];
  }

  function buildPreviewOverlay(elements) {
    removePreviewOverlay();
    ensurePreviewKeyframes();

    previewOverlayRoot = document.createElement("div");
    previewOverlayRoot.id = "unplug-preview-overlay-root";
    previewOverlayRoot.setAttribute(UI_ATTR, "");
    Object.assign(previewOverlayRoot.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483646",
      pointerEvents: "none",
    });
    document.documentElement.appendChild(previewOverlayRoot);

    previewTargets = Array.prototype.slice.call(elements, 0, 50).map((el) => {
      const box = document.createElement("div");
      Object.assign(box.style, {
        position: "fixed",
        borderRadius: "6px",
        boxSizing: "border-box",
        background: "rgba(255, 212, 0, 0.12)",
        animation: "unplug-preview-pulse 0.9s ease-in-out infinite",
      });
      previewOverlayRoot.appendChild(box);
      return { el, box };
    });

    positionPreviewBoxes();
    window.addEventListener("scroll", onPreviewScroll, true);
  }

  function startPreview(ruleId) {
    clearTimeout(previewTimeout);
    previewTimeout = setTimeout(stopPreview, 4000); // self-heals if preview-end never arrives

    if (previewRuleId === ruleId) return; // already previewing this one
    previewRuleId = ruleId;
    applyCustomHides();

    loadSiteRules().then((rules) => {
      if (previewRuleId !== ruleId) return; // hover moved on before this resolved
      const rule = rules.find((r) => r.id === ruleId);
      if (!rule) return;
      let matches;
      try {
        matches = document.querySelectorAll(rule.selector);
      } catch (e) {
        return;
      }
      if (!matches.length) return;

      buildPreviewOverlay(matches);

      const rect = matches[0].getBoundingClientRect();
      const inView = rect.top >= 0 && rect.bottom <= window.innerHeight;
      if (!inView) matches[0].scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function stopPreview() {
    clearTimeout(previewTimeout);
    previewTimeout = null;
    removePreviewOverlay();
    if (previewRuleId !== null) {
      previewRuleId = null;
      applyCustomHides();
    }
  }

  // ── Init ─────────────────────────────────────────────────────────────

  // Replies through sendResponse, synchronously. Returning a Promise only
  // works in Firefox and recent Chrome; older Chrome drops it and the popup
  // sees no answer, so it reported a failure even when the picker started.
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg.type !== "string") return false;
    if (msg.type === "unplug:enter-pick-mode") enterPickMode();
    else if (msg.type === "unplug:preview-start") startPreview(msg.id);
    else if (msg.type === "unplug:preview-end") stopPreview();
    else return false;
    sendResponse({ ok: true });
    return false;
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes._customHides || changes[DISABLED_KEY]) applyCustomHides();
  });

  applyCustomHides();
})();
