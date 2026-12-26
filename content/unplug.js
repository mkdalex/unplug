/**
 * Unplug - YouTube Content Script
 *
 * lib/site-runtime.js mirrors the settings onto data-unplug-* attributes on
 * <html>, which content/unplug.css keys off. This script adds what CSS can't
 * do on its own:
 * - Mark Shorts in the feed (YouTube doesn't give them a simple CSS class)
 * - Redirect /shorts/ links to the normal player
 * - Score titles for the clickbait filter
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
    const idMatch = location.pathname.match(/^\/shorts\/([^/?]+)/);
    if (idMatch) {
      location.replace("https://www.youtube.com/watch?v=" + idMatch[1]);
      return;
    }
    if (/^\/shorts\/?$/.test(location.pathname)) {
      location.replace("https://www.youtube.com/");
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

  // YouTube is a SPA - a Shorts link clicked inside the app never reloads
  // the page, so re-check the redirect on every in-app navigation.
  document.addEventListener("yt-navigate-finish", redirectShortsUrl);

  unplugStartSite({
    site: unplugSiteById("youtube"),
    onApply(changed) {
      redirectShortsUrl();
      // Re-scan from scratch when the filter or its sensitivity changes.
      if (changed && (changed.includes("clickbaitFilter") || changed.includes("clickbaitSensitivity"))) {
        clearClickbaitMarks();
        scanClickbait();
      }
    },
    scan() {
      markShorts();
      scanClickbait();
    },
  });
})();
