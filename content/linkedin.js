/**
 * Unplug - LinkedIn Content Script
 *
 * Same pattern as the YouTube, Reddit and X scripts: a thin JS layer that
 * syncs settings from browser.storage.local onto data-unplug-* attributes on
 * <html>, plus active element discovery via MutationObserver.
 *
 * LinkedIn is mid-migration to a server-driven UI framework (the giveaway is
 * data-sdui-screen and data-component-type="LazyColumn" - a cross-platform UI
 * spec rendered to the web). On that new build, class names are CSS-module
 * hashes like "_005955e4" and change on every deploy, so they are not used
 * here at all. The old build's semantic class names (feed-shared-update-v2,
 * global-nav__primary-item) are kept alongside the new selectors, because not
 * every account has been migrated yet.
 *
 * Handles that hold up on the new build, verified against a live page:
 *   - [data-testid="mainFeed"] - the feed, a role="list" of role="listitem"
 *   - each post's text begins with the literal string "Feed post"
 *   - aria-label="View Sponsored Content" on promoted posts
 *   - aside[aria-label] landmarks for the rails, #workspace for main
 *   - nav hrefs (/feed/, /jobs/, /messaging/), which survive redesigns AND
 *     localization - LinkedIn ships in dozens of languages, so matching
 *     visible label text alone would break for most of the world
 *
 * data-testid is NOT a general-purpose handle here: apart from "mainFeed" its
 * values are hashes too. Nor are element ids, apart from #workspace and the
 * SVG icon names (#comment-small, #repost-small).
 *
 * Text matching is the last resort (module headings, the "Promoted" tag,
 * reaction context lines) and is English-only by nature. The failure mode is
 * a toggle that does nothing on a localized UI, not a broken page.
 */

(function () {
  "use strict";

  const root = document.documentElement;

  const on = (key) => root.getAttribute("data-unplug-" + key) === "true";

  // Normalized visible text: aria-label wins (it's what the user is really
  // pointing at), digits stripped so an unread badge baked into the same
  // element doesn't spoil the comparison.
  function labelOf(el) {
    const aria = el.getAttribute && el.getAttribute("aria-label");
    const text = aria || el.textContent || "";
    return text.replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  /* ── Settings sync ────────────────────────────────────────────────── */

  function applySettings(settings) {
    for (const s of LINKEDIN_SETTINGS) {
      const value = settings[s.key] != null ? settings[s.key] : s.default;
      root.setAttribute("data-unplug-" + s.key, String(value));
    }
    sortFeedByRecent();
  }

  function applyDefaults() {
    for (const s of LINKEDIN_SETTINGS) {
      root.setAttribute("data-unplug-" + s.key, String(s.default));
    }
  }

  function loadAndApply() {
    browser.storage.local.get(getLinkedInDefaults()).then(applySettings);
  }

  /* ── Force the "Recent" feed sort ─────────────────────────────────── */
  //
  // LinkedIn defaults the feed to "Top" - its algorithmic ranking - and
  // quietly puts you back there. Same complaint as X's For You tab, so the
  // same answer: actively switch it rather than hiding the control.
  //
  // It takes two passes, because opening the dropdown renders its options
  // asynchronously: one pass clicks the trigger, a later one picks "Recent"
  // out of the open menu.

  // Phases: "idle" -> "opened" -> "done". Done means one of: we switched it,
  // it was already on Recent, or we gave up. Once done we stop scanning the
  // page for the control entirely, so this costs nothing per frame after.
  const MAX_MENU_PASSES = 10;
  let sortPhase = "idle";
  let menuPasses = 0;
  let lastPath = location.pathname;

  const isFeedPage = () => /^\/feed\/?$/.test(location.pathname);

  function findSortTrigger() {
    const scope = document.querySelector(FEED) || document;
    let found = null;
    // Document order puts a matching descendant after its ancestor, so the
    // last match is the innermost one - that's what actually takes the click.
    // Plain <div> is in the list because the new build's trigger has no role.
    for (const el of scope.querySelectorAll(
      '[role="listitem"], [role="button"], [role="combobox"], button, div, [class*="dropdown__trigger"]'
    )) {
      if (/^sort by:/.test(textOf(el, 40).toLowerCase())) found = el;
    }
    if (!found) return null;
    // Clicking a plain <div> only works if SDUI bound the handler there, so
    // prefer a real button inside it, then one wrapping it.
    return (
      found.querySelector('[role="button"], button') ||
      found.closest('[role="button"], button') ||
      found
    );
  }

  // Searched ONLY inside a menu/dialog container. LinkedIn's left rail has a
  // "Recent" heading of its own, so a document-wide hunt for that word would
  // sooner or later click the wrong thing.
  function findRecentOption() {
    for (const menu of document.querySelectorAll(
      '[role="menu"], [role="listbox"], [role="dialog"], [class*="dropdown__content--is-open"]'
    )) {
      for (const el of menu.querySelectorAll(
        '[role="menuitem"], [role="option"], [role="button"], button, span, div'
      )) {
        if (textOf(el, 20).toLowerCase() === "recent") return el;
      }
    }
    return null;
  }

  function sortFeedByRecent() {
    if (!on("linkedinSortRecent")) return;
    if (!isFeedPage()) return;
    if (sortPhase === "done") return;

    if (sortPhase === "idle") {
      const trigger = findSortTrigger();
      if (!trigger) return; // control hasn't rendered yet - look again next pass
      // Reads "Sort by: Top" / "Sort by: Recent", so the current value is
      // right there in the trigger's own text.
      if (textOf(trigger, 40).toLowerCase().includes("recent")) {
        sortPhase = "done"; // already where we want to be, don't touch it
        return;
      }
      sortPhase = "opened";
      menuPasses = 0;
      trigger.click();
      return;
    }

    // "opened": the menu should be up now, so take Recent out of it.
    menuPasses++;
    const option = findRecentOption();
    if (option) {
      option.click();
      sortPhase = "done";
      return;
    }

    // Never found it, so LinkedIn has moved the markup again. Close the menu
    // rather than leave it hanging open over the user's feed, and stop trying.
    if (menuPasses >= MAX_MENU_PASSES) {
      const trigger = findSortTrigger();
      if (trigger) trigger.click();
      sortPhase = "done";
    }
  }

  /* ── Mark feed posts ──────────────────────────────────────────────── */

  const FEED = '[data-testid="mainFeed"]';

  // Old-build post roots, kept so un-migrated accounts still get the feature.
  const LEGACY_POST_SELECTOR = [
    '[data-id^="urn:li:activity"]',
    '[data-urn^="urn:li:activity"]',
    '[class*="feed-shared-update-v2"]',
  ].join(",");

  const textOf = (el, len) =>
    (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, len || 160);

  // Idempotent attribute write. markFeedPosts re-runs on every pass, and
  // writing an attribute that's already there would churn style recalc for
  // no reason.
  function flag(el, attr, want) {
    const has = el.getAttribute(attr) === "true";
    if (want && !has) el.setAttribute(attr, "true");
    else if (!want && has) el.removeAttribute(attr);
  }

  // "Anjali - likes this", "Lily Nguyen commented" - LinkedIn resurfacing a
  // stranger's post because somebody in your network tapped a reaction.
  // Consistently the loudest complaint about the feed. Reposts are
  // deliberately NOT in this list: those are someone choosing to share
  // something, which is the part of the feed people actually want.
  const REACTION_PHRASES = [
    "likes this",
    "liked this",
    "commented",
    "reacted to this",
    "celebrates this",
    "loves this",
    "supports this",
    "finds this insightful",
    "curious about this",
    "replied to this",
  ];

  const SUGGESTED_PHRASES = [
    "follows this page",
    "suggested",
    "recommended for you",
    "based on your",
    "people you may know",
  ];

  // The post's first few non-empty text nodes, in document order, lowercased.
  //
  // This reads structure instead of slicing item.textContent, and that matters
  // in both directions. textContent concatenates the nodes, so "Promoted" ends
  // up welded into "...followersPromotedDoes it ever..." with no word boundary
  // to anchor on, and a character window wide enough to reach it is also wide
  // enough to swallow body text - which would flag any post whose body happens
  // to say "likes this" or "I commented on". Each line is its own element, so
  // taking the first few elements keeps the context line and excludes the body.
  function leadTexts(item, limit) {
    const out = [];
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const t = (node.nodeValue || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (!t || t === "feed post") continue;
      out.push(t);
      if (out.length >= limit) break;
    }
    return out;
  }

  // Classifies one feed row. Every marker is written on every path, including
  // the false cases: these rows get recycled, so a row that used to be the
  // composer and is now a post has to lose its old marker - otherwise "hide
  // the composer" would hide a post instead.
  function classifyItem(item, text) {
    const lower = text.toLowerCase();

    // The composer and the sort control are rows in the same list as the
    // posts, so they have to be told apart first - otherwise "hide the feed"
    // takes the controls with it. Prefix tests, so they can't misfire.
    const isComposer = lower.indexOf("start a post") === 0;
    const isSortRow = lower.indexOf("sort by:") === 0;

    // Anything else that isn't a post: "New posts" dividers and friends.
    const isPost =
      !isComposer &&
      !isSortRow &&
      (lower.indexOf("feed post") === 0 || item.matches(LEGACY_POST_SELECTOR));

    // The context line ("Anjali - likes this", "Lily Nguyen commented") is the
    // post's first line, so only the first three are considered.
    const context = isPost ? leadTexts(item, 3) : [];

    // "Promoted" is its own element and can sit a few lines down, after the
    // company name and follower count - hence the wider window and the exact
    // match. The Sponsored aria-label is the more reliable signal when present.
    const promoted =
      isPost &&
      (!!item.querySelector('[aria-label*="Sponsored" i]') ||
        leadTexts(item, 6).indexOf("promoted") !== -1);

    flag(item, "data-unplug-li-composer", isComposer);
    flag(item, "data-unplug-li-post", isPost);
    flag(item, "data-unplug-li-promoted", promoted);
    flag(
      item,
      "data-unplug-li-reaction",
      context.some((line) => REACTION_PHRASES.some((f) => line.indexOf(f) !== -1))
    );
    flag(
      item,
      "data-unplug-li-suggested",
      context.some((line) => SUGGESTED_PHRASES.some((f) => line.indexOf(f) !== -1))
    );
  }

  function markFeedPosts() {
    const feed = document.querySelector(FEED);

    if (feed) {
      // This is a LazyColumn - it recycles its nodes, so a cached verdict
      // would end up on whatever post reused the element. Only ~11 rows are
      // mounted at a time, so re-classifying every pass is both cheap and
      // the only correct option.
      for (const item of feed.querySelectorAll('[role="listitem"]')) {
        classifyItem(item, textOf(item));
      }
      return;
    }

    // Old build: posts are their own elements rather than list rows.
    for (const post of document.querySelectorAll(LEGACY_POST_SELECTOR)) {
      classifyItem(post, textOf(post));
    }
  }

  /* ── Mark the feed container ──────────────────────────────────────── */
  //
  // Marked from JS rather than hidden straight from CSS because the same
  // infinite-scroll container is used for search results and notifications -
  // a bare CSS rule would blank those out too.

  function markFeedContainer() {
    if (!isFeedPage()) return;
    const feed =
      document.querySelector(FEED) ||
      document.querySelector('[class*="scaffold-finite-scroll"]');
    if (feed && !feed.hasAttribute("data-unplug-li-feed")) {
      feed.setAttribute("data-unplug-li-feed", "true");
    }
  }

  /* ── Mark nav items ───────────────────────────────────────────────── */

  // Stops the climb below from swallowing a neighbouring nav entry.
  function countNavLinks(el) {
    return el.querySelectorAll("a[href]").length;
  }

  // Old build gave every nav entry a real <li>; the new one is nested divs
  // with hashed classes. So: prefer the <li> when there is one, otherwise
  // climb until the next step would swallow a second link or hit a landmark.
  function navRow(el) {
    const li = el.closest("li");
    if (li) return li;

    let node = el;
    for (let i = 0; i < 5; i++) {
      const parent = node.parentElement;
      if (!parent) break;
      if (/^(BODY|MAIN|HEADER|NAV|ASIDE|SECTION|FOOTER)$/.test(parent.tagName)) break;
      if (countNavLinks(parent) > 1) break;
      node = parent;
    }
    return node;
  }

  // Normalized pathname with any trailing slash removed, so that "/jobs/"
  // and "/jobs" compare equal.
  function pathOf(el) {
    const href = el.getAttribute("href");
    if (!href) return "";
    try {
      return new URL(href, location.origin).pathname.toLowerCase().replace(/\/+$/, "") || "/";
    } catch (e) {
      return "";
    }
  }

  // The nav container, newest handle first. data-testid="primary-nav" wraps
  // the whole top bar; #primaryNavLinksComponentRef is the <ul> of links.
  function navRoot() {
    return (
      document.querySelector('[data-testid="primary-nav"]') ||
      document.getElementById("primaryNavLinksComponentRef") ||
      document.getElementById("global-nav") ||
      document.querySelector("header nav") ||
      document.querySelector("header")
    );
  }

  // Nav aria-labels read "Home, 1 new notification" / "Jobs, 0 new
  // notifications", so the name is everything before the first comma.
  function navName(el) {
    const aria = el.getAttribute("aria-label") || "";
    const text = aria || el.textContent || "";
    return text.split(",")[0].replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  // Path tests. "/feed" is deliberately absent: the "Unlock Premium" link in
  // the nav is href="/feed/#", which would match it, and real Home is a
  // <button aria-current="true"> with no href at all - so Home is matched by
  // name below instead.
  const NAV_PATH_TESTS = [
    ["data-unplug-li-nav-network", (x) => x.indexOf("/mynetwork") === 0],
    ["data-unplug-li-nav-jobs", (x) => x.indexOf("/jobs") === 0],
    ["data-unplug-li-nav-messaging", (x) => x.indexOf("/messaging") === 0],
    ["data-unplug-li-nav-notifs", (x) => x.indexOf("/notifications") === 0],
    ["data-unplug-li-nav-premium", (x) => x.indexOf("/premium") === 0],
  ];

  // Home, Me and For Business are buttons with no href. The premium entry is
  // a link whose href goes nowhere useful, so it is matched by name too.
  const NAV_NAME_TESTS = [
    ["data-unplug-li-nav-home", (n) => n === "home"],
    ["data-unplug-li-nav-me", (n) => n === "me"],
    ["data-unplug-li-nav-business", (n) => n === "for business" || n === "business"],
    [
      "data-unplug-li-nav-premium",
      (n) =>
        n.indexOf("unlock premium") === 0 ||
        n.indexOf("try premium") === 0 ||
        n.indexOf("reactivate premium") === 0 ||
        n.indexOf("retry premium") === 0,
    ],
  ];

  function markNavItems() {
    const root = navRoot();
    if (!root) return;

    for (const el of root.querySelectorAll("a[href]")) {
      const path = pathOf(el);
      if (!path) continue;
      for (const test of NAV_PATH_TESTS) {
        if (!test[1](path)) continue;
        const row = navRow(el);
        if (row) row.setAttribute(test[0], "true");
      }
    }

    for (const el of root.querySelectorAll('button, [role="button"], a[href]')) {
      const name = navName(el);
      if (!name || name.length > 24) continue;
      for (const test of NAV_NAME_TESTS) {
        if (!test[1](name)) continue;
        const row = navRow(el);
        if (row) row.setAttribute(test[0], "true");
      }
    }

    // Unread pips are digit-only leaf spans inside a nav row. No nav label is
    // a bare number, so this can't catch one by accident.
    for (const el of root.querySelectorAll("span")) {
      if (el.children.length) continue;
      const t = (el.textContent || "").trim();
      if (!/^\d{1,3}\+?$/.test(t)) continue;
      if (!el.hasAttribute("data-unplug-li-badge")) el.setAttribute("data-unplug-li-badge", "true");
    }
  }

  /* ── Mark sidebar modules by heading text ─────────────────────────── */

  // Whole-phrase matching, not substrings. Bare "news" is deliberately absent:
  // the left rail has a "Newsletters" row, and both a substring test and a
  // startsWith test would hide it.
  const MODULE_TEXT = [
    { attr: "data-unplug-li-news",     match: ["linkedin news", "today's news", "top stories"] },
    { attr: "data-unplug-li-discover", match: ["add to your feed", "people you may know", "recommended for you", "who to follow"] },
    { attr: "data-unplug-li-premium",  match: ["try premium", "unlock premium", "reactivate premium"] },
  ];

  const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const mod of MODULE_TEXT) {
    mod.re = new RegExp("(^|\\W)(" + mod.match.map(escapeRe).join("|") + ")(\\W|$)");
  }

  // Modules are wrapped in an artdeco card; fall back to the element itself
  // rather than risk climbing out to the whole rail.
  // Landmarks that mean "this element already contains a different card".
  // The rail's cards are siblings under one container, so the moment a climb
  // would take in one of these, it has gone a card too far. A text-length
  // bound can't do this job - the news card alone runs to a few hundred
  // characters, and the ad shares a wrapper with LinkedIn's whole footer.
  const RAIL_NEIGHBOURS =
    'footer, nav, iframe[title="advertisement" i], [id*="ComponentRef"], [componentkey*="feed_ad"]';

  // Prefer a wrapper whose id actually names the module
  // (#feedRightNavGamesComponentRef); the old build had artdeco cards. Failing
  // both, climb as far as possible without engulfing a neighbour, so that the
  // card's own border and padding go with its contents rather than being left
  // behind as an empty box.
  function moduleRoot(el, rail) {
    const card = el.closest(
      '[id*="RightNav"], [id*="ComponentRef"], section, [class*="artdeco-card"]'
    );
    if (card && rail.contains(card) && card !== rail) return card;

    let node = el;
    for (let i = 0; i < 9; i++) {
      const parent = node.parentElement;
      if (!parent || parent === rail || !rail.contains(parent)) break;
      const neighbour = parent.querySelector(RAIL_NEIGHBOURS);
      if (neighbour && !node.contains(neighbour)) break;
      node = parent;
    }
    return node;
  }

  function markSidebarModules() {
    // Both rails are proper landmarks: aria-label="Sidebar" (left) and
    // aria-label="Aside" (right). #feedRightNav... is deliberately NOT here -
    // that's a card inside a rail, and moduleRoot uses it as a climb target.
    const rails = document.querySelectorAll(
      'aside[aria-label], ' +
      '[class*="scaffold-layout__aside"], [class*="scaffold-layout__sidebar"]'
    );

    for (const rail of rails) {
      // Clear this rail's previous module markers first. The climb below can
      // land on a different element than last time (a card renders in stages),
      // and a marker left on the old one would hide the wrong thing.
      for (const stale of rail.querySelectorAll(
        '[data-unplug-li-news], [data-unplug-li-discover], [data-unplug-li-premium], [data-unplug-li-games]'
      )) {
        stale.removeAttribute("data-unplug-li-news");
        stale.removeAttribute("data-unplug-li-discover");
        stale.removeAttribute("data-unplug-li-premium");
        stale.removeAttribute("data-unplug-li-games");
      }

      // Headings on the new build are plain divs and spans with hashed class
      // names, so there is no heading element to look for - only short text.
      const headings = rail.querySelectorAll('h1, h2, h3, [role="heading"], a, span, div');
      for (const el of headings) {
        const text = labelOf(el);
        if (!text || text.length > 60) continue;
        for (const mod of MODULE_TEXT) {
          if (!mod.re.test(text)) continue;
          const target = moduleRoot(el, rail);
          if (target && !target.hasAttribute(mod.attr)) target.setAttribute(mod.attr, "true");
        }
      }

      // Games gets found by its link rather than a heading, since the shelf
      // labels itself with the individual puzzle names.
      for (const link of rail.querySelectorAll('a[href*="/games"]')) {
        const target = moduleRoot(link, rail);
        if (target && !target.hasAttribute("data-unplug-li-games")) {
          target.setAttribute("data-unplug-li-games", "true");
        }
      }
    }
  }

  /* ── Mark the action bar (like / comment / repost / send) ─────────── */
  //
  // The SVG icon ids are one of the few names the new build doesn't hash
  // (#comment-small, #repost-small), so the row is found by climbing from a
  // post's comment icon until the ancestor also holds the repost icon. Scoped
  // to one post at a time, so the climb can never escape into the feed.

  function markActionBars() {
    for (const post of document.querySelectorAll('[data-unplug-li-post="true"]')) {
      const icon = post.querySelector("svg#comment-small");
      if (!icon) continue;

      let node = icon;
      for (let i = 0; i < 6; i++) {
        const parent = node.parentElement;
        if (!parent || parent === post) break;
        node = parent;
        if (node.querySelector("svg#repost-small")) break;
      }

      // Clear this post's previous marker first - these rows recycle too.
      for (const stale of post.querySelectorAll('[data-unplug-li-actionbar="true"]')) {
        stale.removeAttribute("data-unplug-li-actionbar");
      }
      if (node !== icon && node !== post) {
        node.setAttribute("data-unplug-li-actionbar", "true");
      }
    }
  }

  /* ── Left rail: the profile card ──────────────────────────────────── */
  //
  // Identified by the link to your own profile (/in/<vanity>) inside a rail,
  // then climbed to the card. Bounded by text length so it stops at the card
  // rather than swallowing the whole rail.

  function markProfileCard() {
    for (const rail of document.querySelectorAll('aside[aria-label], [class*="scaffold-layout__sidebar"]')) {
      const link = rail.querySelector('a[href*="/in/"]');
      if (!link) continue;

      let node = link;
      for (let i = 0; i < 5; i++) {
        const parent = node.parentElement;
        if (!parent || parent === rail || !rail.contains(parent)) break;
        if ((parent.textContent || "").trim().length > 400) break;
        node = parent;
      }
      if (!node.hasAttribute("data-unplug-li-profilecard")) {
        node.setAttribute("data-unplug-li-profilecard", "true");
      }
    }
  }

  /* ── Engagement counts ────────────────────────────────────────────── */
  //
  // Two shapes: bare numbers sitting in the action bar next to each icon, and
  // "N reactions" / "N comments" summary lines above it. Only leaf elements
  // are marked, so the buttons keep working - and bare numbers are looked for
  // ONLY inside the action bar, since a post body can easily be just a digit.

  const COUNT_RE = /^\d[\d.,]*\s*[km]?$/i;
  const SUMMARY_RE = /^\d[\d.,]*\s*[km]?\s+(reaction|comment|repost|share|impression)s?$/i;

  function markCounts() {
    for (const post of document.querySelectorAll('[data-unplug-li-post="true"]')) {
      const bar = post.querySelector('[data-unplug-li-actionbar="true"]');
      if (bar) {
        for (const el of bar.querySelectorAll("span, p, div")) {
          if (el.children.length) continue;
          const t = (el.textContent || "").trim();
          if (!t || t.length > 12 || !COUNT_RE.test(t)) continue;
          if (!el.hasAttribute("data-unplug-li-count")) el.setAttribute("data-unplug-li-count", "true");
        }
      }

      for (const el of post.querySelectorAll("span, p, div")) {
        if (el.children.length) continue;
        const t = (el.textContent || "").trim();
        if (!t || t.length > 28 || !SUMMARY_RE.test(t)) continue;
        if (!el.hasAttribute("data-unplug-li-count")) el.setAttribute("data-unplug-li-count", "true");
      }
    }
  }

  /* ── Sidebar ads ──────────────────────────────────────────────────── */
  //
  // The ad is an <iframe title="advertisement"> with
  // componentkey="MainFeedDesktopNav_feed_ad", plus two sibling <dialog>s for
  // its "Ad Options" menus. Hiding only the iframe leaves the card's border
  // behind, so this climbs to the card - but the ad shares an outer wrapper
  // with LinkedIn's About/Accessibility/Help footer, so the climb stops the
  // moment a step would include a <footer>.

  function markAds() {
    const ads = document.querySelectorAll(
      'iframe[title="advertisement" i], [componentkey*="feed_ad"]'
    );
    for (const ad of ads) {
      let node = ad;
      for (let i = 0; i < 4; i++) {
        const parent = node.parentElement;
        if (!parent || parent === document.body) break;
        if (parent.querySelector("footer, nav")) break;
        node = parent;
      }
      if (!node.hasAttribute("data-unplug-li-ad")) {
        node.setAttribute("data-unplug-li-ad", "true");
      }
    }
  }

  /* ── Run all marking ──────────────────────────────────────────────── */

  function scanAll() {
    // SPA navigation: allow the sort switch a fresh set of attempts on the
    // new page, since each route gets its own feed control.
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      sortPhase = "idle";
      menuPasses = 0;
    }

    markFeedPosts();
    markFeedContainer();
    markActionBars();
    markCounts();
    markNavItems();
    markSidebarModules();
    markAds();
    markProfileCard();
    sortFeedByRecent();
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
