/**
 * Unplug - YouTube Content Script
 *
 * lib/site-runtime.js mirrors the settings onto data-unplug-* attributes on
 * <html>, which content/unplug.css keys off. This script adds what CSS can't
 * do on its own:
 * - Mark Shorts that only a badge or a name identifies
 * - Mark the search shelves that aren't about your search
 * - Open Shorts in the normal player
 * - Switch autoplay off (hiding its switch alone left it on)
 * - Close a hidden panel beside the video, which would leave a gap
 * - Give the video the room the recommendations took up
 * - Score titles for the clickbait filter
 * - Rewrite shouted titles (lib/calm-titles.js)
 * - Show a frame of each video as its thumbnail (lib/real-frames.js)
 * - Put a calm card (lib/calm-card.js) where the home feed was
 */

(function () {
  "use strict";

  const root = document.documentElement;

  // Feed-level hiding does nothing for a link straight into the
  // vertical-scroll Shorts player (a shared link, a bookmark, someone
  // else's link) - redirect to the normal watch page for the same video
  // instead, since it's the same content either way, just without the
  // swipe-to-next-video feed wrapped around it.
  //
  // Checked on every scan: a Short opened from inside YouTube changes the
  // address without loading a page, and YouTube's own event for that comes a
  // second later, with the Short already on screen.

  // Where a page that's nothing but Shorts goes instead: the video in the
  // normal player, or a channel's other videos. Null for any other page.
  function withoutShorts(path) {
    const channel = /^(\/(?:@[^/]+|(?:channel|c|user)\/[^/]+))\/shorts\/?$/.exec(path);
    if (channel) return { url: channel[1] + "/videos" };
    if (!/^\/shorts(\/|$)/.test(path)) return null;
    const video = path.split("/")[2];
    return video ? { url: "/watch?v=" + encodeURIComponent(video), video } : { url: "/" };
  }

  // The page of Shorts that Unplug left for this one, if it did. It leaves
  // itself a note, because Firefox doesn't tell a page where it was opened from
  // when an extension did it.
  const NOTE = "unplug-left";
  let left = null;
  try {
    left = sessionStorage.getItem(NOTE);
    sessionStorage.removeItem(NOTE);
  } catch (e) {
    /* the browser keeps nothing for YouTube */
  }

  // Whether YouTube wants this page here: it's the one Unplug just left, or the
  // page it went to instead opened it. Asking again would go round and round.
  function wasSentBack(path, url) {
    return path === left || (url !== "/" && document.referrer.startsWith(location.origin + url));
  }

  // That's what happens to more and more people since December 2026: YouTube's
  // server answers a Short's address in the normal player with the Shorts
  // player. YouTube's own app still opens it there, as it does with a video you
  // click on, but takes nothing until it's done with the page it's on. So it's
  // only asked once the server has said no, and then first for a day, as the
  // server is likely to go on saying it.
  const REFUSED = "unplug-refused";
  const DAY = 24 * 60 * 60 * 1000;
  let isAppReady = false;
  let areSettingsIn = false; // it can say so before it's known if you allow Shorts
  const openedByApp = new Set(); // the pages of the Shorts it did that with

  document.addEventListener("yt-navigate-finish", () => {
    isAppReady = true;
    redirectShortsUrl();
  });

  function hasRefused() {
    try {
      return Date.now() - localStorage.getItem(REFUSED) < DAY;
    } catch (e) {
      return false;
    }
  }

  function noteRefusal() {
    try {
      localStorage.setItem(REFUSED, Date.now());
    } catch (e) {
      /* it's asked again every time */
    }
  }

  function askApp({ url, video }) {
    const request = {
      endpoint: {
        // Without its number for this kind of page, the video doesn't start.
        commandMetadata: { webCommandMetadata: { url, webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 } },
        watchEndpoint: { videoId: video },
      },
    };
    // Firefox shows a page only what has been copied into it.
    const detail = typeof cloneInto === "function" ? cloneInto(request, window) : request;
    document.querySelector("ytd-app").dispatchEvent(new CustomEvent("yt-navigate", { detail, bubbles: true, composed: true }));
  }

  // Asking again while a request is under way would start it over, so a second
  // try waits, longer each time in case the connection is slow.
  let shortsPath = "";
  let shortsWait = 0;
  let shortsRetry = null;

  function giveItTime(path) {
    shortsWait = path === shortsPath ? shortsWait * 2 : 8000;
    shortsPath = path;
    clearTimeout(shortsRetry);
    shortsRetry = setTimeout(() => {
      shortsRetry = null;
      redirectShortsUrl();
    }, shortsWait);
  }

  function redirectShortsUrl() {
    const path = location.pathname;
    const instead = areSettingsIn && unplugIsOn("hideShorts") ? withoutShorts(path) : null;
    if (!instead) {
      shortsPath = "";
      return;
    }
    if (shortsRetry && path === shortsPath) return;

    const isRefused = wasSentBack(path, instead.url);
    if (isRefused || (instead.video && hasRefused())) {
      if (!instead.video || !isAppReady) return;
      if (isRefused) noteRefusal();
      giveItTime(path);
      openedByApp.add(path);
      askApp(instead);
      return;
    }

    giveItTime(path);
    try {
      sessionStorage.setItem(NOTE, path);
    } catch (e) {
      /* as above */
    }
    // Same origin as the page, so m.youtube.com stays on mobile.
    location.replace(location.origin + instead.url);
  }

  // The app goes on from the Short's own page, which is where Back leads then.
  // On past it, to where you came from.
  window.addEventListener("popstate", () => {
    if (!unplugIsOn("hideShorts") || !openedByApp.has(location.pathname)) return;
    giveItTime(location.pathname);
    history.back();
  });

  // Hiding the autoplay switch used to be all "Autoplay" did, so the next
  // video still started on its own - just with no visible way to stop it.
  // This flips YouTube's own toggle off, which it then remembers, and the
  // CSS hides the switch. Turning the setting off again shows the switch but
  // leaves autoplay off; switching it back on is one click.
  //
  // The player ignores the click until it has finished setting itself up, so
  // it can take a few.
  const disableAutoplay = unplugPresser({
    find() {
      if (!unplugIsOn("hideAutoplay") || location.pathname !== "/watch") return null;
      const toggle = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
      return toggle && (toggle.closest("button") || toggle);
    },
    every: 2000,
    tries: 10,
    subject: () => location.search,
  });

  // On the watch page YouTube has been trying out since October 2026, comments,
  // live chat and the description are panels beside the video, opened from a
  // rail of buttons. Hiding an open one would leave a gap where it was. Closed, the
  // video gets the room, and YouTube keeps it closed for the next one. As with
  // autoplay, showing it again is one press, on the button that comes back.
  const PANEL_ICONS = {
    hideComments: 'path[d^="M1 6a4 4 0 014-4h14a4 4 0 014 4v10a4"]',
    hideDescription: 'path[d^="M12 1C5.925 1 1 5.925 1 12s4.925"]',
    hideLiveChat: 'path[d^="M16 2H4a3 3 0 00-3 3v8a3 3 0 003"]',
  };

  const closeHiddenPanel = unplugPresser({
    find() {
      const open = document.querySelector('yt-side-rail-view-model [role="tab"][aria-selected="true"]');
      const hidden = open && Object.keys(PANEL_ICONS).some((key) => unplugIsOn(key) && open.querySelector(PANEL_ICONS[key]));
      return hidden ? open : null;
    },
    every: 1000,
    tries: 5,
    subject: () => location.search,
  });

  // On the usual watch page the recommendations have a column to themselves.
  // Without them it's empty, and the video was left beside a blank strip. It
  // gets that room instead, unless something else is in the column: a playlist,
  // live chat, the transcript. Going by its height catches those, and whatever
  // YouTube puts there next.
  //
  // CSS gives the empty column no width but its content the usual one
  // (content/unplug.css), so what turns up in it can still be measured.
  let sideColumn = null;
  let sideHeight = null; // null until it has been measured
  const sideColumnSize = new ResizeObserver(([{ contentRect }]) => {
    if (!contentRect.width) return; // not on screen
    sideHeight = contentRect.height;
    giveVideoRoom();
  });

  function giveVideoRoom() {
    const column = document.querySelector("ytd-watch-flexy #secondary-inner");
    if (column !== sideColumn) {
      if (sideColumn) sideColumnSize.unobserve(sideColumn);
      if (column) sideColumnSize.observe(column);
      sideColumn = column;
      sideHeight = null;
    }
    // Switched off, the column is back at once, not when there's something in
    // it: YouTube only loads recommendations that have somewhere to be seen.
    const on = unplugIsOn("hideSidebar");
    if (!column || (on && sideHeight === null)) return;
    const page = column.closest("ytd-watch-flexy");
    const empty = on && sideHeight === 0;
    if (page.hasAttribute("data-unplug-side-empty") === empty) return;
    page.toggleAttribute("data-unplug-side-empty", empty);
    // YouTube works out the size of the video when the window changes size.
    window.dispatchEvent(new Event("resize"));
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
  // the small standard thumbnail for the id - lazy tiles have no src yet, and
  // a reused tile can still hold the last video's picture.
  function getThumbnailUrl(renderer, videoId) {
    const img = renderer.querySelector("yt-thumbnail-view-model img, ytd-thumbnail img, #thumbnail img");
    const src = img && (framed.has(img) ? framed.get(img).thumbnail : img.currentSrc || img.src);
    if (src && /^https:\/\/i\d*\.ytimg\.com\//.test(src) && (!videoId || src.includes(videoId))) return src;
    return videoId ? "https://i.ytimg.com/vi/" + videoId + "/mqdefault.jpg" : null;
  }

  // ── Calm titles ──
  //
  // Rewritten in place: YouTube keeps every title in a single text node and
  // writes to it only when the video changes, at which point it's simply
  // looked at again. The tooltip isn't touched, so hovering shows the original.
  const TITLES = "#video-title, yt-lockup-metadata-view-model h3, ytm-shorts-lockup-view-model h3, ytd-watch-metadata h1";
  const calmed = new WeakMap(); // text node -> { from, to }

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
    const on = unplugIsOn("calmTitles"); // off: put them back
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

  // ── Real frames ──
  //
  // Swapped in place, like the titles: YouTube writes a picture's address when
  // the element gets another video, and then it's looked at again. A frame
  // YouTube doesn't have comes as a small placeholder, or not at all: then
  // it's the next one's turn, and in the end the thumbnail's.
  const THUMBNAILS = "yt-thumbnail-view-model img, ytd-thumbnail img";
  const framed = new WeakMap(); // img -> { thumbnail, frame, others }
  const frameless = new Set(); // thumbnails of videos without any

  function showFrame(img) {
    const thumbnail = img.src;
    const frames = frameless.has(thumbnail) ? null : unplugFramesOf(thumbnail);
    if (!frames) return;
    framed.set(img, { thumbnail, frame: frames[0], others: frames.slice(1) });
    img.src = frames[0];
  }

  function checkFrame({ type, target: img }) {
    const it = framed.get(img);
    if (!it || img.src !== it.frame || (type === "load" && img.naturalWidth > UNPLUG_NO_FRAME_WIDTH)) return;
    if (it.others.length) {
      img.src = it.frame = it.others.shift();
      return;
    }
    framed.delete(img);
    frameless.add(it.thumbnail);
    img.src = it.thumbnail;
  }

  const newPictures = new MutationObserver((records) => {
    for (const { target } of records) if (target.matches(THUMBNAILS)) showFrame(target);
  });
  let framing = false;

  function showFrames() {
    const on = unplugIsOn("realFrames"); // off: put the thumbnails back
    if (on !== framing) {
      framing = on;
      if (on) newPictures.observe(root, { subtree: true, attributes: true, attributeFilter: ["src"] });
      else newPictures.disconnect();
      // Neither event bubbles, but they do come by on their way down.
      for (const type of ["load", "error"]) document[on ? "addEventListener" : "removeEventListener"](type, checkFrame, true);
    }
    for (const img of document.querySelectorAll(THUMBNAILS)) {
      const it = framed.get(img);
      if (on) showFrame(img);
      else if (it) {
        framed.delete(img);
        if (img.src === it.frame) img.src = it.thumbnail;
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

  // Which video each tile was last scored for. YouTube reuses tiles: after
  // another search or a change of sort order, the same element shows a
  // different video, which needs a score of its own.
  let scored = new WeakMap(); // tile -> video id and title

  function clearClickbaitMarks() {
    scored = new WeakMap();
    for (const el of document.querySelectorAll("[data-unplug-clickbait]")) {
      el.removeAttribute("data-unplug-clickbait");
    }
  }

  // Scan video titles and mark clickbait videos
  function scanClickbait() {
    if (!unplugIsOn("clickbaitFilter")) return;

    const sensitivity = root.getAttribute("data-unplug-clickbaitSensitivity") || "medium";
    const threshold = CLICKBAIT_SENSITIVITY_MAP[sensitivity] || 25;
    const pass = scored; // replaced when the sensitivity changes

    for (const renderer of document.querySelectorAll(ALL_TILES)) {
      // A lockup inside an older wrapper is handled through the wrapper.
      if (renderer.localName === "yt-lockup-view-model" && renderer.parentElement &&
          renderer.parentElement.closest(VIDEO_TILES)) continue;

      const titleEl = renderer.querySelector("#video-title, #video-title-link, h3 a, h3");
      if (!titleEl) continue;

      const title = originalTitle(titleEl).replace(/\s+/g, " ").trim();
      if (!title) continue; // not filled in yet

      const videoId = getVideoId(renderer);
      const video = videoId + " " + title;
      if (pass.get(renderer) === video) continue;
      pass.set(renderer, video);
      renderer.removeAttribute("data-unplug-clickbait");

      // A harmless title is left alone, whatever its picture looks like, which
      // also saves fetching most of them.
      const titleScore = scoreClickbait(title);
      if (titleScore < CLICKBAIT_SUSPECT_FROM) continue;
      if (titleScore >= threshold) {
        renderer.setAttribute("data-unplug-clickbait", "true");
        continue;
      }

      // Suspicious but not enough: the picture can settle it (async).
      const thumbUrl = getThumbnailUrl(renderer, videoId);
      if (!thumbUrl) continue;
      scoreThumbnail(thumbUrl).then((thumbScore) => {
        if (thumbScore <= 0 || !unplugIsOn("clickbaitFilter")) return;
        if (scored !== pass || pass.get(renderer) !== video) return; // out of date
        if (titleScore + thumbScore >= threshold) {
          renderer.setAttribute("data-unplug-clickbait", "true");
        }
      });
    }
  }

  // What Shorts are called in the language YouTube is in ("ショート" in
  // Japanese), read off the sidebar's Shorts entry, which its icon gives away.
  // In a narrower window that's a small sidebar, with the names in labels.
  function shortsName() {
    const icon = document.querySelector(':is(ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer) path[d^="m13.467 1.19-8 4.7"]');
    const link = icon && icon.closest("a");
    return (link && (link.title || link.getAttribute("aria-label"))) || "Shorts";
  }

  // Marks Shorts that only a "SHORTS" badge or their name identifies: tiles,
  // shelves, a channel's Shorts tab and the filter for them in search. Anything
  // that links to /shorts/ is hidden by CSS alone (content/unplug.css).
  function markShorts() {
    const shorts = new Set();
    const name = shortsName();
    for (const badge of document.querySelectorAll('ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]')) {
      const tile = badge.closest(VIDEO_TILES);
      if (tile) shorts.add(tile);
    }
    const SHELF = ":is(ytd-rich-shelf-renderer, ytd-rich-section-renderer)";
    for (const title of document.querySelectorAll(SHELF + " #title-text")) {
      if (title.textContent.trim() === name) shorts.add(title.closest(SHELF));
    }
    for (const tab of document.querySelectorAll("yt-tab-shape[tab-title]")) {
      if (tab.getAttribute("tab-title") === name) shorts.add(tab);
    }
    // Above search results: it would lead to an empty page.
    for (const filter of document.querySelectorAll("ytd-search yt-chip-cloud-chip-renderer")) {
      if (filter.textContent.trim() === name) shorts.add(filter);
    }
    unplugMark("data-unplug-is-short", shorts);
  }

  // ── Search clutter ──
  //
  // A shelf in the search results either answers the search ("From health
  // sources", "Top news", "Latest from BBC News") or suggests something else.
  // YouTube builds both from the same element. Results of a different search
  // say so in a subtitle ("People also search for"), which the useful ones
  // don't have; the rest go by title, so in other languages they stay.
  const CLUTTER_TITLES = new Set([
    "people also watched", "for you", "channels new to you", "previously watched", "related to your search",
  ]);

  function markSearchClutter() {
    const clutter = new Set();
    const text = (el) => (el ? el.textContent.trim().toLowerCase() : "");
    for (const shelf of document.querySelectorAll("ytd-search ytd-shelf-renderer")) {
      if (text(shelf.querySelector("#subtitle")) || CLUTTER_TITLES.has(text(shelf.querySelector("#title")))) {
        clutter.add(shelf);
      }
    }
    unplugMark("data-unplug-search-clutter", clutter);
  }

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
      areSettingsIn = true;
      redirectShortsUrl();
      disableAutoplay();
      // Re-scan from scratch when the filter or its sensitivity changes.
      if (changed && (changed.includes("clickbaitFilter") || changed.includes("clickbaitSensitivity"))) {
        clearClickbaitMarks();
        scanClickbait();
      }
    },
    passes: [
      { keys: ["hideShorts"], run: redirectShortsUrl, acts: true },
      { keys: ["hideShorts"], run: markShorts },
      { keys: ["hideSearchShelves"], run: markSearchClutter },
      { keys: ["hideAutoplay"], run: disableAutoplay, acts: true },
      { keys: ["hideComments", "hideDescription", "hideLiveChat"], run: closeHiddenPanel, acts: true },
      { keys: ["hideSidebar"], run: giveVideoRoom, acts: true },
      { keys: ["calmTitles"], run: calmTitles, acts: true },
      { keys: ["realFrames"], run: showFrames, acts: true },
      { keys: ["clickbaitFilter"], run: scanClickbait, acts: true, marks: true },
    ],
  });
})();
