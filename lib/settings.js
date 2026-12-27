/**
 * Unplug - Settings Registry
 *
 * The single source of truth for every site Unplug supports and every
 * setting it offers. Loaded by the popup, the options page and every content
 * script, so adding a setting means adding one entry here plus the CSS/JS that
 * implements it - the popup reads the chip label, order and hint from the
 * same object instead of from parallel lookup tables.
 *
 * Setting fields:
 *   key       storage key - never rename one, it's what saved settings use
 *   label     full name
 *   short     chip label in the popup (falls back to label)
 *   default   value for new installs
 *   category  grouping the popup's groups/zones are built from
 *   order     position within its popup group, lower first
 *   hint      hover explanation for chips whose effect isn't obvious
 *   kind      "feature" for visual treatments (grayscale, clickbait filter)
 *             rather than plain hide toggles
 *   type/options/parent  only for the one non-boolean setting
 */

/* exported UNPLUG_SITES, unplugSiteById, unplugSiteForHost, unplugDefaults,
   unplugIsValidValue, unplugIsPlainObject, unplugSelectorValidator,
   unplugSanitizeRules, unplugIsOn, toggleAllForSite */

// ── YouTube ──────────────────────────────────────────────────────────────────

const UNPLUG_SETTINGS = [
  // ── Homepage & Feed ──
  { key: "hideFeed",        label: "Homepage Recommendations", short: "Homepage feed",    default: true,  category: "Homepage & Feed", order: 2,
    hint: "Swaps the home page's recommendations for a search box and shortcuts to your subscriptions." },
  { key: "hideSponsored",   label: "Sponsored Cards",          short: "Sponsored",        default: true,  category: "Homepage & Feed", order: 2.5,
    hint: "Hides the ad cards YouTube mixes into the home page, search results and the Up next column. Ads inside the video player are left alone." },
  { key: "hideChipBar",     label: "Topic Chip Bar",           short: "Topic chips",      default: false, category: "Homepage & Feed", order: 7 },
  { key: "grayThumbnails",  label: "Grayscale Thumbnails",     short: "Grayscale",        default: false, category: "Homepage & Feed", order: 12, kind: "feature" },
  { key: "clickbaitFilter", label: "Clickbait Filter",         short: "Clickbait filter", default: false, category: "Homepage & Feed", order: 11, kind: "feature",
    hint: "Scores video titles and dims the worst offenders. Use the badge to change sensitivity." },
  { key: "clickbaitSensitivity", label: "Filter Sensitivity", default: "medium", category: "Homepage & Feed", type: "select", options: ["low", "medium", "high"], parent: "clickbaitFilter" },

  // ── Navigation ──
  { key: "hideShorts",  label: "Shorts",             short: "Shorts",         default: true,  category: "Navigation", order: 0,
    hint: "Removes Shorts from feeds, search and the sidebar, and opens Shorts links in the normal player." },
  { key: "hideExplore", label: "Explore / Trending", short: "Explore",        default: true,  category: "Navigation", order: 4 },
  { key: "hideYouBtn",  label: "\"You\" Button",     short: "\"You\" button", default: false, category: "Navigation", order: 20 },

  // ── Search ──
  { key: "hideSearchShelves", label: "Search Result Clutter", short: "Search clutter", default: true, category: "Search", order: 4.5,
    hint: "Removes the \"People also watched\", \"For you\" and \"Channels new to you\" shelves YouTube slips into search results, so you only see what you searched for." },

  // ── Top Bar ──
  { key: "hideCreateBtn", label: "Create Button",     short: "Create button", default: false, category: "Top Bar", order: 21 },
  { key: "hideNotifBell", label: "Notification Bell", short: "Bell",          default: false, category: "Top Bar", order: 22 },

  // ── Video Page > Sidebar ──
  { key: "hideSidebar", label: "Recommended Videos", short: "Up next", default: true, category: "Video Page", subcategory: "Sidebar", order: 1 },

  // ── Video Page > Actions ──
  { key: "hideSubscribeBtn", label: "Subscribe Button",   short: "Subscribe",    default: false, category: "Video Page", subcategory: "Actions", order: 14 },
  { key: "hideLikeDislike",  label: "Likes & Dislikes",   short: "Likes",        default: false, category: "Video Page", subcategory: "Actions", order: 15 },
  { key: "hideShareBtn",     label: "Share Button",       short: "Share",        default: false, category: "Video Page", subcategory: "Actions", order: 16 },
  { key: "hideMoreBtn",      label: "More Actions (...)", short: "More actions", default: false, category: "Video Page", subcategory: "Actions", order: 17 },

  // ── Video Page > Channel Info (one compound chip in the popup) ──
  { key: "hideChannelPic",  label: "Channel Profile Pic", default: false, category: "Video Page", subcategory: "Channel Info" },
  { key: "hideChannelName", label: "Channel Name",        default: false, category: "Video Page", subcategory: "Channel Info" },
  { key: "hideChannelSubs", label: "Subscriber Count",    default: false, category: "Video Page", subcategory: "Channel Info" },

  // ── Video Page > Content ──
  { key: "hideDescription", label: "Description",        short: "Description", default: false, category: "Video Page", subcategory: "Content", order: 18 },
  { key: "hideAiSummary",   label: "AI Summary",         short: "AI summary",  default: true,  category: "Video Page", subcategory: "Content", order: 8 },
  { key: "hideComments",    label: "Comments",           short: "Comments",    default: false, category: "Video Page", subcategory: "Content", order: 10 },
  { key: "hideMerch",       label: "Merch & Info Cards", short: "Merch",       default: true,  category: "Video Page", subcategory: "Content", order: 9 },
  { key: "hideLiveChat",    label: "Live Chat",          short: "Live chat",   default: false, category: "Video Page", subcategory: "Content", order: 13 },

  // ── Player ──
  { key: "hideEndCards",  label: "End Screen Cards",      short: "End cards",  default: true, category: "Player", order: 5 },
  { key: "hideAutoplay",  label: "Autoplay",              short: "Autoplay",   default: true, category: "Player", order: 3,
    hint: "Turns autoplay off and hides its switch, so the next video never starts on its own." },
  { key: "hideVideoWall", label: "End Screen Video Wall", short: "Video wall", default: true, category: "Player", order: 6 },
];

// ── Reddit ───────────────────────────────────────────────────────────────────

const REDDIT_SETTINGS = [
  // ── Feed ──
  { key: "redditHideFeed",       label: "Home Feed",        short: "Home feed",        default: false, category: "Feed", order: 1,
    hint: "Hides the feed on Reddit's home page only - subreddits, profiles and search still work." },
  { key: "redditHidePopular",    label: "Popular Tab",      short: "Popular tab",      default: false, category: "Feed", order: 8 },
  { key: "redditHideAds",        label: "Promoted Posts",   short: "Promoted posts",   default: true,  category: "Feed", order: 0 },
  { key: "redditGrayThumbnails", label: "Grayscale Images", short: "Grayscale images", default: false, category: "Feed", order: 10, kind: "feature" },

  // ── Navigation ──
  { key: "redditHideExplore",    label: "Explore / Communities", short: "Explore",       default: false, category: "Navigation", order: 13 },
  { key: "redditHideChat",       label: "Chat",                  short: "Chat",          default: false, category: "Navigation", order: 14 },
  { key: "redditHideNotifs",     label: "Notifications",         short: "Notifications", default: false, category: "Navigation", order: 15 },
  { key: "redditHideCreatePost", label: "Create Post Button",    short: "Create post",   default: false, category: "Navigation", order: 16 },

  // ── Sidebar ──
  { key: "redditHideSidebar",     label: "Right Sidebar",           short: "Right sidebar",           default: false, category: "Sidebar", order: 17 },
  { key: "redditHideTrending",    label: "Trending Today",          short: "Trending today",          default: true,  category: "Sidebar", order: 2 },
  { key: "redditHideRecommended", label: "Recommended Communities", short: "Recommended communities", default: true,  category: "Sidebar", order: 3 },

  // ── Post Page ──
  { key: "redditHideComments",       label: "Comments",                             short: "Comments",        default: false, category: "Post Page", order: 19 },
  { key: "redditHideVoting",         label: "Upvote / Downvote",                    short: "Voting",          default: false, category: "Post Page", order: 18 },
  { key: "redditHideAwards",         label: "Awards",                               short: "Awards",          default: false, category: "Post Page", order: 11 },
  { key: "redditHideShareBtn",       label: "Share Button",                         short: "Share",           default: false, category: "Post Page", order: 12 },
  { key: "redditHideCommentActions", label: "Comment Actions (vote, reply, share)", short: "Comment actions", default: false, category: "Post Page", order: 4 },
  { key: "redditHideReplies",        label: "Nested Replies (top-level only)",      short: "Nested replies",  default: false, category: "Post Page", order: 5 },
  { key: "redditHideRelated",        label: "Related Posts",                        short: "Related posts",   default: false, category: "Post Page", order: 6 },
  { key: "redditHideJoinBtns",       label: "Join Buttons",                         short: "Join buttons",    default: false, category: "Post Page", order: 9 },

  // ── Distractions ──
  { key: "redditHideLoginNag", label: "Login / Signup Prompts", short: "Login prompts", default: true, category: "Distractions", order: 7 },
];

// ── X / Twitter ──────────────────────────────────────────────────────────────

const X_SETTINGS = [
  // ── Feed ──
  { key: "xForceFollowing", label: "Always Stay on Following", short: "Stay on Following", default: true,  category: "Feed", order: 0,
    hint: "Switches you to the Following tab whenever X puts you on For You - including if you click For You yourself. Turn this off to browse For You." },
  { key: "xHideForYouTab",  label: "For You Tab",              short: "For You tab",       default: true,  category: "Feed", order: 1,
    hint: "Only hides the tab. Use \"Stay on Following\" to actually switch feeds." },
  { key: "xGrayImages",     label: "Grayscale Images",         short: "Grayscale images",  default: false, category: "Feed", order: 7, kind: "feature" },

  // ── Right Sidebar ──
  { key: "xHideTrending",    label: "Trending / Today's News",    short: "Trending / News", default: true, category: "Right Sidebar", order: 2 },
  { key: "xHideWhoToFollow", label: "Who to Follow",              short: "Who to follow",   default: true, category: "Right Sidebar", order: 3 },
  { key: "xHidePremiumNag",  label: "Premium / Verified Upsells", short: "Premium upsells", default: true, category: "Right Sidebar", order: 4 },

  // ── Left Sidebar (the main nav; every item but the badge is one compound chip) ──
  { key: "xHideNotifBadge",     label: "Notification Badge", short: "Notification badge", default: false, category: "Left Sidebar", order: 1 },
  { key: "xHideNavHome",        label: "Home",               short: "Home",               default: false, category: "Left Sidebar" },
  { key: "xHideNavExplore",     label: "Explore",            short: "Explore",            default: false, category: "Left Sidebar" },
  { key: "xHideNavNotifs",      label: "Notifications",      short: "Notifications",      default: false, category: "Left Sidebar" },
  { key: "xHideNavChat",        label: "Chat",               short: "Chat",               default: false, category: "Left Sidebar" },
  { key: "xHideNavGrok",        label: "Grok",               short: "Grok",               default: false, category: "Left Sidebar" },
  { key: "xHideNavHistory",     label: "History",            short: "History",            default: false, category: "Left Sidebar" },
  { key: "xHideNavCreator",     label: "Creator Studio",     short: "Creator Studio",     default: false, category: "Left Sidebar" },
  { key: "xHideNavPremium",     label: "Premium",            short: "Premium",            default: false, category: "Left Sidebar" },
  { key: "xHideNavCommunities", label: "Communities",        short: "Communities",        default: false, category: "Left Sidebar" },
  { key: "xHideNavBookmarks",   label: "Bookmarks",          short: "Bookmarks",          default: false, category: "Left Sidebar" },
  { key: "xHideNavProfile",     label: "Profile",            short: "Profile",            default: false, category: "Left Sidebar" },
  { key: "xHideNavMore",        label: "More",               short: "More",               default: false, category: "Left Sidebar" },
  { key: "xHideNavPost",        label: "Post Button",        short: "Post button",        default: false, category: "Left Sidebar" },

  // ── Post Page ──
  { key: "xHideMetrics", label: "Like / Repost / View Counts", short: "Engagement counts", default: false, category: "Post Page", order: 5 },
  { key: "xHideReplies", label: "Replies",                     short: "Replies",           default: false, category: "Post Page", order: 6 },
];

// ── LinkedIn ─────────────────────────────────────────────────────────────────

// Defaults lean conservative on anything people actually work with - Jobs and
// Messaging stay put unless you ask. What's on by default is the algorithmic
// and dopamine layer: the Top sort, reaction-resurfaced posts, promoted
// content, the sidebar modules and the games shelf.
const LINKEDIN_SETTINGS = [
  // ── Feed ──
  { key: "linkedinSortRecent",        label: "Always Sort Feed by Recent",    short: "Sort by Recent",       default: true,  category: "Feed", order: 0,
    hint: "Switches the feed from LinkedIn's algorithmic \"Top\" sort to Recent each time you open it. " +
          "Some accounts no longer have the sort menu - there, LinkedIn's Settings > General preferences > Preferred feed view does it permanently." },
  { key: "linkedinHideReactionPosts", label: "Posts Resurfaced by Reactions", short: "\"Liked this\" posts", default: true,  category: "Feed", order: 1,
    hint: "Hides posts that only reached you because someone in your network reacted to them (\"Jane Doe likes this\"). Real reposts are left alone." },
  { key: "linkedinHidePromoted",      label: "Promoted Posts",                short: "Promoted posts",       default: true,  category: "Feed", order: 2 },
  { key: "linkedinHideSuggested",     label: "Suggested Posts",               short: "Suggested posts",      default: true,  category: "Feed", order: 3 },
  { key: "linkedinHideFeed",          label: "Whole Home Feed",               short: "Home feed",            default: false, category: "Feed", order: 9 },
  { key: "linkedinHideComposer",      label: "\"Start a Post\" Box",          short: "Post box",             default: false, category: "Feed", order: 4 },
  { key: "linkedinGrayImages",        label: "Grayscale Images",              short: "Grayscale images",     default: false, category: "Feed", order: 5, kind: "feature" },

  // ── Right Sidebar ──
  { key: "linkedinHideNews",     label: "LinkedIn News",    short: "LinkedIn News",    default: true, category: "Right Sidebar", order: 0 },
  { key: "linkedinHideDiscover", label: "Add to Your Feed", short: "Add to your feed", default: true, category: "Right Sidebar", order: 1 },
  { key: "linkedinHideAds",      label: "Sidebar Ads",      short: "Sidebar ads",      default: true, category: "Right Sidebar", order: 2 },
  { key: "linkedinHideGames",    label: "Games",            short: "Games",            default: true, category: "Right Sidebar", order: 3 },

  // ── Left Sidebar ──
  { key: "linkedinHidePremiumNag",   label: "Premium Upsells",    short: "Premium upsells", default: true,  category: "Left Sidebar", order: 0 },
  { key: "linkedinHideProfileCard",  label: "Profile Card",       short: "Profile card",    default: false, category: "Left Sidebar", order: 1 },
  { key: "linkedinHideProfileStats", label: "Profile View Stats", short: "Profile stats",   default: false, category: "Left Sidebar", order: 2 },

  // ── Nav Bar (the top bar; destinations are one compound chip) ──
  { key: "linkedinHidePremiumBtn",   label: "Try Premium Button",  short: "Try Premium",         default: true,  category: "Nav Bar", order: 1 },
  { key: "linkedinHideNotifBadges",  label: "Notification Badges", short: "Notification badges", default: false, category: "Nav Bar", order: 2 },
  { key: "linkedinHideNavHome",      label: "Home",                short: "Home",                default: false, category: "Nav Bar" },
  { key: "linkedinHideNavNetwork",   label: "My Network",          short: "My Network",          default: false, category: "Nav Bar" },
  { key: "linkedinHideNavJobs",      label: "Jobs",                short: "Jobs",                default: false, category: "Nav Bar" },
  { key: "linkedinHideNavMessaging", label: "Messaging",           short: "Messaging",           default: false, category: "Nav Bar" },
  { key: "linkedinHideNavNotifs",    label: "Notifications",       short: "Notifications",       default: false, category: "Nav Bar" },
  { key: "linkedinHideNavMe",        label: "Me",                  short: "Me",                  default: false, category: "Nav Bar" },
  { key: "linkedinHideNavBusiness",  label: "For Business",        short: "For Business",        default: false, category: "Nav Bar" },

  // ── Post Page ──
  { key: "linkedinHideMetrics",     label: "Reaction & Comment Counts",   short: "Reaction counts", default: false, category: "Post Page", order: 6 },
  { key: "linkedinHideReactionBar", label: "Like / Comment / Repost Bar", short: "Reaction bar",    default: false, category: "Post Page", order: 7 },
  { key: "linkedinHideComments",    label: "Comments",                    short: "Comments",        default: false, category: "Post Page", order: 8 },

  // ── Distractions ──
  { key: "linkedinHideMsgOverlay", label: "Messaging Bubble", short: "Messaging bubble", default: true, category: "Distractions", order: 0 },
];

// ── Sites ────────────────────────────────────────────────────────────────────
//
// `hosts` must list exactly the hostnames manifest.json's content_scripts
// match for that site (tests/registry.test.js checks this), so the popup and
// the picker agree with the browser about where Unplug runs. The disabled/
// saved keys are pre-existing storage names, kept for users' saved data.

const UNPLUG_SITES = [
  {
    id: "youtube",
    label: "YouTube",
    hosts: ["www.youtube.com", "youtube.com", "m.youtube.com"],
    settings: UNPLUG_SETTINGS,
    disabledKey: "_allDisabled",
    savedKey: "_savedSettings",
  },
  {
    id: "reddit",
    label: "Reddit",
    hosts: ["www.reddit.com", "reddit.com", "new.reddit.com", "sh.reddit.com"],
    settings: REDDIT_SETTINGS,
    disabledKey: "_redditAllDisabled",
    savedKey: "_redditSavedSettings",
  },
  {
    id: "x",
    label: "X",
    hosts: ["x.com", "www.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"],
    settings: X_SETTINGS,
    disabledKey: "_xAllDisabled",
    savedKey: "_xSavedSettings",
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    hosts: ["www.linkedin.com", "linkedin.com"],
    settings: LINKEDIN_SETTINGS,
    disabledKey: "_linkedinAllDisabled",
    savedKey: "_linkedinSavedSettings",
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

// Flips a site between "everything showing" and its previous configuration,
// saving the pre-toggle state so a second call restores it exactly. Used by
// the popup's "Show everything again" button.
function toggleAllForSite(site) {
  const keys = Object.assign({}, unplugDefaults(site), {
    [site.disabledKey]: false,
    [site.savedKey]: null,
  });
  return browser.storage.local.get(keys).then((data) => {
    const disabled = !!data[site.disabledKey];
    const patch = {};

    if (!disabled) {
      const saved = {};
      for (const s of site.settings) {
        saved[s.key] = data[s.key] != null ? data[s.key] : s.default;
      }
      patch[site.savedKey] = saved;
      patch[site.disabledKey] = true;
      for (const s of site.settings) {
        patch[s.key] = s.type === "select" ? saved[s.key] : false;
      }
    } else {
      const restored = data[site.savedKey] || unplugDefaults(site);
      for (const s of site.settings) {
        patch[s.key] = unplugIsValidValue(s, restored[s.key]) ? restored[s.key] : s.default;
      }
      patch[site.disabledKey] = false;
      patch[site.savedKey] = null;
    }

    return browser.storage.local.set(patch).then(() => patch);
  });
}
