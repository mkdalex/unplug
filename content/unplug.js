/**
 * Unplug - YouTube Content Script
 *
 * lib/site-runtime.js mirrors the settings onto data-unplug-* attributes on
 * <html>, which content/unplug.css keys off. This script adds what CSS can't
 * do on its own:
 * - Mark Shorts that only a badge identifies
 * - Redirect /shorts/ links to the normal player
 * - Switch autoplay off (hiding its switch alone left it on)
 * - Score titles for the clickbait filter
 * - Rewrite shouted titles (lib/calm-titles.js)
 * - Put a calm card (lib/calm-card.js) where the home feed was
 */

(function () {
  "use strict";

  const root = document.documentElement;

  // Feed-level hiding does nothing for a direct link straight into the
  // vertical-scroll Shorts player (a shared link, a bookmark, someone
  // else's link) - redirect to the normal watch page for the same video
  // instead, since it's the same content either way, just without the
  // swipe-to-next-video feed wrapped around it.
  function redirectShortsUrl() {
    if (!unplugIsOn("hideShorts")) return;
    // Same origin as the page, so m.youtube.com stays on mobile.
    const idMatch = location.pathname.match(/^\/shorts\/([^/?]+)/);
    if (idMatch) {
      location.replace(location.origin + "/watch?v=" + encodeURIComponent(idMatch[1]));
      return;
    }
    if (/^\/shorts\/?$/.test(location.pathname)) {
      location.replace(location.origin + "/");
    }
  }

  // Hiding the autoplay switch used to be all "Autoplay" did, so the next
  // video still started on its own - just with no visible way to stop it.
  // This flips YouTube's own toggle off, which it then remembers, and the
  // CSS hides the switch. Turning the setting off again shows the switch but
  // leaves autoplay off; switching it back on is one click.
  //
  // The player ignores the click until it has finished setting itself up, and
  // a paused video may never change the page again to prompt another scan. So
  // after each click this checks back, up to a limit per video.
  let autoplayCheck = null;
  let autoplayTries = 0;
  let autoplayVideo = "";

  function disableAutoplay() {
    if (autoplayCheck || !unplugIsOn("hideAutoplay") || location.pathname !== "/watch") return;
    if (location.search !== autoplayVideo) {
      autoplayVideo = location.search;
      autoplayTries = 0;
    }
    const toggle = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
    if (!toggle || autoplayTries >= 10) return;
    autoplayTries++;
    (toggle.closest("button") || toggle).click();
    autoplayCheck = setTimeout(() => {
      autoplayCheck = null;
      disableAutoplay();
    }, 2000);
  }

  // Cached channel reputation scores (loaded once, updated in memory)
  let channelScores = null;
  // Videos already counted towards their channel's average this page load,
  // so re-scans (a sensitivity change, a re-render) don't count them twice.
  const countedVideos = new Set();

  function loadChannelScores() {
    if (channelScores !== null) return Promise.resolve();
    return browser.storage.local.get({ _channelScores: {} }).then((data) => {
      channelScores = clickbaitChannelTable(data._channelScores);
    });
  }

  // What's been learned since the last save, as [channel, score] pairs.
  // Saving adds them to whatever is stored by then, so two YouTube tabs build
  // on each other instead of overwriting each other - and scores you cleared
  // on the options page stay cleared.
  let unsavedScores = [];
  let saveTimer = null;

  function learnChannelScore(channel, score) {
    updateChannelScore(channel, score, channelScores);
    unsavedScores.push([channel, score]);
    // Soon rather than on leaving the page: the browser drops storage writes
    // from a page that's already on its way out.
    if (!saveTimer) saveTimer = setTimeout(saveChannelScores, 2000);
  }

  function saveChannelScores() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!unsavedScores.length || !unplugAlive()) return;
    const batch = unsavedScores;
    unsavedScores = [];
    browser.storage.local.get({ _channelScores: {} }).then((data) => {
      const table = clickbaitChannelTable(data._channelScores);
      for (const [channel, score] of batch) updateChannelScore(channel, score, table);
      channelScores = table;
      return browser.storage.local.set({ _channelScores: table });
    });
  }

  // Every kind of video tile YouTube currently renders. yt-lockup-view-model
  // is the newer one - the whole "Up next" column is built from it - and it
  // also appears inside the older wrappers, where the wrapper is scanned.
  const VIDEO_TILES = "ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer";
  const ALL_TILES = VIDEO_TILES + ", yt-lockup-view-model";

  function getVideoId(renderer) {
    const a = renderer.querySelector('a[href*="watch?v="], a[href^="/shorts/"]');
    if (!a) return null;
    const href = a.getAttribute("href") || "";
    const m = /[?&]v=([\w-]{6,})/.exec(href) || /^\/shorts\/([\w-]{6,})/.exec(href);
    return m ? m[1] : null;
  }

  // The loaded thumbnail if there is one (usually already cached), otherwise
  // the small standard thumbnail for the id - lazy tiles have no src yet.
  function getThumbnailUrl(renderer, videoId) {
    const img = renderer.querySelector("yt-thumbnail-view-model img, ytd-thumbnail img, #thumbnail img");
    const src = img && (img.currentSrc || img.src);
    if (src && /^https:\/\/i\d*\.ytimg\.com\//.test(src)) return src;
    return videoId ? "https://i.ytimg.com/vi/" + videoId + "/mqdefault.jpg" : null;
  }

  // #text, not the whole #channel-name: that also holds a tooltip copy, which
  // doubled every name ("Name\n\n Name").
  function getChannelName(renderer) {
    const el =
      renderer.querySelector("#channel-name #text, ytd-channel-name #text") ||
      renderer.querySelector('[class*="ContentMetadataViewModelMetadataText"], .yt-content-metadata-view-model__metadata-text');
    const name = el ? el.textContent.replace(/\s+/g, " ").trim() : "";
    return name ? name.slice(0, 100) : null;
  }

  // ── Calm titles ──
  //
  // Rewritten in place: YouTube keeps every title in a single text node and
  // writes to it only when the video changes, at which point it's simply
  // looked at again. The tooltip isn't touched, so hovering shows the original.
  const TITLES = "#video-title, yt-lockup-metadata-view-model h3, ytm-shorts-lockup-view-model h3, ytd-watch-metadata h1";
  const calmed = new WeakMap(); // text node -> { from, to }
  let anyCalmed = false;

  function titleTextNode(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let found = null;
    while (walker.nextNode()) {
      if (!walker.currentNode.data.trim()) continue;
      if (found) return null; // in pieces - leave it as it is
      found = walker.currentNode;
    }
    return found;
  }

  function calmTitles() {
    const on = unplugIsOn("calmTitles");
    if (!on && !anyCalmed) return;
    anyCalmed = on;
    for (const el of document.querySelectorAll(TITLES)) {
      const node = titleTextNode(el);
      if (!node) continue;
      const done = calmed.get(node);
      if (done && done.to === node.data) {
        if (on) continue;
        calmed.delete(node);
        node.data = done.from;
      } else if (on) {
        const from = node.data;
        const to = unplugCalmTitle(from);
        calmed.set(node, { from, to });
        if (to !== from) node.data = to;
      }
    }
  }

  // The title as YouTube wrote it. The clickbait filter scores this one: a
  // calmed title would look far more innocent than it is.
  function originalTitle(el) {
    const node = titleTextNode(el);
    const done = node && calmed.get(node);
    return done && done.to === node.data ? done.from : el.getAttribute("title") || el.textContent || "";
  }

  // ── Clickbait filter ──

  function clearClickbaitMarks() {
    for (const el of document.querySelectorAll("[data-unplug-clickbait-scanned]")) {
      el.removeAttribute("data-unplug-clickbait-scanned");
    }
    for (const el of document.querySelectorAll("[data-unplug-clickbait]")) {
      el.removeAttribute("data-unplug-clickbait");
    }
  }

  // Scan video titles and mark clickbait videos
  function scanClickbait() {
    if (!unplugIsOn("clickbaitFilter")) return;

    // Read sensitivity and compute threshold
    const sensitivity = root.getAttribute("data-unplug-clickbaitSensitivity") || "medium";
    const threshold = CLICKBAIT_SENSITIVITY_MAP[sensitivity] || 25;

    // Ensure channel scores are loaded
    loadChannelScores().then(() => {
      for (const renderer of document.querySelectorAll(ALL_TILES)) {
        if (renderer.hasAttribute("data-unplug-clickbait-scanned")) continue;
        // A lockup inside an older wrapper is handled through the wrapper.
        if (renderer.localName === "yt-lockup-view-model" && renderer.parentElement &&
            renderer.parentElement.closest(VIDEO_TILES)) continue;

        const titleEl = renderer.querySelector("#video-title, #video-title-link, h3 a, h3");
        if (!titleEl) continue;

        const title = originalTitle(titleEl).replace(/\s+/g, " ").trim();
        if (!title) continue;

        // Only mark as scanned once we have a real title to score
        renderer.setAttribute("data-unplug-clickbait-scanned", "true");

        const titleScore = scoreClickbait(title);
        const videoId = getVideoId(renderer);

        // Channel reputation: the bonus from what we've seen before, then
        // this video added to the running average (once per page load).
        const channel = getChannelName(renderer);
        const channelBonus = getChannelBonus(channel, channelScores);
        if (channel && (!videoId || !countedVideos.has(videoId))) {
          if (videoId) countedVideos.add(videoId);
          learnChannelScore(channel, titleScore);
        }

        const combinedScore = titleScore + channelBonus;
        if (combinedScore >= threshold) {
          renderer.setAttribute("data-unplug-clickbait", "true");
          continue;
        }

        // Thumbnail analysis (async) can still tip a borderline video over.
        const thumbUrl = getThumbnailUrl(renderer, videoId);
        if (!thumbUrl) continue;
        scoreThumbnail(thumbUrl).then((thumbScore) => {
          if (thumbScore <= 0 || !unplugIsOn("clickbaitFilter")) return;
          if (!renderer.hasAttribute("data-unplug-clickbait-scanned")) return; // re-scan started since
          if (combinedScore + thumbScore >= threshold) {
            renderer.setAttribute("data-unplug-clickbait", "true");
          }
        });
      }
    });
  }

  // Marks Shorts that only a "SHORTS" badge or a "Shorts" heading identifies.
  // Anything that links to /shorts/ is hidden by CSS alone (content/unplug.css).
  function markShorts() {
    const shortsBadges = document.querySelectorAll(
      'ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]'
    );
    for (const badge of shortsBadges) {
      const item = badge.closest(
        "ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer"
      );
      if (item && !item.hasAttribute("data-unplug-is-short")) {
        item.setAttribute("data-unplug-is-short", "true");
      }
    }

    const shelfTitles = document.querySelectorAll(
      'ytd-rich-shelf-renderer #title-text, ytd-rich-section-renderer #title-text'
    );
    for (const title of shelfTitles) {
      if (title.textContent && title.textContent.trim() === "Shorts") {
        const shelf = title.closest("ytd-rich-shelf-renderer, ytd-rich-section-renderer");
        if (shelf && !shelf.hasAttribute("data-unplug-is-short")) {
          shelf.setAttribute("data-unplug-is-short", "true");
        }
      }
    }

  }

  // YouTube is a SPA - a Shorts link clicked inside the app never reloads
  // the page, so re-check the redirect on every in-app navigation.
  document.addEventListener("yt-navigate-finish", redirectShortsUrl);

  // What the home page shows instead of recommendations. YouTube keeps the
  // home page's elements around (hidden) while you watch something, so the
  // card stays put in there too.
  const homeCard = unplugCalmCard({
    id: "youtube-home",
    when: () => unplugIsOn("hideFeed"),
    anchor: () => document.querySelector('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents'),
    title: "What are you here to watch?",
    text: "Recommendations are hidden. Search for it, or pick up where you left off.",
    search: {
      placeholder: "Search YouTube",
      url: (q) => location.origin + "/results?search_query=" + encodeURIComponent(q),
    },
    links: [
      { label: "Subscriptions", href: "/feed/subscriptions" },
      { label: "Watch later", href: "/playlist?list=WL" },
      { label: "History", href: "/feed/history" },
      { label: "Playlists", href: "/feed/playlists" },
    ],
    peek: { key: "hideFeed", minutes: 5, label: "Show recommendations for 5 minutes" },
  });

  unplugStartSite({
    site: unplugSiteById("youtube"),
    cards: [homeCard],
    onApply(changed) {
      redirectShortsUrl();
      disableAutoplay();
      // Re-scan from scratch when the filter or its sensitivity changes.
      if (changed && (changed.includes("clickbaitFilter") || changed.includes("clickbaitSensitivity"))) {
        clearClickbaitMarks();
        scanClickbait();
      }
    },
    scan() {
      markShorts();
      disableAutoplay();
      calmTitles();
      scanClickbait();
    },
  });
})();
