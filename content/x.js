/**
 * Unplug - X / Twitter Content Script
 *
 * Settings sync and page observation come from lib/site-runtime.js; this
 * finds X's elements and marks them for content/x.css.
 *
 * There are two X's. The older one has hashed class names (css-1dbjc4n and
 * friends), and data-testid attributes that say what things are. The one
 * rebuilt in 2026, which X is moving everybody to country by country, has none
 * of those test ids, and other attributes instead. Nothing here asks which one
 * it's on: each thing is looked for the way either of them has it. A toggle
 * that stops working is usually one of those attributes having changed.
 */

(function () {
  "use strict";

  /* ── Open the home page on Following ──────────────────────────────── */
  //
  // The complaint isn't that a "For You" tab exists, it's that X keeps
  // putting you back on it. Hiding the tab does nothing about that, so
  // this actively switches to Following when For You is the live tab. Going
  // there yourself is another matter: you're left there until you come back.

  // A photo, or the box to write a post in, has an address of its own but
  // opens on top of the page you were on, which is still the one that counts.
  let page = "";
  function pageAt(path) {
    if (!/\/status\/\d+\/(photo|video|mediaviewer)|^\/compose\//.test(path)) page = path;
    return page;
  }

  const TAB_ROW = ':is(main, [data-testid="primaryColumn"]) [role="tablist"]';

  // The home timeline's tabs: For you first, Following second, then any
  // pinned lists. The rebuilt X says which is which. On the older one English
  // labels are checked first; in any other language the positions are what's
  // left to go on.
  function homeTabs() {
    const tabs = document.querySelectorAll(TAB_ROW + ' [role="tab"]');
    if (tabs.length < 2) return null;
    let forYou = null;
    let following = null;
    for (const tab of tabs) {
      const name = tab.getAttribute("data-pinned-timeline") || (tab.textContent || "").trim().toLowerCase();
      if (name === "for-you" || name === "for you") forYou = tab;
      else if (name === "following") following = tab;
    }
    return { forYou: forYou || tabs[0], following: following || tabs[1] };
  }

  const openFollowing = unplugPresser({
    find() {
      // Only the home timeline has these tabs.
      if (!unplugIsOn("xForceFollowing") || pageAt(location.pathname) !== "/home") return null;
      const tabs = homeTabs();
      return tabs && tabs.forYou.getAttribute("aria-selected") === "true" ? tabs.following : null;
    },
    every: 1000,
    tries: 5,
    subject: () => pageAt(location.pathname),
    yours: TAB_ROW,
  });

  /* ── Mark the boxes in the right sidebar ──────────────────────────── */
  //
  // Trends, who to follow and the premium upsell share the same generic
  // markup. They're told apart by what only one of them holds, which works in
  // any language, or by their title.

  // The older X's column has a test id; the rebuilt one's is an <aside>.
  const SIDEBAR = '[data-testid="sidebarColumn"], main + aside';
  const BOX = 'aside, section, [role="complementary"]';

  // The box `el` is in. The older X splits some boxes' marker and content
  // across sibling divs, so the wrapper is taken if this box is all it's for:
  // not when the search field, the page's small print or another box is in
  // there too.
  function wholeBox(el, sidebar) {
    const closest = el.closest(BOX);
    const box = closest && closest !== sidebar && sidebar.contains(closest) ? closest : el;
    const wrapper = box.parentElement;
    if (!wrapper || wrapper === sidebar || !sidebar.contains(wrapper)) return box;
    const others = wrapper.querySelectorAll(BOX + ", input, nav, footer");
    return Array.prototype.some.call(others, (other) => !box.contains(other)) ? box : wrapper;
  }

  // Titles are matched whole (a multi-word title may run on, as in
  // "Who to follow · See all"): substring matching used to let an account
  // called "... News" in Who to follow, or a trend that mentioned
  // "premium", mark the wrong module.
  const MODULES = [
    {
      attr: "data-unplug-x-trending",
      holds: '[data-testid="news_sidebar"], a[href^="/i/trending/"], a[href="/explore"]',
      titles: ["trending", "trends for you", "what's happening", "today's news", "news"],
    },
    {
      attr: "data-unplug-x-who-to-follow",
      holds: "[data-who-to-follow]",
      titles: ["who to follow", "you might like", "suggested", "suggested for you", "people to follow", "relevant people"],
    },
    {
      attr: "data-unplug-x-premium",
      holds: 'a[href^="/i/premium_sign_up"]',
      titles: ["subscribe to premium", "upgrade to premium", "get verified", "premium"],
    },
  ];

  function isTitle(text, title) {
    return text === title || (title.includes(" ") && text.startsWith(title + " "));
  }

  // Text inside an account card, a post or a trend is content, not a title,
  // and neither is the small print at the bottom.
  const NOT_A_TITLE = [
    '[data-testid="UserCell"]', '[data-testid="trend"]', '[data-testid="tweet"]',
    "article", "[data-href]", "[data-navigation-stop]", "nav", "footer",
  ].join(", ");

  function markSidebarModules() {
    const sidebar = document.querySelector(SIDEBAR);
    if (!sidebar) return;
    const marks = unplugMarks(MODULES.map((m) => m.attr));

    for (const mod of MODULES) {
      for (const el of sidebar.querySelectorAll(mod.holds)) marks.add(mod.attr, wholeBox(el, sidebar));
    }

    // The rebuilt X has a heading on each box. On the older one titles live in
    // anything from an <h2 role="heading"> to a bare <span>, so check leaf spans
    // too, plus the aria-label X puts on the <aside>.
    const HEADING = 'h1, h2, [role="heading"]';
    const candidates = sidebar.querySelectorAll(sidebar.localName === "aside" ? HEADING : HEADING + ", aside[aria-label], span");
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

      for (const mod of MODULES) {
        if (mod.titles.some((t) => isTitle(text, t))) marks.add(mod.attr, wholeBox(el, sidebar));
      }
    }
    marks.done();
  }

  /* ── Mark nav items by destination ────────────────────────────────── */

  // Matched on where it goes, or on the visible label: on the older X the
  // newer items (Chat, More) have no address, but the label is right there and
  // it's what the user is pointing at anyway.
  const NAV_MARKS = [
    { attr: "data-unplug-x-nav-home",        labels: ["home"],             path: "/home" },
    { attr: "data-unplug-x-nav-explore",     labels: ["explore"],          path: "/explore" },
    { attr: "data-unplug-x-nav-notifs",      labels: ["notifications"],    path: "/notifications" },
    { attr: "data-unplug-x-nav-chat",        labels: ["chat", "messages"], path: "/messages|/i/chat" },
    { attr: "data-unplug-x-nav-grok",        labels: ["grok"],             path: "/i/grok" },
    { attr: "data-unplug-x-nav-history",     labels: ["history"],          path: "/i/history" },
    { attr: "data-unplug-x-nav-creator",     labels: ["creator studio"],   path: "/i/creator-studio|/i/studio|/i/jf/creators" },
    { attr: "data-unplug-x-nav-premium",     labels: ["premium"],          path: "/i/premium|/i/premium_sign_up" },
    { attr: "data-unplug-x-nav-communities", labels: ["communities"],      path: "(/\\w+)?/communities" },
    { attr: "data-unplug-x-nav-bookmarks",   labels: ["bookmarks"],        path: "(/i)?/bookmarks" },
    { attr: "data-unplug-x-nav-profile",     labels: ["profile"] },
    { attr: "data-unplug-x-nav-more",        labels: ["more"] },
    { attr: "data-unplug-x-nav-post",        labels: ["post"],             path: "/compose/post|/compose/tweet" },
  ];
  for (const mark of NAV_MARKS) mark.path = mark.path && new RegExp("^(" + mark.path + ")(?:[/?#]|$)", "i");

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
    const marks = unplugMarks(NAV_MARKS.map((m) => m.attr));

    // The Post button lives outside <nav> (nav holds destinations, Post is
    // a separate CTA beneath it) and is easy to tell, so mark it directly.
    for (const el of document.querySelectorAll(
      '[data-testid="SideNav_NewTweet_Button"], #sidebar-compose-post, a[href="/compose/post"], a[href="/compose/tweet"]'
    )) {
      marks.add("data-unplug-x-nav-post", el);
    }

    const nav = Array.from(document.querySelectorAll("nav")).find((n) => n.querySelector('a[href="/home"]'));
    const candidates = nav ? nav.querySelectorAll('a[href], [role="button"], [role="link"], span, div[dir]') : [];

    for (const item of candidates) {
      const label = navLabel(item);
      const href = item.getAttribute("href");
      for (const mark of NAV_MARKS) {
        if (!mark.labels.includes(label) && !(href && mark.path && mark.path.test(href))) continue;
        marks.add(mark.attr, navRowRoot(item, nav));
      }
    }
    marks.done();
  }

  /* ── Mark replies on a post page ──────────────────────────────────── */
  //
  // Everything below the post you opened is a reply, as long as it's in the same
  // list: the older X builds "What's happening" from the same rows. There can
  // be two lists with that post in them, as a photo opens on top of the page
  // with the replies beside it.
  //
  // The post isn't always the first in its list: when it is itself a reply, X
  // shows the posts it answers above it. It links to itself (its time, its
  // photos), but so do posts that quote it, and the timeline behind a photo.
  // What tells it apart is that it's the only one you can't tab to.
  //
  // Until it's on screen there's no telling what sits below it, so nothing
  // changes then. Hiding a reply too few beats hiding a post from the thread
  // you came to read.
  //
  // The rebuilt X numbers its rows, and since the end of 2026 it puts whatever
  // you scroll to in any one that's free: what comes after what is in the number.
  // Far below the post it takes that row out, so its number is remembered.

  const REPLY_ATTR = "data-unplug-x-reply";
  const ROW = '[data-testid="cellInnerDiv"], li';
  const POST = ":is(article, :has(> article))";
  const OPENED = POST + '[tabindex="-1"]';
  let openPost;
  const openPostAt = new Map(); // list -> the number of the open post's row in it

  // The rows that link to a post. A post can have a list of its own in it, so
  // it's the outermost row that counts.
  function rowsLinkingTo(id) {
    const exact = new RegExp("/status/" + id + "(?:[/?#]|$)");
    const rows = new Set();
    for (const a of document.querySelectorAll('a[href*="/status/' + id + '"]')) {
      if (!exact.test(a.getAttribute("href"))) continue;
      let row = null;
      for (let up = a.closest(ROW); up; up = up.parentElement.closest(ROW)) row = up;
      if (row) rows.add(row);
    }
    return Array.from(rows);
  }

  function placeOf(row) {
    return Number(row.dataset.index || Array.prototype.indexOf.call(row.parentElement.children, row));
  }

  function markReplies() {
    const [, id] = /^\/[^/]+\/status\/(\d+)/.exec(location.pathname) || [];
    if (id !== openPost) {
      openPost = id;
      openPostAt.clear();
      unplugMark(REPLY_ATTR, new Set()); // X reuses its rows
    }
    if (!id) return;

    const linking = rowsLinkingTo(id);
    let posts = linking.filter((row) => row.querySelector(OPENED));
    for (const row of posts) if (row.dataset.index) openPostAt.set(row.parentElement, placeOf(row));
    // Should X stop saying which it is: the first that isn't surely another.
    if (!posts.length && !openPostAt.size) posts = linking.filter((row) => !row.querySelector(POST + '[tabindex="0"]'));

    const lists = new Map(openPostAt);
    for (const row of posts.sort((a, b) => placeOf(b) - placeOf(a))) lists.set(row.parentElement, placeOf(row));
    if (!lists.size) return;

    const replies = new Set();
    for (const [list, place] of lists) {
      for (const row of list.children) if (row.matches(ROW) && placeOf(row) > place) replies.add(row);
    }
    unplugMark(REPLY_ATTR, replies);
  }

  /* ── Mark promoted posts ──────────────────────────────────────────── */
  //
  // None of this goes by the word for them, which is another one in every
  // language. The older X puts what counts who saw an ad around the whole post,
  // where a video has one inside. On the rebuilt one "Ad" is a link to whoever
  // paid, right before the menu; what's for sale has X's click id in its
  // address; and a post somebody pays X to show around has a rocket.

  const AD = [
    '[data-testid="placementTracking"] article',
    'article a[target="_blank"][href*="twclid="]',
    'article > :is(button, span) [data-icon="icon-rocket"]',
  ].join(", ");

  function isAd(row) {
    const beside = row.querySelector('article a:has(+ button [href="#icon-more-dots-hor"])');
    return !!row.querySelector(AD) || !!(beside && /^\/\w+$/.test(beside.getAttribute("href")));
  }

  function markAds() {
    const rows = Array.from(document.querySelectorAll(ROW)).filter((row) => row.querySelector("article"));
    const ads = rows.filter((row) => isAd(row) && !row.querySelector(OPENED));
    // X is never mostly ads. Should it look that way, X has moved something and
    // these are just posts.
    unplugMark("data-unplug-x-ad", new Set(ads.length * 2 > rows.length ? [] : ads));
  }

  /* ── Mark the numbers under a post ────────────────────────────────── */

  // Whatever X calls them, they're what starts with a digit among the buttons.
  // What's marked is as much as there is around one, short of the button's icon.
  function markCounts() {
    const counts = new Set();
    for (const el of document.querySelectorAll('article [role="group"] *')) {
      if (el.childElementCount || !/^\p{Nd}/u.test(el.textContent.trim())) continue;
      let count = el;
      for (let p = el; p.localName === "span" && !p.querySelector("svg"); p = p.parentElement) count = p;
      counts.add(count);
    }
    unplugMark("data-unplug-x-count", counts);
  }

  /* ── Which settings need which pass ───────────────────────────────── */
  //
  // The rest is pure CSS (content/x.css).

  unplugStartSite({
    site: unplugSiteById("x"),
    onApply: () => openFollowing(),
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
      { keys: ["xHideAds"], run: markAds },
      { keys: ["xHideMetrics"], run: markCounts },
      { keys: ["xForceFollowing"], run: openFollowing, acts: true },
    ],
    // The For You tab rule in content/x.css only applies on the home timeline.
    route: (path) => (pageAt(path) === "/home" ? "home" : ""),
  });
})();
