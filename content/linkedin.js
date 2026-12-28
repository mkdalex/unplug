/**
 * Unplug - LinkedIn Content Script
 *
 * Settings sync and page observation come from lib/site-runtime.js; this finds
 * what content/linkedin.css can't find by itself, and marks it.
 *
 * LinkedIn is two sites in one. Most pages, the feed among them, are the newer
 * one, where class names are hashes ("_005955e4") that change with every
 * update. What lasts there: data-testid="mainFeed", names that end in
 * ComponentRef, the ids of icons (svg#comment-small), the landmarks, and where
 * links lead, which is the same in every language too. Messaging and the games
 * are the older site, with class names you can read.
 *
 * Wording is the last resort: LinkedIn comes in dozens of languages, and this
 * only knows English. In another one, a switch that goes by wording does
 * nothing.
 */

(function () {
  "use strict";

  const on = unplugIsOn;

  /* ── Where you are ────────────────────────────────────────────────── */
  //
  // Going from one of its two sites to the other, LinkedIn opens the page in a
  // frame over the one you were on, and Unplug runs in both. The address bar is
  // the window's, so that's the address to go by.

  const address = window.top.location;
  const isFeedPage = () => /^\/(feed\/?)?$/.test(address.pathname);

  // Whether this is the page you're looking at: the one in the middle.
  function inFront() {
    const { document: page, innerWidth, innerHeight } = window.top;
    const middle = page.elementFromPoint(innerWidth / 2, innerHeight / 2);
    if (window !== window.top) return middle === window.frameElement;
    const inside = middle && middle.contentDocument; // null for a frame of another site
    return !(inside && inside.location.pathname.startsWith("/preload/"));
  }

  // The home feed. Some accounts have a second one, on a tab of its own. The
  // last is the older site's.
  const FEED =
    '[data-testid="mainFeed"], [data-testid="NetworkFeedListCollection"], ' +
    '[class*="scaffold-finite-scroll"]:has([class*="feed-shared-update-v2"])';

  /* ── Reading the page ─────────────────────────────────────────────── */

  const clean = (text) => text.trim().slice(0, 200).replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

  // Each bit of text in there, with the element it's in. What's one line to you
  // can be in pieces ("31" and " reactions"), so an element with nothing but
  // text in it counts as one.
  function* texts(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let last = null;
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      const isLine = !el.childElementCount;
      if (isLine && el === last) continue;
      last = el;
      const text = clean(isLine ? el.textContent : walker.currentNode.nodeValue);
      if (text) yield [text, el];
    }
  }

  /* ── Newest first ─────────────────────────────────────────────────── */
  //
  // LinkedIn sorts the feed by "Top" - its own ranking - and quietly puts you
  // back there. Same complaint as X's For You tab, so the same answer: switch
  // it rather than hide the control.
  //
  // It takes two passes, because the menu takes a moment to open: one presses
  // the control, a later one picks "Recent" from the menu. Done means it's on
  // Recent, or it gave up: no control 15 seconds after the page opened, or a
  // menu without "Recent" in it. After that, whatever you pick yourself stays.
  // A hidden feed is left as it is: that menu would come up out of nowhere.
  const FIND_TRIGGER_MS = 15000;
  const FIND_OPTION_MS = 3000;
  let sortPhase = "idle"; // -> "opened" -> "done"
  let sortSince = performance.now();
  let openedAt = 0;

  const isShown = (el) => el.checkVisibility({ visibilityProperty: true });

  // The control reads "Sort by: Top" (or ": Recent").
  function findSortControl() {
    const scope = document.querySelector(FEED) || document.querySelector("main") || document.body;
    for (const [text, el] of texts(scope)) {
      if (!/^sort by\b/.test(text)) continue;
      // Often a plain <div> with the handler somewhere up the tree, which a
      // click on the text gets to. A real button is better still.
      const trigger =
        el.closest('[role="button"], button, [role="combobox"], [class*="dropdown__trigger"]') ||
        el.parentElement.querySelector('[role="button"], button') ||
        el;
      // The current value may be in an element next to it.
      const box = el.closest('[role="listitem"], [role="button"], button') || el.parentElement;
      return { trigger, value: clean(box.textContent) };
    }
    return null;
  }

  // Looked for ONLY inside an open menu. The left sidebar has a "Recent"
  // heading of its own, and closed <dialog>s sit in the page all the time, so a
  // wider hunt for that word would sooner or later press the wrong thing.
  function openMenus() {
    return Array.from(
      document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [class*="dropdown__content--is-open"]')
    ).filter((m) => !(m.localName === "dialog" && !m.open) && isShown(m));
  }

  function findRecentOption() {
    for (const menu of openMenus()) {
      for (const [text, el] of texts(menu)) if (text === "recent") return el;
    }
    return null;
  }

  function sortFeedByRecent() {
    if (!on("linkedinSortRecent") || on("linkedinHideFeed") || !isFeedPage() || sortPhase === "done") return;

    if (sortPhase === "idle") {
      const control = findSortControl();
      if (!control) {
        // Not there yet: look again next pass, within reason.
        if (performance.now() - sortSince > FIND_TRIGGER_MS) sortPhase = "done";
        return;
      }
      if (control.value.includes("recent")) {
        sortPhase = "done";
        return;
      }
      sortPhase = "opened";
      openedAt = performance.now();
      control.trigger.click();
      // A quiet page prompts no scans, so check back on a timer too.
      setTimeout(sortFeedByRecent, 400);
      setTimeout(sortFeedByRecent, FIND_OPTION_MS + 100);
      return;
    }

    const option = findRecentOption();
    if (option) {
      option.click();
      sortPhase = "done";
      return;
    }

    // Not in there. Close the menu rather than leave it hanging over the feed -
    // but only if one is open, or the click would open it instead.
    if (performance.now() - openedAt > FIND_OPTION_MS) {
      const control = openMenus().length ? findSortControl() : null;
      if (control) control.trigger.click();
      sortPhase = "done";
    }
  }

  function restartSort() {
    sortPhase = "idle";
    sortSince = performance.now();
  }

  // Each page has its own sort control, and so does each of the feed's tabs. A
  // feed that's gone for a moment is no reason to start again: LinkedIn builds
  // a new one when you pick an order yourself.
  let feedName = "";
  let sortedPage = "";

  function keepSorted() {
    const feed = document.querySelector(FEED);
    if (feed) feedName = feed.dataset.testid || "";
    const page = address.pathname + " " + feedName;
    if (page !== sortedPage) {
      sortedPage = page;
      restartSort();
    }
    sortFeedByRecent();
  }

  /* ── Posts you didn't ask for ─────────────────────────────────────── */

  const POSTS =
    ':is([data-testid="mainFeed"], [data-testid="NetworkFeedListCollection"]) [role="listitem"], ' +
    '[data-id^="urn:li:activity"], [data-urn^="urn:li:activity"], [class*="feed-shared-update-v2"]';

  // What somebody wrote, as opposed to what's above it.
  const WRITTEN = '[data-testid="expandable-text-box"], [componentkey^="feed-commentary"], [class*="update-v2__description"]';

  // LinkedIn's words for why a post is in your feed. Each is a line of its own,
  // so nothing less than a whole line counts: a headline can say anything, and
  // "Promoted!" is how people announce a new job.
  const PROMOTED = /^promoted( by\b.*)?$/;
  const SUGGESTED = new RegExp(
    "^(suggested|recommended for you|jobs recommended for you|from your activity|based on your( \\w+){1,3}|" +
    "followed by\\b.*|follows? this page|people you may know|popular course on linkedin learning|you're a top applicant\\b.*)$"
  );
  // A stranger's post, there because somebody you know tapped a reaction.
  // "Jane reposted this" isn't among them: that's Jane choosing to share it.
  const REACTED = /^(and .+ )?((likes?|liked|loves?|celebrates?|supports?|commented on|replied to|reacted to|curious about) this|commented|finds? this (insightful|funny))$/;

  // The lines above a post's own words: whose it is and when, and the above.
  function headOf(post) {
    const lines = [];
    for (const [text, el] of texts(post)) {
      if (el.closest(WRITTEN) || lines.push(text) === 16) break;
    }
    return lines;
  }

  // Worked out afresh every time: LinkedIn reuses the elements as you scroll.
  function markPosts() {
    const marks = unplugMarks(["data-unplug-li-promoted", "data-unplug-li-suggested", "data-unplug-li-reaction"]);
    for (const post of document.querySelectorAll(POSTS)) {
      if (post.parentElement.closest(POSTS)) continue; // somebody to follow, in a list of them
      const lines = headOf(post);
      const says = (words) => lines.some((line) => words.test(line));
      if (says(PROMOTED) || post.querySelector('[aria-label^="View Sponsored Content" i]')) marks.add("data-unplug-li-promoted", post);
      if (says(SUGGESTED)) marks.add("data-unplug-li-suggested", post);
      if (says(REACTED)) marks.add("data-unplug-li-reaction", post);
    }
    marks.done();
  }

  /* ── Under a post: the buttons, and the counts ────────────────────── */

  // Found by its icons: from the one for comments up to what has the one for
  // reposts in it too. That's never the whole post, nor something with another
  // post's icon in it: this one just can't be reposted.
  function markActionBars() {
    const bars = new Set();
    for (const icon of document.querySelectorAll("svg#comment-small")) {
      let bar = icon.parentElement;
      while (!bar.matches(POSTS + ", main, body") && !bar.querySelector("svg#repost-small")) bar = bar.parentElement;
      if (!bar.matches(POSTS + ", main, body") && bar.querySelectorAll("svg#comment-small").length === 1) bars.add(bar);
    }
    unplugMark("data-unplug-li-actionbar", bars);
  }

  // A bare number only counts as one among the buttons: a post can be just "7".
  const COUNT = /^\d[\d.,]*\s?[km]?$/;
  const COUNTS = /^(\d[\d.,]*\s?[km]? (reaction|comment|repost|share|impression)s?( ?[•·] ?|$))+$/;

  function markCounts() {
    const counts = new Set();
    const collect = (root, pattern) => {
      for (const [text, el] of texts(root)) if (pattern.test(text) && !el.childElementCount) counts.add(el);
    };
    for (const bar of document.querySelectorAll('[data-unplug-li-actionbar="true"]')) collect(bar, COUNT);
    collect(document.querySelector("main") || document.body, COUNTS);
    unplugMark("data-unplug-li-count", counts);
  }

  /* ── The top bar ──────────────────────────────────────────────────── */

  // By where it leads, or by its icon, or by what it's called. Not Home by
  // "/feed": other things in the bar lead there too.
  const NAV = [
    { mark: "data-unplug-li-nav-home", icon: "house-", name: /^home$/ },
    { mark: "data-unplug-li-nav-network", path: "/mynetwork" },
    { mark: "data-unplug-li-nav-jobs", path: "/jobs" },
    { mark: "data-unplug-li-nav-messaging", path: "/messaging" },
    { mark: "data-unplug-li-nav-notifs", path: "/notifications" },
    { mark: "data-unplug-li-nav-me", name: /^me$/ },
    { mark: "data-unplug-li-nav-business", icon: "grid-", name: /^(for )?business$/ },
    { mark: "data-unplug-li-nav-premium", path: "/premium", name: /^(try|retry|unlock|reactivate) premium\b/ },
  ];
  const CONTROL = 'a[href], button, [role="button"]';

  // The whole entry, along with the space it takes up.
  function navEntry(control) {
    const item = control.closest("li");
    if (item) return item;
    let entry = control;
    for (let p = entry.parentElement; p && !p.matches("nav, header, body") && p.querySelectorAll(CONTROL).length === 1; p = p.parentElement) entry = p;
    return entry;
  }

  function markNavItems() {
    const bar = document.querySelector('[data-testid="primary-nav"]') || document.querySelector("header");
    if (!bar) return;
    const marks = unplugMarks([...NAV.map((it) => it.mark), "data-unplug-li-badge"]);
    for (const control of bar.querySelectorAll(CONTROL)) {
      const leadsTo = control.pathname || "";
      // The label can be "Home, 1 new notification". Without one, the unread
      // count is a line of its own.
      const label = control.getAttribute("aria-label");
      const names = label ? [clean(label.split(",")[0])] : Array.from(texts(control), ([text]) => text);
      for (const { mark, path, icon, name } of NAV) {
        const isIt =
          (path && leadsTo.startsWith(path)) ||
          (icon && control.querySelector(`svg[id^="${icon}"]`)) ||
          (name && names.some((n) => name.test(n)));
        if (isIt) marks.add(mark, navEntry(control));
      }
    }
    // Nothing in the bar is called by a number.
    for (const [text, el] of texts(bar)) if (/^\d{1,3}\+?$/.test(text) && !el.childElementCount) marks.add("data-unplug-li-badge", el);
    marks.done();
  }

  /* ── The sidebars ─────────────────────────────────────────────────── */

  // Where the links on cards of your own lead. "Add to your feed" suggests
  // people and companies, so for that one only these say it's yours.
  const YOUR_PLACES = 'a[href*="/groups"], a[href*="/newsletters"], a[href*="/events"], a[href*="/my-items"]';
  const YOURS = YOUR_PLACES + ', a[href*="/in/"], a[href*="/company/"], a[href*="/me/"], a[href*="/analytics/"]';

  // By a heading, or by where a link leads. No plain "news": the left sidebar
  // has a "Newsletters" of yours.
  const MODULES = [
    { mark: "data-unplug-li-news", title: /\b(linkedin news|today's (top )?news|top stories)\b/, link: 'a[href*="/news/story/"]', not: YOURS },
    { mark: "data-unplug-li-discover", title: /\b(add to your feed|people you may know|recommended for you|who to follow)\b/, not: YOUR_PLACES },
    { mark: "data-unplug-li-premium", title: /\b(try|retry|unlock|reactivate) premium\b/, link: 'a[href*="/premium/products"]', not: YOURS },
    { mark: "data-unplug-li-games", title: /\btoday's (games|puzzles)\b/, link: 'a[href*="/games"]', not: YOURS },
  ];

  // What else can only be on another card.
  const OTHERS =
    'footer, nav, iframe[title="advertisement" i], [componentkey*="feed_ad"], [id*="ComponentRef"], [componentkey*="ComponentRef"]';

  // The cards are side by side, and nothing about the elements says where one
  // starts. So: from the heading as far up as it goes without taking in
  // something of another card. That way the card's edge goes too, instead of
  // staying behind as an empty box.
  function markSidebarModules() {
    const marks = unplugMarks(MODULES.map((m) => m.mark));
    for (const rail of document.querySelectorAll('aside[aria-label], [class*="scaffold-layout__aside"], [class*="scaffold-layout__sidebar"]')) {
      const titles = [...texts(rail), ...Array.from(rail.querySelectorAll("[aria-label]"), (el) => [clean(el.getAttribute("aria-label")), el])];
      const found = MODULES.map(({ title, link }) => [
        ...titles.filter(([text]) => text.length <= 60 && title.test(text)).map(([, el]) => el),
        ...(link ? rail.querySelectorAll(link) : []),
      ]);
      MODULES.forEach(({ mark, not }, i) => {
        const theirs = [...rail.querySelectorAll(OTHERS + ", " + not), ...found.filter((_, j) => j !== i).flat()];
        for (const el of found[i]) {
          const foreign = theirs.filter((n) => !n.contains(el));
          let card = el;
          for (let p = card.parentElement; p !== rail && !foreign.some((n) => p.contains(n) && !card.contains(n)); p = p.parentElement) card = p;
          marks.add(mark, card);
        }
      });
    }
    marks.done();
  }

  // Given everything that's on a card, the card: for as far as there's nothing
  // else of note in there. An ad has LinkedIn's footer next to it on the feed,
  // and "People also viewed" on somebody's profile.
  const isOfNote = (el) =>
    !el.matches("dialog, script, style, template") &&
    (el.matches("a[href]") || !!el.querySelector("a[href]") || clean(el.textContent).length > 40);

  function wholeCard(el) {
    let card = el;
    for (let p = el.parentElement; p && !p.matches("body, main, aside"); p = p.parentElement) {
      if (Array.prototype.some.call(p.children, (it) => it !== card && isOfNote(it))) break;
      card = p;
    }
    return card;
  }

  function markAds() {
    const ads = document.querySelectorAll('iframe[title="advertisement" i], [componentkey*="feed_ad"]');
    unplugMark("data-unplug-li-ad", new Set(Array.from(ads, wholeCard)));
  }

  function markProfileCard() {
    const yours = document.querySelectorAll('#feedIdentityModuleComponentRef, [componentkey="feedIdentityModuleComponentRef"]');
    unplugMark("data-unplug-li-profilecard", new Set(Array.from(yours, wholeCard)));
  }

  /* ── The chat in the corner ───────────────────────────────────────── */
  //
  // It's a bar, with the open conversations next to it. LinkedIn opens those by
  // itself when somebody writes to you, but it's also where "Message" on a
  // profile opens. One that comes up right after you pressed something is one
  // you asked for, and stays.

  const RIGHT_AFTER = 3000;
  const CONVERSATION = '[class*="conversation-bubble"]';
  const askedFor = new WeakMap(); // conversation -> whether it was
  let pressedAt = -Infinity;

  document.addEventListener("click", (e) => {
    if (e.isTrusted) pressedAt = performance.now();
  }, true);

  function chatIn(root) {
    const chat = root.querySelector("#msg-overlay, .msg-overlay-container");
    const parts = chat ? Array.from(chat.children) : [];
    for (const el of parts) {
      if (askedFor.has(el) || !(el.matches(CONVERSATION) || el.querySelector(CONVERSATION))) continue;
      askedFor.set(el, performance.now() - pressedAt < RIGHT_AFTER);
    }
    return { "unplug-chat": parts.filter((el) => !askedFor.get(el)) };
  }

  /* ── Go ───────────────────────────────────────────────────────────── */

  // What the feed page shows instead of the feed.
  const feedCard = unplugCalmCard({
    id: "linkedin-feed",
    when: () => on("linkedinHideFeed") && isFeedPage(),
    anchor: () => document.querySelector(FEED),
    after: true, // the box to start a post in is at the top of the feed, and stays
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

  unplugStartSite({
    site: unplugSiteById("linkedin"),
    address,
    inFront,
    cards: [feedCard],
    passes: [
      { keys: ["linkedinHideReactionPosts", "linkedinHidePromoted", "linkedinHideSuggested"], run: markPosts },
      { keys: ["linkedinHideReactionBar", "linkedinHideMetrics"], run: markActionBars },
      { keys: ["linkedinHideMetrics"], run: markCounts }, // looks in the bars the last one found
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
      { keys: ["linkedinHideMsgOverlay"], run: unplugInside("#interop-outlet", chatIn) },
      { keys: ["linkedinSortRecent"], run: keepSorted, acts: true },
    ],
    onApply: (changed) => {
      // Turned on just now: switch, even if an earlier attempt gave up.
      if (changed && changed.includes("linkedinSortRecent")) restartSort();
      keepSorted();
    },
    route: () => (isFeedPage() ? "feed" : ""),
  });
})();
