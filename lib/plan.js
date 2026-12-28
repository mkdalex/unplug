/**
 * Unplug - Plans
 *
 * A plan of each kind of page a site has, with every switch where the thing it
 * hides is. In the popup each part is a button; the settings page and the
 * popup's "not here" view show the same plans small.
 *
 * A plan is drawn in text, one letter per part, as big as the part should be.
 * Capitals are switches and `parts` says which: a setting's key, or
 * [key, text] to put something else than its short name on the plan. Small
 * letters are what a page is for, which nothing hides; `fixed` names them.
 * Dots are empty.
 *
 * Parts can be drawn inside others (the end cards in the video). What's inside
 * a hidden part goes with it. Leave a part's top left corner free for its name.
 *
 * `path` says which addresses the plan is of. Pages without a plan of their
 * own get the site's `usual` one: they share its bars. `also` lists the
 * switches that aren't about a place on the page.
 *
 * `expect` names the parts that such a page always has. If Unplug can't find
 * one, the site has probably changed, and the popup says so. When in doubt,
 * leave a part out: a warning that's often wrong is worse than none. That goes
 * for what's found by its English name too, like LinkedIn's "Me".
 *
 * tests/plan.test.mjs checks the drawings, and that every switch has a place.
 */

/* exported UNPLUG_WANTS, unplugPlans, unplugPlanAt, unplugPlanParts,
   unplugLayPlan, unplugPicture */

const UNPLUG_WANTS = ["time", "reactions", "money"];

const YOUTUBE_SIDES = {
  fixed: { y: "YouTube", s: "Search", h: "Home", b: "Subscriptions" },
  parts: { C: "hideCreateBtn", B: "hideNotifBell", Z: "hideShorts", Y: "hideYouBtn", X: "hideExplore", K: "hideShorts", A: "hideSponsored" },
};

const REDDIT_SIDES = {
  fixed: { r: "Reddit", s: "Search", h: "Home" },
  parts: {
    C: "redditHideChat", W: "redditHideCreatePost", B: ["redditHideNotifs", "Alerts"], P: ["redditHidePopular", "Popular, News"],
    X: ["redditHideExplore", "Explore, Games and your communities"], R: "redditHideSidebar", M: "redditHideRecommended",
    A: "redditHideAds", V: "redditHideVoting", G: "redditHideAwards", H: "redditHideShareBtn", J: "redditHideJoinBtns",
  },
};

const X_SIDES = {
  fixed: { x: "X", s: "Search" },
  parts: {
    H: "xHideNavHome", E: "xHideNavExplore", N: "xHideNavNotifs", D: ["xHideNotifBadge", "3"], C: "xHideNavChat",
    G: "xHideNavGrok", I: "xHideNavHistory", U: "xHideNavCreator", V: "xHideNavPremium", O: "xHideNavCommunities",
    K: "xHideNavBookmarks", R: "xHideNavProfile", Z: "xHideNavMore", P: "xHideNavPost",
    Q: "xHidePremiumNag", T: "xHideTrending", W: "xHideWhoToFollow", M: "xHideMetrics",
  },
};

const UNPLUG_PLANS = {
  youtube: {
    also: ["calmTitles", "realFrames", "grayThumbnails", "clickbaitFilter"],
    pages: [
      {
        id: "watch",
        label: "Watching",
        path: /^\/(watch|live\/)/,
        drawing: `
          yyyyysssssssssssCCCCCBBB
          yyyyysssssssssssCCCCCBBB
          vvvvvvvvvvvvvvvvAAAAAAAA
          vvvvvvvvvEEEEEEvAAAAAAAA
          vvvvvvvvvEEEEEEvKKKKKKKK
          vvvvvvvvvWWWWWWvKKKKKKKK
          vvvvvvvvvWWWWWWvUUUUUUUU
          vvvvvvvvvPPPPPPvUUUUUUUU
          vvvvvvvvvPPPPPPvUUUUUUUU
          vvvvvvvvvvvvvvvvUUUUUUUU
          ttttttttttFFFFFFUUUUUUUU
          ttttttttttFFFFFFUUUUUUUU
          IINNNNNSSSSSLLLLUUUUUUUU
          IINNNNNSSSSSLLLLUUUUUUUU
          IIQQQQQHHHHHMMMMUUUUUUUU
          IIQQQQQHHHHHMMMMUUUUUUUU
          DDDDDDGGGGGXXXXXUUUUUUUU
          DDDDDDGGGGGXXXXXZZZZZZZZ
          OOOOOOOOOOOOOOOOZZZZZZZZ
          OOOOOOOOOOOOOOOOZZZZZZZZ
          OOOOOOOOOOOOOOOOZZZZZZZZ
          OOOOOOOOOOOOOOOOZZZZZZZZ`,
        screen: "v",
        expect: "SLHMDU",
        fixed: { y: "YouTube", s: "Search", v: "Video", t: "Title" },
        parts: {
          C: "hideCreateBtn", B: "hideNotifBell", E: "hideEndCards", W: "hideVideoWall", P: "hideAutoplay",
          F: "hideInfoPanels", I: ["hideChannelPic", "Pic"], N: "hideChannelName", Q: "hideChannelSubs",
          S: "hideSubscribeBtn", L: "hideLikeDislike", H: "hideShareBtn", M: "hideMoreBtn", D: "hideDescription",
          G: "hideAiSummary", X: "hideMerch", O: "hideComments", A: "hideSponsored", K: "hideLiveChat",
          U: "hideSidebar", Z: "hideShorts",
        },
      },
      {
        id: "home",
        label: "Home",
        path: /^\/$/,
        usual: true,
        drawing: `
          yyyyyyssssssssssCCCCCBBB
          yyyyyyssssssssssCCCCCBBB
          hhhhhhTTTTTTTTTTTTTTTTTT
          hhhhhhTTTTTTTTTTTTTTTTTT
          ZZZZZZFFFFFFFFFFFFFFFFFF
          ZZZZZZFFFFFFFFFFFFFFFFFF
          bbbbbbFFFFFFFFFFAAAAAAAF
          bbbbbbFFFFFFFFFFAAAAAAAF
          YYYYYYFFFFFFFFFFAAAAAAAF
          YYYYYYFFFFFFFFFFAAAAAAAF
          XXXXXXFFFFFFFFFFFFFFFFFF
          XXXXXXFKKKKKKKKKKKKKKKKF
          XXXXXXFKKKKKKKKKKKKKKKKF
          XXXXXXFKKKKKKKKKKKKKKKKF
          XXXXXXFKKKKKKKKKKKKKKKKF
          XXXXXXFKKKKKKKKKKKKKKKKF
          ......FFFFFFFFFFFFFFFFFF
          ......FFFFFFFFFFFFFFFFFF
          ......FFFFFFFFFFFFFFFFFF
          ......FFFFFFFFFFFFFFFFFF
          ......FFFFFFFFFFFFFFFFFF
          ......FFFFFFFFFFFFFFFFFF`,
        fixed: YOUTUBE_SIDES.fixed,
        parts: Object.assign({ T: "hideChipBar", F: "hideFeed" }, YOUTUBE_SIDES.parts),
      },
      {
        id: "search",
        label: "Search",
        path: /^\/results/,
        drawing: `
          yyyyyyssssssssssCCCCCBBB
          yyyyyyssssssssssCCCCCBBB
          hhhhhhAAAAAAAAAAAAAAAAAA
          hhhhhhAAAAAAAAAAAAAAAAAA
          ZZZZZZAAAAAAAAAAAAAAAAAA
          ZZZZZZrrrrrrrrrrrrrrrrrr
          bbbbbbrrrrrrrrrrrrrrrrrr
          bbbbbbrrrrrrrrrrrrrrrrrr
          YYYYYYrrrrrrrrrrrrrrrrrr
          YYYYYYPPPPPPPPPPPPPPPPPP
          XXXXXXPPPPPPPPPPPPPPPPPP
          XXXXXXPPPPPPPPPPPPPPPPPP
          XXXXXXPPPPPPPPPPPPPPPPPP
          XXXXXXqqqqqqqqqqqqqqqqqq
          XXXXXXqqqqqqqqqqqqqqqqqq
          XXXXXXqqqqqqqqqqqqqqqqqq
          ......qqqqqqqqqqqqqqqqqq
          ......KKKKKKKKKKKKKKKKKK
          ......KKKKKKKKKKKKKKKKKK
          ......KKKKKKKKKKKKKKKKKK
          ......KKKKKKKKKKKKKKKKKK
          ......KKKKKKKKKKKKKKKKKK`,
        fixed: Object.assign({ r: "What you searched for", q: "What you searched for" }, YOUTUBE_SIDES.fixed),
        parts: Object.assign({ P: "hideSearchShelves" }, YOUTUBE_SIDES.parts),
      },
    ],
  },

  reddit: {
    also: ["redditOpenFollowing", "redditGrayThumbnails", "redditHideLoginNag"],
    pages: [
      {
        id: "home",
        label: "Home",
        path: /^\/(best|hot|new|top|rising)?\/?$/,
        usual: true,
        drawing: `
          rrrrrssssssssCCCWWWWWBBB
          rrrrrssssssssCCCWWWWWBBB
          hhhhhhTTTTTTTTTTTRRRRRRR
          hhhhhhTTTTTTTTTTTRRRRRRR
          PPPPPPFFFFFFFFFFFRMMMMMR
          PPPPPPFFFFFFFFFFFRMMMMMR
          XXXXXXFAAAAAAAAAFRMMMMMR
          XXXXXXFAAAAAAAAAFRMMMMMR
          XXXXXXFAAAAAAAAAFRMMMMMR
          XXXXXXFFFFFFFFFFFRMMMMMR
          XXXXXXFFFFFFFJJJFRMMMMMR
          XXXXXXFFFFFFFJJJFRMMMMMR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR
          XXXXXXFVVVGGGHHHFRRRRRRR
          XXXXXXFVVVGGGHHHFRRRRRRR
          XXXXXXFFFFFFFFFFFRRRRRRR`,
        expect: "FVH",
        fixed: REDDIT_SIDES.fixed,
        parts: Object.assign({ T: "redditHideTrending", F: "redditHideFeed" }, REDDIT_SIDES.parts),
      },
      {
        id: "post",
        label: "Post",
        path: /\/comments\//,
        drawing: `
          rrrrrssssssssCCCWWWWWBBB
          rrrrrssssssssCCCWWWWWBBB
          hhhhhhppppppppJJJRRRRRRR
          hhhhhhppppppppJJJRRRRRRR
          PPPPPPpppppppppppRMMMMMR
          PPPPPPpppppppppppRMMMMMR
          XXXXXXpppppppppppRMMMMMR
          XXXXXXVVVVGGGGHHHRMMMMMR
          XXXXXXVVVVGGGGHHHRMMMMMR
          XXXXXXAAAAAAAAAAARMMMMMR
          XXXXXXAAAAAAAAAAARMMMMMR
          XXXXXXOOOOOOOOOOORMMMMMR
          XXXXXXOOOOOOOOOOORRRRRRR
          XXXXXXOKKKKKKKKKORRRRRRR
          XXXXXXOKKKKKKKKKORRRRRRR
          XXXXXXOONNNNNNNNORRRRRRR
          XXXXXXOONNNNNNNNORRRRRRR
          XXXXXXOONNNNNNNNORRRRRRR
          XXXXXXOOOOOOOOOOORRRRRRR
          XXXXXXLLLLLLLLLLLRRRRRRR
          XXXXXXLLLLLLLLLLLRRRRRRR
          XXXXXXLLLLLLLLLLLRRRRRRR`,
        expect: "OV",
        fixed: Object.assign({ p: "The post" }, REDDIT_SIDES.fixed),
        parts: Object.assign(
          { O: "redditHideComments", K: "redditHideCommentActions", N: "redditHideReplies", L: "redditHideRelated" },
          REDDIT_SIDES.parts
        ),
      },
    ],
  },

  x: {
    also: ["xForceFollowing", "xGrayImages"],
    pages: [
      {
        id: "home",
        label: "Home",
        path: /^\/home/,
        usual: true,
        drawing: `
          xxxxxxxYYYYffffffsssssss
          xxxxxxxYYYYffffffsssssss
          HHHHHHHppppppppppQQQQQQQ
          HHHHHHHppppppppppQQQQQQQ
          EEEEEEEppppppppppQQQQQQQ
          EEEEEEEppppppppppQQQQQQQ
          NNNNNDDppppppppppTTTTTTT
          NNNNNDDppppppppppTTTTTTT
          CCCCCCCppppppppppTTTTTTT
          CCCCCCCppppppppppTTTTTTT
          GGGGGGGppppppppppTTTTTTT
          GGGGGGGMMMMMMMMMMTTTTTTT
          IIIIIIIMMMMMMMMMMTTTTTTT
          IIIIIIIAAAAAAAAAATTTTTTT
          UUUUUUUAAAAAAAAAATTTTTTT
          UUUUUUUAAAAAAAAAATTTTTTT
          VVVVVVVAAAAAAAAAATTTTTTT
          VVVVVVVAAAAAAAAAAWWWWWWW
          OOOOOOOqqqqqqqqqqWWWWWWW
          OOOOOOOqqqqqqqqqqWWWWWWW
          KKKKKKKqqqqqqqqqqWWWWWWW
          KKKKKKKqqqqqqqqqqWWWWWWW
          RRRRRRRqqqqqqqqqqWWWWWWW
          RRRRRRRqqqqqqqqqqWWWWWWW
          ZZZZZZZqqqqqqqqqqWWWWWWW
          ZZZZZZZqqqqqqqqqqWWWWWWW
          PPPPPPPLLLLLLLLLLWWWWWWW
          PPPPPPPLLLLLLLLLLWWWWWWW`,
        expect: "YHENRPM",
        fixed: Object.assign({ f: "Following", p: "People you follow", q: "People you follow" }, X_SIDES.fixed),
        parts: Object.assign({ Y: "xHideForYouTab", A: "xHideAds", L: "xHideMetrics" }, X_SIDES.parts),
      },
      {
        id: "post",
        label: "Post",
        path: /\/status\/\d/,
        drawing: `
          xxxxxxxppppppppppsssssss
          xxxxxxxppppppppppsssssss
          HHHHHHHppppppppppQQQQQQQ
          HHHHHHHppppppppppQQQQQQQ
          EEEEEEEppppppppppQQQQQQQ
          EEEEEEEppppppppppQQQQQQQ
          NNNNNDDppppppppppTTTTTTT
          NNNNNDDppppppppppTTTTTTT
          CCCCCCCppppppppppTTTTTTT
          CCCCCCCppppppppppTTTTTTT
          GGGGGGGppppppppppTTTTTTT
          GGGGGGGMMMMMMMMMMTTTTTTT
          IIIIIIIMMMMMMMMMMTTTTTTT
          IIIIIIISSSSSSSSSSTTTTTTT
          UUUUUUUSSSSSSSSSSTTTTTTT
          UUUUUUUSSSSSSSSSSTTTTTTT
          VVVVVVVSSSSSSSSSSTTTTTTT
          VVVVVVVSSSSSSSSSSWWWWWWW
          OOOOOOOSSSSSSSSSSWWWWWWW
          OOOOOOOSSSSSSSSSSWWWWWWW
          KKKKKKKSAAAAAAAASWWWWWWW
          KKKKKKKSAAAAAAAASWWWWWWW
          RRRRRRRSAAAAAAAASWWWWWWW
          RRRRRRRSAAAAAAAASWWWWWWW
          ZZZZZZZSAAAAAAAASWWWWWWW
          ZZZZZZZSSSSSSSSSSWWWWWWW
          PPPPPPPSSSSSSSSSSWWWWWWW
          PPPPPPPSSSSSSSSSSWWWWWWW`,
        expect: "M",
        fixed: Object.assign({ p: "The post you opened" }, X_SIDES.fixed),
        parts: Object.assign({ S: "xHideReplies", A: "xHideAds" }, X_SIDES.parts),
      },
    ],
  },

  linkedin: {
    also: ["linkedinSortRecent", "linkedinGrayImages", "linkedinHideNotifBadges"],
    pages: [
      {
        id: "feed",
        label: "Feed",
        path: /^\/(feed(\/(foryou|network))?\/?)?$/, // and in content/linkedin.js
        usual: true,
        drawing: `
          iisssssssHHHHNNNNNNJJJJJ
          iisssssssHHHHNNNNNNJJJJJ
          GGGGGOOOOOOEEBBBBBTTTTTT
          GGGGGOOOOOOEEBBBBBTTTTTT
          PPPPPPCCCCCCCCCCCWWWWWWW
          PPPPPPCCCCCCCCCCCWWWWWWW
          PPPPPPFFFFFFFFFFFWWWWWWW
          PPPPPPFFFFFFFFFFFWWWWWWW
          PVVVVPFAAAAAAAAAFWWWWWWW
          PVVVVPFAAAAAAAAAFWWWWWWW
          PVVVVPFSSSSSSSSSFDDDDDDD
          PPPPPPFSSSSSSSSSFDDDDDDD
          UUUUUUFLLLLLLLLLFDDDDDDD
          UUUUUUFLLLLLLLLLFDDDDDDD
          UUUUUUFFFFFFFFFFFZZZZZZZ
          UUUUUUFFFFFFFFFFFZZZZZZZ
          ......FMMMMMMMMMFZZZZZZZ
          ......FMMMMMMMMMFXXXXXXX
          ......FRRRRRRRRRFXXXXXXX
          ......FRRRRRRRRRFXXXXXXX
          ......FKKKKKKKKKFXXXXXXX
          ......FKKKKKKKKKFQQQQQQQ
          ......FKKKKKKKKKFQQQQQQQ
          ......FFFFFFFFFFFQQQQQQQ`,
        expect: "HNJGOFR",
        fixed: { i: "in", s: "Search" },
        parts: {
          H: "linkedinHideNavHome", N: "linkedinHideNavNetwork", J: "linkedinHideNavJobs", G: "linkedinHideNavMessaging",
          O: "linkedinHideNavNotifs", E: "linkedinHideNavMe", B: "linkedinHideNavBusiness", T: "linkedinHidePremiumBtn",
          P: "linkedinHideProfileCard", V: "linkedinHideProfileStats", U: "linkedinHidePremiumNag",
          C: "linkedinHideComposer", F: "linkedinHideFeed", A: "linkedinHidePromoted", S: "linkedinHideSuggested",
          L: "linkedinHideReactionPosts", M: "linkedinHideMetrics", R: "linkedinHideReactionBar", K: "linkedinHideComments",
          W: "linkedinHideNews", D: "linkedinHideDiscover", Z: "linkedinHideGames", X: "linkedinHideAds", Q: "linkedinHideMsgOverlay",
        },
      },
    ],
  },
};

function unplugPlans(site) {
  return UNPLUG_PLANS[site.id];
}

// The plan for an address on this site, and whether it's of that very page.
function unplugPlanAt(site, path) {
  const { pages } = UNPLUG_PLANS[site.id];
  const exact = pages.find((p) => p.path.test(path || ""));
  return { page: exact || pages.find((p) => p.usual), exact: !!exact };
}

const unplugCovers = (a, b) => a !== b && a.top <= b.top && a.left <= b.left && a.bottom >= b.bottom && a.right >= b.right;

// Reading order, for the keyboard and for screen readers: band by band where a
// line fits between two, else column by column, and a part before what's in it.
function unplugReadingOrder(parts) {
  if (parts.length < 2) return parts;
  for (const [start, end] of [["top", "bottom"], ["left", "right"]]) {
    const sorted = [...parts].sort((a, b) => a[start] - b[start]);
    let edge = sorted[0][end];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i][start] > edge) return [...unplugReadingOrder(sorted.slice(0, i)), ...unplugReadingOrder(sorted.slice(i))];
      edge = Math.max(edge, sorted[i][end]);
    }
  }
  const around = parts.find((p) => parts.every((q) => p === q || unplugCovers(p, q)));
  return around ? [around, ...unplugReadingOrder(parts.filter((p) => p !== around))] : parts;
}

// Reads a drawing: every part with its place on the grid.
function unplugPlanParts(site, page) {
  const parts = new Map();
  page.drawing.trim().split(/\s+/).forEach((row, y) => {
    Array.from(row).forEach((letter, x) => {
      if (letter === ".") return;
      const at = parts.get(letter);
      if (!at) parts.set(letter, { letter, top: y, left: x, bottom: y, right: x });
      else {
        at.left = Math.min(at.left, x);
        at.right = Math.max(at.right, x);
        at.bottom = y;
      }
    });
  });

  const list = [...parts.values()];
  const size = (p) => (p.right - p.left + 1) * (p.bottom - p.top + 1);
  for (const part of list) {
    const [key, text] = [].concat(page.parts[part.letter] || []);
    const setting = key ? site.settings.find((s) => s.key === key) : null;
    part.key = key || null;
    part.wants = (setting && setting.wants) || null;
    part.name = setting ? setting.label : page.fixed[part.letter];
    part.text = text || (setting ? setting.short : part.name);
    part.screen = part.letter === page.screen; // where the video plays
    part.expected = (page.expect || "").includes(part.letter);
    // The smallest one around it.
    part.within = list.filter((p) => unplugCovers(p, part)).sort((a, b) => size(a) - size(b))[0] || null;
    if (part.within) part.within.holds = true;
  }
  return unplugReadingOrder(list);
}

// Puts one element per part on a grid. `make` builds them; what it returns is
// placed, so a button and a plain block are laid out alike.
function unplugLayPlan(parts, make) {
  const root = unplugMake("div", "plan");
  root.style.setProperty("--rows", String(Math.max(...parts.map((p) => p.bottom)) + 1));
  for (const part of parts) {
    const el = make(part);
    el.classList.add("part", part.key ? part.wants || "plain" : "fixed");
    if (part.screen) el.classList.add("screen");
    if (part.holds) el.classList.add("holds");
    if (part.within) el.classList.add("within");
    el.style.gridArea = [part.top + 1, part.left + 1, part.bottom + 2, part.right + 2].join(" / ");
    root.appendChild(el);
  }
  return root;
}

// A picture of what these settings leave of a page: small, or big enough to
// have the names on it.
function unplugPicture(site, page, values, named) {
  const root = unplugLayPlan(unplugPlanParts(site, page), (part) => {
    const el = unplugMake("i", "", named && part.text);
    for (let p = part; p; p = p.within) if (p.key && values[p.key]) el.classList.add(p === part ? "gone" : "covered");
    return el;
  });
  root.classList.toggle("mini", !named);
  root.setAttribute("aria-hidden", "true");
  return root;
}
