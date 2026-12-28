/**
 * Unplug - Settings Registry
 *
 * The single source of truth for every site Unplug supports and every
 * setting it offers. Loaded by the popup, the options page and every content
 * script, so adding a setting means adding one entry here, the CSS/JS that
 * implements it, and a place on the site's plan in the popup (lib/plan.js).
 *
 * Setting fields:
 *   key       storage key - never rename one, it's what saved settings use
 *   label     full name
 *   short     what it's called on the plan, where there's little room
 *   default   value for new installs
 *   wants     what the thing it hides is after: your "time" (it keeps you
 *             here), your "reactions" (it gets you to answer, post or follow)
 *             or your "money". Left out for what isn't after anything
 *   hint      explanation, where the effect isn't obvious. The popup has room
 *             for two lines: about 85 characters
 *   kind      "feature" for visual treatments (grayscale, clickbait filter)
 *             rather than plain hide toggles
 *   type/options/parent  only for the one non-boolean setting
 */

/* exported UNPLUG_SITES, unplugSiteById, unplugSiteForHost, unplugDefaults,
   unplugIsValidValue, unplugIsPlainObject, unplugSelectorValidator,
   unplugSanitizeRules, unplugChangeRules, unplugIsOn, UNPLUG_PEEKS_KEY, unplugPauseInfo,
   unplugOverrides, unplugEffectiveValue, unplugSetPause, unplugSetPeek,
   unplugLegacyPausePatch, unplugLoadSite, UNPLUG_LEVELS, UNPLUG_MIXES_KEY,
   UNPLUG_PICKED_KEY, unplugLevelValues, unplugLevelOf, unplugCleanMix,
   unplugSetLevel */

// ── YouTube ──────────────────────────────────────────────────────────────────

const UNPLUG_SETTINGS = [
  // ── Homepage & Feed ──
  { key: "hideFeed", label: "Homepage Recommendations", short: "Homepage feed", default: true, wants: "time",
    hint: "Swaps the recommendations for a search box and links to your subscriptions." },
  { key: "hideSponsored", label: "Sponsored Cards", short: "Sponsored", default: true, wants: "money",
    hint: "Hides ad cards between videos. The ads inside the player are left alone." },
  { key: "hideChipBar", label: "Topic Chip Bar", short: "Topic chips", default: false, wants: "time" },
  { key: "grayThumbnails", label: "Grayscale Thumbnails", short: "No color", default: false, kind: "feature",
    hint: "Takes the color out of thumbnails, so that none of them shouts." },
  { key: "clickbaitFilter", label: "Clickbait Filter", short: "Dim clickbait", default: false, kind: "feature",
    hint: "Dims videos with clickbait titles. Once it's on, the word beside it sets how strict." },
  { key: "calmTitles", label: "Calm Titles", short: "Calm titles", default: false, kind: "feature",
    hint: "Turns SHOUTED TITLES!!! into normal ones. Point at a title to see the original." },
  { key: "realFrames", label: "Real Frames", short: "Real frames", default: false, kind: "feature",
    hint: "Shows a moment from the video instead of the thumbnail made to get your click." },
  { key: "clickbaitSensitivity", label: "Filter Sensitivity", default: "medium", type: "select", options: ["low", "medium", "high"], parent: "clickbaitFilter" },

  // ── Navigation ──
  { key: "hideShorts", label: "Shorts", short: "Shorts", default: true, wants: "time",
    hint: "Hides Shorts everywhere, and opens Shorts links in the normal player." },
  { key: "hideExplore", label: "Explore Links", short: "Explore", default: true, wants: "time",
    hint: "Hides the sidebar's links to Music, Gaming, News, Podcasts, Charts and so on." },
  { key: "hideYouBtn", label: "\"You\" Button", short: "You", default: false },

  // ── Search ──
  { key: "hideSearchShelves", label: "Search Result Clutter", short: "People also watched", default: true, wants: "time",
    hint: "Hides \"People also watched\" and the like. Results that answer your search stay." },

  // ── Top Bar ──
  { key: "hideCreateBtn", label: "Create Button", short: "Create", default: false, wants: "reactions" },
  { key: "hideNotifBell", label: "Notification Bell", short: "Bell", default: false, wants: "reactions",
    hint: "Hides the bell in the top bar." },

  // ── Video Page > Sidebar ──
  { key: "hideSidebar", label: "Recommended Videos", short: "Up next", default: true, wants: "time",
    hint: "Hides the videos beside the one you're watching, and gives it the room." },

  // ── Video Page > Actions ──
  { key: "hideSubscribeBtn", label: "Subscribe Button", short: "Subscribe", default: false, wants: "reactions" },
  { key: "hideLikeDislike", label: "Likes & Dislikes", short: "Likes", default: false, wants: "reactions" },
  { key: "hideShareBtn", label: "Share Button", short: "Share", default: false, wants: "reactions" },
  { key: "hideMoreBtn", label: "More Actions (...)", short: "More", default: false },

  // ── Video Page > Channel Info ──
  { key: "hideChannelPic", label: "Channel Profile Pic", short: "Channel picture", default: false },
  { key: "hideChannelName", label: "Channel Name", short: "Channel", default: false },
  { key: "hideChannelSubs", label: "Subscriber Count", short: "Subscribers", default: false, wants: "reactions" },

  // ── Video Page > Content ──
  { key: "hideDescription", label: "Description", short: "Description", default: false },
  { key: "hideAiSummary", label: "AI Summary", short: "AI summary", default: true },
  { key: "hideComments", label: "Comments", short: "Comments", default: false, wants: "reactions" },
  { key: "hideMerch", label: "Merch & Donations", short: "Merch", default: true, wants: "money",
    hint: "Hides shops, donations and offers, also the Products list that opens by itself." },
  // Off by default and in no level: hiding what Wikipedia says about a hoax
  // is something to choose, not something to find out about later.
  { key: "hideInfoPanels", label: "Fact-check Panels", short: "Fact-checks", default: false,
    hint: "Notes from Wikipedia and others. Help for people in a crisis is never hidden." },
  { key: "hideLiveChat", label: "Live Chat", short: "Live chat", default: false, wants: "reactions" },

  // ── Player ──
  { key: "hideEndCards", label: "End Screen Cards", short: "End cards", default: true, wants: "time" },
  { key: "hideAutoplay", label: "Autoplay", short: "Autoplay", default: true, wants: "time",
    hint: "Switches autoplay off, so the next video never starts on its own." },
  { key: "hideVideoWall", label: "End Screen Video Wall", short: "Video wall", default: true, wants: "time" },
];

// ── Reddit ───────────────────────────────────────────────────────────────────

const REDDIT_SETTINGS = [
  // ── Feed ──
  { key: "redditOpenFollowing", label: "Always Open on Following", short: "Open on Following", default: true,
    hint: "Starts you on the communities you joined. You can still go to For You." },
  { key: "redditHideFeed", label: "Home Feed", short: "Home feed", default: false, wants: "time",
    hint: "Only on Reddit's home page. Communities, profiles and search still work." },
  { key: "redditHidePopular", label: "Popular and News", short: "Popular", default: false, wants: "time",
    hint: "Also hides News, just below it." },
  { key: "redditHideAds", label: "Promoted Posts", short: "Promoted posts", default: true, wants: "money" },
  { key: "redditGrayThumbnails", label: "Grayscale Images", short: "No color", default: false, kind: "feature",
    hint: "Takes the color out of pictures, so that none of them shouts." },

  // ── Navigation ──
  { key: "redditHideExplore", label: "Explore, Games and Communities", short: "Explore", default: false, wants: "time",
    hint: "Also hides Games and the lists of communities in the left sidebar." },
  { key: "redditHideChat", label: "Chat", short: "Chat", default: false, wants: "reactions" },
  { key: "redditHideNotifs", label: "Notifications", short: "Notifications", default: false, wants: "reactions" },
  { key: "redditHideCreatePost", label: "Create Post Button", short: "Create post", default: false, wants: "reactions" },

  // ── Sidebar ──
  { key: "redditHideSidebar", label: "Right Sidebar", short: "Sidebar", default: false },
  { key: "redditHideTrending", label: "Trending Today", short: "Trending today", default: true, wants: "time" },
  { key: "redditHideRecommended", label: "Recommended Communities", short: "Communities for you", default: true, wants: "time" },

  // ── Post Page ──
  { key: "redditHideComments", label: "Comments", short: "Comments", default: false, wants: "reactions" },
  { key: "redditHideVoting", label: "Upvote / Downvote", short: "Votes", default: false, wants: "reactions" },
  { key: "redditHideAwards", label: "Awards", short: "Awards", default: false, wants: "money" },
  { key: "redditHideShareBtn", label: "Share Button", short: "Share", default: false, wants: "reactions" },
  { key: "redditHideCommentActions", label: "Comment Actions (vote, reply, share)", short: "Comment buttons", default: false, wants: "reactions" },
  { key: "redditHideReplies", label: "Nested Replies (top-level only)", short: "Nested replies", default: false, wants: "reactions" },
  { key: "redditHideRelated", label: "Related Posts", short: "Related posts", default: false, wants: "time",
    hint: "Also hides the suggestions over a video that has ended." },
  { key: "redditHideJoinBtns", label: "Join Buttons", short: "Join", default: false, wants: "reactions" },

  // ── Distractions ──
  { key: "redditHideLoginNag", label: "Login / Signup Prompts", short: "No login prompts", default: true },
];

// ── X / Twitter ──────────────────────────────────────────────────────────────

const X_SETTINGS = [
  // ── Feed ──
  { key: "xForceFollowing", label: "Always Open on Following", short: "Open on Following", default: true,
    hint: "For the newest first, press the Following tab again and pick Recent." },
  { key: "xHideForYouTab", label: "For You Tab", short: "For you", default: true, wants: "time",
    hint: "Only hides the tab. Use \"Open on Following\" to actually switch feeds." },
  { key: "xHideAds", label: "Promoted Posts", short: "Promoted posts", default: true, wants: "money" },
  { key: "xGrayImages", label: "Grayscale Images", short: "No color", default: false, kind: "feature",
    hint: "Takes the color out of pictures and videos, so that none of them shouts." },

  // ── Right Sidebar ──
  { key: "xHideTrending", label: "Trending / Today's News", short: "Trending", default: true, wants: "time" },
  { key: "xHideWhoToFollow", label: "Who to Follow", short: "Who to follow", default: true, wants: "time" },
  { key: "xHidePremiumNag", label: "Premium / Verified Upsells", short: "Premium upsells", default: true, wants: "money" },

  // ── Left Sidebar (the main nav) ──
  { key: "xHideNotifBadge", label: "Notification Badge", short: "Notification badge", default: false, wants: "reactions" },
  { key: "xHideNavHome", label: "Home", short: "Home", default: false },
  { key: "xHideNavExplore", label: "Explore", short: "Explore", default: false, wants: "time" },
  { key: "xHideNavNotifs", label: "Notifications", short: "Notifications", default: false, wants: "reactions" },
  { key: "xHideNavChat", label: "Chat", short: "Chat", default: false, wants: "reactions" },
  { key: "xHideNavGrok", label: "Grok", short: "Grok", default: false },
  { key: "xHideNavHistory", label: "History", short: "History", default: false },
  { key: "xHideNavCreator", label: "Creator Studio", short: "Creator Studio", default: false },
  { key: "xHideNavPremium", label: "Premium", short: "Premium", default: false, wants: "money" },
  { key: "xHideNavCommunities", label: "Communities", short: "Communities", default: false },
  { key: "xHideNavBookmarks", label: "Bookmarks", short: "Bookmarks", default: false },
  { key: "xHideNavProfile", label: "Profile", short: "Profile", default: false },
  { key: "xHideNavMore", label: "More", short: "More", default: false },
  { key: "xHideNavPost", label: "Post Button", short: "Post", default: false, wants: "reactions" },

  // ── Post Page ──
  { key: "xHideMetrics", label: "Like / Repost / View Counts", short: "Likes, reposts, views", default: false, wants: "reactions" },
  { key: "xHideReplies", label: "Replies", short: "Replies", default: false, wants: "reactions" },
];

// ── LinkedIn ─────────────────────────────────────────────────────────────────

// Defaults lean conservative on anything people actually work with - Jobs and
// Messaging stay put unless you ask. What's on by default is the algorithmic
// and dopamine layer: the Top sort, reaction-resurfaced posts, promoted
// content, the sidebar modules and the games shelf.
const LINKEDIN_SETTINGS = [
  // ── Feed ──
  { key: "linkedinSortRecent", label: "Always Sort Feed by Recent", short: "Newest first", default: true,
    hint: "Newest posts first. No sort menu? Try Preferred feed view in LinkedIn's settings." },
  { key: "linkedinHideReactionPosts", label: "Posts Resurfaced by Reactions", short: "\"Jane likes this\"", default: true, wants: "time",
    hint: "Hides posts you only see because someone reacted to them. Real reposts stay." },
  { key: "linkedinHidePromoted", label: "Promoted Posts", short: "Promoted posts", default: true, wants: "money" },
  { key: "linkedinHideSuggested", label: "Suggested Posts", short: "Suggested posts", default: true, wants: "time" },
  { key: "linkedinHideFeed", label: "Whole Home Feed", short: "Home feed", default: false, wants: "time",
    hint: "The box to start a post in stays." },
  { key: "linkedinHideComposer", label: "\"Start a Post\" Box", short: "Start a post", default: false, wants: "reactions" },
  { key: "linkedinGrayImages", label: "Grayscale Images", short: "No color", default: false, kind: "feature",
    hint: "Takes the color out of pictures, so that none of them shouts." },

  // ── Right Sidebar ──
  { key: "linkedinHideNews", label: "LinkedIn News", short: "LinkedIn News", default: true, wants: "time" },
  { key: "linkedinHideDiscover", label: "Add to Your Feed", short: "Add to your feed", default: true, wants: "time" },
  { key: "linkedinHideAds", label: "Sidebar Ads", short: "Ads", default: true, wants: "money" },
  { key: "linkedinHideGames", label: "Games", short: "Games", default: true, wants: "time" },

  // ── Left Sidebar ──
  { key: "linkedinHidePremiumNag", label: "Premium Upsells", short: "Premium upsells", default: true, wants: "money" },
  { key: "linkedinHideProfileCard", label: "Profile Card", short: "Profile card", default: false },
  { key: "linkedinHideProfileStats", label: "Profile View Stats", short: "Profile views", default: false, wants: "reactions" },

  // ── Nav Bar (the top bar) ──
  { key: "linkedinHidePremiumBtn", label: "Try Premium Button", short: "Try Premium", default: true, wants: "money" },
  { key: "linkedinHideNotifBadges", label: "Notification Badges", short: "No red badges", default: false },
  { key: "linkedinHideNavHome", label: "Home", short: "Home", default: false },
  { key: "linkedinHideNavNetwork", label: "My Network", short: "My Network", default: false },
  { key: "linkedinHideNavJobs", label: "Jobs", short: "Jobs", default: false },
  { key: "linkedinHideNavMessaging", label: "Messaging", short: "Messaging", default: false, wants: "reactions" },
  { key: "linkedinHideNavNotifs", label: "Notifications", short: "Notifications", default: false, wants: "reactions" },
  { key: "linkedinHideNavMe", label: "Me", short: "Me", default: false },
  { key: "linkedinHideNavBusiness", label: "For Business", short: "For Business", default: false, wants: "money" },

  // ── Post Page ──
  { key: "linkedinHideMetrics", label: "Reaction & Comment Counts", short: "Reaction counts", default: false, wants: "reactions" },
  { key: "linkedinHideReactionBar", label: "Like / Comment / Repost Bar", short: "Like, comment, repost", default: false, wants: "reactions" },
  { key: "linkedinHideComments", label: "Comments", short: "Comments", default: false, wants: "reactions" },

  // ── Distractions ──
  { key: "linkedinHideMsgOverlay", label: "Messaging Bubble", short: "Messaging bubble", default: true, wants: "reactions",
    hint: "The chat in the corner. A conversation you open yourself still comes up." },
];

// ── Sites ────────────────────────────────────────────────────────────────────
//
// `hosts` must list exactly the hostnames manifest.json's content_scripts
// match for that site (tests/registry.test.mjs checks this), so the popup and
// the picker agree with the browser about where Unplug runs. The disabled/
// saved keys are pre-existing storage names, kept for users' saved data:
// disabledKey now holds the site's pause (see "Pauses and peeks" below), and
// savedKey only turns up in data from before pauses, which unplugLoadSite
// moves back.
//
// `gentle` and `strict` describe two of the site's levels (see "Levels"
// below): what Gentle hides, and what Strict hides on top of the defaults.

const UNPLUG_SITES = [
  {
    id: "youtube",
    label: "YouTube",
    hosts: ["www.youtube.com", "youtube.com", "m.youtube.com"],
    settings: UNPLUG_SETTINGS,
    disabledKey: "_allDisabled",
    savedKey: "_savedSettings",
    gentle: ["hideShorts", "hideSponsored", "hideSearchShelves", "hideAutoplay", "hideMerch"],
    strict: [
      "hideChipBar", "hideComments", "hideLiveChat", "hideNotifBell", "hideLikeDislike",
      "calmTitles", "realFrames", "clickbaitFilter", "grayThumbnails",
    ],
  },
  {
    id: "reddit",
    label: "Reddit",
    hosts: ["www.reddit.com", "reddit.com", "new.reddit.com", "sh.reddit.com"],
    settings: REDDIT_SETTINGS,
    disabledKey: "_redditAllDisabled",
    savedKey: "_redditSavedSettings",
    gentle: ["redditHideAds", "redditHideLoginNag"],
    strict: [
      "redditHideFeed", "redditHidePopular", "redditHideExplore", "redditHideNotifs",
      "redditHideVoting", "redditHideAwards", "redditHideRelated", "redditHideJoinBtns",
      "redditGrayThumbnails",
    ],
  },
  {
    id: "x",
    label: "X",
    hosts: ["x.com", "www.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"],
    settings: X_SETTINGS,
    disabledKey: "_xAllDisabled",
    savedKey: "_xSavedSettings",
    gentle: ["xHideAds", "xHidePremiumNag", "xHideWhoToFollow"],
    strict: [
      "xHideNotifBadge", "xHideNavExplore", "xHideNavGrok", "xHideNavPremium",
      "xHideNavCreator", "xHideMetrics", "xGrayImages",
    ],
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    hosts: ["www.linkedin.com", "linkedin.com"],
    settings: LINKEDIN_SETTINGS,
    disabledKey: "_linkedinAllDisabled",
    savedKey: "_linkedinSavedSettings",
    gentle: [
      "linkedinHidePromoted", "linkedinHideAds", "linkedinHideGames",
      "linkedinHidePremiumNag", "linkedinHidePremiumBtn",
    ],
    strict: [
      "linkedinHideFeed", "linkedinHideNotifBadges", "linkedinHideMetrics",
      "linkedinHideProfileStats", "linkedinGrayImages",
    ],
  },
];

function unplugSiteById(id) {
  return UNPLUG_SITES.find((s) => s.id === id) || null;
}

// Exact hostname match, never a substring test: "reddit.com" appearing in a
// search query, or old.reddit.com (a different design Unplug doesn't support),
// must not count as Reddit.
function unplugSiteForHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return UNPLUG_SITES.find((s) => s.hosts.includes(host)) || null;
}

function unplugDefaults(site) {
  const defaults = {};
  for (const s of site.settings) defaults[s.key] = s.default;
  return defaults;
}

function unplugIsValidValue(setting, value) {
  return setting.type === "select"
    ? setting.options.includes(value)
    : typeof value === "boolean";
}

// One value per setting of the site: what `data` holds where that's valid.
// Where it isn't, the default - or, with a level picked, what that says. So a
// switch that arrives with an update fits in with what you chose, rather than
// coming on for somebody who asked for Gentle.
function unplugSiteValues(site, data) {
  const picked = unplugIsPlainObject(data[UNPLUG_PICKED_KEY]) ? data[UNPLUG_PICKED_KEY][site.id] : null;
  const values = UNPLUG_LEVELS.some((l) => l.id === picked) ? unplugLevelValues(site, picked) : unplugDefaults(site);
  for (const s of site.settings) {
    if (unplugIsValidValue(s, data[s.key])) values[s.key] = data[s.key];
  }
  return values;
}

// Content-script helper: the runtime mirrors every setting onto
// data-unplug-<key> on <html>, so this works from the first line of a script.
function unplugIsOn(key) {
  return document.documentElement.getAttribute("data-unplug-" + key) === "true";
}

function unplugIsPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

// Returns a checker that accepts a string only if it parses, on its own, as
// exactly one plain CSS style rule's selector - no at-rules, no nested rules,
// no trailing second rule. A selector that passes can't break out of the
// :is(...) wrapper the picker puts around it, because the parser has already
// proven its brackets, strings and comments are balanced.
function unplugSelectorValidator() {
  let sheet = null;
  try {
    sheet = new CSSStyleSheet();
  } catch (e) {
    sheet = null;
  }
  return function isValidSelector(selector) {
    if (typeof selector !== "string" || !selector.trim()) return false;
    if (!sheet) {
      try {
        document.createDocumentFragment().querySelector(selector);
        return true;
      } catch (e) {
        return false;
      }
    }
    try {
      while (sheet.cssRules.length) sheet.deleteRule(0);
      sheet.insertRule(selector + "{display:none}", 0);
      const rule = sheet.cssRules[0];
      return (
        sheet.cssRules.length === 1 &&
        rule.type === 1 &&
        !(rule.cssRules && rule.cssRules.length)
      );
    } catch (e) {
      return false;
    }
  };
}

// Custom hides (element picker rules) come from storage, which an import can
// fill with anything - so every reader passes them through here first. Drops
// anything that isn't a well-formed rule; a selector validator can be passed
// in by callers that have a CSS parser to hand.
function unplugSanitizeRules(list, opts) {
  if (!Array.isArray(list)) return [];
  const isValidSelector = opts && opts.isValidSelector;
  const assignIds = !!(opts && opts.assignIds);
  const out = [];
  const ids = new Set();
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    if (typeof r.selector !== "string") continue;
    const selector = r.selector.trim();
    if (!selector || selector.length > 2000) continue;
    if (isValidSelector && !isValidSelector(selector)) continue;

    let id = typeof r.id === "string" && r.id ? r.id : null;
    if (assignIds && (!id || ids.has(id))) id = crypto.randomUUID();
    if (!id) continue;
    ids.add(id);

    const rule = {
      id,
      selector,
      tier: Number.isFinite(r.tier) ? r.tier : 4,
      label: typeof r.label === "string" ? r.label.slice(0, 200) : "",
      enabled: r.enabled !== false,
      createdAt: Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    };
    if (typeof r.customLabel === "string" && r.customLabel.trim()) {
      rule.customLabel = r.customLabel.trim().slice(0, 200);
    }
    out.push(rule);
  }
  return out;
}

// Changes one site's rules: fn gets the stored list and returns the new one.
function unplugChangeRules(siteId, fn) {
  return browser.storage.local.get({ _customHides: {} }).then((data) => {
    const all = unplugIsPlainObject(data._customHides) ? data._customHides : {};
    all[siteId] = fn(Array.isArray(all[siteId]) ? all[siteId] : []);
    return browser.storage.local.set({ _customHides: all });
  });
}

// ── Pauses and peeks ─────────────────────────────────────────────────────────
//
// Both sit on top of the settings rather than rewriting them, so what you
// chose is always what's stored, and one that runs out needs nobody to put
// anything back - every open page simply stops applying it.
//
//   pause  a whole site shows everything. Stored in the site's disabledKey:
//          false (running), true (until you resume) or the time it ends.
//   peek   one setting shows its element for a few minutes ("Show the feed
//          for 5 minutes"). Stored in _peeks as { settingKey: endTime }.

const UNPLUG_PEEKS_KEY = "_peeks";

function unplugPauseInfo(value, now) {
  if (value === true) return { paused: true, until: null };
  if (typeof value === "number" && value > now) return { paused: true, until: value };
  return { paused: false, until: null };
}

// Which of this site's settings are paused or peeked right now, and when
// that next changes (null if it never does on its own).
function unplugOverrides(site, pauseValue, peeks, now) {
  const pause = unplugPauseInfo(pauseValue, now);
  const peeked = new Map(); // key -> end time
  let next = pause.until;
  if (unplugIsPlainObject(peeks)) {
    for (const s of site.settings) {
      const until = peeks[s.key];
      if (typeof until !== "number" || until <= now) continue;
      peeked.set(s.key, until);
      if (next === null || until < next) next = until;
    }
  }
  return { paused: pause.paused, until: pause.until, peeked, nextChange: next };
}

// The value a setting's page attribute carries right now: off while its
// site is paused or it's being peeked at. The clickbait filter's
// sensitivity isn't on/off, so it keeps its value.
function unplugEffectiveValue(setting, value, overrides) {
  if (setting.type === "select") return value;
  return overrides.paused || overrides.peeked.has(setting.key) ? false : value;
}

// Pauses a site for `minutes`, until resumed (null), or resumes it (0).
function unplugSetPause(site, minutes) {
  let value = false;
  if (minutes === null) value = true;
  else if (minutes > 0) value = Date.now() + minutes * 60000;
  return browser.storage.local.set({ [site.disabledKey]: value }).then(() => value);
}

// Peeks at one setting for `minutes`, or ends its peek (0). Peeks that have
// already run out are dropped on the way, so the object never grows.
function unplugSetPeek(key, minutes) {
  return browser.storage.local.get({ [UNPLUG_PEEKS_KEY]: {} }).then((d) => {
    const now = Date.now();
    const old = unplugIsPlainObject(d[UNPLUG_PEEKS_KEY]) ? d[UNPLUG_PEEKS_KEY] : {};
    const peeks = {};
    for (const k of Object.keys(old)) {
      if (typeof old[k] === "number" && old[k] > now) peeks[k] = old[k];
    }
    if (minutes > 0) peeks[key] = now + minutes * 60000;
    else delete peeks[key];
    return browser.storage.local.set({ [UNPLUG_PEEKS_KEY]: peeks });
  });
}

// Before pauses existed, "Show everything again" switched every setting off
// and parked the real ones under the site's savedKey. This moves them back
// and leaves the site paused, so nothing visibly changes. Returns the storage
// patch, or null when there's nothing to move.
function unplugLegacyPausePatch(site, data) {
  const saved = data[site.savedKey];
  if (saved === null || saved === undefined) return null;
  const patch = { [site.savedKey]: null };
  if (data[site.disabledKey] === true && unplugIsPlainObject(saved)) {
    Object.assign(patch, unplugSiteValues(site, saved));
  }
  return patch;
}

// What has to be read to know a site's settings.
function unplugKeysOf(site) {
  return site.settings.map((s) => s.key).concat(site.disabledKey, site.savedKey, UNPLUG_PICKED_KEY);
}

// One site's settings (every key present and valid), its pause and the
// current peeks - with a legacy pause moved over first.
function unplugLoadSite(site) {
  return browser.storage.local.get(unplugKeysOf(site).concat(UNPLUG_PEEKS_KEY)).then((data) => {
    const patch = unplugLegacyPausePatch(site, data);
    if (patch) {
      Object.assign(data, patch);
      browser.storage.local.set(patch).catch(() => {}); // same again next time, then
    }
    const peeks = unplugIsPlainObject(data[UNPLUG_PEEKS_KEY]) ? data[UNPLUG_PEEKS_KEY] : {};
    return { values: unplugSiteValues(site, data), pause: data[site.disabledKey] || false, peeks };
  });
}

// ── Levels ───────────────────────────────────────────────────────────────────
//
// How much to hide on a site, in one click. Each level hides everything the
// one before it does and more; Balanced is exactly the defaults. A level only
// fills in the site's settings, and is recognised by comparing, so switching a
// single toggle afterwards just works. Which one you picked last is remembered
// for the sake of switches that don't exist yet (see unplugSiteValues).
//
// A mix that matches no level is your own. It's set aside in _mixes when you
// pick a level, so trying one never costs you the mix you had.

const UNPLUG_LEVELS = [
  { id: "gentle",   label: "Gentle",   text: "Hides ads, upsells and the pushiest extras. Feeds and recommendations stay." },
  { id: "balanced", label: "Balanced", text: "Hides recommendations, trending and suggestions too. This is what Unplug starts with." },
  { id: "strict",   label: "Strict",   text: "As quiet as it gets: home feeds, counts and badges go as well, and pictures turn gray. X keeps its Following feed." },
];

const UNPLUG_MIXES_KEY = "_mixes"; // { siteId: values }
const UNPLUG_PICKED_KEY = "_levels"; // { siteId: level id }

function unplugLevelValues(site, level) {
  const values = unplugDefaults(site);
  for (const s of site.settings) {
    if (s.type === "select") continue;
    if (level === "gentle") values[s.key] = site.gentle.includes(s.key);
    else if (level === "strict" && site.strict.includes(s.key)) values[s.key] = true;
  }
  return values;
}

// The level these settings add up to, or null when they're a mix of your own.
// The clickbait filter's sensitivity only counts while the filter is on.
function unplugLevelOf(site, values) {
  const match = UNPLUG_LEVELS.find((level) => {
    const v = unplugLevelValues(site, level.id);
    return site.settings.every((s) => values[s.key] === v[s.key] || (s.parent && !values[s.parent]));
  });
  return match ? match.id : null;
}

// A stored mix, made whole - or null if there isn't one, or if it's really
// just one of the levels.
function unplugCleanMix(site, mixes) {
  const mix = unplugIsPlainObject(mixes) ? mixes[site.id] : null;
  if (!unplugIsPlainObject(mix)) return null;
  const values = unplugSiteValues(site, mix);
  return unplugLevelOf(site, values) ? null : values;
}

// Switches a site to a level, or back to your own mix ("yours"). It means
// "from now on", so a pause or peek still running on the site ends.
function unplugSetLevel(site, level) {
  return browser.storage.local.get(unplugKeysOf(site).concat(UNPLUG_MIXES_KEY, UNPLUG_PEEKS_KEY)).then((data) => {
    const current = unplugSiteValues(site, data);
    const mixes = unplugIsPlainObject(data[UNPLUG_MIXES_KEY]) ? data[UNPLUG_MIXES_KEY] : {};
    const patch = (level === "yours" ? unplugCleanMix(site, mixes) : unplugLevelValues(site, level)) || current;
    patch[site.disabledKey] = false;
    const picked = unplugIsPlainObject(data[UNPLUG_PICKED_KEY]) ? data[UNPLUG_PICKED_KEY] : {};
    patch[UNPLUG_PICKED_KEY] = Object.assign({}, picked, { [site.id]: level });
    if (!unplugLevelOf(site, current)) {
      patch[UNPLUG_MIXES_KEY] = Object.assign({}, mixes, { [site.id]: current });
    }
    const peeks = Object.assign({}, unplugIsPlainObject(data[UNPLUG_PEEKS_KEY]) ? data[UNPLUG_PEEKS_KEY] : {});
    for (const s of site.settings) delete peeks[s.key];
    patch[UNPLUG_PEEKS_KEY] = peeks;
    return browser.storage.local.set(patch);
  });
}
