/**
 * Unplug - X / Twitter Content Script
 *
 * Settings sync and page observation come from lib/site-runtime.js; this
 * finds X's elements and marks them for content/x.css.
 *
 * X is React with hashed class names (css-1dbjc4n and friends), so every
 * selector here keys off data-testid attributes instead - those back X's own
 * test suite, which makes them the most durable handle available. They still
 * change from time to time; a toggle that stops working is usually a testid
 * that moved.
 */

(function () {
  "use strict";

  /* ── Force the Following feed ─────────────────────────────────────── */
  //
  // The complaint isn't that a "For You" tab exists, it's that X keeps
  // putting you back on it. Hiding the tab does nothing about that, so
  // this actively switches to Following when For You is the live tab.

  // The home timeline's tabs: For you first, Following second, then any
  // pinned lists. English labels are checked first; in any other language
  // the positions are what's left to go on.
  function homeTabs() {
    const tabs = document.querySelectorAll('[data-testid="primaryColumn"] [role="tablist"] [role="tab"]');
    if (tabs.length < 2) return null;
    let forYou = null;
    let following = null;
    for (const tab of tabs) {
      const label = (tab.textContent || "").trim().toLowerCase();
      if (label === "for you") forYou = tab;
      else if (label === "following") following = tab;
    }
    return { forYou: forYou || tabs[0], following: following || tabs[1] };
  }

  const forceFollowingFeed = unplugPresser({
    find() {
      // Only the home timeline has these tabs.
      if (!unplugIsOn("xForceFollowing") || location.pathname !== "/home") return null;
      const tabs = homeTabs();
      return tabs && tabs.forYou.getAttribute("aria-selected") === "true" ? tabs.following : null;
    },
    every: 1000,
    tries: 5,
    subject: () => location.pathname,
  });

  // An empty set of elements per attribute, to fill in and hand to unplugMark.
  const newMarks = (list) => new Map(list.map((m) => [m.attr, new Set()]));

  /* ── Mark sidebar modules by heading text ─────────────────────────── */
  //
  // The right sidebar's modules (trends, who to follow, premium upsell)
  // share the same generic markup, so identify each by its heading and
  // mark the section it belongs to.

  // Climbs one level to the module's wrapper, since X splits a module's
  // marker and its content across sibling divs. Guarded so it can never
  // grab the whole column and take the search box with it.
  function safeModuleRoot(el, sidebar) {
    const parent = el.parentElement;
    if (!parent || parent === sidebar || !sidebar.contains(parent)) return el;
    if (parent.querySelector('[data-testid="SearchBox_Search_Input"]')) return el;
    return parent;
  }

  // Module titles. Matched whole (a multi-word title may run on, as in
  // "Who to follow · See all"): substring matching used to let an account
  // called "... News" in Who to follow, or a trend that mentioned
  // "premium", mark the wrong module.
  const MODULE_TEXT = [
    { attr: "data-unplug-x-trending",      titles: ["trending", "trends for you", "what's happening", "today's news", "news"] },
    { attr: "data-unplug-x-who-to-follow", titles: ["who to follow", "you might like", "suggested", "suggested for you", "people to follow", "relevant people"] },
    { attr: "data-unplug-x-premium",       titles: ["subscribe to premium", "upgrade to premium", "get verified", "premium"] },
  ];

  function isTitle(text, title) {
    return text === title || (title.includes(" ") && text.startsWith(title + " "));
  }

  // Text inside an account card, a post or a trend is content, not a title.
  const NOT_A_TITLE = '[data-testid="UserCell"], article, [data-testid="trend"], [data-testid="tweet"]';

  function markSidebarModules() {
    const sidebar = document.querySelector('[data-testid="sidebarColumn"]');
    if (!sidebar) return;
    const marks = newMarks(MODULE_TEXT);

    // The news/trends module identifies itself by testid - the most
    // reliable handle available, so use it before falling back to text.
    const news = sidebar.querySelector('[data-testid="news_sidebar"]');
    if (news) marks.get("data-unplug-x-trending").add(safeModuleRoot(news, sidebar));

    // Module titles live in anything from an <h2 role="heading"> to a bare
    // <span>, so check headings and leaf spans, plus the aria-label X puts
    // on the <aside>.
    const candidates = sidebar.querySelectorAll('aside[aria-label], h1, h2, [role="heading"], span');
    for (const el of candidates) {
      if (el.localName === "span" && el.children.length) continue; // leaf spans only
      if (el.localName !== "aside" && el.closest(NOT_A_TITLE)) continue;
      const label = el.getAttribute("aria-label");
      const text = (label || el.textContent || "")
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      if (!text || text.length > 60) continue;

      for (const mod of MODULE_TEXT) {
        if (!mod.titles.some((t) => isTitle(text, t))) continue;
        marks.get(mod.attr).add(
          el.localName === "aside" ? el : safeModuleRoot(el.closest("aside, section") || el, sidebar)
        );
      }
    }
    marks.forEach((els, attr) => unplugMark(attr, els));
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
  // same element, so unplugLabel strips digits before comparing.
  const navLabel = (el) => unplugLabel(el);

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
    const marks = newMarks(NAV_MARKS);

    // The Post button lives outside <nav> (nav holds destinations, Post is
    // a separate CTA beneath it) and has a clean testid, so mark it directly.
    for (const el of document.querySelectorAll(
      '[data-testid="SideNav_NewTweet_Button"], a[href="/compose/post"], a[href="/compose/tweet"]'
    )) {
      marks.get("data-unplug-x-nav-post").add(el);
    }

    const nav = document.querySelector("nav");
    const candidates = nav ? nav.querySelectorAll('a[href], [role="button"], [role="link"], span, div[dir]') : [];

    for (const item of candidates) {
      const label = navLabel(item);
      const href = (item.getAttribute("href") || "").toLowerCase();

      for (const mark of NAV_MARKS) {
        const byLabel = label && mark.labels.includes(label);
        const byPath = href && mark.paths.some((p) => href === p || href.startsWith(p + "/"));
        if (!byLabel && !byPath) continue;
        marks.get(mark.attr).add(navRowRoot(item, nav));
      }
    }
    marks.forEach((els, attr) => unplugMark(attr, els));
  }

  /* ── Mark replies on a post page ──────────────────────────────────── */
  //
  // Everything below the post you opened is a reply. That post isn't
  // always the first cell: when it is itself a reply, X shows the posts it
  // answers above it - which the old "first cell" rule hid instead. So the
  // open post is found by its id: the first cell that links to it (its
  // timestamp, its photos) is the post itself.
  //
  // Until that cell is on screen there's no telling which cells sit below
  // it, so nothing changes then. Hiding a reply too few beats hiding a post
  // from the thread you came to read.

  const REPLY_ATTR = "data-unplug-x-reply";
  let replyPageUrl = null;

  function linksToStatus(cell, id) {
    const exact = new RegExp("/status/" + id + "(?:[/?#]|$)");
    for (const a of cell.querySelectorAll('a[href*="/status/' + id + '"]')) {
      if (exact.test(a.getAttribute("href") || "")) return true;
    }
    return false;
  }

  function markReplies() {
    const m = /^\/[^/]+\/status\/(\d+)/.exec(location.pathname);
    const url = m ? location.pathname : null;
    if (url !== replyPageUrl) {
      // A new page: markers from the last one (X reuses its cells) go.
      for (const el of document.querySelectorAll("[" + REPLY_ATTR + "]")) el.removeAttribute(REPLY_ATTR);
      replyPageUrl = url;
    }
    if (!m) return;

    const cells = document.querySelectorAll('[data-testid="cellInnerDiv"]');
    let focal = -1;
    for (let i = 0; i < cells.length; i++) {
      if (linksToStatus(cells[i], m[1])) { focal = i; break; }
    }
    if (focal === -1) return;

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (i > focal) {
        if (cell.getAttribute(REPLY_ATTR) !== "true") cell.setAttribute(REPLY_ATTR, "true");
      } else if (cell.hasAttribute(REPLY_ATTR)) {
        cell.removeAttribute(REPLY_ATTR);
      }
    }
  }

  /* ── Which settings need which pass ───────────────────────────────── */
  //
  // The rest is pure CSS (content/x.css).

  unplugStartSite({
    site: unplugSiteById("x"),
    onApply: () => forceFollowingFeed(),
    passes: [
      { keys: ["xHideTrending", "xHideWhoToFollow", "xHidePremiumNag"], run: markSidebarModules },
      {
        keys: [
          "xHideNavHome", "xHideNavExplore", "xHideNavNotifs", "xHideNavChat", "xHideNavGrok",
          "xHideNavHistory", "xHideNavCreator", "xHideNavPremium", "xHideNavCommunities",
          "xHideNavBookmarks", "xHideNavProfile", "xHideNavMore", "xHideNavPost", "xHideNotifBadge",
        ],
        run: markNavItems,
      },
      { keys: ["xHideReplies"], run: markReplies },
      { keys: ["xForceFollowing"], run: forceFollowingFeed, acts: true },
    ],
    // The For You tab rule in content/x.css only applies on the home timeline.
    route: (path) => (path === "/home" ? "home" : ""),
  });
})();
