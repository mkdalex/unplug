/**
 * Unplug - Reddit Content Script
 *
 * Finds Reddit UI elements by text content, attributes, and structure
 * then marks them with data-unplug-reddit-* attributes so CSS can
 * reliably hide them regardless of Reddit's changing DOM/class names.
 *
 * Same pattern as the YouTube content script: thin JS layer that
 * syncs settings from browser.storage.local onto <html> data attributes,
 * plus active element discovery via MutationObserver.
 */

(function () {
  "use strict";

  const root = document.documentElement;
  const RE_PROMOTED = /\bpromoted\b|\bsponsored\b/i;

  /* ── Settings sync ────────────────────────────────────────────────── */

  function applySettings(settings) {
    for (const s of REDDIT_SETTINGS) {
      const value = settings[s.key] != null ? settings[s.key] : s.default;
      root.setAttribute("data-unplug-" + s.key, String(value));
    }
  }

  function applyDefaults() {
    for (const s of REDDIT_SETTINGS) {
      root.setAttribute("data-unplug-" + s.key, String(s.default));
    }
  }

  function loadAndApply() {
    browser.storage.local.get(getRedditDefaults()).then(applySettings);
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

  /* ── Mark promoted / sponsored posts ──────────────────────────────── */

  function markPromoted() {
    // shreddit-ad-post is Reddit's ad web component
    document.querySelectorAll("shreddit-ad-post").forEach(el => {
      el.setAttribute("data-unplug-reddit-promoted", "true");
    });

    // shreddit-post with promoted attributes
    document.querySelectorAll('shreddit-post[is-promoted], shreddit-post[post-type="promoted"]').forEach(el => {
      el.setAttribute("data-unplug-reddit-promoted", "true");
    });

    // Posts with "Promoted" or "Sponsored" text in their credit bar
    document.querySelectorAll("shreddit-post").forEach(post => {
      if (post.hasAttribute("data-unplug-reddit-promoted")) return;
      const text = post.textContent || "";
      if (RE_PROMOTED.test(text)) {
        // Look for a small badge/label rather than content mentioning the word
        const spans = post.querySelectorAll("span, faceplate-tracker");
        for (const span of spans) {
          const t = (span.textContent || "").trim().toLowerCase();
          if (t === "promoted" || t === "sponsored") {
            post.setAttribute("data-unplug-reddit-promoted", "true");
            break;
          }
        }
      }
    });
  }

  /* ── Mark navigation items by text content / href ─────────────────── */

  function markNavItems() {
    // Gather all interactive elements that could be nav items
    const candidates = document.querySelectorAll([
      "nav a", "nav button",
      "[role='navigation'] a",
      "header a", "header button",
      "#left-sidebar a", "#left-sidebar button",
      "reddit-sidebar-nav a",
      "left-sidebar-nav a",
      "faceplate-tracker a",
      "[data-testid='left-sidebar'] a",
      "#left-sidebar-container a",
    ].join(", "));

    for (const el of candidates) {
      const text = (el.textContent || "").trim().toLowerCase();
      const href = (el.getAttribute("href") || "").toLowerCase();

      // Popular tab
      if (text === "popular" || href === "/r/popular/" || href === "/r/popular") {
        mark(el, "data-unplug-reddit-nav-popular");
      }

      // Explore / communities
      if (text === "explore" || href.includes("/explore")) {
        mark(el, "data-unplug-reddit-nav-explore");
      }

      // Chat
      if (text === "chat" || href.includes("/chat")) {
        mark(el, "data-unplug-reddit-nav-chat");
      }

      // Create post
      if (text.includes("create") || text === "post" || href.includes("/submit")) {
        mark(el, "data-unplug-reddit-nav-create");
      }
    }

    // Chat-specific elements
    document.querySelectorAll([
      "shreddit-chat-nav-rollout",
      "#chat-app",
      '[aria-label*="chat" i]',
      'a[href*="/chat"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-nav-chat", "true");
    });

    // Notification-specific elements
    document.querySelectorAll([
      "shreddit-notification-icon",
      '[aria-label*="notification" i]',
      '[aria-label*="inbox" i]',
      'a[href*="/notifications"]',
      '[data-testid="notification-count"]',
      'faceplate-tracker[noun="notification"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-nav-notifs", "true");
    });

    // Create-post-specific elements
    document.querySelectorAll([
      "shreddit-composer-button",
      'a[href*="/submit"]',
      '[data-testid="create-post"]',
      'faceplate-tracker[noun="create_post"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-nav-create", "true");
    });

    // Explore-specific: left sidebar community lists
    document.querySelectorAll([
      '#communities-section',
      'reddit-sidebar-nav',
      'nav[aria-label="Communities"]',
      '[data-testid="left-sidebar-communities"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-nav-explore", "true");
    });
  }

  // Mark an element and its parent list item
  function mark(el, attr) {
    const target = el.closest("li, faceplate-tracker, [role='listitem']") || el;
    target.setAttribute(attr, "true");
  }

  /* ── Mark trending sections ───────────────────────────────────────── */

  function markTrending() {
    // Direct element matches
    document.querySelectorAll([
      "community-highlight-carousel",
      "shreddit-trending-topics",
      '[id*="trending"]',
      '[data-testid*="trending"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-trending", "true");
    });

    // Find by heading text: "Trending", "Popular Today", etc.
    const headings = document.querySelectorAll("h1, h2, h3, h4, [role='heading'], strong");
    for (const h of headings) {
      const text = (h.textContent || "").trim().toLowerCase();
      if (text.includes("trending") || text.includes("popular today") || text.includes("today's top")) {
        const section = findContainer(h);
        if (section) {
          section.setAttribute("data-unplug-reddit-trending", "true");
        }
      }
    }

    // The trending carousel is often a horizontal scrollable div right above the feed
    // Look for carousels near the top with news-like items
    document.querySelectorAll('[role="region"]').forEach(el => {
      const label = (el.getAttribute("aria-label") || "").toLowerCase();
      if (label.includes("trending") || label.includes("popular") || label.includes("news")) {
        el.setAttribute("data-unplug-reddit-trending", "true");
      }
    });
  }

  /* ── Mark recommended communities ─────────────────────────────────── */

  function markRecommended() {
    document.querySelectorAll([
      "shreddit-recommended-community",
      '[data-testid="subreddit-recommendation"]',
    ].join(", ")).forEach(el => {
      const section = findContainer(el) || el;
      section.setAttribute("data-unplug-reddit-recommended", "true");
    });

    // Find by heading text
    const headings = document.querySelectorAll("h2, h3, h4, [role='heading'], strong");
    for (const h of headings) {
      const text = (h.textContent || "").trim().toLowerCase();
      if (
        text.includes("recommended") ||
        text.includes("communities you might") ||
        text.includes("similar to") ||
        text.includes("you might also like") ||
        text.includes("popular communities") ||
        text.includes("top communities")
      ) {
        const section = findContainer(h);
        if (section) {
          section.setAttribute("data-unplug-reddit-recommended", "true");
        }
      }
    }
  }

  /* ── Mark related posts ───────────────────────────────────────────── */

  function markRelated() {
    document.querySelectorAll([
      "shreddit-related-posts",
      '[data-testid="related-posts"]',
      '[id*="related-posts"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-related", "true");
    });

    const headings = document.querySelectorAll("h2, h3, h4, [role='heading'], strong");
    for (const h of headings) {
      const text = (h.textContent || "").trim().toLowerCase();
      if (text.includes("more posts") || text.includes("related") || text.includes("more like this")) {
        const section = findContainer(h);
        if (section) {
          section.setAttribute("data-unplug-reddit-related", "true");
        }
      }
    }
  }

  /* ── Mark join buttons ────────────────────────────────────────────── */

  function markJoinBtns() {
    // shreddit-join-button web component
    document.querySelectorAll("shreddit-join-button").forEach(el => {
      el.setAttribute("data-unplug-reddit-join-btn", "true");
    });

    // Buttons with text "Join"
    document.querySelectorAll("button").forEach(btn => {
      const text = (btn.textContent || "").trim().toLowerCase();
      if (text === "join" || text === "joined" || text === "leave") {
        btn.setAttribute("data-unplug-reddit-join-btn", "true");
      }
    });
  }

  /* ── Mark login / signup nags ─────────────────────────────────────── */

  function markLoginNag() {
    // Common login wall / signup prompt selectors
    document.querySelectorAll([
      '[id*="login-wall"]',
      '[class*="login-wall"]',
      '[data-testid*="login"]',
      '[data-testid*="auth"]',
      'shreddit-app-promo',
      '[class*="XPromo"]',
      '[id*="xpromo"]',
      '[data-testid="xpromo"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-login-nag", "true");
    });

    // Look for "Sign Up" / "Log In" banner sections
    document.querySelectorAll("section, div, aside").forEach(el => {
      // Only check direct children text + buttons to avoid marking comment sections
      const buttons = el.querySelectorAll(":scope > button, :scope > a, :scope > div > button, :scope > div > a");
      let hasLogin = false;
      let hasSignup = false;
      for (const btn of buttons) {
        const t = (btn.textContent || "").trim().toLowerCase();
        if (t === "log in" || t === "sign in") hasLogin = true;
        if (t === "sign up" || t === "register" || t === "get the app") hasSignup = true;
      }
      if (hasLogin && hasSignup) {
        el.setAttribute("data-unplug-reddit-login-nag", "true");
      }
    });

    // "Get the Reddit app" banner
    document.querySelectorAll('[aria-label*="Get the app" i], [aria-label*="Download" i]').forEach(el => {
      const banner = findContainer(el) || el;
      banner.setAttribute("data-unplug-reddit-login-nag", "true");
    });
  }

  /* ── Mark voting buttons ──────────────────────────────────────────── */

  function markVoting() {
    document.querySelectorAll([
      'button[aria-label*="upvote" i]',
      'button[aria-label*="downvote" i]',
      'button[aria-label*="vote" i]',
      'shreddit-post faceplate-number',
      '[data-testid="post-votes-container"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-voting", "true");
    });

    // Also find vote containers wrapping up/down buttons
    document.querySelectorAll("shreddit-post").forEach(post => {
      const voteBtn = post.querySelector('[aria-label*="vote" i]');
      if (voteBtn) {
        // Mark the parent container that holds both buttons + count
        const container = voteBtn.closest('[class*="vote"], div:has(> button[aria-label*="vote" i])');
        if (container) {
          container.setAttribute("data-unplug-reddit-voting", "true");
        }
      }
    });
  }

  /* ── Mark award buttons ───────────────────────────────────────────── */

  function markAwards() {
    document.querySelectorAll([
      'award-button',
      'shreddit-post-award-button',
      'button[aria-label*="award" i]',
      '[data-testid="award-button"]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-award", "true");
    });
  }

  /* ── Mark share buttons ───────────────────────────────────────────── */

  function markShare() {
    document.querySelectorAll([
      'shreddit-post-share-button',
      '[data-testid="share-button"]',
      'button[aria-label*="share" i]',
    ].join(", ")).forEach(el => {
      el.setAttribute("data-unplug-reddit-share", "true");
    });

    // Also find by icon name
    document.querySelectorAll('button:has(> span[icon-name="share-ios"]), button:has(> span[icon-name="share"])').forEach(el => {
      el.setAttribute("data-unplug-reddit-share", "true");
    });
  }

  /* ── Apply / remove grayscale on images ───────────────────────────── */

  function applyGrayscale() {
    const enabled = root.getAttribute("data-unplug-redditGrayThumbnails") === "true";
    const imgs = document.querySelectorAll([
      "shreddit-post img",
      "article img",
      "faceplate-img img",
    ].join(", "));

    for (const img of imgs) {
      if (img.width > 0 && img.width < 40) continue; // skip tiny avatars/icons
      img.style.filter = enabled ? "grayscale(100%)" : "";
    }
  }

  /* ── Run all marking functions ────────────────────────────────────── */

  function scanAll() {
    markPromoted();
    markNavItems();
    markTrending();
    markRecommended();
    markRelated();
    markJoinBtns();
    markLoginNag();
    markVoting();
    markAwards();
    markShare();
    applyGrayscale();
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
