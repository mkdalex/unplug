/**
 * Unplug - LinkedIn Content Script
 *
 * Settings sync and page observation come from lib/site-runtime.js; this finds
 * what content/linkedin.css can't find by itself, and marks it.
 *
 * LinkedIn is two sites in one. Most pages, the feed among them, are the newer
 * one, where class names are hashes ("_005955e4") that change with every
 * update. Messaging and the games are the older site, with class names you can
 * read.
 *
 * Nothing on the newer one lasts. It has names (data-testid, componentkey, ids
 * that end in ComponentRef, the ids of icons), but in the autumn of 2026 half
 * of them went and others came. So everything here is found in two ways that
 * don't depend on each other: by its name, and by what stays the same whatever
 * it's called - the landmarks, roles, where links lead, what's next to what.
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
  const FEED_PAGE = /^\/(feed(\/(foryou|network))?\/?)?$/; // and in lib/plan.js

  // Writing a post has an address of its own, but it's a window over the page
  // you were on, and that one stays as it was.
  const isWriting = () => address.pathname.startsWith("/sharing/");
  let onFeed = true;

  function isFeedPage() {
    if (!isWriting()) onFeed = FEED_PAGE.test(address.pathname);
    return onFeed;
  }

  // Whether this is the page you're looking at: the one in the middle.
  function inFront() {
    const { document: page, innerWidth, innerHeight } = window.top;
    const middle = page.elementFromPoint(innerWidth / 2, innerHeight / 2);
    if (window !== window.top) return middle === window.frameElement;
    const inside = middle && middle.contentDocument; // null for a frame of another site
    return !(inside && inside.location.pathname.startsWith("/preload/"));
  }

  // What's between the sidebars: the section there, or else whatever is next to
  // one of them. (And in content/linkedin.css.)
  const SECTION = "main section:not(:has(aside), aside *, section:not(:has(aside)) *)";
  const COLUMN = SECTION + ", main :has(> aside) > :not(aside, section, :has(aside, section))";

  // The home feed. Some accounts have a second one, on a tab of its own. The
  // last is the older site's.
  const LISTS = '[data-testid="mainFeed"], [data-testid="NetworkFeedListCollection"], [componentkey^="container-update-list"]';
  const FEED = LISTS + ', [class*="scaffold-finite-scroll"]:has([class*="feed-shared-update-v2"])';

  // Anything in a list in the middle of the feed page is a post. Not on other
  // pages: a job says "Promoted" too.
  const POSTS =
    `:is(${LISTS}) [role="listitem"], [componentkey^="update-card"], ` +
    'html[data-unplug-route="feed"] main [role="listitem"]:not(aside *), ' +
    '[data-id^="urn:li:activity"], [data-urn^="urn:li:activity"], [class*="feed-shared-update-v2"]';

  // What somebody wrote, as opposed to what's above it.
  const WRITTEN = '[data-testid="expandable-text-box"], [componentkey^="feed-commentary"], [class*="update-v2__description"]';

  const CONTROL = 'a[href], button, [role="button"]';

  /* ── Reading the page ─────────────────────────────────────────────── */

  const clean = (text) => text.trim().slice(0, 200).replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

  // Whether something comes after something else, or is in it.
  const isAfter = (el, other) => !!(other.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);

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
  let saidRecent = []; // what said so before the menu was there

  const isShown = (el) => el.checkVisibility({ visibilityProperty: true });

  // The control reads "Sort by: Top" (or ": Recent"), or "Select feed view:
  // Most relevant first". In one build that second one is a heading next to it.
  function findSortControl() {
    for (const [text, el] of texts(document.querySelector("main") || document.body)) {
      if (el.closest(WRITTEN)) break; // it's above the first post
      if (!/^(sort by|select feed view)\b/.test(text) || el.closest("aside")) continue;
      // Often a plain <div> with the handler somewhere up the tree, which a
      // click on the text gets to. A real button is better still.
      const trigger =
        el.closest('[role="button"], button, [role="combobox"], [class*="dropdown__trigger"]') ||
        Array.from(el.parentElement.querySelectorAll('[role="button"], button')).find((it) => isAfter(it, el)) ||
        el;
      // The current value may be in an element next to it.
      const box = el.closest('[role="listitem"], [role="button"], button') || el.parentElement;
      return { trigger, value: clean(box.textContent) };
    }
    return null;
  }

  // In one build the menu doesn't say that it is one, so go by what wasn't
  // there before the control was pressed. "Recent" is a heading in the left
  // sidebar too, and somebody can post it.
  const saysRecent = () =>
    Array.from(texts(document.body))
      .filter(([text, el]) => /^(most )?recent( first)?$/.test(text) && !el.closest("aside, " + WRITTEN) && isShown(el))
      .map(([, el]) => el);

  // Whether the control has a menu open, so that pressing it would close it.
  function isMenuOpen({ trigger }) {
    const says = trigger.closest("[aria-expanded]") || trigger.querySelector("[aria-expanded]");
    if (says) return says.getAttribute("aria-expanded") === "true";
    return Array.from(document.querySelectorAll('[role="menu"], [role="listbox"], [role="dialog"], [class*="dropdown__content--is-open"]')).some(
      (m) => !(m.localName === "dialog" && !m.open) && isShown(m)
    );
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
      saidRecent = saysRecent();
      control.trigger.click();
      // A quiet page prompts no scans, so check back on a timer too.
      setTimeout(sortFeedByRecent, 400);
      setTimeout(sortFeedByRecent, FIND_OPTION_MS + 100);
      return;
    }

    const option = saysRecent().find((el) => !saidRecent.includes(el));
    if (option) {
      option.click();
      sortPhase = "done";
      return;
    }

    // Not in there. Close the menu rather than leave it hanging over the feed -
    // but only if one is open, or the click would open it instead.
    if (performance.now() - openedAt > FIND_OPTION_MS) {
      const control = findSortControl();
      if (control && isMenuOpen(control)) control.trigger.click();
      sortPhase = "done";
    }
  }

  function restartSort() {
    sortPhase = "idle";
    sortSince = performance.now();
  }

  // Each page has its own sort control, and so does each of the feed's tabs,
  // which don't all have an address. A feed that's gone for a moment is no
  // reason to start again: LinkedIn builds a new one when you pick an order
  // yourself.
  let isNetwork = false;
  let sortedPage = "";

  function keepSorted() {
    if (isWriting()) return;
    const feed = document.querySelector(FEED);
    if (feed) isNetwork = feed.matches('[data-testid*="Network"], [componentkey*="Network"]');
    const page = address.pathname + " " + isNetwork;
    if (page !== sortedPage) {
      sortedPage = page;
      restartSort();
    }
    sortFeedByRecent();
  }

  /* ── Posts you didn't ask for ─────────────────────────────────────── */

  // LinkedIn's words for why a post is in your feed. Each is a line of its own,
  // so nothing less than a whole line counts: a headline can say anything, and
  // "Promoted!" is how people announce a new job.
  const PROMOTED = /^promoted( by\b.*)?$/;
  const SUGGESTED = new RegExp(
    "^(suggested|recommended for you|jobs recommended for you|from your activity|based on your( \\w+){1,3}|" +
    "followed by\\b.*|follows? this page|people you may know|popular course on linkedin learning|you're a top applicant\\b.*)$"
  );
  // How LinkedIn's own code tells an ad from a post, whatever the language: on
  // something in it, or on what it's in.
  const AD =
    '[componentkey*="urn:li:sponsoredContent"], [data-view-tracking-scope*=\'transporterKeys":["sponsored"]\'], ' +
    '[aria-label^="View Sponsored Content" i]';
  const isAd = (post) => !!(post.closest(AD) || post.querySelector(AD));
  // LinkedIn's advertising for itself doesn't say so. It has an offer to click
  // or its own artwork, and nobody who wrote it.
  const OWN_AD = 'a[href*="src=li-ghom"], img[src*="/galapagos-"]';
  const isOwnAd = (post) => !!post.querySelector(OWN_AD) && !post.querySelector('a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]');

  // A stranger's post, there because somebody you know tapped a reaction.
  // "Jane reposted this" isn't among them: that's Jane choosing to share it.
  const REACTED = /^(and .+ )?((likes?|liked|loves?|celebrates?|supports?|commented on|replied to|reacted to|curious about) this|commented|finds? this (insightful|funny))$/;

  // Without the lists that are in one: people to follow.
  function allPosts() {
    const posts = [];
    for (const el of document.querySelectorAll(POSTS)) {
      if (!posts.length || !posts[posts.length - 1].contains(el)) posts.push(el);
    }
    return posts;
  }

  // The lines above a post's own words: whose it is and when, and the above.
  function headOf(post) {
    const words = post.querySelector(WRITTEN);
    const lines = [];
    for (const [text, el] of texts(post)) {
      if ((words && (el === words || isAfter(el, words))) || lines.push(text) === 16) break;
    }
    return lines;
  }

  // Worked out afresh every time: LinkedIn reuses the elements as you scroll.
  function markPosts() {
    const marks = unplugMarks(["data-unplug-li-promoted", "data-unplug-li-suggested", "data-unplug-li-reaction"]);
    for (const post of allPosts()) {
      const lines = headOf(post);
      const says = (words) => lines.some((line) => words.test(line));
      if (says(PROMOTED) || isAd(post) || isOwnAd(post)) marks.add("data-unplug-li-promoted", post);
      if (says(SUGGESTED)) marks.add("data-unplug-li-suggested", post);
      if (says(REACTED)) marks.add("data-unplug-li-reaction", post);
    }
    marks.done();
  }

  /* ── Under a post: the buttons, and the counts ────────────────────── */

  // A bare number only counts as one among the buttons: a post can be just "7".
  const COUNT = /^\d[\d.,]*\s?[km]?$/;
  const COUNTS = /^(\d[\d.,]*\s?[km]? (reaction|comment|repost|share|impression)s?( ?[•·] ?|$))+$/;

  const COMMENTS =
    '[componentkey^="CommentTools"], [componentkey*="replaceableComment"], [data-testid*="commentList"], [id*=":li:comment:"]';

  // The last button of the post is in there, comments aside, or the one that
  // has the icon for them. From that one up to what has at least three with an
  // icon. More than a count or the name of a button, and it's something else:
  // a post that has none.
  function barOf(post) {
    const start =
      post.querySelector("svg#comment-small") ||
      Array.from(post.querySelectorAll(CONTROL)).findLast((el) => !el.closest(COMMENTS));
    for (let el = start; el && el !== post; el = el.parentElement) {
      for (const [text, at] of texts(el)) if (!COUNT.test(text) && !(text.length < 20 && at.closest(CONTROL))) return null;
      if (Array.prototype.filter.call(el.querySelectorAll(CONTROL), (it) => it.querySelector("svg, img")).length >= 3) return el;
    }
    return null;
  }

  function markActionBars() {
    const bars = new Set();
    const box = findBox(); // can be in the list too, with buttons of its own
    for (const post of allPosts()) {
      const bar = !post.contains(box) && barOf(post);
      if (bar) bars.add(bar);
    }
    unplugMark("data-unplug-li-actionbar", bars);
  }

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
  // "/feed": other things in the bar lead there too. Messaging is a link on some
  // pages and a button on others.
  const NAV = [
    { mark: "data-unplug-li-nav-home", icon: "house-", name: /^home$/ },
    { mark: "data-unplug-li-nav-network", path: "/mynetwork", name: /^my network$/ },
    { mark: "data-unplug-li-nav-jobs", path: "/jobs", name: /^jobs$/ },
    { mark: "data-unplug-li-nav-messaging", path: "/messaging", icon: "message-", name: /^messaging$/ },
    { mark: "data-unplug-li-nav-notifs", path: "/notifications", icon: "bell-", name: /^notifications$/ },
    { mark: "data-unplug-li-nav-me", within: '[id^="meMenu"]', name: /^me$/ },
    { mark: "data-unplug-li-nav-business", icon: "grid-", name: /^(for )?business$/ },
    { mark: "data-unplug-li-nav-premium", path: "/premium", name: /^(try|retry|unlock|reactivate) premium\b/ },
  ];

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
    // What the search box suggests can be called anything.
    const isSearch = (el) => el.closest('[role="search"], [role="listbox"], [data-testid^="typeahead"]');
    for (const control of bar.querySelectorAll(CONTROL)) {
      if (isSearch(control)) continue;
      const leadsTo = control.pathname || "";
      // The label can be "Home, 1 new notification". Without one, the unread
      // count is a line of its own.
      const label = control.getAttribute("aria-label");
      const names = label ? [clean(label.split(",")[0])] : Array.from(texts(control), ([text]) => text);
      for (const { mark, path, icon, within, name } of NAV) {
        const isIt =
          (path && leadsTo.startsWith(path)) ||
          (icon && control.querySelector(`svg[id^="${icon}"]`)) ||
          (within && control.closest(within)) ||
          names.some((n) => name.test(n));
        if (isIt) marks.add(mark, navEntry(control));
      }
    }
    // Nothing in the bar is called by a number.
    for (const [text, el] of texts(bar)) if (/^\d{1,3}\+?$/.test(text) && !el.childElementCount && !isSearch(el)) marks.add("data-unplug-li-badge", el);
    marks.done();
  }

  /* ── Cards ────────────────────────────────────────────────────────── */

  const hasEdge = (el) => {
    const style = getComputedStyle(el);
    return parseFloat(style.borderTopLeftRadius) >= 4 && (parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== "none");
  };

  // The card that something is on. They're side by side, and nothing says where
  // one starts. So: from there as far up as it goes without taking in something
  // of `others`. That way the card's edge goes too, instead of staying behind as
  // an empty box. `drawn` is for something that's right on the card, not on a
  // smaller one inside it: then a box that's drawn like a card is it, even if
  // what's next to it isn't among the others.
  function cardOf(el, others, end, drawn) {
    // Whatever is in the way, the nearest one on that side is.
    let before = null;
    let after = null;
    for (const it of others) {
      if (it.contains(el) || el.contains(it)) continue;
      if (isAfter(it, el)) after = !after || isAfter(after, it) ? it : after;
      else before = !before || isAfter(it, before) ? it : before;
    }
    let card = el;
    let edge = null;
    for (let p = el.parentElement; p !== end && !p.contains(before) && !p.contains(after); p = p.parentElement) {
      card = p;
      if (drawn && hasEdge(p)) edge = p;
    }
    return edge || card;
  }

  // The box to start a post in is the first entry of the feed or a card above
  // it, by account. It goes by itself, and stays when the feed goes: what's
  // `around` it is the way from there to the column.
  const BOX = '#draft-text-replaceable-component, #shareboxProfilePictureComponentRef, a[href*="/sharebox/"]';

  // The button in there that says "Start a post".
  function findBox() {
    const main = isFeedPage() && document.querySelector("main");
    if (!main) return null;
    const named = main.querySelector(BOX);
    if (named) return named.closest(CONTROL) || named;
    const post = main.querySelector(WRITTEN);
    for (const el of main.querySelectorAll(CONTROL)) {
      if (post && isAfter(el, post)) break; // it's above the first one
      if ([el.getAttribute("aria-label") || "", el.textContent].some((text) => clean(text) === "start a post")) return el;
    }
    return null;
  }

  function markBox() {
    const marks = unplugMarks(["data-unplug-li-box", "data-unplug-li-around"]);
    const button = findBox();
    if (button) {
      const column = button.closest(COLUMN);
      const end = column || button.closest("main");
      const sort = findSortControl();
      const others = [...end.querySelectorAll('[componentkey*="tab-bar"], [role="tab"], [role="listitem"], [componentkey^="update-card"], aside'), ...(sort ? [sort.trigger] : [])];
      const box = cardOf(button, others, end, true);
      marks.add("data-unplug-li-box", box);
      for (let p = box.parentElement; column && p !== column; p = p.parentElement) marks.add("data-unplug-li-around", p);
    }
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
        for (const el of found[i]) marks.add(mark, cardOf(el, theirs, rail));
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

  // The cards about you, in the sidebar on the left: who you are, and how many
  // people looked. The second can be part of the first. That's the sidebar with
  // the card that has a name, or else with those numbers or places of yours: the
  // other one has people too, to follow.
  const YOU = '#feedIdentityModuleComponentRef, [componentkey="feedIdentityModuleComponentRef"]';
  const STATS = 'a[href*="/me/profile-views"], a[href*="/analytics/"]';

  function markYourCards() {
    const marks = unplugMarks(["data-unplug-li-profilecard", "data-unplug-li-stats"]);
    const rails = isFeedPage() ? Array.from(document.querySelectorAll("aside")) : [];
    const rail = [YOU, STATS, YOUR_PLACES].map((css) => rails.find((it) => it.querySelector(css))).find(Boolean);
    if (rail) {
      const all = (css) => Array.from(rail.querySelectorAll(css));
      const yours = all(YOUR_PLACES);
      // Your page is where the first of the links to people leads. Without any,
      // yours is the first card with a picture.
      const you = rail.querySelector(YOU) || rail.querySelector('a[href*="/in/"]') || rail.querySelector("img");
      if (you) marks.add("data-unplug-li-profilecard", cardOf(you, yours, rail, true));
      const others = [...yours, ...all('a[href*="/in/"], a[href*="/company/"], a[href*="/premium"]')];
      for (const link of all(STATS)) marks.add("data-unplug-li-stats", cardOf(link, others, rail));
    }
    marks.done();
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

  // Under the box to start a post in, or under the list that has it. Without
  // one, everything in the column is hidden, so anywhere in there will do.
  function feedEnd() {
    const box = document.querySelector('[data-unplug-li-box="true"]');
    if (box) return box.closest('[role="list"]') || box;
    const firstIn = (css) => document.querySelector(`:is(${css}) > :not([data-unplug-ui])`);
    return firstIn(SECTION) || firstIn(COLUMN) || document.querySelector(FEED);
  }

  // What the feed page shows instead of the feed.
  const feedCard = unplugCalmCard({
    id: "linkedin-feed",
    when: () => on("linkedinHideFeed") && isFeedPage(),
    anchor: feedEnd,
    after: true,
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
      { keys: ["linkedinHideFeed", "linkedinHideComposer"], run: markBox },
      { keys: ["linkedinHideProfileCard", "linkedinHideProfileStats"], run: markYourCards },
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
