/**
 * Unplug - LinkedIn Content Script
 *
 * Settings sync and page observation come from lib/site-runtime.js; this
 * finds LinkedIn's elements and marks them for content/linkedin.css.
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

  const on = unplugIsOn;

  const FEED = '[data-testid="mainFeed"]';

  const textOf = (el, len) =>
    (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, len || 160);

  const isShown = (el) =>
    el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : el.getClientRects().length > 0;

  // Idempotent attribute write. The scans re-run on every pass, and writing
  // an attribute that's already there would churn style recalc for no reason.
  function flag(el, attr, want) {
    const has = el.getAttribute(attr) === "true";
    if (want && !has) el.setAttribute(attr, "true");
    else if (!want && has) el.removeAttribute(attr);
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
  // it was already on Recent, or we gave up. Once done we stop looking for
  // the control entirely, so this costs nothing per frame after.
  //
  // It gives up if the control hasn't shown up 15 seconds after the feed
  // page opened (LinkedIn has moved or dropped it before), and if the menu
  // never offers "Recent" (a translated UI, or new markup).
  const FIND_TRIGGER_MS = 15000;
  const FIND_OPTION_MS = 3000;
  let sortPhase = "idle";
  let sortSince = performance.now();
  let openedAt = 0;
  let lastPath = location.pathname;

  const isFeedPage = () => /^\/feed\/?$/.test(location.pathname);

  // The control reads "Sort by: Top" (or ": Recent"). Found through text
  // nodes: reading every element's textContent instead re-read the whole
  // feed once per ancestor, on every pass, for as long as the control was
  // missing.
  function findSortControl() {
    const scope = document.querySelector(FEED) || document.querySelector("main") || document.body;
    if (!scope) return null;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!/^\s*sort by\b/i.test(node.nodeValue || "")) continue;
      const el = node.parentElement;
      if (!el) continue;
      // The new build's trigger is often a plain <div> with the handler bound
      // somewhere up the tree; clicking the text bubbles up to it. A real
      // button around or beside the text is better still.
      const trigger =
        el.closest('[role="button"], button, [role="combobox"], [class*="dropdown__trigger"]') ||
        (el.parentElement && el.parentElement.querySelector('[role="button"], button')) ||
        el;
      // The current value ("Top" / "Recent") may sit in a sibling element,
      // so read it from the whole control.
      const box = el.closest('[role="listitem"], [role="button"], button') || el.parentElement || el;
      return { trigger, value: textOf(box, 60).toLowerCase() };
    }
    return null;
  }

  // Searched ONLY inside an open menu. LinkedIn's left rail has a "Recent"
  // heading of its own, and closed <dialog>s (the ad menus) sit in the page
  // all the time, so a wider hunt for that word would sooner or later click
  // the wrong thing.
  function openMenus() {
    return Array.from(
      document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [class*="dropdown__content--is-open"]')
    ).filter((m) => !(m.localName === "dialog" && !m.open) && isShown(m));
  }

  function findRecentOption() {
    for (const menu of openMenus()) {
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
      const control = findSortControl();
      if (!control) {
        // Not rendered yet - look again next pass, within reason.
        if (performance.now() - sortSince > FIND_TRIGGER_MS) sortPhase = "done";
        return;
      }
      if (control.value.includes("recent")) {
        sortPhase = "done"; // already where we want to be, don't touch it
        return;
      }
      sortPhase = "opened";
      openedAt = performance.now();
      control.trigger.click();
      // The menu renders asynchronously, and a quiet page triggers no scans,
      // so check back on a timer too.
      setTimeout(sortFeedByRecent, 400);
      setTimeout(sortFeedByRecent, FIND_OPTION_MS + 100);
      return;
    }

    // "opened": the menu should be up now, so take Recent out of it.
    const option = findRecentOption();
    if (option) {
      option.click();
      sortPhase = "done";
      return;
    }

    // Never found it, so LinkedIn has moved the markup again. Close the menu
    // rather than leave it hanging open over the user's feed - but only if
    // one is open, or the click would open it instead - and stop trying.
    if (performance.now() - openedAt > FIND_OPTION_MS) {
      const control = openMenus().length ? findSortControl() : null;
      if (control) control.trigger.click();
      sortPhase = "done";
    }
  }

  /* ── Mark feed posts ──────────────────────────────────────────────── */

  // Old-build post roots, kept so un-migrated accounts still get the feature.
  const LEGACY_POST_SELECTOR = [
    '[data-id^="urn:li:activity"]',
    '[data-urn^="urn:li:activity"]',
    '[class*="feed-shared-update-v2"]',
  ].join(",");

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

  // The marker also comes off again on leaving the feed page: if the
  // container survives the navigation, it would otherwise blank out the
  // search results or notifications it now holds.
  function markFeedContainer() {
    const feed = isFeedPage()
      ? document.querySelector(FEED) || document.querySelector('[class*="scaffold-finite-scroll"]')
      : null;
    unplugMark("data-unplug-li-feed", new Set(feed ? [feed] : []));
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
  const navName = (el) => unplugLabel(el, { beforeComma: true });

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
        if (row) flag(row, test[0], true);
      }
    }

    for (const el of root.querySelectorAll('button, [role="button"], a[href]')) {
      const name = navName(el);
      if (!name || name.length > 24) continue;
      for (const test of NAV_NAME_TESTS) {
        if (!test[1](name)) continue;
        const row = navRow(el);
        if (row) flag(row, test[0], true);
      }
    }

    // Unread pips are digit-only leaf spans inside a nav row. No nav label is
    // a bare number, so this can't catch one by accident.
    for (const el of root.querySelectorAll("span")) {
      if (el.children.length) continue;
      const t = (el.textContent || "").trim();
      if (!/^\d{1,3}\+?$/.test(t)) continue;
      flag(el, "data-unplug-li-badge", true);
    }
  }

  /* ── Mark sidebar modules by heading text ─────────────────────────── */

  // Cards of your own in the left rail, by where their links go. Only
  // "Add to your feed", which suggests people, has a reason to hold such links.
  const YOUR_PLACES = 'a[href*="/groups"], a[href*="/newsletters"], a[href*="/events"], a[href*="/my-items"]';
  const YOURS = 'a[href*="/in/"], a[href*="/me/"], ' + YOUR_PLACES;

  // Whole-phrase matching, not substrings. Bare "news" is deliberately absent:
  // the left rail has a "Newsletters" row, and both a substring test and a
  // startsWith test would hide it. `never` is what a module can't contain: the
  // card with your name on it has a "Try Premium" of its own.
  const MODULE_TEXT = [
    { attr: "data-unplug-li-news",     never: YOURS, match: ["linkedin news", "today's news", "top stories"] },
    { attr: "data-unplug-li-discover", never: "",    match: ["add to your feed", "people you may know", "recommended for you", "who to follow"] },
    { attr: "data-unplug-li-premium",  never: YOURS, match: ["try premium", "unlock premium", "reactivate premium"] },
  ];

  const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const mod of MODULE_TEXT) {
    mod.re = new RegExp("(^|\\W)(" + mod.match.map(escapeRe).join("|") + ")(\\W|$)");
  }
  const MODULE_ATTRS = MODULE_TEXT.map((m) => m.attr).concat("data-unplug-li-games");

  // Normalized like unplugLabel: lowercase, digits dropped, curly
  // apostrophes straightened ("Today’s news").
  const titleText = (s) =>
    (s || "").replace(/[\u2018\u2019]/g, "'").replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();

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
  function moduleRoot(el, rail, never) {
    const card = el.closest(
      '[id*="RightNav"], [id*="ComponentRef"], section, [class*="artdeco-card"]'
    );
    const others = never ? RAIL_NEIGHBOURS + ", " + never : RAIL_NEIGHBOURS;
    if (card && rail.contains(card) && card !== rail && !(never && card.querySelector(never))) return card;

    let node = el;
    for (let i = 0; i < 9; i++) {
      const parent = node.parentElement;
      if (!parent || parent === rail || !rail.contains(parent)) break;
      if (Array.prototype.some.call(parent.querySelectorAll(others), (n) => !node.contains(n))) break;
      node = parent;
    }
    return node;
  }

  // Headings on the new build are plain divs and spans with hashed class
  // names, so there is no heading element to look for - only short text, and
  // the aria-labels. Text nodes are walked rather than every element's
  // textContent read, which re-read the whole rail once per ancestor.
  function railTitles(rail) {
    const out = [];
    const walker = document.createTreeWalker(rail, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = titleText(node.nodeValue);
      if (text && text.length <= 60 && node.parentElement) out.push([node.parentElement, text]);
    }
    for (const el of rail.querySelectorAll("[aria-label]")) {
      const text = titleText(el.getAttribute("aria-label"));
      if (text && text.length <= 60) out.push([el, text]);
    }
    return out;
  }

  function markSidebarModules() {
    // Both rails are proper landmarks: aria-label="Sidebar" (left) and
    // aria-label="Aside" (right). #feedRightNav... is deliberately NOT here -
    // that's a card inside a rail, and moduleRoot uses it as a climb target.
    const rails = document.querySelectorAll(
      'aside[aria-label], ' +
      '[class*="scaffold-layout__aside"], [class*="scaffold-layout__sidebar"]'
    );

    // Worked out in full first, then synced: the climb can land on a
    // different element than last time (a card renders in stages), and a
    // marker left on the old one would hide the wrong thing.
    const marks = unplugMarks(MODULE_ATTRS);
    for (const rail of rails) {
      for (const [el, text] of railTitles(rail)) {
        for (const mod of MODULE_TEXT) {
          if (!mod.re.test(text)) continue;
          marks.add(mod.attr, moduleRoot(el, rail, mod.never));
        }
      }

      // Games gets found by its link rather than a heading, since the shelf
      // labels itself with the individual puzzle names.
      for (const link of rail.querySelectorAll('a[href*="/games"]')) {
        marks.add("data-unplug-li-games", moduleRoot(link, rail, YOURS));
      }
    }
    marks.done();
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

      // These rows recycle too, so a marker left elsewhere in the post goes.
      const bar = node !== icon && node !== post ? node : null;
      for (const stale of post.querySelectorAll('[data-unplug-li-actionbar="true"]')) {
        if (stale !== bar) stale.removeAttribute("data-unplug-li-actionbar");
      }
      if (bar) flag(bar, "data-unplug-li-actionbar", true);
    }
  }

  /* ── Left rail: the profile card ──────────────────────────────────── */
  //
  // Identified by the link to your own profile (/in/<vanity>) in the feed
  // page's left rail, then climbed to the card. Bounded by text length so it
  // stops at the card rather than swallowing the whole rail.
  //
  // Only there: every other rail's first /in/ link is someone else - a
  // follow suggestion on the feed's right, "People also viewed" on a
  // profile - and their card used to be hidden as yours.

  // The rail that comes before the feed column in the page.
  function leftRail() {
    const main =
      document.querySelector(FEED) ||
      document.querySelector('[class*="scaffold-layout__main"]') ||
      document.querySelector("main");
    if (!main) return null;
    for (const rail of document.querySelectorAll('aside[aria-label], [class*="scaffold-layout__sidebar"]')) {
      if (rail.contains(main) || main.contains(rail)) continue;
      if (rail.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING) return rail;
    }
    return null;
  }

  function markProfileCard() {
    let card = null;
    const rail = isFeedPage() ? leftRail() : null;
    const link = rail && rail.querySelector('a[href*="/in/"]');
    if (link) {
      let node = link;
      for (let i = 0; i < 5; i++) {
        const parent = node.parentElement;
        if (!parent || parent === rail || !rail.contains(parent)) break;
        if ((parent.textContent || "").trim().length > 400 || parent.querySelector(YOUR_PLACES)) break;
        node = parent;
      }
      card = node;
    }
    unplugMark("data-unplug-li-profilecard", new Set(card ? [card] : []));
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
    // Worked out afresh each pass: the rows recycle, so a span that held a
    // count a moment ago may hold something else now.
    const want = new Set();
    for (const post of document.querySelectorAll('[data-unplug-li-post="true"]')) {
      const bar = post.querySelector('[data-unplug-li-actionbar="true"]');
      if (bar) {
        for (const el of bar.querySelectorAll("span, p, div")) {
          if (el.children.length) continue;
          const t = (el.textContent || "").trim();
          if (t && t.length <= 12 && COUNT_RE.test(t)) want.add(el);
        }
      }

      for (const el of post.querySelectorAll("span, p, div")) {
        if (el.children.length) continue;
        const t = (el.textContent || "").trim();
        if (t && t.length <= 28 && SUMMARY_RE.test(t)) want.add(el);
      }
    }
    unplugMark("data-unplug-li-count", want);
  }

  /* ── Sidebar ads ──────────────────────────────────────────────────── */
  //
  // The ad is an <iframe title="advertisement"> with
  // componentkey="MainFeedDesktopNav_feed_ad", plus two sibling <dialog>s for
  // its "Ad Options" menus. Hiding only the iframe leaves the card's border
  // behind, so this climbs to the card - for as long as the ad is all there
  // is. Further up it shares a wrapper with whatever is next to it: LinkedIn's
  // footer on the feed, "People also viewed" on somebody's profile.

  // An ad's own label is a word or two, and has no link.
  const isContent = (el) =>
    !el.matches("dialog, script, style, template") &&
    (el.matches("a[href]") || !!el.querySelector("a[href]") || textOf(el, 41).length > 40);

  function adCard(ad) {
    let node = ad;
    for (let p = ad.parentElement; p && !/^(BODY|MAIN|ASIDE)$/.test(p.tagName); p = p.parentElement) {
      if (Array.prototype.some.call(p.children, (el) => el !== node && isContent(el))) break;
      node = p;
    }
    return node;
  }

  function markAds() {
    const ads = document.querySelectorAll('iframe[title="advertisement" i], [componentkey*="feed_ad"]');
    unplugMark("data-unplug-li-ad", new Set(Array.from(ads, adCard)));
  }

  /* ── Sorting again on a new page ──────────────────────────────────── */

  function restartSort() {
    sortPhase = "idle";
    sortSince = performance.now();
  }

  function keepSorted() {
    // SPA navigation: allow the sort switch a fresh set of attempts on the
    // new page, since each route gets its own feed control.
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      restartSort();
    }
    sortFeedByRecent();
  }

  // What the feed page shows instead of the feed. The anchor is the
  // container markFeedContainer() marks, which only exists on /feed/.
  const feedCard = unplugCalmCard({
    id: "linkedin-feed",
    when: () => on("linkedinHideFeed") && isFeedPage(),
    anchor: () => document.querySelector('[data-unplug-li-feed="true"]'),
    title: "What brings you to LinkedIn?",
    text: "Your feed is hidden. Search, or go straight where you meant to.",
    search: {
      placeholder: "Search LinkedIn",
      url: (q) => location.origin + "/search/results/all/?keywords=" + encodeURIComponent(q),
    },
    links: [
      { label: "My Network", href: "/mynetwork/" },
      { label: "Jobs", href: "/jobs/" },
      { label: "Messaging", href: "/messaging/" },
      { label: "Notifications", href: "/notifications/" },
    ],
    peek: { key: "linkedinHideFeed", minutes: 5, label: "Show the feed for 5 minutes" },
  });

  // Which settings need which pass, in order: the action bars and the counts
  // are looked for inside the posts the first pass marks.
  unplugStartSite({
    site: unplugSiteById("linkedin"),
    cards: [feedCard],
    passes: [
      {
        keys: [
          "linkedinHideReactionPosts", "linkedinHidePromoted", "linkedinHideSuggested",
          "linkedinHideComposer", "linkedinGrayImages", "linkedinHideReactionBar", "linkedinHideMetrics",
        ],
        run: markFeedPosts,
      },
      { keys: ["linkedinHideFeed"], run: markFeedContainer },
      { keys: ["linkedinHideReactionBar", "linkedinHideMetrics"], run: markActionBars },
      { keys: ["linkedinHideMetrics"], run: markCounts },
      {
        keys: [
          "linkedinHideNavHome", "linkedinHideNavNetwork", "linkedinHideNavJobs", "linkedinHideNavMessaging",
          "linkedinHideNavNotifs", "linkedinHideNavMe", "linkedinHideNavBusiness", "linkedinHidePremiumBtn",
          "linkedinHideNotifBadges",
        ],
        run: markNavItems,
      },
      {
        keys: ["linkedinHideNews", "linkedinHideDiscover", "linkedinHidePremiumNag", "linkedinHideGames"],
        run: markSidebarModules,
      },
      { keys: ["linkedinHideAds"], run: markAds },
      { keys: ["linkedinHideProfileCard"], run: markProfileCard },
      { keys: ["linkedinSortRecent"], run: keepSorted, acts: true },
    ],
    onApply: (changed) => {
      // Turned on just now: switch, even if an earlier attempt gave up.
      if (changed && changed.includes("linkedinSortRecent")) restartSort();
      sortFeedByRecent();
    },
    // The whole-feed rule in content/linkedin.css only applies on /feed/.
    route: (path) => (/^\/feed\/?$/.test(path) ? "feed" : ""),
  });
})();
