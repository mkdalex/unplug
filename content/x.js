/**
 * Unplug - X / Twitter Content Script
 *
 * Same pattern as the YouTube and Reddit content scripts: a thin JS layer
 * that syncs settings from browser.storage.local onto data-unplug-* attributes
 * on <html>, plus active element discovery via MutationObserver.
 *
 * X is React with hashed class names (css-1dbjc4n and friends), so every
 * selector here keys off data-testid attributes instead - those back X's own
 * test suite, which makes them the most durable handle available. They still
 * change from time to time; a toggle that stops working is usually a testid
 * that moved.
 */

(function () {
  "use strict";

  const root = document.documentElement;

  /* ── Settings sync ────────────────────────────────────────────────── */

  function applySettings(settings) {
    for (const s of X_SETTINGS) {
      const value = settings[s.key] != null ? settings[s.key] : s.default;
      root.setAttribute("data-unplug-" + s.key, String(value));
    }
    applyGrayscale();
    forceFollowingFeed();
  }

  function applyDefaults() {
    for (const s of X_SETTINGS) {
      root.setAttribute("data-unplug-" + s.key, String(s.default));
    }
  }

  function loadAndApply() {
    browser.storage.local.get(getXDefaults()).then(applySettings);
  }

  /* ── Force the Following feed ─────────────────────────────────────── */
  //
  // The complaint isn't that a "For You" tab exists, it's that X keeps
  // putting you back on it. Hiding the tab does nothing about that, so
  // this actively switches to Following when For You is the live tab.

  function forceFollowingFeed() {
    if (root.getAttribute("data-unplug-xForceFollowing") !== "true") return;
    // Only the home timeline has these tabs.
    if (location.pathname !== "/home") return;

    const tabs = document.querySelectorAll('[role="tablist"] [role="tab"]');
    if (!tabs.length) return;

    let following = null;
    let forYouSelected = false;

    for (const tab of tabs) {
      const label = (tab.textContent || "").trim().toLowerCase();
      const selected = tab.getAttribute("aria-selected") === "true";
      if (label === "following") following = tab;
      if (label === "for you" && selected) forYouSelected = true;
    }

    if (forYouSelected && following) following.click();
  }

  /* ── Mark sidebar modules by heading text ─────────────────────────── */
  //
  // The right sidebar's modules (trends, who to follow, premium upsell)
  // share the same generic markup, so identify each by its heading and
  // mark the section it belongs to.

  // Climbs one level to the module's wrapper, since X splits a module's
  // marker and its content across sibling divs. Guarded so it can never
  // grab the whole column and take the search box with it.
  function safeModuleRoot(el, sidebar) {
    if (!el) return null;
    const parent = el.parentElement;
    if (!parent || parent === sidebar || !sidebar.contains(parent)) return el;
    if (parent.querySelector('[data-testid="SearchBox_Search_Input"]')) return el;
    return parent;
  }

  const MODULE_TEXT = [
    { attr: "data-unplug-x-trending",      match: ["trending", "what's happening", "happening", "today's news", "news"] },
    { attr: "data-unplug-x-who-to-follow", match: ["who to follow", "you might like", "suggested", "people to follow"] },
    { attr: "data-unplug-x-premium",       match: ["premium", "verified", "subscribe"] },
  ];

  function markSidebarModules() {
    const sidebar = document.querySelector('[data-testid="sidebarColumn"]');
    if (!sidebar) return;

    // The news/trends module identifies itself by testid - the most
    // reliable handle available, so use it before falling back to text.
    const news = sidebar.querySelector('[data-testid="news_sidebar"]');
    if (news) {
      const root = safeModuleRoot(news, sidebar);
      if (root) root.setAttribute("data-unplug-x-trending", "true");
    }

    // Module titles live in anything from an <h2 role="heading"> to a bare
    // <span>, so check both, plus the aria-label X puts on the <aside>.
    const candidates = sidebar.querySelectorAll(
      'aside[aria-label], h1, h2, [role="heading"], [data-testid="sidebarColumn"] span'
    );
    for (const el of candidates) {
      const label = el.getAttribute("aria-label");
      const text = (label || el.textContent || "").trim().toLowerCase();
      if (!text || text.length > 60) continue;

      for (const mod of MODULE_TEXT) {
        if (!mod.match.some((m) => text.includes(m))) continue;
        const root = el.tagName === "ASIDE" ? el : safeModuleRoot(el.closest("aside, section") || el, sidebar);
        if (root) root.setAttribute(mod.attr, "true");
      }
    }
  }

  /* ── Mark nav items by destination ────────────────────────────────── */

  // Matched on the visible label rather than data-testid: X's newer nav
  // items (Grok, History, and Chat since it was renamed from Messages)
  // don't have testids worth guessing at, but the label is right there
  // and it's what the user is pointing at anyway.
  const NAV_MARKS = [
    { attr: "data-unplug-x-nav-home",        labels: ["home"],        paths: ["/home"] },
    { attr: "data-unplug-x-nav-explore",     labels: ["explore"],     paths: ["/explore"] },
    { attr: "data-unplug-x-nav-notifs",      labels: ["notifications"], paths: ["/notifications"] },
    { attr: "data-unplug-x-nav-chat",        labels: ["chat", "messages"], paths: ["/messages"] },
    { attr: "data-unplug-x-nav-grok",        labels: ["grok"],        paths: ["/i/grok"] },
    { attr: "data-unplug-x-nav-history",     labels: ["history"],     paths: ["/i/history"] },
    { attr: "data-unplug-x-nav-creator",     labels: ["creator studio"], paths: ["/i/creator-studio", "/i/studio"] },
    { attr: "data-unplug-x-nav-premium",     labels: ["premium"],     paths: ["/i/premium", "/i/premium_sign_up"] },
    { attr: "data-unplug-x-nav-communities", labels: ["communities"], paths: ["/communities"] },
    { attr: "data-unplug-x-nav-bookmarks",   labels: ["bookmarks"],   paths: ["/i/bookmarks", "/bookmarks"] },
    { attr: "data-unplug-x-nav-profile",     labels: ["profile"],     paths: [] },
    { attr: "data-unplug-x-nav-more",        labels: ["more"],        paths: [] },
    { attr: "data-unplug-x-nav-post",        labels: ["post"],        paths: ["/compose/post", "/compose/tweet"] },
  ];

  // "13Notifications" -> "notifications": the unread badge sits inside the
  // same element, so strip digits before comparing.
  function navLabel(el) {
    const aria = el.getAttribute("aria-label") || "";
    const text = aria || el.textContent || "";
    return text.replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  const ALL_NAV_LABELS = NAV_MARKS.reduce((all, m) => all.concat(m.labels), []);

  // How many different nav items' labels live inside this element? Used to
  // stop the climb below before it swallows a sibling item (or the whole nav).
  function countNavLabels(el) {
    const text = navLabel(el);
    if (!text) return 0;
    let n = 0;
    for (const label of ALL_NAV_LABELS) {
      if (text === label) return 1;
      if (text.includes(label)) n++;
      if (n > 1) return n;
    }
    return n;
  }

  // Chat and More are plain divs - no href, no role, no aria-label - so the
  // label text is the only handle. Climb from it to the whole nav row so the
  // icon goes with it, stopping short of anything holding a second item.
  function navRowRoot(el, nav) {
    let node = el;
    while (
      node.parentElement &&
      node.parentElement !== nav &&
      nav.contains(node.parentElement) &&
      countNavLabels(node.parentElement) <= 1
    ) {
      node = node.parentElement;
    }
    return node;
  }

  function markNavItems() {
    // The Post button lives outside <nav> (nav holds destinations, Post is
    // a separate CTA beneath it) and has a clean testid, so mark it directly.
    for (const el of document.querySelectorAll(
      '[data-testid="SideNav_NewTweet_Button"], a[href="/compose/post"], a[href="/compose/tweet"]'
    )) {
      el.setAttribute("data-unplug-x-nav-post", "true");
    }

    const nav = document.querySelector("nav");
    if (!nav) return;

    const candidates = nav.querySelectorAll('a[href], [role="button"], [role="link"], span, div[dir]');

    for (const item of candidates) {
      const label = navLabel(item);
      const href = (item.getAttribute("href") || "").toLowerCase();

      for (const mark of NAV_MARKS) {
        const byLabel = label && mark.labels.includes(label);
        const byPath = href && mark.paths.some((p) => href === p || href.startsWith(p + "/"));
        if (!byLabel && !byPath) continue;
        const row = navRowRoot(item, nav);
        if (row) row.setAttribute(mark.attr, "true");
      }
    }
  }

  /* ── Mark replies on a post page ──────────────────────────────────── */
  //
  // On a status page the first cell is the post itself; everything after
  // it in the timeline is a reply.

  function markReplies() {
    if (!/^\/[^/]+\/status\//.test(location.pathname)) return;
    const cells = document.querySelectorAll('[data-testid="cellInnerDiv"]');
    let seenOriginal = false;
    for (const cell of cells) {
      if (!seenOriginal) {
        if (cell.querySelector('[data-testid="tweet"]')) seenOriginal = true;
        continue;
      }
      if (!cell.hasAttribute("data-unplug-x-reply")) {
        cell.setAttribute("data-unplug-x-reply", "true");
      }
    }
  }

  /* ── Grayscale images ─────────────────────────────────────────────── */

  // X paints the visible image as a background-image div and keeps a
  // near-invisible <img> beside it, so filtering only the <img> changes
  // nothing on screen - both have to be covered.
  //
  // Only :empty background-image divs though: a filter makes an element a
  // containing block for absolutely-positioned descendants, and X's image
  // grid is built from absolutely-positioned layers, so filtering a wrapper
  // collapses a grid cell. Leaf painters have no descendants to disturb.
  function applyGrayscale() {
    const enabled = root.getAttribute("data-unplug-xGrayImages") === "true";
    const targets = document.querySelectorAll(
      'article img, article video, [data-testid="tweetPhoto"] img, ' +
      '[data-testid="card.wrapper"] img, article div[style*="background-image"]:empty'
    );
    for (const el of targets) {
      if (el.tagName === "IMG" && el.width > 0 && el.width < 40) continue; // skip icons
      el.style.filter = enabled ? "grayscale(100%)" : "";
    }
  }

  /* ── Run all marking ──────────────────────────────────────────────── */

  function scanAll() {
    markSidebarModules();
    markNavItems();
    markReplies();
    applyGrayscale();
    forceFollowingFeed();
  }

  /* ── MutationObserver (debounced with rAF) ────────────────────────── */

  function startObserver() {
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        scanAll();
      });
    });
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  /* ── Init ──────────────────────────────────────────────────────────── */

  applyDefaults();
  loadAndApply();

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    loadAndApply();
  });

  if (document.body) {
    scanAll();
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      scanAll();
      startObserver();
    });
  }
})();
