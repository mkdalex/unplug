const UNPLUG_SETTINGS = [
  // ── Homepage & Feed ──
  { key: "hideFeed",          label: "Homepage Recommendations", default: true,  category: "Homepage & Feed" },
  { key: "hideChipBar",       label: "Topic Chip Bar",          default: false, category: "Homepage & Feed" },
  { key: "grayThumbnails",    label: "Grayscale Thumbnails",    default: false, category: "Homepage & Feed" },
  { key: "clickbaitFilter",   label: "Clickbait Filter",        default: false, category: "Homepage & Feed" },
  { key: "clickbaitSensitivity", label: "Filter Sensitivity", default: "medium", category: "Homepage & Feed", type: "select", options: ["low", "medium", "high"], parent: "clickbaitFilter" },

  // ── Navigation ──
  { key: "hideShorts",        label: "Shorts",                  default: true,  category: "Navigation" },
  { key: "hideExplore",       label: "Explore / Trending",      default: true,  category: "Navigation" },
  { key: "hideYouBtn",        label: "\"You\" Button",          default: false, category: "Navigation" },

  // ── Top Bar ──
  { key: "hideCreateBtn",     label: "Create Button",           default: false, category: "Top Bar" },
  { key: "hideNotifBell",     label: "Notification Bell",       default: false, category: "Top Bar" },

  // ── Video Page > Actions ──
  { key: "hideSidebar",       label: "Recommended Videos",      default: true,  category: "Video Page", subcategory: "Sidebar" },

  { key: "hideSubscribeBtn",  label: "Subscribe Button",        default: false, category: "Video Page", subcategory: "Actions" },
  { key: "hideLikeDislike",   label: "Likes & Dislikes",        default: false, category: "Video Page", subcategory: "Actions" },
  { key: "hideShareBtn",      label: "Share Button",            default: false, category: "Video Page", subcategory: "Actions" },
  { key: "hideMoreBtn",       label: "More Actions (...)",      default: false, category: "Video Page", subcategory: "Actions" },

  // ── Video Page > Channel Info ──
  { key: "hideChannelPic",    label: "Channel Profile Pic",     default: false, category: "Video Page", subcategory: "Channel Info" },
  { key: "hideChannelName",   label: "Channel Name",            default: false, category: "Video Page", subcategory: "Channel Info" },
  { key: "hideChannelSubs",   label: "Subscriber Count",        default: false, category: "Video Page", subcategory: "Channel Info" },

  // ── Video Page > Content ──
  { key: "hideDescription",   label: "Description",             default: false, category: "Video Page", subcategory: "Content" },
  { key: "hideAiSummary",     label: "AI Summary",              default: true,  category: "Video Page", subcategory: "Content" },
  { key: "hideComments",      label: "Comments",                default: false, category: "Video Page", subcategory: "Content" },
  { key: "hideMerch",         label: "Merch & Info Cards",      default: true,  category: "Video Page", subcategory: "Content" },
  { key: "hideLiveChat",      label: "Live Chat",               default: false, category: "Video Page", subcategory: "Content" },

  // ── Player ──
  { key: "hideEndCards",      label: "End Screen Cards",        default: true,  category: "Player" },
  { key: "hideAutoplay",      label: "Autoplay",                default: true,  category: "Player" },
  { key: "hideVideoWall",     label: "End Screen Video Wall",   default: true,  category: "Player" },
];

function getDefaultSettings() {
  const defaults = {};
  for (const s of UNPLUG_SETTINGS) {
    defaults[s.key] = s.default;
  }
  return defaults;
}

// ── Reddit Settings ──────────────────────────────────────────────────────────

const REDDIT_SETTINGS = [
  // ── Feed ──
  { key: "redditHideFeed",       label: "Home Feed",              default: false, category: "Feed" },
  { key: "redditHidePopular",    label: "Popular Tab",            default: false, category: "Feed" },
  { key: "redditHideAds",        label: "Promoted Posts",         default: true,  category: "Feed" },
  { key: "redditGrayThumbnails", label: "Grayscale Images",       default: false, category: "Feed" },

  // ── Navigation ──
  { key: "redditHideExplore",    label: "Explore / Communities",  default: false, category: "Navigation" },
  { key: "redditHideChat",       label: "Chat",                   default: false, category: "Navigation" },
  { key: "redditHideNotifs",     label: "Notifications",          default: false, category: "Navigation" },
  { key: "redditHideCreatePost", label: "Create Post Button",     default: false, category: "Navigation" },

  // ── Sidebar ──
  { key: "redditHideSidebar",    label: "Right Sidebar",          default: false, category: "Sidebar" },
  { key: "redditHideTrending",   label: "Trending Today",         default: true,  category: "Sidebar" },
  { key: "redditHideRecommended",label: "Recommended Communities",default: true,  category: "Sidebar" },

  // ── Post Page ──
  { key: "redditHideComments",   label: "Comments",               default: false, category: "Post Page" },
  { key: "redditHideVoting",     label: "Upvote / Downvote",      default: false, category: "Post Page" },
  { key: "redditHideAwards",     label: "Awards",                 default: false, category: "Post Page" },
  { key: "redditHideShareBtn",   label: "Share Button",           default: false, category: "Post Page" },
  { key: "redditHideRelated",    label: "Related Posts",          default: false, category: "Post Page" },
  { key: "redditHideJoinBtns",   label: "Join Buttons",           default: false, category: "Post Page" },

  // ── Distractions ──
  { key: "redditHideLoginNag",   label: "Login / Signup Prompts", default: true,  category: "Distractions" },
];

function getRedditDefaults() {
  const defaults = {};
  for (const s of REDDIT_SETTINGS) {
    defaults[s.key] = s.default;
  }
  return defaults;
}
