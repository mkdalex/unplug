/**
 * Unplug - Reddit Content Script
 *
 * Opens the home page on Following, and finds the things a stylesheet can't:
 * those known by their text, or by what's around them. Each gets a
 * data-unplug-reddit-* attribute for content/reddit.css to go by.
 *
 * Settings sync and page observation come from lib/site-runtime.js.
 *
 * The rule throughout: what people wrote is never a target. Text matching
 * ignores anything inside a post body or a comment, and no marker may land
 * on an element that contains the feed, a post or the comments - a bold
 * "recommended" in a comment must not be able to hide the thread.
 */

(function () {
  "use strict";

  // Where user-written content lives.
  const UGC = [
    "shreddit-post", "shreddit-comment", "shreddit-comment-tree", "article",
    "[slot='text-body']", "[slot='comment']", ".md",
  ].join(", ");

  // What a marker must never swallow.
  const MAIN_CONTENT = "shreddit-feed, shreddit-post, shreddit-comment-tree, main, #main-content";

  // Navigation chrome: the top bar and the left sidebar.
  const NAV_SCOPE = [
    "header", "nav", "[role='navigation']", "#left-sidebar", "#left-sidebar-container",
    "reddit-sidebar-nav", "left-sidebar-nav", "[data-testid='left-sidebar']",
  ].join(", ");

  // The home page: its own address, and the ones for its sort orders.
  const HOME = /^\/(best|hot|new|top|rising)?\/?$/;

  const inUgc = (el) => !!(el.closest && el.closest(UGC));
  const hasContent = (el) => el.matches(MAIN_CONTENT) || !!el.querySelector(MAIN_CONTENT);
  const norm = (el) => (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();

  /* ── Open the home page on Following ──────────────────────────────── */
  //
  // Since the end of 2026 the home page has two feeds: For You, which Reddit
  // picks, and Following, the communities you joined. It opens on the first.
  // Both have the same address, so the tabs are all there is to go by.

  const TAB_ROW = "faceplate-tabgroup, [role='tablist']";

  function feedTabs() {
    const feed = document.querySelector("shreddit-feed");
    const english = /^en\b/i.test(document.documentElement.lang || "en");
    for (const row of document.querySelectorAll(TAB_ROW)) {
      if (row.closest(NAV_SCOPE + ", aside") || inUgc(row)) continue;
      const tabs = Array.from(row.querySelectorAll("button, [role='tab']"));
      const forYou = tabs.find((tab) => norm(tab) === "for you");
      const following = tabs.find((tab) => norm(tab) === "following");
      if (forYou && following) return { row, forYou, following };
      // In another language: the pair of tabs above the feed, in that order.
      const above = feed && row.compareDocumentPosition(feed) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (!english && above && tabs.length === 2) return { row, forYou: tabs[0], following: tabs[1] };
    }
    return null;
  }

  // Reddit's tabs say which one is open by which one you can tab to. When
  // neither says, neither counts as open, and nothing gets pressed.
  function isOpen(tab) {
    const selected = tab.getAttribute("aria-selected");
    return selected ? selected === "true" : tab.getAttribute("tabindex") === "0";
  }

  // Somebody who picks a tab themselves is left there until they come back.
  let picked = false;
  function notePick(e) {
    if (!e.isTrusted || e.key === "Tab" || !HOME.test(location.pathname)) return;
    if (e.target.closest && e.target.closest(TAB_ROW)) picked = true;
  }
  document.addEventListener("click", notePick, true);
  document.addEventListener("keydown", notePick, true);

  const openFollowing = unplugPresser({
    find() {
      if (!HOME.test(location.pathname)) picked = false;
      else if (unplugIsOn("redditOpenFollowing") && !unplugIsOn("redditHideFeed") && !picked) {
        const tabs = feedTabs();
        if (tabs && isOpen(tabs.forYou) && !isOpen(tabs.following)) return tabs.following;
      }
      return null;
    },
    every: 1000,
    tries: 5,
    subject: () => location.pathname,
  });

  // With the home feed hidden, the tabs only switch between two blanks.
  function markFeedTabs() {
    const tabs = HOME.test(location.pathname) ? feedTabs() : null;
    unplugMark("data-unplug-reddit-feed-tabs", new Set(tabs ? [tabs.row] : []));
  }

  /* ── Helper: walk up to a meaningful container ────────────────────── */

  function findContainer(el) {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const tag = node.tagName.toLowerCase();
      if (tag === "section" || tag === "aside" || tag === "article") return node;
      if (node.getAttribute("role") === "complementary") return node;
      // Stop at a div that looks like a widget (has siblings or a heading)
      if (tag === "div" && (node.querySelector("h2, h3, h4") || node.children.length > 2)) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  // findContainer, but refusing any answer that would take real content
  // with it.
  function safeContainer(el) {
    const node = findContainer(el);
    return node && !hasContent(node) ? node : null;
  }

  /* ── Mark promoted / sponsored posts ──────────────────────────────── */

  // Posts already classified - reading every post's text on every pass
  // was the most expensive thing this script did.
  const checkedPosts = new WeakSet();

  // Posts with a "Promoted" / "Sponsored" label of their own (a short span),
  // not posts that merely mention the word. The ones that say so in an
  // attribute are left to the stylesheet.
  function markPromoted() {
    for (const post of document.querySelectorAll("shreddit-post")) {
      if (checkedPosts.has(post)) continue;
      if (!post.textContent) continue; // not rendered yet - look again later
      checkedPosts.add(post);
      for (const span of post.querySelectorAll("span, faceplate-tracker")) {
        if (span.closest("[slot='text-body'], [slot='title'], .md")) continue;
        const t = norm(span);
        if (t === "promoted" || t === "sponsored") {
          post.setAttribute("data-unplug-reddit-promoted", "true");
          break;
        }
      }
    }
  }

  /* ── Mark navigation items ────────────────────────────────────────── */
  //
  // Only inside the top bar and the left sidebar, and by exact text or exact
  // path. Substring tests used to catch r/ChatGPT as "chat", any link
  // reading "create…" as the Create button, and posts in the feed.

  const SUBMIT_PATH = /^\/(?:(?:r|u|user)\/[^/]+\/)?submit(?:[/?#]|$)/;

  function pathOf(el) {
    const href = el.getAttribute("href");
    if (!href) return "";
    try {
      const u = new URL(href, location.origin);
      if (u.hostname === "chat.reddit.com") return "/chat";
      if (u.origin !== location.origin) return "";
      return u.pathname.toLowerCase();
    } catch (e) {
      return "";
    }
  }

  const isPath = (path, base) => path === base || path === base + "/" || path.startsWith(base + "/");

  function markNavItems() {
    const marks = unplugMarks([
      "data-unplug-reddit-nav-popular", "data-unplug-reddit-nav-explore", "data-unplug-reddit-nav-chat",
      "data-unplug-reddit-nav-create", "data-unplug-reddit-nav-notifs",
    ]);

    const seen = new Set(); // nav scopes nest (a nav inside the header)
    for (const scope of document.querySelectorAll(NAV_SCOPE)) {
      for (const el of scope.querySelectorAll("a, button")) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (inUgc(el)) continue;
        const text = norm(el);
        const path = pathOf(el);
        const row = el.closest("li, faceplate-tracker, [role='listitem']") || el;

        if (text === "popular" || isPath(path, "/r/popular")) marks.add("data-unplug-reddit-nav-popular", row);
        if (text === "explore" || isPath(path, "/explore")) marks.add("data-unplug-reddit-nav-explore", row);
        if (text === "chat" || isPath(path, "/chat")) marks.add("data-unplug-reddit-nav-chat", row);
        if (text === "create" || text === "create post" || SUBMIT_PATH.test(path)) {
          marks.add("data-unplug-reddit-nav-create", row);
        }
        if (isPath(path, "/notifications")) marks.add("data-unplug-reddit-nav-notifs", row);
      }
    }

    // The rest is known by name. Chat and the inbox only in the top bar, so
    // that a post or community that mentions them in its label is left alone.
    for (const [attr, css] of [
      ["data-unplug-reddit-nav-chat",
        "shreddit-chat-nav-rollout, #chat-app, #header-action-item-chat-button, header [aria-label*='chat' i]"],
      ["data-unplug-reddit-nav-notifs",
        "shreddit-notification-icon, header [aria-label*='notification' i], header [aria-label*='inbox' i], " +
        "[data-testid='notification-count'], faceplate-tracker[noun='notification']"],
      ["data-unplug-reddit-nav-create",
        "shreddit-composer-button, [data-testid='create-post'], faceplate-tracker[noun='create_post']"],
      // The explore link above, plus the left sidebar's communities section -
      // not the whole sidebar, which this used to take with it.
      ["data-unplug-reddit-nav-explore",
        "#communities-section, nav[aria-label='Communities'], [data-testid='left-sidebar-communities']"],
    ]) {
      for (const el of document.querySelectorAll(css)) if (!inUgc(el)) marks.add(attr, el);
    }
    marks.done();
  }

  /* ── Mark boxes: trending, recommended, related ───────────────────── */
  //
  // By their heading - real headings, not every <strong> on the page, outside
  // posts and comments, matched by how they start - or by what they're called.

  const TRENDING = "data-unplug-reddit-trending";
  const RECOMMENDED = "data-unplug-reddit-recommended";
  const RELATED = "data-unplug-reddit-related";

  const HEADINGS = [
    [TRENDING, /^(trending|popular today|today's top)/],
    [RECOMMENDED, /^(recommended|communities you might|similar to|you might also like|popular communities|top communities)/],
    // Not "Related Communities": that's a box moderators make.
    [RELATED, /^(related(?! (sub|communit))|more posts|more like this)/],
  ];

  function markBoxes() {
    const marks = unplugMarks([TRENDING, RECOMMENDED, RELATED]);

    for (const h of document.querySelectorAll("h2, h3, h4, [role='heading']")) {
      if (inUgc(h)) continue;
      const text = norm(h).replace(/[\u2018\u2019]/g, "'");
      if (!text || text.length > 80) continue;
      for (const [attr, starts] of HEADINGS) {
        const box = starts.test(text) && safeContainer(h);
        if (box) marks.add(attr, box);
      }
    }

    // Labelled regions: only "trending". "News" and "popular" also label
    // regions on r/news and the like, which this used to hide.
    for (const el of document.querySelectorAll(
      "[id*='trending'], [data-testid*='trending'], [role='region'][aria-label*='trending' i]"
    )) {
      if (!inUgc(el) && !hasContent(el)) marks.add(TRENDING, el);
    }
    for (const el of document.querySelectorAll(
      "shreddit-recommended-community, [data-testid='subreddit-recommendation']"
    )) {
      marks.add(RECOMMENDED, safeContainer(el) || el);
    }
    marks.done();
  }

  /* ── Mark join buttons ────────────────────────────────────────────── */

  const checkedButtons = new WeakSet();

  function markJoinBtns() {
    for (const btn of document.querySelectorAll("button")) {
      if (checkedButtons.has(btn)) continue;
      const text = norm(btn);
      if (!text) continue; // label not rendered yet
      checkedButtons.add(btn);
      if (text === "join" || text === "joined" || text === "leave") {
        btn.setAttribute("data-unplug-reddit-join-btn", "true");
      }
    }
  }

  /* ── Mark login / signup nags ─────────────────────────────────────── */

  function markLoginNag() {
    const nags = new Set();

    // Login prompts by test id - but never the top bar's own login button,
    // and never "auth": that also matched author names.
    for (const el of document.querySelectorAll("[data-testid*='login']")) {
      if (el.localName === "a" || el.localName === "button" || el.closest("header")) continue;
      if (!hasContent(el)) nags.add(el);
    }

    // A "Log in" button with a "Sign up" / "Get the app" button beside it is
    // a signup banner. Checked from the buttons outwards, two levels at most,
    // instead of querying under every div on the page. The top bar's own
    // "Log in" is left alone - you may want to.
    for (const btn of document.querySelectorAll("button, a")) {
      const t = norm(btn);
      if (t !== "log in" && t !== "sign in") continue;
      if (btn.closest("header") || inUgc(btn)) continue;
      let box = btn.parentElement;
      for (let i = 0; i < 2 && box && box !== document.body; i++, box = box.parentElement) {
        const signup = Array.from(box.querySelectorAll("button, a")).some((b) => {
          const s = norm(b);
          return s === "sign up" || s === "register" || s === "get the app";
        });
        if (!signup) continue;
        if (!hasContent(box)) nags.add(box);
        break;
      }
    }

    // "Get the Reddit app" banner
    for (const el of document.querySelectorAll("[aria-label*='Get the app' i]")) {
      if (!el.closest("header")) nags.add(safeContainer(el) || el);
    }
    unplugMark("data-unplug-reddit-login-nag", nags);
  }

  /* ── Mark what's around the voting buttons ────────────────────────── */

  const votedPosts = new WeakSet();

  // The container holding both buttons and the count, once per post. The
  // buttons themselves are left to the stylesheet.
  function markVoting() {
    for (const post of document.querySelectorAll("shreddit-post")) {
      if (votedPosts.has(post)) continue;
      const voteBtn = post.querySelector("[aria-label*='vote' i]");
      if (!voteBtn) continue;
      votedPosts.add(post);
      const container = voteBtn.closest("[class*='vote'], div:has(> button[aria-label*='vote' i])");
      if (container && container !== post && post.contains(container)) {
        container.setAttribute("data-unplug-reddit-voting", "true");
      }
    }
  }

  // What the home page shows instead of its feed. "r/name" in the box goes
  // straight to that community rather than searching for it.
  const homeCard = unplugCalmCard({
    id: "reddit-home",
    when: () => unplugIsOn("redditHideFeed") && HOME.test(location.pathname),
    anchor: () => document.querySelector("shreddit-feed"),
    title: "What are you looking for?",
    text: "Your home feed is hidden. Search Reddit, or type r/ and a community to go straight there.",
    search: {
      placeholder: "Search Reddit",
      url: (q) => {
        const sub = /^\/?r\/([A-Za-z0-9_]{2,21})\/?$/.exec(q);
        return location.origin + (sub ? "/r/" + sub[1] + "/" : "/search/?q=" + encodeURIComponent(q));
      },
    },
    peek: { key: "redditHideFeed", minutes: 5, label: "Show the home feed for 5 minutes" },
  });

  // Which settings need which pass. The rest is pure CSS (content/reddit.css).
  unplugStartSite({
    site: unplugSiteById("reddit"),
    passes: [
      { keys: ["redditHideAds"], run: markPromoted },
      { keys: ["redditHideFeed"], run: markFeedTabs },
      {
        keys: ["redditHidePopular", "redditHideExplore", "redditHideChat", "redditHideNotifs", "redditHideCreatePost"],
        run: markNavItems,
      },
      { keys: ["redditHideTrending", "redditHideRecommended", "redditHideRelated"], run: markBoxes },
      { keys: ["redditHideJoinBtns"], run: markJoinBtns },
      { keys: ["redditHideLoginNag"], run: markLoginNag },
      { keys: ["redditHideVoting"], run: markVoting },
      { keys: ["redditOpenFollowing"], run: openFollowing, acts: true },
    ],
    cards: [homeCard],
    route: (path) => (HOME.test(path) ? "home" : ""),
  });
})();
