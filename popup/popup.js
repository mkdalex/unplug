/**
 * Unplug - Popup Script
 *
 * Chip model: every setting is a chip. Lit = hidden, dim = still showing.
 * Chips are grouped by where you are on the site (browsing / watching),
 * not by DOM location. Custom hides from the element picker sit in their
 * own group and remove on click.
 *
 * Storage keys and content-script messages are unchanged.
 */

(function () {
  "use strict";

  const bar = document.getElementById("bar");
  const barTitle = document.getElementById("bar-title");
  const barSub = document.getElementById("bar-sub");
  const siteSwitch = document.getElementById("site-switch");
  const body = document.getElementById("body");
  const foot = document.getElementById("foot");
  const pickBtn = document.getElementById("pick-element");
  const pickLabel = document.getElementById("pick-label");
  const toggleAllBtn = document.getElementById("toggle-all");
  const resetBtn = document.getElementById("reset");
  const exportBtn = document.getElementById("export");
  const importBtn = document.getElementById("import");
  const importFile = document.getElementById("import-file");

  const SITES = [
    {
      id: "youtube",
      label: "YouTube",
      settings: UNPLUG_SETTINGS,
      getDefaults: getDefaultSettings,
      disabledKey: "_allDisabled",
      savedKey: "_savedSettings",
      groups: [
        { name: "When you're browsing", categories: ["Homepage & Feed", "Navigation", "Top Bar"] },
        { name: "When you're watching", categories: ["Video Page", "Player"] },
      ],
    },
    {
      id: "reddit",
      label: "Reddit",
      settings: REDDIT_SETTINGS,
      getDefaults: getRedditDefaults,
      disabledKey: "_redditAllDisabled",
      savedKey: "_redditSavedSettings",
      groups: [
        { name: "When you're browsing", categories: ["Feed", "Navigation", "Sidebar", "Distractions"] },
        { name: "When you're reading a post", categories: ["Post Page"] },
      ],
      note: "No clickbait filter here — it only scores YouTube titles.",
    },
    {
      id: "x",
      label: "X",
      settings: X_SETTINGS,
      getDefaults: getXDefaults,
      disabledKey: "_xAllDisabled",
      savedKey: "_xSavedSettings",
      groups: [
        { name: "When you're browsing", categories: ["Feed", "Right Sidebar"] },
        { name: "Left sidebar", categories: ["Left Sidebar"] },
        { name: "When you're reading a post", categories: ["Post Page"] },
      ],
      note: "X renames its internals often — if a chip stops working, the picker still will.",
    },
  ];

  // Chip labels are read at a glance, so they're shorter than the row labels.
  const SHORT = {
    hideFeed: "Homepage feed", hideChipBar: "Topic chips", grayThumbnails: "Grayscale",
    clickbaitFilter: "Clickbait filter", hideShorts: "Shorts", hideExplore: "Explore",
    hideYouBtn: '"You" button', hideCreateBtn: "Create button", hideNotifBell: "Bell",
    hideSidebar: "Up next", hideSubscribeBtn: "Subscribe", hideLikeDislike: "Likes",
    hideShareBtn: "Share", hideMoreBtn: "More actions", hideDescription: "Description",
    hideAiSummary: "AI summary", hideComments: "Comments", hideMerch: "Merch",
    hideLiveChat: "Live chat", hideEndCards: "End cards", hideAutoplay: "Autoplay",
    hideVideoWall: "Video wall",
    redditHideFeed: "Home feed", redditHidePopular: "Popular tab", redditHideAds: "Promoted posts",
    redditGrayThumbnails: "Grayscale images", redditHideExplore: "Explore", redditHideChat: "Chat",
    redditHideNotifs: "Notifications", redditHideCreatePost: "Create post",
    redditHideSidebar: "Right sidebar", redditHideTrending: "Trending today",
    redditHideRecommended: "Recommended communities", redditHideComments: "Comments",
    redditHideVoting: "Voting", redditHideAwards: "Awards", redditHideShareBtn: "Share",
    redditHideCommentActions: "Comment actions", redditHideReplies: "Nested replies",
    redditHideRelated: "Related posts", redditHideJoinBtns: "Join buttons",
    redditHideLoginNag: "Login prompts",
    xForceFollowing: "Stay on Following", xHideForYouTab: "For You tab",
    xGrayImages: "Grayscale images", xHideTrending: "Trending / News", xHideWhoToFollow: "Who to follow",
    xHidePremiumNag: "Premium upsells", xHideMetrics: "Engagement counts", xHideReplies: "Replies",
    xHideNotifBadge: "Notification badge", xHideNavHome: "Home", xHideNavExplore: "Explore",
    xHideNavNotifs: "Notifications", xHideNavChat: "Chat", xHideNavGrok: "Grok",
    xHideNavHistory: "History", xHideNavCreator: "Creator Studio", xHideNavPremium: "Premium",
    xHideNavCommunities: "Communities", xHideNavBookmarks: "Bookmarks",
    xHideNavProfile: "Profile", xHideNavMore: "More", xHideNavPost: "Post button",
  };

  // Settings that only make sense together get one chip with an n/total badge.
  // Tapping the chip flips the whole bundle; tapping the badge expands it so
  // individual members can still be picked off one at a time.
  const COMPOUND = [
    {
      id: "channelInfo",
      label: "Channel info",
      siteId: "youtube",
      keys: ["hideChannelPic", "hideChannelName", "hideChannelSubs"],
    },
    {
      id: "xLeftSidebar",
      label: "Whole sidebar",
      siteId: "x",
      keys: [
        "xHideNavHome", "xHideNavExplore", "xHideNavNotifs", "xHideNavChat",
        "xHideNavGrok", "xHideNavHistory", "xHideNavCreator", "xHideNavPremium",
        "xHideNavCommunities", "xHideNavBookmarks", "xHideNavProfile",
        "xHideNavMore", "xHideNavPost",
      ],
    },
  ];

  // Fixed display order within a group, most-wanted first - most people
  // installing this want Shorts and the algorithmic feed gone before
  // anything else. Unlisted keys sort after everything here, in whatever
  // order they were declared in (sort is stable).
  const PRIORITY = {
    hideShorts: 0, hideSidebar: 1, hideFeed: 2, hideAutoplay: 3, hideExplore: 4,
    hideEndCards: 5, hideVideoWall: 6, hideChipBar: 7, hideAiSummary: 8, hideMerch: 9,
    hideComments: 10, clickbaitFilter: 11, grayThumbnails: 12, hideLiveChat: 13,
    hideSubscribeBtn: 14, hideLikeDislike: 15, hideShareBtn: 16, hideMoreBtn: 17,
    hideDescription: 18, channelInfo: 19, hideYouBtn: 20, hideCreateBtn: 21, hideNotifBell: 22,

    redditHideAds: 0, redditHideFeed: 1, redditHideTrending: 2, redditHideRecommended: 3,
    redditHideCommentActions: 4, redditHideReplies: 5, redditHideRelated: 6, redditHideLoginNag: 7, redditHidePopular: 8,
    redditHideJoinBtns: 9, redditGrayThumbnails: 10, redditHideAwards: 11, redditHideShareBtn: 12,
    redditHideExplore: 13, redditHideChat: 14, redditHideNotifs: 15, redditHideCreatePost: 16, redditHideSidebar: 17,
    redditHideVoting: 18, redditHideComments: 19,

    xForceFollowing: 0, xHideForYouTab: 1, xHideTrending: 2, xHideWhoToFollow: 3,
    xHidePremiumNag: 4, xHideMetrics: 5, xHideReplies: 6, xGrayImages: 7,
    // Left sidebar: the bulk toggle first, then items as the nav reads
    // top to bottom.
    xLeftSidebar: 0, xHideNotifBadge: 1, xHideNavHome: 2, xHideNavExplore: 3,
    xHideNavNotifs: 4, xHideNavChat: 5, xHideNavGrok: 6, xHideNavHistory: 7,
    xHideNavCreator: 8, xHideNavPremium: 9, xHideNavCommunities: 10,
    xHideNavBookmarks: 11, xHideNavProfile: 12, xHideNavMore: 13, xHideNavPost: 14,
  };
  const priorityOf = (key) => (key in PRIORITY ? PRIORITY[key] : 999);

  // Longer explanations for chips whose behaviour isn't obvious from a
  // two-word label. Shown on hover.
  const HINTS = {
    xForceFollowing:
      "Switches you to the Following tab whenever X puts you on For You - " +
      "including if you click For You yourself. Turn this off to browse For You.",
    xHideForYouTab: "Only hides the tab. Use \"Always Stay on Following\" to actually switch feeds.",
    clickbaitFilter: "Scores video titles and dims the worst offenders. Tap the badge to change sensitivity.",
  };

  // Grayscale/clickbait-filter aren't simple remove-it toggles - they're
  // an analysis/visual-treatment feature, so they get their own color to
  // read as a different kind of thing, not just another block switch.
  const FEATURE_KEYS = new Set(["grayThumbnails", "clickbaitFilter", "redditGrayThumbnails"]);

  // clickbaitSensitivity rides on its parent chip as a tappable badge.
  const SELECT_ON = { clickbaitFilter: "clickbaitSensitivity" };

  let activeSite = SITES[0];
  let currentTabSiteId = null;
  let settings = {};
  let allDisabled = false;

  // "YouTube, Reddit, and X" - built from SITES so adding a site doesn't
  // leave a hardcoded sentence behind saying otherwise.
  function siteListText(conjunction) {
    const labels = SITES.map((s) => s.label);
    if (labels.length === 1) return labels[0];
    if (labels.length === 2) return labels.join(" " + conjunction + " ");
    return labels.slice(0, -1).join(", ") + ", " + conjunction + " " + labels[labels.length - 1];
  }

  const shortLabel = (s) => SHORT[s.key] || s.label;
  const val = (key) => settings[key];

  function boolSettings(site) {
    return site.settings.filter((s) => s.type !== "select");
  }

  function hiddenCount(site) {
    return boolSettings(site).reduce((n, s) => n + (val(s.key) ? 1 : 0), 0);
  }

  /* ── Rendering ──────────────────────────────────────── */

  // Trailing chevron signals "there's more behind this" - it's a sub-state
  // (a cycled value, or a count of bundled settings), not a static label.
  function setBadgeText(b, text, ariaLabel) {
    b.textContent = text + " ⌄";
    b.setAttribute("aria-label", ariaLabel);
  }

  function chipEl(label, on, opts) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "chip" + (on ? " on" : "");
    el.setAttribute("aria-pressed", String(on));
    el.append(document.createTextNode(label));
    if (opts && opts.badge) {
      el.classList.add("has-badge");
      const b = document.createElement("span");
      b.className = "badge";
      setBadgeText(b, opts.badge, opts.badgeLabel || opts.badge);
      el.appendChild(b);
    }
    return el;
  }

  function setChipState(el, on) {
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", String(on));
  }

  function save(patch) {
    Object.assign(settings, patch);
    return browser.storage.local.set(patch);
  }

  function buildGroup(site, group) {
    const wrap = document.createElement("section");
    wrap.className = "group";

    const head = document.createElement("div");
    head.className = "group-head";
    const name = document.createElement("span");
    name.className = "group-name";
    name.textContent = group.name;
    const count = document.createElement("span");
    count.className = "group-count";
    head.append(name, count);

    const chips = document.createElement("div");
    chips.className = "chips";

    // Everything in this group, with compound members folded into one entry.
    const compounds = COMPOUND.filter((c) => c.siteId === site.id);
    const folded = new Set(compounds.flatMap((c) => c.keys));
    const members = site.settings.filter(
      (s) => s.type !== "select" && group.categories.includes(s.category)
    );

    const entries = [];
    for (const s of members) {
      if (folded.has(s.key)) continue;
      entries.push({ kind: "single", setting: s, on: !!val(s.key) });
    }
    for (const c of compounds) {
      const inGroup = site.settings.some(
        (s) => c.keys.includes(s.key) && group.categories.includes(s.category)
      );
      if (!inGroup) continue;
      const n = c.keys.filter((k) => val(k)).length;
      entries.push({ kind: "compound", compound: c, on: n > 0, n: n });
    }

    // Lit first — the state is the point, so what's gone reads as a block —
    // then by fixed importance within each of those two clusters.
    entries.sort((a, b) => {
      const onDiff = Number(b.on) - Number(a.on);
      if (onDiff !== 0) return onDiff;
      const aKey = a.kind === "compound" ? a.compound.id : a.setting.key;
      const bKey = b.kind === "compound" ? b.compound.id : b.setting.key;
      return priorityOf(aKey) - priorityOf(bKey);
    });

    let total = 0;
    for (const e of entries) {
      if (e.kind === "compound") {
        total += e.compound.keys.length;
        const badgeHint = " — tap the badge to choose which";
        const el = chipEl(e.compound.label, e.on, {
          badge: e.n + "/" + e.compound.keys.length,
          badgeLabel: e.n + " of " + e.compound.keys.length + " hidden" + badgeHint,
        });

        // Individual sub-toggles - collapsed by default, revealed by
        // tapping the badge. The chip body itself keeps the quick
        // all-on/all-off gesture; the badge is the way back into choosing.
        const subWrap = document.createElement("div");
        subWrap.className = "sub-chips";
        subWrap.id = "sub-" + e.compound.id;
        subWrap.hidden = true;
        el.setAttribute("aria-controls", subWrap.id);
        el.setAttribute("aria-expanded", "false");

        const subEls = {};
        for (const key of e.compound.keys) {
          const subSetting = site.settings.find((x) => x.key === key);
          const subEl = chipEl(shortLabel(subSetting), !!val(key));
          subEl.classList.add("sub");
          subEl.addEventListener("click", () => {
            const on = !val(key);
            save({ [key]: on }).then(() => {
              setChipState(subEl, on);
              syncCompound();
              refreshCounts();
            });
          });
          subEls[key] = subEl;
          subWrap.appendChild(subEl);
        }

        function syncCompound() {
          const n = e.compound.keys.filter((k) => val(k)).length;
          setChipState(el, n > 0);
          setBadgeText(
            el.querySelector(".badge"),
            n + "/" + e.compound.keys.length,
            n + " of " + e.compound.keys.length + " hidden" + badgeHint
          );
        }

        el.addEventListener("click", (ev) => {
          if (ev.target.classList.contains("badge")) {
            ev.stopPropagation();
            subWrap.hidden = !subWrap.hidden;
            el.setAttribute("aria-expanded", String(!subWrap.hidden));
            return;
          }
          const turnOn = e.compound.keys.some((k) => !val(k));
          const patch = {};
          for (const k of e.compound.keys) patch[k] = turnOn;
          save(patch).then(() => {
            for (const k of e.compound.keys) setChipState(subEls[k], val(k));
            syncCompound();
            refreshCounts();
          });
        });

        chips.appendChild(el);
        chips.appendChild(subWrap);
        continue;
      }

      total += 1;
      const s = e.setting;
      const selKey = SELECT_ON[s.key];
      const sel = selKey ? site.settings.find((x) => x.key === selKey) : null;
      const el = chipEl(
        shortLabel(s),
        e.on,
        sel
          ? {
              badge: String(val(selKey) || sel.default).toUpperCase(),
              badgeLabel: s.label + ": " + (val(selKey) || sel.default),
            }
          : null
      );
      if (FEATURE_KEYS.has(s.key)) el.classList.add("feature");
      if (HINTS[s.key]) el.title = HINTS[s.key];

      el.addEventListener("click", (ev) => {
        // Tapping the badge cycles the value instead of switching the chip off.
        if (sel && ev.target.classList.contains("badge")) {
          ev.stopPropagation();
          if (!val(s.key)) return;
          const opts = sel.options;
          const next = opts[(opts.indexOf(val(selKey) || sel.default) + 1) % opts.length];
          save({ [selKey]: next }).then(() => {
            setBadgeText(el.querySelector(".badge"), next.toUpperCase(), s.label + ": " + next);
          });
          return;
        }
        const on = !val(s.key);
        save({ [s.key]: on }).then(() => {
          setChipState(el, on);
          refreshCounts();
        });
      });

      chips.appendChild(el);
    }

    // Arrow keys move focus between chips in this group - additive, Tab
    // order (each chip is a real <button>) is untouched.
    chips.addEventListener("keydown", (ev) => {
      if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(ev.key)) return;
      if (!ev.target.classList.contains("chip")) return;
      ev.preventDefault();
      // Collapsed sub-chips aren't real navigation targets - offsetParent
      // is null for anything inside a hidden ancestor.
      const all = Array.from(chips.querySelectorAll(".chip")).filter((c) => c.offsetParent !== null);
      const i = all.indexOf(ev.target);
      if (i === -1) return;
      const dir = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : -1;
      all[(i + dir + all.length) % all.length].focus();
    });

    wrap.append(head, chips);
    wrap.dataset.total = String(total);
    wrap.dataset.keys = JSON.stringify(
      members.map((s) => s.key)
    );
    count.textContent = "";
    return wrap;
  }

  function refreshCounts() {
    for (const wrap of body.querySelectorAll(".group[data-keys]")) {
      const keys = JSON.parse(wrap.dataset.keys);
      const on = keys.filter((k) => val(k)).length;
      wrap.querySelector(".group-count").textContent = on + " of " + keys.length + " hidden";
    }
    barTitle.textContent = hiddenCount(activeSite) + " hidden on " + activeSite.label;
    toggleAllBtn.textContent = allDisabled ? "Put it back" : "Show everything again";
    toggleAllBtn.classList.toggle("active", allDisabled);
  }

  // Old rules were labeled "tag — \"text\"" (developer output leaking into
  // the UI) - unwrap that for display without touching stored data, so the
  // rules already sitting in storage clean up too, no migration needed.
  function cleanLegacyLabel(label) {
    const m = /^[\w-]+ — "(.*)"$/.exec(label || "");
    return m ? m[1] : label;
  }

  function displayLabel(rule) {
    return rule.customLabel || cleanLegacyLabel(rule.label) || rule.selector;
  }

  function patchRule(ruleId, patch) {
    return browser.storage.local.get({ _customHides: {} }).then((d) => {
      const all = d._customHides || {};
      const list = all[activeSite.id] || [];
      const rule = list.find((r) => r.id === ruleId);
      if (!rule) return null;
      Object.assign(rule, patch);
      all[activeSite.id] = list;
      return browser.storage.local.set({ _customHides: all }).then(() => rule);
    });
  }

  function removeRule(ruleId) {
    return browser.storage.local.get({ _customHides: {} }).then((d) => {
      const all = d._customHides || {};
      all[activeSite.id] = (all[activeSite.id] || []).filter((r) => r.id !== ruleId);
      return browser.storage.local.set({ _customHides: all });
    });
  }

  function renderCustomHides() {
    return browser.storage.local
      .get({ _customHides: {}, _seenCustomIds: [] })
      .then((data) => {
        const rules = (data._customHides && data._customHides[activeSite.id]) || [];
        const seen = data._seenCustomIds || [];

        const wrap = document.createElement("section");
        wrap.className = "group";
        const head = document.createElement("div");
        head.className = "group-head";
        const name = document.createElement("span");
        name.className = "group-name";
        name.textContent = "Things you picked";
        const count = document.createElement("span");
        count.className = "group-count";
        count.textContent = String(rules.length);
        head.append(name, count);
        wrap.appendChild(head);

        if (rules.length === 0) {
          const empty = document.createElement("p");
          empty.className = "empty";
          empty.textContent =
            "Nothing yet. Point at anything on the page and it joins this list — hidden " +
            "across all of " + activeSite.label + ", not just where you picked it.";
          wrap.appendChild(empty);
          body.appendChild(wrap);
          return;
        }

        const list = document.createElement("div");
        list.className = "picked-list";

        for (const rule of rules) {
          const enabled = rule.enabled !== false;
          const row = document.createElement("div");
          row.className = "picked-row" + (enabled ? "" : " off") + (rule.tier >= 3 ? " unstable" : "");
          if (!seen.includes(rule.id)) row.classList.add("just-added");

          // Hidden elements can't be seen, so hovering the row reveals it.
          row.addEventListener("mouseenter", () =>
            sendToActiveTab({ type: "unplug:preview-start", id: rule.id })
          );
          row.addEventListener("mouseleave", () =>
            sendToActiveTab({ type: "unplug:preview-end" })
          );

          const main = document.createElement("div");
          main.className = "picked-main";

          const labelBtn = document.createElement("button");
          labelBtn.type = "button";
          labelBtn.className = "picked-label";
          labelBtn.textContent = displayLabel(rule);
          labelBtn.title = "Click to rename";
          labelBtn.addEventListener("click", () => startRename(row, main, labelBtn, rule));
          main.appendChild(labelBtn);

          const selectorLine = document.createElement("span");
          selectorLine.className = "picked-selector";
          selectorLine.textContent = rule.selector;
          selectorLine.title = rule.tier >= 3 ? rule.selector + " (may break on site updates)" : rule.selector;
          main.appendChild(selectorLine);

          row.appendChild(main);

          const controls = document.createElement("div");
          controls.className = "picked-controls";

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "picked-icon-btn";
          editBtn.textContent = "✎";
          editBtn.title = "Rename";
          editBtn.addEventListener("click", () => startRename(row, main, labelBtn, rule));
          controls.appendChild(editBtn);

          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "picked-switch" + (enabled ? " on" : "");
          toggle.setAttribute("aria-pressed", String(enabled));
          toggle.title = enabled ? "Pause (keeps the rule, stops hiding it)" : "Resume hiding";
          toggle.addEventListener("click", () => {
            const next = !toggle.classList.contains("on");
            patchRule(rule.id, { enabled: next }).then(() => {
              rule.enabled = next;
              toggle.classList.toggle("on", next);
              toggle.setAttribute("aria-pressed", String(next));
              toggle.title = next ? "Pause (keeps the rule, stops hiding it)" : "Resume hiding";
              row.classList.toggle("off", !next);
            });
          });
          controls.appendChild(toggle);

          const removeBtn = document.createElement("button");
          removeBtn.type = "button";
          removeBtn.className = "picked-icon-btn";
          removeBtn.textContent = "×";
          removeBtn.title = "Remove";
          removeBtn.addEventListener("click", () => {
            sendToActiveTab({ type: "unplug:preview-end" });
            removeRule(rule.id).then(() => {
              row.remove();
              count.textContent = String(list.children.length);
              showToast("Removed — it's back on the page");
            });
          });
          controls.appendChild(removeBtn);

          row.appendChild(controls);
          list.appendChild(row);
        }

        wrap.appendChild(list);
        body.appendChild(wrap);

        browser.storage.local.set({ _seenCustomIds: rules.map((r) => r.id) });
      });
  }

  function startRename(row, main, labelBtn, rule) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "picked-input";
    input.value = displayLabel(rule);
    main.replaceChild(input, labelBtn);
    input.focus();
    input.select();

    let done = false;
    function commit() {
      if (done) return;
      done = true;
      const value = input.value.trim();
      if (value && value !== displayLabel(rule)) {
        patchRule(rule.id, { customLabel: value }).then(() => {
          rule.customLabel = value;
          labelBtn.textContent = value;
        });
      }
      main.replaceChild(labelBtn, input);
    }
    function cancelEdit() {
      if (done) return;
      done = true;
      main.replaceChild(labelBtn, input);
    }

    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); commit(); }
      else if (ev.key === "Escape") { ev.preventDefault(); cancelEdit(); }
    });
  }

  function renderSiteSwitch() {
    siteSwitch.hidden = false;
    siteSwitch.innerHTML = "";
    for (const site of SITES) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "site-tab" + (site === activeSite ? " active" : "");
      tab.textContent = site.label;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(site === activeSite));
      tab.addEventListener("click", () => {
        if (site !== activeSite) switchSite(site);
      });
      siteSwitch.appendChild(tab);
    }
  }

  function renderSite() {
    body.innerHTML = "";
    bar.hidden = false;
    foot.hidden = false;
    renderSiteSwitch();

    barSub.textContent = allDisabled
      ? "Everything is showing. Put it back when you're done."
      : "Take back your attention.";
    body.classList.toggle("disabled", allDisabled);

    for (const group of activeSite.groups) body.appendChild(buildGroup(activeSite, group));

    if (activeSite.note) {
      const note = document.createElement("p");
      note.className = "note";
      note.textContent = activeSite.note;
      body.appendChild(note);
    }

    refreshCounts();
    renderCustomHides();
    updatePickBtn();
  }

  function renderUnsupported(host) {
    body.innerHTML = "";
    siteSwitch.hidden = true;
    barTitle.textContent = "Unplug";
    barSub.textContent = "Nothing to do on " + host;

    const p = document.createElement("p");
    p.className = "note";
    p.style.font = "400 12px/1.5 system-ui, sans-serif";
    p.style.color = "var(--ink-dim)";
    p.textContent =
      "Unplug only touches " + siteListText("and") +
      ". Open one of them and this fills up with what it's hiding.";

    const sites = document.createElement("div");
    sites.className = "sites";

    const counts = {};
    for (const site of SITES) {
      counts[site.id] = boolSettings(site).reduce(
        (n, s) => n + (settings[s.key] != null ? Number(!!settings[s.key]) : Number(!!s.default)),
        0
      );
    }

    for (const site of SITES) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "site-row";
      row.append(document.createTextNode(site.label));
      const n = document.createElement("span");
      n.textContent = counts[site.id] + " hidden";
      row.appendChild(n);
      row.addEventListener("click", () => switchSite(site));
      sites.appendChild(row);
    }

    body.append(p, sites);
    pickBtn.disabled = true;
    pickLabel.textContent = "Open " + siteListText("or") + " to pick";
  }

  /* ── Site switching ─────────────────────────────────── */

  function loadSite(site) {
    const keys = Object.assign({}, site.getDefaults(), {
      [site.disabledKey]: false,
      [site.savedKey]: null,
    });
    return browser.storage.local.get(keys).then((data) => {
      settings = data;
      allDisabled = !!data[site.disabledKey];
      return data;
    });
  }

  function switchSite(site) {
    activeSite = site;
    browser.storage.local.set({ _activeTab: site.id });
    return loadSite(site).then(renderSite);
  }


  /* ── Picker ─────────────────────────────────────────── */

  function sendToActiveTab(message) {
    return browser.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (!tabs.length) return;
      return browser.tabs.sendMessage(tabs[0].id, message).catch(() => {});
    });
  }

  function updatePickBtn() {
    const usable = currentTabSiteId === activeSite.id;
    pickBtn.disabled = !usable;
    pickLabel.textContent = usable
      ? "Point at something to hide it"
      : "Switch to your " + activeSite.label + " tab to pick";
  }

  pickBtn.addEventListener("click", () => {
    sendToActiveTab({ type: "unplug:enter-pick-mode" }).then((res) => {
      if (res) window.close();
      else showToast("Couldn't start picker — reload the page and try again");
    });
  });

  /* ── Master toggle / reset ──────────────────────────── */

  toggleAllBtn.addEventListener("click", () => {
    toggleAllForSite(activeSite).then((patch) => {
      Object.assign(settings, patch);
      allDisabled = !!patch[activeSite.disabledKey];
      renderSite();
    });
  });

  resetBtn.addEventListener("click", () => {
    if (!window.confirm("Reset all Unplug settings for " + activeSite.label + "? This can't be undone.")) return;
    const defaults = activeSite.getDefaults();
    defaults[activeSite.disabledKey] = false;
    defaults[activeSite.savedKey] = null;
    browser.storage.local.set(defaults).then(() => {
      settings = defaults;
      allDisabled = false;
      renderSite();
      showToast("Back to defaults");
    });
  });

  /* ── Import / export ────────────────────────────────── */

  function showToast(msg) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 1800);
  }

  exportBtn.addEventListener("click", () => {
    const allKeys = {};
    for (const s of UNPLUG_SETTINGS) allKeys[s.key] = s.default;
    for (const s of REDDIT_SETTINGS) allKeys[s.key] = s.default;
    allKeys._customHides = {};

    browser.storage.local.get(allKeys).then((data) => {
      const exportData = { _version: 1 };
      for (const s of UNPLUG_SETTINGS) exportData[s.key] = data[s.key];
      for (const s of REDDIT_SETTINGS) exportData[s.key] = data[s.key];
      exportData._customHides = data._customHides;

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "unplug-settings.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Settings exported");
    });
  });

  importBtn.addEventListener("click", () => importFile.click());

  importFile.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const toSet = {};
        for (const s of UNPLUG_SETTINGS) if (data[s.key] != null) toSet[s.key] = data[s.key];
        for (const s of REDDIT_SETTINGS) if (data[s.key] != null) toSet[s.key] = data[s.key];
        if (data._customHides != null) toSet._customHides = data._customHides;

        if (Object.keys(toSet).length === 0) {
          showToast("No valid settings found");
          return;
        }
        browser.storage.local.set(toSet).then(() => {
          showToast("Settings imported");
          switchSite(activeSite);
        });
      } catch {
        showToast("Invalid file");
      }
    };
    reader.readAsText(file);
    importFile.value = "";
  });

  /* ── Init ───────────────────────────────────────────── */

  function detectTab() {
    return browser.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => {
        if (!tabs.length || !tabs[0].url) return { siteId: null, host: "this page" };
        const url = tabs[0].url;
        let host = "this page";
        try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* about: pages */ }
        if (url.includes("reddit.com")) return { siteId: "reddit", host };
        if (url.includes("youtube.com")) return { siteId: "youtube", host };
        if (/(^|\/\/)([^/]*\.)?(x\.com|twitter\.com)/.test(url)) return { siteId: "x", host };
        return { siteId: null, host };
      })
      .catch(() => ({ siteId: null, host: "this page" }));
  }

  function init() {
    Promise.all([detectTab(), browser.storage.local.get({ _activeTab: "youtube" })]).then(
      ([tab, stored]) => {
        currentTabSiteId = tab.siteId;

        if (!tab.siteId) {
          // Load every site's values so the counts on the standby screen are real.
          const keys = Object.assign({}, getDefaultSettings(), getRedditDefaults(), getXDefaults());
          browser.storage.local.get(keys).then((data) => {
            settings = data;
            renderUnsupported(tab.host);
          });
          return;
        }

        const site = SITES.find((s) => s.id === tab.siteId) || SITES[0];
        switchSite(site);
      }
    );
  }

  init();
})();
