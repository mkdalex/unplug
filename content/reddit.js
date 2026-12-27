/**
 * Unplug - Reddit Content Script
 *
 * Finds Reddit UI elements by text content, attributes, and structure
 * then marks them with data-unplug-reddit-* attributes so CSS can
 * reliably hide them regardless of Reddit's changing DOM/class names.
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

  const inUgc = (el) => !!(el.closest && el.closest(UGC));
  const norm = (el) => (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();

  // Writes only when needed - rewriting attributes still costs style work.
  function flag(el, attr) {
    if (el.getAttribute(attr) !== "true") el.setAttribute(attr, "true");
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
    if (!node) return null;
    if (node.matches(MAIN_CONTENT) || node.querySelector(MAIN_CONTENT)) return null;
    return node;
  }

  /* ── Mark promoted / sponsored posts ──────────────────────────────── */

  // Posts already classified - reading every post's text on every pass
  // was the most expensive thing this script did.
  const checkedPosts = new WeakSet();

  function markPromoted() {
    for (const el of document.querySelectorAll(
      'shreddit-ad-post, shreddit-post[is-promoted], shreddit-post[post-type="promoted"]'
    )) {
      flag(el, "data-unplug-reddit-promoted");
    }

    // Posts with a "Promoted" / "Sponsored" label of their own (a short
    // span), not posts that merely mention the word.
    for (const post of document.querySelectorAll("shreddit-post")) {
      if (checkedPosts.has(post) || post.hasAttribute("data-unplug-reddit-promoted")) continue;
      if (!post.textContent) continue; // not rendered yet - look again later
      checkedPosts.add(post);
      for (const span of post.querySelectorAll("span, faceplate-tracker")) {
        if (span.closest("[slot='text-body'], [slot='title'], .md")) continue;
        const t = norm(span);
        if (t === "promoted" || t === "sponsored") {
          flag(post, "data-unplug-reddit-promoted");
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

  // Mark an element and its list item.
  function mark(el, attr) {
    const target = el.closest("li, faceplate-tracker, [role='listitem']") || el;
    flag(target, attr);
  }

  function markNavItems() {
    const seen = new Set(); // nav scopes nest (a nav inside the header)
    for (const scope of document.querySelectorAll(NAV_SCOPE)) {
      for (const el of scope.querySelectorAll("a, button")) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (inUgc(el)) continue;
        const text = norm(el);
        const path = pathOf(el);

        if (text === "popular" || isPath(path, "/r/popular")) mark(el, "data-unplug-reddit-nav-popular");
        if (text === "explore" || isPath(path, "/explore")) mark(el, "data-unplug-reddit-nav-explore");
        if (text === "chat" || isPath(path, "/chat")) mark(el, "data-unplug-reddit-nav-chat");
        if (text === "create" || text === "create post" || SUBMIT_PATH.test(path)) {
          mark(el, "data-unplug-reddit-nav-create");
        }
        if (isPath(path, "/notifications")) mark(el, "data-unplug-reddit-nav-notifs");
      }
    }

    for (const el of document.querySelectorAll(
      "shreddit-chat-nav-rollout, #chat-app, #header-action-item-chat-button, header [aria-label*='chat' i]"
    )) {
      if (!inUgc(el)) flag(el, "data-unplug-reddit-nav-chat");
    }

    // Notification bell and inbox - in the top bar only, so a post or
    // community that mentions notifications in its label is left alone.
    for (const el of document.querySelectorAll([
      "shreddit-notification-icon",
      "header [aria-label*='notification' i]",
      "header [aria-label*='inbox' i]",
      "[data-testid='notification-count']",
      "faceplate-tracker[noun='notification']",
    ].join(", "))) {
      if (!inUgc(el)) flag(el, "data-unplug-reddit-nav-notifs");
    }

    for (const el of document.querySelectorAll(
      "shreddit-composer-button, [data-testid='create-post'], faceplate-tracker[noun='create_post']"
    )) {
      flag(el, "data-unplug-reddit-nav-create");
    }

    // The explore link above, plus the left sidebar's communities section -
    // not the whole sidebar, which this used to take with it.
    for (const el of document.querySelectorAll(
      "#communities-section, nav[aria-label='Communities'], [data-testid='left-sidebar-communities']"
    )) {
      flag(el, "data-unplug-reddit-nav-explore");
    }
  }

  /* ── Sidebar modules found by their heading ───────────────────────── */
  //
  // One pass over real headings (not every <strong> on the page), outside
  // posts and comments, matched by how the heading starts.

  const HEADING_MODULES = [
    { attr: "data-unplug-reddit-trending", starts: ["trending", "popular today", "today's top"] },
    {
      attr: "data-unplug-reddit-recommended",
      starts: ["recommended", "communities you might", "similar to", "you might also like", "popular communities", "top communities"],
    },
    { attr: "data-unplug-reddit-related", starts: ["related", "more posts", "more like this"] },
  ];

  function markHeadingModules() {
    for (const h of document.querySelectorAll("h2, h3, h4, [role='heading']")) {
      if (inUgc(h)) continue;
      const text = norm(h).replace(/[\u2018\u2019]/g, "'");
      if (!text || text.length > 80) continue;
      for (const mod of HEADING_MODULES) {
        if (!mod.starts.some((s) => text.startsWith(s))) continue;
        const section = safeContainer(h);
        if (section) flag(section, mod.attr);
      }
    }
  }

  /* ── Mark trending sections ───────────────────────────────────────── */

  function markTrending() {
    for (const el of document.querySelectorAll(
      "community-highlight-carousel, shreddit-trending-topics, [id*='trending'], [data-testid*='trending']"
    )) {
      if (!inUgc(el) && !el.querySelector(MAIN_CONTENT)) flag(el, "data-unplug-reddit-trending");
    }
    // Labelled carousels. Only "trending": "news" and "popular" also label
    // regions on r/news and the like, which this used to hide.
    for (const el of document.querySelectorAll("[role='region'][aria-label]")) {
      const label = el.getAttribute("aria-label").toLowerCase();
      if (label.includes("trending") && !inUgc(el) && !el.querySelector(MAIN_CONTENT)) {
        flag(el, "data-unplug-reddit-trending");
      }
    }
  }

  /* ── Mark recommended communities ─────────────────────────────────── */

  function markRecommended() {
    for (const el of document.querySelectorAll(
      "shreddit-recommended-community, [data-testid='subreddit-recommendation']"
    )) {
      flag(safeContainer(el) || el, "data-unplug-reddit-recommended");
    }
  }

  /* ── Mark related posts ───────────────────────────────────────────── */

  function markRelated() {
    for (const el of document.querySelectorAll(
      "shreddit-related-posts, [data-testid='related-posts'], [id*='related-posts']"
    )) {
      flag(el, "data-unplug-reddit-related");
    }
  }

  /* ── Mark join buttons ────────────────────────────────────────────── */

  const checkedButtons = new WeakSet();

  function markJoinBtns() {
    for (const el of document.querySelectorAll("shreddit-join-button")) {
      flag(el, "data-unplug-reddit-join-btn");
    }
    for (const btn of document.querySelectorAll("button")) {
      if (checkedButtons.has(btn)) continue;
      const text = norm(btn);
      if (!text) continue; // label not rendered yet
      checkedButtons.add(btn);
      if (text === "join" || text === "joined" || text === "leave") {
        flag(btn, "data-unplug-reddit-join-btn");
      }
    }
  }

  /* ── Mark login / signup nags ─────────────────────────────────────── */

  function markLoginNag() {
    for (const el of document.querySelectorAll([
      "[id*='login-wall']",
      "[class*='login-wall']",
      "shreddit-app-promo",
      "[class*='XPromo']",
      "[id*='xpromo']",
      "[data-testid='xpromo']",
    ].join(", "))) {
      flag(el, "data-unplug-reddit-login-nag");
    }
    // Login prompts by test id - but never the top bar's own login button,
    // and never "auth": that also matched author names.
    for (const el of document.querySelectorAll("[data-testid*='login']")) {
      if (el.localName === "a" || el.localName === "button" || el.closest("header")) continue;
      if (!el.querySelector(MAIN_CONTENT)) flag(el, "data-unplug-reddit-login-nag");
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
        if (!box.matches(MAIN_CONTENT) && !box.querySelector(MAIN_CONTENT)) {
          flag(box, "data-unplug-reddit-login-nag");
        }
        break;
      }
    }

    // "Get the Reddit app" banner
    for (const el of document.querySelectorAll("[aria-label*='Get the app' i]")) {
      if (el.closest("header")) continue;
      flag(safeContainer(el) || el, "data-unplug-reddit-login-nag");
    }
  }

  /* ── Mark voting buttons ──────────────────────────────────────────── */

  const votedPosts = new WeakSet();

  function markVoting() {
    for (const el of document.querySelectorAll([
      "button[aria-label*='vote' i]",
      "shreddit-post faceplate-number",
      "[data-testid='post-votes-container']",
    ].join(", "))) {
      flag(el, "data-unplug-reddit-voting");
    }

    // The container holding both buttons and the count, once per post.
    for (const post of document.querySelectorAll("shreddit-post")) {
      if (votedPosts.has(post)) continue;
      const voteBtn = post.querySelector("[aria-label*='vote' i]");
      if (!voteBtn) continue;
      votedPosts.add(post);
      const container = voteBtn.closest("[class*='vote'], div:has(> button[aria-label*='vote' i])");
      if (container && container !== post && post.contains(container)) {
        flag(container, "data-unplug-reddit-voting");
      }
    }
  }

  /* ── Mark award buttons ───────────────────────────────────────────── */

  function markAwards() {
    for (const el of document.querySelectorAll(
      "award-button, shreddit-post-award-button, button[aria-label*='award' i], [data-testid='award-button']"
    )) {
      flag(el, "data-unplug-reddit-award");
    }
  }

  /* ── Mark share buttons ───────────────────────────────────────────── */

  function markShare() {
    for (const el of document.querySelectorAll([
      "shreddit-post-share-button",
      "[data-testid='share-button']",
      "button[aria-label*='share' i]",
      "button:has(> span[icon-name='share-ios'])",
      "button:has(> span[icon-name='share'])",
    ].join(", "))) {
      flag(el, "data-unplug-reddit-share");
    }
  }

  // The home feed toggle only applies to the home page (content/reddit.css).
  const HOME = /^\/(best|hot|new|top|rising)?\/?$/;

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
      {
        keys: ["redditHidePopular", "redditHideExplore", "redditHideChat", "redditHideNotifs", "redditHideCreatePost"],
        run: markNavItems,
      },
      { keys: ["redditHideTrending", "redditHideRecommended", "redditHideRelated"], run: markHeadingModules },
      { keys: ["redditHideTrending"], run: markTrending },
      { keys: ["redditHideRecommended"], run: markRecommended },
      { keys: ["redditHideRelated"], run: markRelated },
      { keys: ["redditHideJoinBtns"], run: markJoinBtns },
      { keys: ["redditHideLoginNag"], run: markLoginNag },
      { keys: ["redditHideVoting"], run: markVoting },
      { keys: ["redditHideAwards"], run: markAwards },
      { keys: ["redditHideShareBtn"], run: markShare },
    ],
    cards: [homeCard],
    route: (path) => (HOME.test(path) ? "home" : ""),
  });
})();
