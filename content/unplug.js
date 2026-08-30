/**
 * Unplug - Content Script
 *
 * Reads user settings from browser.storage.local and mirrors them
 * as data-unplug-* attributes on <html>. The CSS file uses these
 * attributes to hide/show elements.
 *
 * Also uses a MutationObserver to:
 * - Mark Shorts in the feed (YouTube doesn't give them a simple CSS class)
 * - Apply grayscale to thumbnails (CSS can't reach shadow DOM img elements)
 */

(function () {
  "use strict";

  const root = document.documentElement;

  // Apply settings as data attributes on <html>
  function applySettings(settings) {
    for (const s of UNPLUG_SETTINGS) {
      const value = settings[s.key] != null ? settings[s.key] : s.default;
      root.setAttribute("data-unplug-" + s.key, String(value));
    }
    applyGrayscale();
    redirectShortsUrl();
  }

  // Feed-level hiding does nothing for a direct link straight into the
  // vertical-scroll Shorts player (a shared link, a bookmark, someone
  // else's link) - redirect to the normal watch page for the same video
  // instead, since it's the same content either way, just without the
  // swipe-to-next-video feed wrapped around it.
  function redirectShortsUrl() {
    if (root.getAttribute("data-unplug-hideShorts") !== "true") return;
    const idMatch = location.pathname.match(/^\/shorts\/([^/?]+)/);
    if (idMatch) {
      location.replace("https://www.youtube.com/watch?v=" + idMatch[1]);
      return;
    }
    if (/^\/shorts\/?$/.test(location.pathname)) {
      location.replace("https://www.youtube.com/");
    }
  }

  // Apply defaults immediately (synchronous - no flash of unstyled content)
  function applyDefaults() {
    for (const s of UNPLUG_SETTINGS) {
      root.setAttribute("data-unplug-" + s.key, String(s.default));
    }
  }

  // Load saved settings and apply (overrides defaults)
  function loadAndApply() {
    browser.storage.local.get(getDefaultSettings()).then(applySettings);
  }

  // Apply/remove grayscale on thumbnail elements via JS
  // Targets both new view-model components and legacy ytd-thumbnail
  function applyGrayscale() {
    const enabled = root.getAttribute("data-unplug-grayThumbnails") === "true";
    const thumbs = document.querySelectorAll([
      "yt-thumbnail-view-model",
      "ytd-thumbnail",
      "ytd-compact-video-renderer #thumbnail",
    ].join(", "));

    for (const el of thumbs) {
      if (el.closest("ytd-player, #movie_player")) continue;
      el.style.filter = enabled ? "grayscale(100%)" : "";
    }
  }

  // Cached channel reputation scores (loaded once, updated in memory)
  let channelScores = null;
  let channelScoresDirty = false;

  function loadChannelScores() {
    if (channelScores !== null) return Promise.resolve();
    return browser.storage.local.get({ _channelScores: {} }).then((data) => {
      channelScores = data._channelScores || {};
    });
  }

  function saveChannelScores() {
    if (!channelScoresDirty || !channelScores) return;
    channelScoresDirty = false;
    browser.storage.local.set({ _channelScores: channelScores });
  }

  // Save channel scores periodically (every 10 seconds if dirty)
  setInterval(saveChannelScores, 10000);

  // Helper: find thumbnail <img> within a renderer
  function getThumbnailImg(renderer) {
    return renderer.querySelector("yt-thumbnail-view-model img")
        || renderer.querySelector("ytd-thumbnail img")
        || renderer.querySelector("#thumbnail img");
  }

  // Helper: find channel name within a renderer
  function getChannelName(renderer) {
    const el = renderer.querySelector("#channel-name")
            || renderer.querySelector("ytd-channel-name-renderer #text");
    return el ? el.textContent.trim() : null;
  }

  // Scan video titles and mark clickbait videos
  function scanClickbait() {
    const enabled = root.getAttribute("data-unplug-clickbaitFilter") === "true";
    if (!enabled) {
      // Remove any previously-applied clickbait marks
      const marked = document.querySelectorAll("[data-unplug-clickbait]");
      for (const el of marked) el.removeAttribute("data-unplug-clickbait");
      return;
    }

    // Read sensitivity and compute threshold
    const sensitivity = root.getAttribute("data-unplug-clickbaitSensitivity") || "medium";
    const threshold = CLICKBAIT_SENSITIVITY_MAP[sensitivity] || 25;

    // Ensure channel scores are loaded
    loadChannelScores().then(() => {
      const renderers = document.querySelectorAll([
        "ytd-rich-item-renderer",
        "ytd-video-renderer",
        "ytd-grid-video-renderer",
        "ytd-compact-video-renderer",
      ].join(", "));

      for (const renderer of renderers) {
        if (renderer.hasAttribute("data-unplug-clickbait-scanned")) continue;

        const titleEl = renderer.querySelector("#video-title, #video-title-link, h3 a");
        if (!titleEl) continue;

        const title = (titleEl.textContent || titleEl.getAttribute("title") || "").trim();
        if (!title) continue;

        // Only mark as scanned once we have a real title to score
        renderer.setAttribute("data-unplug-clickbait-scanned", "true");

        // Title score
        const titleScore = scoreClickbait(title);

        // Channel reputation bonus
        const channel = getChannelName(renderer);
        const channelBonus = getChannelBonus(channel, channelScores);

        // Update channel's running average with the title score
        updateChannelScore(channel, titleScore, channelScores);
        channelScoresDirty = true;

        const combinedScore = titleScore + channelBonus;

        // Mark immediately based on title + channel
        if (combinedScore >= threshold) {
          renderer.setAttribute("data-unplug-clickbait", "true");
        }

        // Thumbnail analysis (async) - can upgrade a video to clickbait
        const thumbImg = getThumbnailImg(renderer);
        if (thumbImg && thumbImg.src) {
          scoreThumbnail(thumbImg.src).then((thumbScore) => {
            if (thumbScore > 0 && !renderer.hasAttribute("data-unplug-clickbait")) {
              const totalScore = combinedScore + thumbScore;
              if (totalScore >= threshold) {
                renderer.setAttribute("data-unplug-clickbait", "true");
              }
            }
          });
        }
      }
    });
  }

  // Mark Shorts in the feed so CSS can hide them.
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

    // Search results render Shorts shelves with a newer "view model"
    // component (grid-shelf-view-model) instead of ytd-rich-shelf-renderer.
    // Confirmed via live DOM inspection: its header is a plain <h2> reading
    // "Shorts" (grid-shelf-view-model > yt-shelf-header-view-model > ... >
    // h2.ytShelfHeaderLayoutTitle > span). Checked alongside the legacy
    // badge in case some instances still carry it.
    const gridShelves = document.querySelectorAll("grid-shelf-view-model");
    for (const shelf of gridShelves) {
      if (shelf.hasAttribute("data-unplug-is-short")) continue;
      const heading = shelf.querySelector("h2");
      const hasShortsHeading = heading && heading.textContent.trim() === "Shorts";
      const hasShortsBadge = shelf.querySelector(
        'ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]'
      );
      if (hasShortsHeading || hasShortsBadge) {
        shelf.setAttribute("data-unplug-is-short", "true");
      }
    }
  }

  // Watch for new elements being added to the page (infinite scroll, SPA nav)
  // Debounced with requestAnimationFrame to batch rapid mutations into one scan
  function startObserver() {
    let pendingScan = false;
    const observer = new MutationObserver(() => {
      if (pendingScan) return;
      pendingScan = true;
      requestAnimationFrame(() => {
        pendingScan = false;
        markShorts();
        applyGrayscale();
        scanClickbait();
      });
    });
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  // Set defaults IMMEDIATELY so CSS rules work before storage loads
  applyDefaults();

  // Then load actual saved settings (overrides defaults if user changed them)
  loadAndApply();

  // Listen for setting changes from the popup (real-time toggle)
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    loadAndApply();
    // Re-scan clickbait when the filter or sensitivity changes (clear scanned markers)
    if (changes.clickbaitFilter || changes.clickbaitSensitivity) {
      const scanned = document.querySelectorAll("[data-unplug-clickbait-scanned]");
      for (const el of scanned) el.removeAttribute("data-unplug-clickbait-scanned");
      const marked = document.querySelectorAll("[data-unplug-clickbait]");
      for (const el of marked) el.removeAttribute("data-unplug-clickbait");
      scanClickbait();
    }
  });

  // YouTube is a SPA - re-apply on navigation
  document.addEventListener("yt-navigate-finish", () => {
    loadAndApply();
    markShorts();
    applyGrayscale();
    scanClickbait();
  });

  // Start the observer once the body exists
  if (document.body) {
    markShorts();
    applyGrayscale();
    scanClickbait();
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      markShorts();
      applyGrayscale();
      scanClickbait();
      startObserver();
    });
  }
})();
