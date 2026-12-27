/**
 * Unplug - Popup Script
 *
 * Chip model: every setting is a chip. Lit = hidden, dim = still showing.
 * Chips are grouped by where you are on the site (browsing / watching),
 * not by DOM location. Custom hides from the element picker sit in their
 * own group.
 *
 * On one of the sites, the page itself says how many things each chip hides
 * there, and outlines them while you point at it (lib/show-me.js).
 *
 * Everything about the settings themselves - labels, chip text, order, hints
 * - comes from the registry in lib/settings.js. This file only lays it out.
 */

(function () {
  "use strict";

  const barCount = document.getElementById("bar-count");
  const barTitle = document.getElementById("bar-title");
  const barSub = document.getElementById("bar-sub");
  const siteSwitch = document.getElementById("site-switch");
  const body = document.getElementById("body");
  const pickBtn = document.getElementById("pick-element");
  const pickLabel = document.getElementById("pick-label");
  const pauseBtn = document.getElementById("pause-btn");
  const pauseLabel = document.getElementById("pause-label");
  const pauseLeft = document.getElementById("pause-left");
  const pauseMenu = document.getElementById("pause-menu");
  const pauseWrap = document.getElementById("pause");
  const settingsBtn = document.getElementById("settings");

  // Presentation only: how each site's categories are grouped in the popup,
  // plus its footnote.
  const SITE_UI = {
    youtube: {
      groups: [
        { name: "When you're browsing", categories: ["Homepage & Feed", "Search", "Navigation", "Top Bar"] },
        { name: "When you're watching", categories: ["Video Page", "Player"] },
      ],
    },
    reddit: {
      groups: [
        { name: "When you're browsing", categories: ["Feed", "Navigation", "Sidebar", "Distractions"] },
        { name: "When you're reading a post", categories: ["Post Page"] },
      ],
      note: "No clickbait filter here — it only scores YouTube titles.",
    },
    x: {
      groups: [
        { name: "When you're browsing", categories: ["Feed", "Right Sidebar"] },
        { name: "Left sidebar", categories: ["Left Sidebar"] },
        { name: "When you're reading a post", categories: ["Post Page"] },
      ],
      note: "X renames its internals often — if a chip stops working, the picker still will.",
    },
    linkedin: {
      // Zones rather than groups: LinkedIn's toggles map cleanly onto page
      // geometry, so the popup can draw a wireframe and let you click the
      // region you mean. The other three sites keep the grouped list - their
      // categories were written as loose groupings, not spatial claims, and
      // presenting those as a map would tell you things that aren't true.
      zones: [
        { id: "top", label: "Top bar", area: "top", categories: ["Nav Bar"] },
        { id: "left", label: "Left sidebar", area: "left", categories: ["Left Sidebar"] },
        { id: "main", label: "Main area", area: "main", categories: ["Feed", "Post Page"] },
        { id: "right", label: "Right sidebar", area: "right", categories: ["Right Sidebar"] },
        { id: "nags", label: "Popups", area: "below", categories: ["Distractions"] },
      ],
      note: "Jobs and Messaging stay put unless you turn them off — only the algorithmic layer goes by default.",
    },
  };

  const SITES = UNPLUG_SITES.map((site) => Object.assign({}, site, SITE_UI[site.id]));

  // Settings that only make sense together get one chip with an n/total badge.
  // The chip flips the whole bundle; the badge expands it so members can
  // still be picked off one at a time. `order` places the chip among the
  // registry's per-setting orders.
  const COMPOUND = [
    {
      id: "channelInfo",
      label: "Channel info",
      siteId: "youtube",
      order: 19,
      keys: ["hideChannelPic", "hideChannelName", "hideChannelSubs"],
    },
    {
      id: "xLeftSidebar",
      label: "Whole sidebar",
      siteId: "x",
      order: 0, // the bulk toggle leads its group
      keys: [
        "xHideNavHome", "xHideNavExplore", "xHideNavNotifs", "xHideNavChat",
        "xHideNavGrok", "xHideNavHistory", "xHideNavCreator", "xHideNavPremium",
        "xHideNavCommunities", "xHideNavBookmarks", "xHideNavProfile",
        "xHideNavMore", "xHideNavPost",
      ],
    },
    {
      id: "linkedinNav",
      label: "Whole nav bar",
      siteId: "linkedin",
      order: 0,
      // Destinations only. "Try Premium" is left out on purpose - it's a nag,
      // not somewhere you were trying to go.
      keys: [
        "linkedinHideNavHome", "linkedinHideNavNetwork", "linkedinHideNavJobs",
        "linkedinHideNavMessaging", "linkedinHideNavNotifs", "linkedinHideNavMe",
        "linkedinHideNavBusiness",
      ],
    },
  ];

  // Fixed display order within a group, most-wanted first (the registry's
  // `order`). Entries without one sort last, in declaration order.
  const orderOf = (entry) => {
    const o = entry.kind === "compound" ? entry.compound.order : entry.setting.order;
    return Number.isFinite(o) ? o : 999;
  };

  // clickbaitSensitivity rides on its parent chip as a badge.
  const SELECT_ON = { clickbaitFilter: "clickbaitSensitivity" };

  let activeSite = SITES[0];
  let currentTabSiteId = null;
  let currentTabId = null;
  let settings = {}; // the active site's stored values
  let pauseValue = false; // the active site's pause, as stored
  let peeks = {}; // setting key -> when its peek ends
  let mix = null; // your own settings for the site, set aside while a level is on
  // What the content script in the current tab said: null until it answers
  // (or fails to - then running is false).
  let tabStatus = null;

  const pauseInfo = () => unplugPauseInfo(pauseValue, Date.now());
  const isPaused = () => pauseInfo().paused;
  const peekLeft = (key) => {
    const until = peeks[key];
    return typeof until === "number" ? until - Date.now() : 0;
  };

  const shortLabel = (s) => s.short || s.label;
  const val = (key) => settings[key];

  // "YouTube, Reddit, X, and LinkedIn" - built from SITES so adding a site
  // doesn't leave a hardcoded sentence behind saying otherwise.
  function siteListText(conjunction) {
    const labels = SITES.map((s) => s.label);
    if (labels.length === 1) return labels[0];
    if (labels.length === 2) return labels.join(" " + conjunction + " ");
    return labels.slice(0, -1).join(", ") + ", " + conjunction + " " + labels[labels.length - 1];
  }

  function saveFailed(e) {
    console.error("Unplug couldn't save.", e);
    showToast("That couldn't be saved — try again");
  }

  // Always resolves, with the settings as they really are now: paint from
  // val(), not from what was meant to happen.
  function save(patch) {
    const before = {};
    for (const k of Object.keys(patch)) before[k] = settings[k];
    Object.assign(settings, patch);
    return browser.storage.local.set(patch).catch((e) => {
      Object.assign(settings, before);
      saveFailed(e);
    });
  }

  function setHeader(count, title) {
    barCount.hidden = count == null;
    barCount.textContent = count == null ? "" : String(count);
    barTitle.textContent = title;
  }

  /* ── Levels ──────────────────────────────── */

  let levelButtons = null;

  function paintLevels() {
    if (levelButtons) levelButtons.paint(unplugLevelOf(activeSite, settings), !!mix);
  }

  function pickLevel(level) {
    const site = activeSite;
    const wasYours = !unplugLevelOf(site, settings);
    unplugSetLevel(site, level)
      .then(() => loadSite(site))
      .then(() => {
        if (site !== activeSite) return;
        renderSite();
        const btn = body.querySelector('.level[data-level="' + level + '"]');
        if (btn) btn.focus();
        if (wasYours) showToast("Your own mix is kept under Yours");
      })
      .catch(saveFailed);
  }

  /* ── The page, live ──────────────────────── */

  let port = null;
  let live = null; // { counts, rules, total }, once the page has answered
  let selectors = {}; // what each setting hides: { key: { css, hides } }

  const liveHere = () => (live && currentTabSiteId === activeSite.id ? live : null);

  // Resolves once the page has counted, or can't.
  function connectToPage(site) {
    const block = browser.runtime.getManifest().content_scripts.find((c) => c.matches.some((m) => m.includes("//" + site.hosts[0] + "/")));
    return fetch(browser.runtime.getURL(block.css[0]))
      .then((res) => res.text())
      .then(
        (css) =>
          new Promise((resolve) => {
            selectors = unplugSelectorsFrom(css);
            port = browser.tabs.connect(currentTabId, { name: "unplug:popup" });
            port.onMessage.addListener((msg) => {
              live = msg;
              paintLive();
              resolve();
            });
            port.onDisconnect.addListener(() => {
              void browser.runtime.lastError; // nothing there to talk to: the notice says so
              port = live = null;
              paintLive();
              resolve();
            });
            port.postMessage({ selectors });
          })
      )
      .catch((e) => console.error("Unplug couldn't count what's on the page.", e));
  }

  // What a chip or a picked item stands for: { keys } or { rule }.
  const standsFor = (el) => (el ? JSON.parse(el.dataset.show) : null);

  function countOf(what) {
    const here = liveHere();
    if (!here) return null;
    if (what.rule) return here.rules[what.rule] ?? null;
    const known = what.keys.filter((k) => k in here.counts);
    return known.length ? known.reduce((n, k) => n + here.counts[k], 0) : null;
  }

  // What a switch does, if that takes explaining. Its count is on it already,
  // so that's only put into words for the ones that need no explanation.
  function explain(what) {
    const n = countOf(what);
    const one = what.keys && what.keys.length === 1 ? activeSite.settings.find((s) => s.key === what.keys[0]) : null;
    if (one && val(one.key) && peekLeft(one.key) > 0) {
      return "Showing for " + Math.ceil(peekLeft(one.key) / 60000) + " more min, then hidden again.";
    }
    if (one && one.hint) return (n === 0 ? "None here right now. " : "") + one.hint;
    let state = "";
    if (n === 0) state = "Nothing like this on the page right now.";
    else if (n) {
      const on = what.rule ? null : what.keys.some(val);
      const changes = one && selectors[one.key] && !selectors[one.key].hides;
      if (on === null) state = n + " on this page.";
      else if (on) state = (changes ? "Changing " : "Hiding ") + n + " here.";
      else state = n + " here, showing.";
    }
    return state;
  }

  let pointedAt = null;
  let showTimer = null;

  function pointAt(el) {
    if (el === pointedAt) return;
    pointedAt = el;
    paintSub();
    clearTimeout(showTimer);
    if (!port || currentTabSiteId !== activeSite.id) return;
    // A short wait, so that crossing the popup doesn't set the page flickering.
    showTimer = setTimeout(() => port && port.postMessage({ show: standsFor(el) }), el ? 180 : 60);
  }

  // After a click the page should show what the switch really does now, not
  // the outline. Pointing at it again brings that back.
  function stopShowing() {
    clearTimeout(showTimer);
    if (port) port.postMessage({ show: null });
  }

  body.addEventListener("pointerover", (e) => pointAt(e.target.closest("[data-show]")));
  body.addEventListener("pointerleave", () => pointAt(null));
  body.addEventListener("focusin", (e) => {
    if (e.target.matches(":focus-visible")) pointAt(e.target.closest("[data-show]"));
  });
  body.addEventListener("focusout", () => pointAt(null));

  function paintSub() {
    let text = "";
    if (isPaused()) text = pauseSubText();
    else if (pointedAt) text = explain(standsFor(pointedAt));
    barSub.textContent = text || (liveHere() ? "Point at a button to see it on the page." : "Highlighted means hidden. Click to switch.");
  }

  function paintLive() {
    for (const el of body.querySelectorAll("[data-show]")) {
      const n = countOf(standsFor(el));
      el.classList.toggle("absent", n === 0);
      const badge = el.querySelector(".chip-n");
      if (badge) badge.textContent = n > 1 ? String(n) : "";
      const line = el.querySelector(".picked-where");
      if (line) line.textContent = pickedWhere(line.dataset.added, n);
    }
    paintHeader();
    paintSub();
  }

  const pickedWhere = (added, n) =>
    n === null ? "Picked " + added : n ? n + " on this page" : "Not on this page";

  function paintHeader() {
    const here = liveHere();
    if (isPaused()) setHeader(null, "Paused on " + activeSite.label);
    else if (here && here.total) setHeader(here.total, (here.total === 1 ? "thing" : "things") + " hidden on this page");
    else if (here) setHeader(null, "Nothing hidden on this page");
    else setHeader(unplugHiddenCount(activeSite, settings), "switched on for " + activeSite.label);
  }

  /* ── Zones (LinkedIn) ────────────────────── */
  //
  // "That thing on the right" is how people describe what they want gone, so
  // for LinkedIn the popup draws a rough wireframe of the page and clicking a
  // region shows just that region's chips.

  let zoneChoice = null; // {siteId: zoneId} once the user has picked one

  function zoneSettings(site, zone) {
    return site.settings.filter((x) => x.type !== "select" && zone.categories.includes(x.category));
  }

  // The middle column, not whichever zone is declared first - the feed is what
  // nearly everyone opened the popup to deal with.
  function defaultZoneId(site) {
    const main = site.zones.find((z) => z.area === "main");
    return (main || site.zones[0]).id;
  }

  function currentZone(site) {
    const picked = zoneChoice && zoneChoice[site.id];
    const id = picked && site.zones.some((z) => z.id === picked) ? picked : defaultZoneId(site);
    return site.zones.find((z) => z.id === id) || site.zones[0];
  }

  function selectZone(site, zoneId) {
    zoneChoice = Object.assign({}, zoneChoice, { [site.id]: zoneId });
    browser.storage.local.set({ _zoneChoice: zoneChoice });
    renderSite();
    const btn = body.querySelector('.zone[data-zone="' + zoneId + '"]');
    if (btn) btn.focus();
  }

  const ZONE_ROWS = [["top"], ["left", "main", "right"], ["below"]];

  function paintZoneCount(btn, site, zone) {
    const on = zoneSettings(site, zone).filter((x) => val(x.key)).length;
    const num = btn.querySelector(".zone-n");
    num.textContent = on ? String(on) : "";
    btn.setAttribute("aria-label", zone.label + ", " + on + " hidden");
  }

  function buildZoneMap(site) {
    const map = document.createElement("div");
    map.className = "zonemap";
    map.setAttribute("role", "group");
    map.setAttribute("aria-label", "Page regions");
    const selected = currentZone(site).id;

    for (const areas of ZONE_ROWS) {
      const zones = site.zones.filter((z) => areas.includes(z.area));
      if (!zones.length) continue;

      const row = document.createElement("div");
      row.className = "zone-row" + (areas.length > 1 ? " zone-row-mid" : "");

      for (const zone of zones) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "zone zone-" + zone.area + (zone.id === selected ? " sel" : "");
        btn.dataset.zone = zone.id;
        btn.setAttribute("aria-pressed", String(zone.id === selected));

        const label = document.createElement("span");
        label.className = "zone-label";
        label.textContent = zone.label;
        const num = document.createElement("span");
        num.className = "zone-n";
        btn.append(label, num);
        paintZoneCount(btn, site, zone);

        btn.addEventListener("click", () => selectZone(site, zone.id));
        row.appendChild(btn);
      }
      map.appendChild(row);
    }
    return map;
  }

  /* ── Chips ──────────────────────────────────────────── */

  // A chip is one <button>, or - when it carries a badge - a pill holding two
  // buttons, so the badge is a keyboard stop of its own rather than a click
  // target hidden inside another button.
  function makeChip(label, on, opts) {
    opts = opts || {};
    const main = document.createElement("button");
    main.type = "button";
    main.setAttribute("aria-pressed", String(on));
    const n = document.createElement("span");
    n.className = "chip-n";
    n.setAttribute("aria-hidden", "true"); // the line under the title says it in words
    main.append(label, n);
    const extra = opts.extraClass ? " " + opts.extraClass : "";

    if (!opts.badge) {
      main.className = "chip" + (on ? " on" : "") + extra;
      main.dataset.show = JSON.stringify({ keys: opts.keys });
      return { root: main, main: main, badge: null };
    }

    const root = document.createElement("span");
    root.className = "chip has-badge" + (on ? " on" : "") + extra;
    root.dataset.show = JSON.stringify({ keys: opts.keys });
    main.className = "chip-main";
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "badge" + (opts.expander ? " expander" : "");
    root.append(main, badge);
    return { root: root, main: main, badge: badge };
  }

  function setChipState(chip, on) {
    chip.root.classList.toggle("on", on);
    chip.main.setAttribute("aria-pressed", String(on));
  }

  function buildSingle(site, s) {
    const selKey = SELECT_ON[s.key];
    const sel = selKey ? site.settings.find((x) => x.key === selKey) : null;
    // Peeked at from the page ("Show the feed for 5 minutes"): still hidden
    // as far as your settings go, just showing for now.
    const peeking = !!val(s.key) && peekLeft(s.key) > 0;
    const chip = makeChip(shortLabel(s), !!val(s.key), {
      keys: [s.key],
      badge: !!sel,
      extraClass: (s.kind === "feature" ? "feature" : "") + (peeking ? " peeking" : ""),
    });

    chip.main.addEventListener("click", () => {
      const on = !val(s.key);
      // Switching it either way settles it, so a running peek is over.
      if (peekLeft(s.key) > 0) {
        delete peeks[s.key];
        chip.root.classList.remove("peeking");
        unplugSetPeek(s.key, 0).catch(saveFailed);
      }
      save({ [s.key]: on }).then(() => {
        setChipState(chip, !!val(s.key));
        refreshCounts();
        stopShowing();
      });
    });

    if (sel) {
      // Cycles even while the filter is off, so the level can be set first.
      const current = () => (sel.options.includes(val(selKey)) ? val(selKey) : sel.default);
      const paint = () => {
        chip.badge.textContent = current().toUpperCase();
        chip.badge.setAttribute("aria-label", sel.label + ": " + current() + ". Click to change.");
        chip.badge.title = sel.label + " — click for " + sel.options.join(" / ");
      };
      chip.badge.addEventListener("click", () => {
        const opts = sel.options;
        const next = opts[(opts.indexOf(current()) + 1) % opts.length];
        save({ [selKey]: next }).then(paint);
      });
      paint();
    }
    return chip.root;
  }

  function buildCompound(site, c) {
    const total = c.keys.length;
    const count = () => c.keys.filter((k) => val(k)).length;
    const chip = makeChip(c.label, count() > 0, { keys: c.keys, badge: true, expander: true });

    const subWrap = document.createElement("div");
    subWrap.className = "sub-chips";
    subWrap.id = "sub-" + c.id;
    subWrap.hidden = true;
    chip.badge.setAttribute("aria-controls", subWrap.id);
    chip.badge.setAttribute("aria-expanded", "false");

    function sync() {
      const n = count();
      setChipState(chip, n > 0);
      chip.badge.textContent = n + "/" + total;
      chip.badge.setAttribute("aria-label", n + " of " + total + " hidden. Choose which.");
      chip.main.title = n === total ? "Show all " + total : "Hide all " + total;
    }

    const subs = {};
    for (const key of c.keys) {
      const s = site.settings.find((x) => x.key === key);
      const sub = makeChip(shortLabel(s), !!val(key), { keys: [key], extraClass: "sub" });
      sub.main.addEventListener("click", () => {
        save({ [key]: !val(key) }).then(() => {
          setChipState(sub, !!val(key));
          sync();
          refreshCounts();
          stopShowing();
        });
      });
      subs[key] = sub;
      subWrap.appendChild(sub.root);
    }

    chip.badge.addEventListener("click", () => {
      subWrap.hidden = !subWrap.hidden;
      chip.badge.setAttribute("aria-expanded", String(!subWrap.hidden));
    });

    chip.main.addEventListener("click", () => {
      const turnOn = c.keys.some((k) => !val(k));
      const patch = {};
      for (const k of c.keys) patch[k] = turnOn;
      save(patch).then(() => {
        for (const k of c.keys) setChipState(subs[k], !!val(k));
        sync();
        refreshCounts();
        stopShowing();
      });
    });

    sync();
    return [chip.root, subWrap];
  }

  // Arrow keys move between every button in a group's chip area - additive,
  // Tab still visits each one.
  function onChipKeydown(ev) {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(ev.key)) return;
    const chips = ev.currentTarget;
    // Collapsed sub-chips aren't navigation targets - offsetParent is null
    // inside a hidden ancestor.
    const all = Array.from(chips.querySelectorAll("button.chip, .chip-main, .badge")).filter(
      (b) => b.offsetParent !== null
    );
    const i = all.indexOf(ev.target);
    if (i === -1) return;
    ev.preventDefault();
    const dir = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : -1;
    all[(i + dir + all.length) % all.length].focus();
  }

  function groupHead(nameText) {
    const head = document.createElement("div");
    head.className = "group-head";
    const name = document.createElement("h2");
    name.className = "group-name";
    name.textContent = nameText;
    const count = document.createElement("span");
    count.className = "group-count";
    head.append(name, count);
    return { head: head, count: count };
  }

  function buildGroup(site, group) {
    const wrap = document.createElement("section");
    wrap.className = "group";
    const { head } = groupHead(group.name);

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
      if (!folded.has(s.key)) entries.push({ kind: "single", setting: s, on: !!val(s.key) });
    }
    for (const c of compounds) {
      if (!members.some((s) => c.keys.includes(s.key))) continue;
      entries.push({ kind: "compound", compound: c, on: c.keys.some((k) => val(k)) });
    }

    // Lit first - the state is the point, so what's gone reads as a block -
    // then by fixed importance within each of those two clusters.
    entries.sort((a, b) => Number(b.on) - Number(a.on) || orderOf(a) - orderOf(b));

    for (const e of entries) {
      if (e.kind === "compound") chips.append(...buildCompound(site, e.compound));
      else chips.appendChild(buildSingle(site, e.setting));
    }
    chips.addEventListener("keydown", onChipKeydown);

    wrap.append(head, chips);
    wrap.dataset.keys = JSON.stringify(members.map((s) => s.key));
    return wrap;
  }

  function refreshCounts() {
    for (const wrap of body.querySelectorAll(".group[data-keys]")) {
      const keys = JSON.parse(wrap.dataset.keys);
      const on = keys.filter((k) => val(k)).length;
      wrap.querySelector(".group-count").textContent = on + " of " + keys.length + " hidden";
    }
    if (activeSite.zones) {
      for (const btn of body.querySelectorAll(".zone[data-zone]")) {
        const zone = activeSite.zones.find((z) => z.id === btn.dataset.zone);
        if (zone) paintZoneCount(btn, activeSite, zone);
      }
    }
    paintLevels();
    paintLive();
    paintPause();
  }

  /* ── Pause ───────────────────────────────────────────── */
  //
  // Everything on the site shows for a while, then goes back by itself -
  // the content script keeps its own timer, so closing the popup (or the
  // browser) doesn't matter. Nothing about your settings changes.

  function timeLeft(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0") : m + ":" + String(sec).padStart(2, "0");
  }

  function clockTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function pauseSubText() {
    const p = pauseInfo();
    return p.until
      ? "Everything's showing until " + clockTime(p.until) + ", then it's tidied away again."
      : "Everything's showing until you resume.";
  }

  function paintPause() {
    const p = pauseInfo();
    pauseWrap.classList.toggle("active", p.paused);
    pauseLabel.textContent = p.paused ? "Resume now" : "Pause on " + activeSite.label;
    pauseLeft.textContent = p.until ? timeLeft(p.until - Date.now()) + " left" : "";
    pauseBtn.setAttribute("aria-expanded", String(!p.paused && !pauseMenu.hidden));
    if (p.paused) pauseMenu.hidden = true;
  }

  // While a timed pause runs, the countdown ticks; when it ends, the popup
  // catches up with the page.
  let pauseTimer = null;
  function startPauseClock() {
    clearInterval(pauseTimer);
    pauseTimer = null;
    if (!pauseInfo().until) return;
    pauseTimer = setInterval(() => {
      if (isPaused()) {
        paintPause();
        paintSub();
      } else {
        clearInterval(pauseTimer);
        pauseTimer = null;
        renderSite();
      }
    }, 1000);
  }

  function setPause(minutes) {
    const site = activeSite;
    return unplugSetPause(site, minutes).then((value) => {
      if (site !== activeSite) return;
      pauseValue = value;
      renderSite();
      if (minutes === 0) showToast(site.label + " is tidy again");
      else if (minutes === null) showToast("Paused — everything on " + site.label + " is showing");
      else showToast("Paused for " + (minutes >= 60 ? minutes / 60 + " hour" : minutes + " min"));
    }, saveFailed);
  }

  pauseBtn.addEventListener("click", () => {
    if (isPaused()) {
      setPause(0);
      return;
    }
    pauseMenu.hidden = !pauseMenu.hidden;
    paintPause();
    if (!pauseMenu.hidden) pauseMenu.querySelector("button").focus();
  });

  for (const btn of pauseMenu.querySelectorAll("button")) {
    btn.addEventListener("click", () => {
      pauseMenu.hidden = true;
      setPause(btn.dataset.minutes ? Number(btn.dataset.minutes) : null).then(() => pauseBtn.focus());
    });
  }

  pauseMenu.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      ev.stopPropagation();
      pauseMenu.hidden = true;
      paintPause();
      pauseBtn.focus();
    }
  });

  /* ── Things you picked (element picker rules) ──────── */

  // Old rules were labeled "tag — \"text\"" (developer output leaking into
  // the UI) - unwrap that for display without touching stored data.
  function cleanLegacyLabel(label) {
    const m = /^[\w-]+ — "(.*)"$/.exec(label || "");
    return m ? m[1] : label;
  }

  function displayLabel(rule) {
    return rule.customLabel || cleanLegacyLabel(rule.label) || rule.selector;
  }

  const patchRule = (siteId, ruleId, patch) =>
    unplugChangeRules(siteId, (list) => list.map((r) => (r && r.id === ruleId ? Object.assign({}, r, patch) : r)));

  const removeRule = (siteId, ruleId) =>
    unplugChangeRules(siteId, (list) => list.filter((r) => !r || r.id !== ruleId));

  let customToken = 0;

  function renderCustomHides() {
    const token = ++customToken;
    const site = activeSite;
    return browser.storage.local.get({ _customHides: {}, _seenCustomIds: [] }).then((data) => {
      // A newer render (site switch, removal) has started since - drop this one.
      if (token !== customToken || site !== activeSite) return;

      const all = unplugIsPlainObject(data._customHides) ? data._customHides : {};
      const rules = unplugSanitizeRules(all[site.id]);
      const seen = new Set(Array.isArray(data._seenCustomIds) ? data._seenCustomIds : []);

      const section = buildCustomSection(site, rules, seen);
      const old = body.querySelector("#custom-section");
      if (old) old.replaceWith(section);
      else body.appendChild(section);
      paintLive();

      // Remember which rules have been shown, so "just added" pulses once.
      // Kept to ids that still exist on some site, so it can't grow forever.
      const existing = new Set();
      for (const list of Object.values(all)) {
        if (Array.isArray(list)) for (const r of list) if (r && r.id) existing.add(r.id);
      }
      const next = new Set([...seen].filter((id) => existing.has(id)));
      for (const r of rules) next.add(r.id);
      const changed = next.size !== seen.size || [...next].some((id) => !seen.has(id));
      if (changed) browser.storage.local.set({ _seenCustomIds: [...next] });
    });
  }

  function buildCustomSection(site, rules, seen) {
    const wrap = document.createElement("section");
    wrap.className = "group";
    wrap.id = "custom-section";
    wrap.inert = isPaused();
    const { head, count } = groupHead("Things you picked");
    count.textContent = rules.length ? String(rules.length) : "";
    wrap.appendChild(head);

    if (!rules.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent =
        "Nothing yet. Point at anything on the page and it joins this list — hidden " +
        "across all of " + site.label + ", not just where you picked it.";
      wrap.appendChild(empty);
      return wrap;
    }

    const list = document.createElement("div");
    list.className = "picked-list";
    for (const rule of rules) list.appendChild(buildRuleRow(site, rule, seen));
    wrap.appendChild(list);
    return wrap;
  }

  function buildRuleRow(site, rule, seen) {
    const enabled = rule.enabled !== false;
    const row = document.createElement("div");
    row.className = "picked-row" + (enabled ? "" : " off") + (rule.tier >= 3 ? " unstable" : "");
    row.dataset.show = JSON.stringify({ rule: rule.id });
    if (!seen.has(rule.id)) row.classList.add("just-added");

    const main = document.createElement("div");
    main.className = "picked-main";

    const labelBtn = document.createElement("button");
    labelBtn.type = "button";
    labelBtn.className = "picked-label";
    labelBtn.textContent = displayLabel(rule);
    labelBtn.title = "Click to rename";
    labelBtn.addEventListener("click", () => startRename(site, main, labelBtn, rule));
    main.appendChild(labelBtn);

    // The selector is there for anyone who wants it, on hover.
    const where = document.createElement("span");
    where.className = "picked-where";
    where.dataset.added = new Date(rule.createdAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
    where.title = rule.selector + (rule.tier >= 3 ? " (may stop working when " + site.label + " changes)" : "");
    main.appendChild(where);
    row.appendChild(main);

    const controls = document.createElement("div");
    controls.className = "picked-controls";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "picked-icon-btn";
    editBtn.textContent = "✎";
    editBtn.title = "Rename";
    editBtn.setAttribute("aria-label", "Rename " + displayLabel(rule));
    editBtn.addEventListener("click", () => startRename(site, main, labelBtn, rule));
    controls.appendChild(editBtn);

    const toggle = document.createElement("button");
    toggle.type = "button";
    const paintToggle = (on) => {
      toggle.className = "picked-switch" + (on ? " on" : "");
      toggle.setAttribute("aria-pressed", String(on));
      toggle.title = on ? "Pause (keeps the rule, stops hiding it)" : "Resume hiding";
      toggle.setAttribute("aria-label", (on ? "Pause " : "Resume ") + displayLabel(rule));
      row.classList.toggle("off", !on);
    };
    paintToggle(enabled);
    toggle.addEventListener("click", () => {
      const next = !toggle.classList.contains("on");
      patchRule(site.id, rule.id, { enabled: next }).then(() => {
        rule.enabled = next;
        paintToggle(next);
        stopShowing();
      }, saveFailed);
    });
    controls.appendChild(toggle);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "picked-icon-btn";
    removeBtn.textContent = "×";
    removeBtn.title = "Remove";
    removeBtn.setAttribute("aria-label", "Remove " + displayLabel(rule));
    removeBtn.addEventListener("click", () => {
      removeRule(site.id, rule.id).then(() => {
        stopShowing();
        renderCustomHides();
        showToast("Removed — it's back on the page");
      }, saveFailed);
    });
    controls.appendChild(removeBtn);

    row.appendChild(controls);
    return row;
  }

  function startRename(site, main, labelBtn, rule) {
    if (!labelBtn.isConnected) return;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "picked-input";
    input.maxLength = 200;
    input.value = displayLabel(rule);
    input.setAttribute("aria-label", "New name");
    main.replaceChild(input, labelBtn);
    input.focus();
    input.select();

    let done = false;
    function finish(commit) {
      if (done) return;
      done = true;
      const value = input.value.trim();
      if (commit && value && value !== displayLabel(rule)) {
        patchRule(site.id, rule.id, { customLabel: value }).then(() => {
          rule.customLabel = value;
          labelBtn.textContent = value;
        }, saveFailed);
      }
      if (input.isConnected) main.replaceChild(labelBtn, input);
      labelBtn.focus();
    }

    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(false); }
    });
  }

  /* ── Site tabs ──────────────────────────────────────── */

  function renderSiteSwitch() {
    siteSwitch.hidden = false;
    siteSwitch.textContent = "";
    for (const site of SITES) {
      const active = site === activeSite;
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "site-tab" + (active ? " active" : "") + (site.id === currentTabSiteId ? " here" : "");
      tab.dataset.site = site.id;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (site.id === currentTabSiteId) tab.title = "The site in your current tab";
      const dot = document.createElement("span");
      dot.className = "site-dot";
      dot.setAttribute("aria-hidden", "true");
      tab.append(dot, document.createTextNode(site.label));
      tab.addEventListener("click", () => {
        if (site !== activeSite) switchSite(site);
      });
      siteSwitch.appendChild(tab);
    }
  }

  // Tabs pattern: arrows move between sites (and switch to them), Tab leaves.
  siteSwitch.addEventListener("keydown", (ev) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(ev.key)) return;
    const i = SITES.indexOf(activeSite);
    let j = i;
    if (ev.key === "Home") j = 0;
    else if (ev.key === "End") j = SITES.length - 1;
    else j = (i + (ev.key === "ArrowRight" ? 1 : -1) + SITES.length) % SITES.length;
    ev.preventDefault();
    const site = SITES[j];
    switchSite(site).then(() => {
      const tab = siteSwitch.querySelector('[data-site="' + site.id + '"]');
      if (tab) tab.focus();
    });
  });

  /* ── Views ──────────────────────────────────────────── */

  function renderSite() {
    body.textContent = "";
    renderSiteSwitch();
    pauseWrap.hidden = false;

    const paused = isPaused();
    pointedAt = null;
    body.setAttribute("role", "tabpanel");
    body.setAttribute("aria-label", activeSite.label + " settings");
    renderNotice();

    levelButtons = unplugLevelButtons(activeSite, pickLevel);
    body.appendChild(levelButtons.root);

    if (activeSite.zones) {
      // One region at a time, chosen from the map. buildGroup is reused as-is
      // by handing it a zone shaped like a group.
      body.appendChild(buildZoneMap(activeSite));
      const zone = currentZone(activeSite);
      body.appendChild(buildGroup(activeSite, { name: zone.label, categories: zone.categories }));
    } else {
      for (const group of activeSite.groups) body.appendChild(buildGroup(activeSite, group));
    }
    // Nothing you change here would show while everything's showing.
    for (const el of body.querySelectorAll(".levels, .zonemap, .group")) el.inert = paused;

    if (activeSite.note) {
      const note = document.createElement("p");
      note.className = "note";
      note.textContent = activeSite.note;
      body.appendChild(note);
    }

    refreshCounts();
    renderCustomHides();
    updatePickBtn();
    startPauseClock();
  }

  // Problems with the tab itself go above everything else: Unplug not
  // running there yet (the page was open before it was installed or
  // updated), or another copy of Unplug running there too.
  function renderNotice() {
    const old = document.getElementById("notice");
    if (old) old.remove();
    if (!tabStatus || currentTabSiteId !== activeSite.id) return;

    let text = "";
    let action = null;
    if (!tabStatus.running) {
      text = "Unplug isn't running in this tab yet — the page was open before Unplug was installed or updated.";
      action = { label: "Reload tab", run: reloadTab };
    } else if (tabStatus.otherCopy) {
      text =
        "Another copy of Unplug is running in this tab, and the two overwrite each other — " +
        "so switching something here may seem to do nothing. Turn one of them off on your " +
        "browser's extensions page.";
    }
    if (!text) return;

    const box = document.createElement("div");
    box.id = "notice";
    box.className = "notice";
    box.setAttribute("role", "alert");
    const p = document.createElement("p");
    p.textContent = text;
    box.appendChild(p);
    if (action) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "notice-btn";
      btn.textContent = action.label;
      btn.addEventListener("click", action.run);
      box.appendChild(btn);
    }
    body.prepend(box);
  }

  function reloadTab() {
    browser.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => tabs.length && browser.tabs.reload(tabs[0].id))
      .then(() => window.close())
      .catch(() => showToast("Couldn't reload the tab — try reloading it yourself"));
  }

  // A host on a supported site's domain that Unplug doesn't run on - old
  // Reddit, YouTube Music - deserves a specific explanation, not "nothing to do".
  function relatedSite(host) {
    if (!host) return null;
    return (
      SITES.find((s) =>
        s.hosts.some((h) => {
          const base = h.replace(/^(www|m|mobile|new|sh)\./, "");
          return host === base || host.endsWith("." + base);
        })
      ) || null
    );
  }

  function renderUnsupported(tab) {
    customToken++; // cancel any custom-hides render still in flight
    body.textContent = "";
    levelButtons = null;
    body.removeAttribute("role");
    body.removeAttribute("aria-label");
    siteSwitch.hidden = true;
    pauseWrap.hidden = true; // pauses one site, and on this page there isn't one
    clearInterval(pauseTimer);
    setHeader(null, "Unplug");
    barSub.textContent = "Nothing to do on " + tab.host;

    const p = document.createElement("p");
    p.className = "note lead";
    if (tab.related && tab.host === "old.reddit.com") {
      p.textContent =
        "Old Reddit has its own layout, which Unplug doesn't support. It works on www.reddit.com.";
    } else if (tab.related) {
      p.textContent =
        "Unplug doesn't run on " + tab.host + " — only on " + tab.related.hosts[0] + ".";
    } else {
      p.textContent =
        "Unplug only touches " + siteListText("and") +
        ". Open one of them and this fills up with what it's hiding.";
    }

    const sites = document.createElement("div");
    sites.className = "sites";
    for (const site of SITES) {
      const data = overview[site.id];
      const disabled = unplugPauseInfo(data.pause, Date.now()).paused;
      const row = document.createElement("button");
      row.type = "button";
      row.className = "site-row";
      row.dataset.site = site.id;
      const dot = document.createElement("span");
      dot.className = "site-dot";
      dot.setAttribute("aria-hidden", "true");
      const count = document.createElement("span");
      count.className = "site-row-n";
      count.textContent = disabled ? "Paused" : unplugHiddenCount(site, data.values) + " hidden";
      row.append(dot, document.createTextNode(site.label), count);
      row.title = "See " + site.label + " settings";
      row.addEventListener("click", () => switchSite(site));
      sites.appendChild(row);
    }

    body.append(p, sites);
    pickBtn.disabled = true;
    pickLabel.textContent = "Open " + siteListText("or") + " to pick";
  }

  /* ── Site switching ─────────────────────────────────── */

  // Every site's settings and pause, for the overview shown on other pages.
  let overview = {};

  function loadSite(site) {
    return Promise.all([unplugLoadSite(site), browser.storage.local.get({ _zoneChoice: null, [UNPLUG_MIXES_KEY]: {} })]).then(
      ([data, extra]) => {
        zoneChoice = unplugIsPlainObject(extra._zoneChoice) ? extra._zoneChoice : null;
        mix = unplugCleanMix(site, extra[UNPLUG_MIXES_KEY]);
        settings = data.values;
        pauseValue = data.pause;
        peeks = data.peeks;
      }
    );
  }

  let switchToken = 0;

  function switchSite(site) {
    const token = ++switchToken;
    activeSite = site;
    return loadSite(site).then(() => {
      // Fast clicks across tabs: only the last one renders.
      if (token === switchToken) renderSite();
    }, cantRead);
  }

  // Without them there's nothing to show, and nothing that would be safe to
  // change. The pages themselves go by the defaults then.
  function cantRead(e) {
    console.error("Unplug couldn't read your settings.", e);
    body.textContent = "";
    pauseWrap.hidden = true;
    pickBtn.disabled = true;
    setHeader(null, "Can't read your settings");
    barSub.textContent = "Your browser didn't hand them over. Try restarting it.";
  }

  /* ── Picker ─────────────────────────────────────────── */

  function sendToActiveTab(message) {
    if (currentTabId === null) return Promise.resolve(undefined);
    return browser.tabs.sendMessage(currentTabId, message).catch(() => undefined);
  }

  function updatePickBtn() {
    let instead = "";
    if (currentTabSiteId !== activeSite.id) instead = "Switch to your " + activeSite.label + " tab to pick";
    else if (tabStatus && !tabStatus.running) instead = "Reload the tab to pick";
    // A pick made now wouldn't disappear until the pause ends.
    else if (isPaused()) instead = "Resume to pick";
    pickBtn.disabled = !!instead;
    pickLabel.textContent = instead || "Point at something to hide it";
  }

  pickBtn.addEventListener("click", () => {
    sendToActiveTab({ type: "unplug:enter-pick-mode" }).then((res) => {
      if (res && res.ok) window.close();
      else showToast("Couldn't start the picker — reload the page and try again");
    });
  });

  /* ── Settings page ───────────────────────────────────── */

  // Backup and restore live there too: Firefox closes a popup the moment a
  // file picker opens, so a restore button in here could never work.
  settingsBtn.addEventListener("click", () => {
    browser.runtime.openOptionsPage().then(
      () => window.close(),
      () => showToast("Couldn't open the settings page")
    );
  });

  let toastTimer = null;

  function showToast(msg) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }

  /* ── Init ───────────────────────────────────────────── */

  function detectTab() {
    return browser.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => {
        let host = "";
        try {
          host = new URL(tabs[0].url).hostname.toLowerCase();
        } catch (e) {
          host = ""; // no tab, no URL (no access), or an about: page
        }
        const site = host ? unplugSiteForHost(host) : null;
        return {
          id: tabs.length ? tabs[0].id : null,
          siteId: site ? site.id : null,
          host: host ? host.replace(/^www\./, "") : "this page",
          related: site ? null : relatedSite(host),
        };
      })
      .catch(() => ({ id: null, siteId: null, host: "this page", related: null }));
  }

  // Asks the content script in the tab how things are. No answer means it
  // isn't running there.
  function checkTab() {
    return sendToActiveTab({ type: "unplug:status" }).then((res) => {
      tabStatus = res && res.ok ? { running: true, otherCopy: !!res.otherCopy } : { running: false, otherCopy: false };
      renderNotice();
      updatePickBtn();
    });
  }

  function init() {
    // Leftover from an older popup that remembered the last tab but never
    // used it.
    browser.storage.local.remove("_activeTab");
    unplugMarkTestCopy(document.getElementById("dev-pill"));

    detectTab().then((tab) => {
      currentTabSiteId = tab.siteId;
      currentTabId = tab.id;
      if (tab.siteId) {
        const site = SITES.find((s) => s.id === tab.siteId);
        // The page usually answers in well under this, and then the counts
        // are there from the start instead of nudging the chips along later.
        const counted = Promise.race([connectToPage(site), new Promise((r) => setTimeout(r, 250))]);
        counted.then(() => switchSite(site)).then(checkTab);
        return;
      }
      // Every site's values, so the counts on the standby screen are real.
      Promise.all(SITES.map(unplugLoadSite)).then((all) => {
        SITES.forEach((site, i) => {
          overview[site.id] = all[i];
        });
        renderUnsupported(tab);
      }).catch(cantRead);
    });
  }

  init();
})();
