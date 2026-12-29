/**
 * Unplug - Popup
 *
 * A plan of the page you're on (lib/plan.js), where every part that can be
 * hidden is a button. What a part is after gives it its colour, and the three
 * big switches above the plan take everything that's after the same thing off
 * the page at once.
 *
 * On one of the sites the page itself says how many of each thing it has, and
 * outlines them while you point at a switch (lib/show-me.js). So a part that
 * isn't on this very page looks pale, and the numbers are true.
 *
 * Everything about the switches - names, defaults, what they're after - comes
 * from lib/settings.js. This file draws it and saves what you change.
 */

(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const el = unplugMake;

  function button(cls, text, onClick) {
    const b = el("button", cls, text);
    b.addEventListener("click", onClick);
    return b;
  }

  // The tab the popup was opened on. `running` is null until it has answered.
  const tab = { id: null, site: null, host: "", path: "", related: null, access: null, allowed: true, running: null, otherCopy: false };

  // What the popup is showing, and what's stored about it.
  let site = UNPLUG_SITES[0];
  let page = unplugPlans(site).pages[0];
  let parts = [];
  let settings = {};
  let pauseValue = false;
  let peeks = {}; // setting key -> when its peek ends
  let mix = null; // your own settings for the site, set aside while a level is on
  let rules = []; // things you picked
  let newLook = false; // you knew the popup before 1.7 (background.js)

  const here = () => tab.site === site;
  // The plan is of the very page in the tab, not just of one like it.
  function onThisPage() {
    const at = unplugPlanAt(site, tab.path);
    return here() && at.exact && at.page === page;
  }

  /* ── How things stand ─────────────────────────────────── */

  const pauseInfo = () => unplugPauseInfo(pauseValue, Date.now());
  const peekLeft = (key) => (typeof peeks[key] === "number" ? Math.max(0, peeks[key] - Date.now()) : 0);
  const isGone = (key) => !!settings[key] && !peekLeft(key) && !pauseInfo().paused;

  // Inside a part that's gone: it went along.
  function isCovered(part) {
    for (let p = part.within; p; p = p.within) if (p.key && isGone(p.key)) return true;
    return false;
  }

  // How many of these there are on the page in the tab. Null when nobody can say.
  function countOf(keys) {
    if (!live || !here()) return null;
    const known = keys.filter((k) => k in live.counts);
    return known.length ? known.reduce((n, k) => n + live.counts[k], 0) : null;
  }

  const isAbsent = (key) => onThisPage() && countOf([key]) === 0;

  /* ── Changing them ────────────────────────────────────── */

  function saveFailed(e) {
    console.error("Unplug couldn't save.", e);
    toast("That couldn't be saved. Try again?");
  }

  // Shows the change straight away, and takes it back if it couldn't be kept.
  function save(patch) {
    const before = {};
    for (const key of Object.keys(patch)) before[key] = settings[key];
    Object.assign(settings, patch);
    paint();
    return browser.storage.local.set(patch).then(stopShowing, (e) => {
      Object.assign(settings, before);
      paint();
      saveFailed(e);
    });
  }

  // Hides these or brings them back. Either way that settles it, so a peek
  // that's still running is over.
  function flip(keys, hide) {
    const peeked = keys.filter(peekLeft);
    for (const key of peeked) delete peeks[key];
    return peeked.reduce(
      (before, key) => before.then(() => unplugSetPeek(key, 0)),
      save(Object.fromEntries(keys.map((key) => [key, hide])))
    ).catch(saveFailed);
  }

  /* ── The page, live ───────────────────────────────────── */

  let port = null;
  let live = null; // what the page says (lib/show-me.js), once it has answered

  // Resolves once the page has counted, or can't.
  function connect() {
    const block = browser.runtime.getManifest().content_scripts.find((c) => c.matches.some((m) => m.includes("//" + tab.site.hosts[0] + "/")));
    return fetch(browser.runtime.getURL(block.css[0]))
      .then((res) => res.text())
      .then(
        (css) =>
          new Promise((resolve) => {
            port = browser.tabs.connect(tab.id, { name: "unplug:popup" });
            port.onMessage.addListener((msg) => {
              live = msg;
              follow(msg.path);
              paint();
              resolve();
            });
            port.onDisconnect.addListener(() => {
              void browser.runtime.lastError; // nothing there to talk to: the notice says so
              port = live = null;
              paint();
              resolve();
            });
            port.postMessage({ selectors: unplugSelectorsFrom(css) });
          })
      )
      .catch((e) => console.error("Unplug couldn't count what's on the page.", e));
  }

  // The page can go somewhere else while the popup is open: LinkedIn sends you
  // on from /feed/, and YouTube starts the next video. The plan goes along, but
  // not if you've picked another one yourself.
  function follow(path) {
    if (path === tab.path) return;
    const was = here() && unplugPlanAt(site, tab.path).page === page;
    tab.path = path;
    const now = unplugPlanAt(site, path).page;
    if (!was || now === page) return;
    page = now;
    draw();
  }

  // Everything that can be pointed at: what to say about it, what to show.
  const about = new WeakMap(); // element -> { say: () => [name, text], show: () => message }
  let pointed = null;
  let showTimer = null;

  function pointAt(target) {
    const it = (target && about.get(target)) || null;
    if (it === pointed) return;
    pointed = it;
    paintSay();
    if (target && target.dataset.want) $("plan").dataset.only = target.dataset.want;
    else delete $("plan").dataset.only;
    clearTimeout(showTimer);
    if (!port || !here()) return;
    // A short wait, so that crossing the popup doesn't set the page flickering.
    showTimer = setTimeout(() => port && port.postMessage({ show: it ? it.show() : null }), it ? 180 : 60);
  }

  // After a click the page should show what the switch really does now, not
  // the outline. Pointing at it again brings that back.
  function stopShowing() {
    clearTimeout(showTimer);
    if (port) port.postMessage({ show: null });
  }

  for (const area of [$("main"), $("picked"), $("foot")]) {
    const under = (e) => e.target.closest("button.part, .want, .chip, .pick, .point");
    area.addEventListener("pointerover", (e) => pointAt(under(e)));
    area.addEventListener("pointerleave", () => pointAt(null));
    area.addEventListener("focusin", (e) => {
      if (e.target.matches(":focus-visible")) pointAt(under(e));
    });
    area.addEventListener("focusout", () => pointAt(null));
  }

  /* ── Drawing ──────────────────────────────────────────── */

  // Everything that depends on which site and which page.
  function draw() {
    pointed = null;
    delete $("plan").dataset.only;
    $("site-name").textContent = site.label;
    drawPages();
    drawPlan();
    drawWants();
    drawAlso();
    drawPicked();
    view(rules.length && !$("picked").hidden ? "picked" : "main");
    paint();
  }

  function drawPages() {
    const { pages } = unplugPlans(site);
    $("pages").hidden = pages.length < 2;
    $("pages").replaceChildren(
      ...pages.map((p) => {
        const b = button("", p.label, () => {
          page = p;
          draw();
          view("main");
          $("pages").children[pages.indexOf(p)].focus();
        });
        b.setAttribute("aria-pressed", String(p === page));
        return b;
      })
    );
  }

  function drawPlan() {
    parts = unplugPlanParts(site, page);
    const plan = unplugLayPlan(parts, (part) => {
      if (!part.key) return el("div", "", part.text);
      const { key } = part;
      const b = button("", part.text, () => flip([key], !isGone(key)));
      b.dataset.key = key;
      b.setAttribute("aria-label", "Hide " + part.name);
      about.set(b, { say: () => explain(key, part.holds), show: () => ({ keys: [key], as: part.wants }) });
      return b;
    });
    $("plan").replaceChildren(plan);
  }

  // Dragging across the plan does to every part on the way what a click on the
  // first one would: one sweep down a sidebar clears it.
  let sweep = null;
  const partAt = (e) => e.target.closest("button.part:enabled");

  $("plan").addEventListener("pointerdown", (e) => {
    const from = e.button === 0 ? partAt(e) : null;
    sweep = from && { from, hide: !isGone(from.dataset.key), far: false };
  });
  $("plan").addEventListener("pointerover", (e) => {
    const part = partAt(e);
    if (!sweep || !part || !(e.buttons & 1) || (part === sweep.from && !sweep.far)) return;
    const keys = [part, ...(sweep.far ? [] : [sweep.from])].map((b) => b.dataset.key);
    sweep.far = true;
    flip(keys.filter((key) => isGone(key) !== sweep.hide), sweep.hide);
  });
  // Letting go at the end of a sweep isn't a click. (Enter on a part is one
  // without a pointer: detail 0.)
  $("plan").addEventListener("click", (e) => {
    if (e.detail && sweep && sweep.far) e.stopPropagation();
  }, true);

  // What one switch does. The page's count goes first: if it found none here,
  // pointing at it won't show anything.
  // A feed can be made of a few pieces, but nobody would call that "3 here".
  function explain(key, isWhole) {
    const setting = site.settings.find((s) => s.key === key);
    if (lost().some((p) => p.key === key)) {
      return [setting.short + ", not found.", `If you can see it on the page, ${site.label} has changed.`];
    }
    const n = countOf([key]);
    const name = setting.short + (n === 0 ? ", none found here." : n > 1 && !isWhole ? ", " + n + " here." : ".");
    if (settings[key] && peekLeft(key)) {
      return [name, "Showing for " + Math.ceil(peekLeft(key) / 60000) + " more min, then hidden again."];
    }
    return [name, setting.hint || (isGone(key) ? "Click to bring back." : "Click to hide.")];
  }

  // Arrow keys go to the nearest part that way, as on a map: one that's
  // straight ahead if there is one, else the least far off to a side.
  $("plan").addEventListener("keydown", (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way || !e.target.matches("button.part")) return;
    e.preventDefault();
    const from = e.target.getBoundingClientRect();
    const apart = (a1, a2, b1, b2) => Math.max(0, b1 - a2, a1 - b2);
    let next = null;
    let least = [Infinity, Infinity];
    for (const b of $("plan").querySelectorAll("button.part:not([hidden])")) {
      const to = b.getBoundingClientRect();
      const x = to.left + to.width / 2 - from.left - from.width / 2;
      const y = to.top + to.height / 2 - from.top - from.height / 2;
      const ahead = x * way[0] + y * way[1];
      const aside = way[0] ? apart(from.top, from.bottom, to.top, to.bottom) : apart(from.left, from.right, to.left, to.right);
      const far = ahead + Math.abs(way[0] ? y : x) / 10;
      if (ahead > 1 && (aside < least[0] || (aside === least[0] && far < least[1]))) {
        next = b;
        least = [aside, far];
      }
    }
    if (next) next.focus();
  });

  /* ── The three big switches ───────────────────────────── */

  // Their switches on this plan, except what a hidden part took along.
  const after = (want) => [...new Set(parts.filter((p) => p.wants === want && !isCovered(p)).map((p) => p.key))];

  // What each took off, so that pressing it again gives back that and no more.
  const taken = new Map();

  function pressWant(want) {
    const id = [site.id, page.id, want].join();
    const keys = after(want);
    const showing = keys.filter((key) => !isGone(key));
    if (showing.length) {
      taken.set(id, showing);
      flip(showing, true);
      return;
    }
    const took = (taken.get(id) || []).filter(isGone);
    taken.delete(id);
    flip(took.length ? took : keys, false);
  }

  function drawWants() {
    $("wants").replaceChildren(
      ...UNPLUG_WANTS.filter((want) => parts.some((p) => p.wants === want)).map((want) => {
        const b = button("want " + want, "", () => pressWant(want));
        b.dataset.want = want;
        b.setAttribute("aria-label", "Hide what wants your " + want);
        b.append(el("span", "", want), el("b"));
        about.set(b, { say: () => explainWant(want), show: () => ({ keys: after(want), as: want }) });
        return b;
      })
    );
  }

  function standing(want) {
    const showing = after(want).filter((key) => !isGone(key));
    return { showing, present: showing.filter((key) => !isAbsent(key)).length };
  }

  function explainWant(want) {
    const { showing, present } = standing(want);
    const where = onThisPage() ? " here" : "";
    if (present) return ["", `${present} ${present === 1 ? "part" : "parts"}${where} ${present === 1 ? "wants" : "want"} your ${want}. Click to hide ${present === 1 ? "it" : "them all"}.`];
    if (showing.length) return ["", `Nothing here wants your ${want} right now. Click to keep it that way.`];
    return ["", `Nothing${where} wants your ${want} any more. Click to bring back what did.`];
  }

  /* ── Switches that aren't about a place ───────────────── */

  function drawAlso() {
    $("also").replaceChildren(
      ...unplugPlans(site).also.map((key) => {
        const setting = site.settings.find((s) => s.key === key);
        const chip = el("span", "chip");
        chip.dataset.key = key;
        chip.appendChild(button("switch", setting.short, () => flip([key], !settings[key])));
        // The clickbait filter comes with how strict it is.
        const strict = site.settings.find((s) => s.parent === key);
        if (strict) {
          chip.appendChild(
            button("strict", "", () => {
              const { options } = strict;
              save({ [strict.key]: options[(options.indexOf(settings[strict.key]) + 1) % options.length] });
            })
          ).dataset.key = strict.key;
        }
        about.set(chip, { say: () => explain(key), show: () => ({ keys: [key] }) });
        return chip;
      })
    );
  }

  /* ── Painting: everything that changes with the settings ─ */

  let nextTimer = null;

  function paint() {
    const pause = pauseInfo();
    document.body.classList.toggle("paused", pause.paused);

    for (const b of $("plan").querySelectorAll("button.part")) {
      const { key } = b.dataset;
      b.classList.toggle("gone", isGone(key));
      b.classList.toggle("pale", isAbsent(key));
      b.setAttribute("aria-pressed", String(isGone(key)));
      b.disabled = pause.paused;
    }
    parts.forEach((part, i) => ($("plan").firstChild.children[i].hidden = isCovered(part)));

    for (const b of $("wants").children) {
      const { showing, present } = standing(b.dataset.want);
      b.classList.toggle("gone", !showing.length);
      b.classList.toggle("pale", showing.length > 0 && !present);
      b.setAttribute("aria-pressed", String(!showing.length));
      b.lastChild.textContent = present || "";
      b.disabled = pause.paused;
    }

    for (const chip of $("also").children) {
      const on = !!settings[chip.dataset.key];
      const strict = chip.querySelector(".strict");
      chip.classList.toggle("on", on);
      chip.firstChild.setAttribute("aria-pressed", String(on));
      if (strict) {
        strict.hidden = !on;
        strict.textContent = settings[strict.dataset.key];
        strict.setAttribute("aria-label", "How strict: " + settings[strict.dataset.key] + ". Click to change.");
      }
      for (const b of chip.children) b.disabled = pause.paused;
    }

    const level = unplugLevelOf(site, settings);
    $("level").textContent = level ? UNPLUG_LEVELS.find((l) => l.id === level).label : "Yours";

    paintAsk();
    paintSay();
    paintPicked();
    paintFoot();
    paintNotice();

    // A pause or a peek ends by itself. The page keeps its own time.
    clearTimeout(nextTimer);
    const { nextChange } = unplugOverrides(site, pauseValue, peeks, Date.now());
    if (nextChange) nextTimer = setTimeout(paint, Math.min(nextChange - Date.now() + 50, 2 ** 31 - 1));
  }

  const clockTime = (time) => new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  function paintAsk() {
    const pause = pauseInfo();
    const who = onThisPage() ? "This page" : site.label;
    const something = [...$("wants").children].some((b) => standing(b.dataset.want).present);
    $("ask").textContent = pause.paused
      ? "Paused" + (pause.until ? " until " + clockTime(pause.until) : "") + ". Everything is showing."
      : something
        ? who + " wants your"
        : who + " wants nothing from you.";
  }

  function paintSay() {
    const missing = lost();
    if (!pointed && missing.length) {
      paintLost(missing);
      return;
    }
    const [name, text] = pointed && !pauseInfo().paused ? pointed.say() : ["", idle()];
    $("say").replaceChildren(...(name ? [el("b", "", name), " "] : []), text);
  }

  // Parts this page should have and Unplug can't find. Either they aren't
  // there for once or the site has changed: only somebody looking can tell.
  function lost() {
    if (!live || !live.settled || !onThisPage()) return [];
    return parts.filter((p) => p.key && !isCovered(p) && (live.broken.includes(p.key) || (p.expected && countOf([p.key]) === 0)));
  }

  function paintLost(missing) {
    const names = missing.map((p) => p.text);
    const all = names.join(" and ");
    // There's room for two lines.
    const text = `Not found: ${names.length < 3 && all.length < 40 ? all : `${names[0]} and ${names.length - 1} more`}.`;
    const it = missing.length > 1 ? "them" : "it";
    $("say").replaceChildren(el("b", "", text), ` If you can see ${it} on the page, ${site.label} has changed. `, button("report", "Report it", () => report(missing)));
  }

  // Opens GitHub's form, filled in. Nothing is sent until they send it there.
  function report(missing) {
    const names = missing.map((p) => p.text).join(", ");
    const body = [
      "I can see these on the page, but Unplug can't: " + names + ".",
      "",
      "",
      "---",
      "Unplug " + browser.runtime.getManifest().version + ", page language " + (live.lang || "unknown"),
      missing.map((p) => p.key).join(", "),
    ];
    const form = new URLSearchParams({ title: `${site.label}, ${page.label}: ${names} not found`, body: body.join("\n") });
    browser.tabs.create({ url: "https://github.com/mkdalex/unplug/issues/new?" + form }).then(() => window.close(), () => toast("Couldn't open GitHub."));
  }

  function idle() {
    if (pauseInfo().paused) return pauseInfo().until ? "What you've hidden goes away again by itself then." : "What you've hidden stays on show until you resume.";
    const total = live && here() ? live.total : 0;
    const count = total ? total + (total === 1 ? " thing is" : " things are") + " hidden on this page. " : "";
    return count + "Click a part to hide it, or drag across several. Click an outline to bring it back.";
  }

  /* ── Things you picked ────────────────────────────────── */

  let rows = [];

  function drawPicked() {
    const list = el("ul");
    rows = rules.map((rule) => {
      const row = unplugPickedRow(site, rule, {
        done(how) {
          stopShowing();
          if (how === "removed") {
            rules = rules.filter((r) => r !== rule);
            toast("Removed. It's back on the page.");
            draw();
          } else paint();
        },
        failed: saveFailed,
      });
      about.set(row.root, { say: () => ["", ""], show: () => ({ rule: rule.id }) });
      list.appendChild(row.root);
      return { rule, paint: row.paint };
    });
    const head = el("header");
    const title = el("h2", "", "Things you picked on " + site.label);
    title.id = "picked-title";
    head.append(title, button("", "Back", () => {
      view("main");
      $("picked-open").focus();
    }));
    $("picked").replaceChildren(head, list);
  }

  function paintPicked() {
    for (const row of rows) row.paint(live && here() ? live.rules[row.rule.id] ?? null : null);
  }

  $("picked-open").addEventListener("click", () => {
    const open = $("picked").hidden;
    view(open ? "picked" : "main");
    if (open) $("picked").querySelector("header button").focus();
  });

  /* ── The site's name opens a menu ─────────────────────── */

  function drawMenu() {
    const level = unplugLevelOf(site, settings);
    const levels = el("div", "levels");
    const yours = { id: "yours", label: "Yours", text: "The mix you put together. It's kept while you try the others." };
    for (const l of UNPLUG_LEVELS.concat(mix || !level ? yours : [])) {
      const b = button("", "", () => pickLevel(l.id));
      b.dataset.level = l.id;
      b.setAttribute("aria-pressed", String(l.id === (level || "yours")));
      b.append(el("b", "", l.label), el("span", "", l.text));
      levels.appendChild(b);
    }
    const others = el("div", "others");
    others.append(
      el("h2", "", "Other sites"),
      ...UNPLUG_SITES.filter((s) => s !== site).map((s) => {
        const b = button("", s.label, () => openSite(s).then(() => $("site").focus()));
        b.dataset.site = s.id;
        return b;
      })
    );
    $("menu").replaceChildren(
      el("h2", "", "How much to hide on " + site.label),
      levels,
      others,
      button("settings", "All settings and backup", openSettings)
    );
  }

  function openMenu(open) {
    if (open) drawMenu();
    $("menu").hidden = !open;
    $("site").setAttribute("aria-expanded", String(open));
  }

  $("site").addEventListener("click", () => openMenu($("menu").hidden));
  document.addEventListener("pointerdown", (e) => {
    if (!$("menu").hidden && !e.target.closest("#menu, #site")) openMenu(false);
  });
  // Escape closes what's open in the popup before it closes the popup.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const opener = !$("menu").hidden ? $("site") : !$("pause-for").hidden ? $("pause") : null;
    if (!opener) return;
    e.preventDefault();
    openMenu(false);
    askHowLong(false);
    opener.focus();
  });

  function pickLevel(level) {
    const wasYours = !unplugLevelOf(site, settings);
    openMenu(false);
    $("site").focus();
    unplugSetLevel(site, level)
      .then(load)
      .then((current) => {
        if (!current) return;
        draw();
        if (wasYours && level !== "yours") toast("Your own mix is kept under Yours.");
      })
      .catch(saveFailed);
  }

  // Backup and restore live there too: Firefox closes a popup the moment a
  // file picker opens, so a restore button in here could never work.
  function openSettings() {
    browser.runtime.openOptionsPage().then(
      () => window.close(),
      () => toast("Couldn't open the settings page.")
    );
  }

  /* ── The bottom row ───────────────────────────────────── */

  function paintFoot() {
    const { paused } = pauseInfo();
    $("pause").textContent = paused ? "Resume" : "Pause";
    $("picked-open").hidden = !rules.length;
    $("picked-open").textContent = rules.length + " picked";
    const instead = !here() ? "Open " + site.label + " to pick" : tab.running === false ? "Reload the tab to pick" : "";
    $("point").disabled = !!instead;
    $("point-text").textContent = instead || "Hide something else";
  }

  about.set($("point"), {
    say: () => ["Hide something else", "closes this. Then click whatever you want gone on the page itself."],
    show: () => null,
  });
  $("point").addEventListener("click", () => {
    tellTab({ type: "unplug:enter-pick-mode" }).then((res) => {
      if (res && res.ok) window.close();
      else toast("Couldn't start. Reload the page and try again.");
    });
  });

  // Everything on the site shows for a while, then goes back by itself. The
  // content script keeps its own timer, so closing the popup (or the browser)
  // doesn't matter, and none of your settings change.
  function setPause(minutes) {
    const paused = site;
    askHowLong(false);
    return unplugSetPause(paused, minutes).then((value) => {
      if (paused !== site) return;
      pauseValue = value;
      paint();
      $("pause").focus();
    }, saveFailed);
  }

  function askHowLong(open) {
    $("pause-for").hidden = !open;
    $("pause").setAttribute("aria-expanded", String(open));
  }

  $("pause").addEventListener("click", () => {
    if (pauseInfo().paused) {
      setPause(0);
      return;
    }
    askHowLong(true);
    $("pause-for").querySelector("button").focus();
  });
  for (const b of $("pause-for").querySelectorAll("[data-minutes]")) {
    b.addEventListener("click", () => setPause(b.dataset.minutes ? Number(b.dataset.minutes) : null));
  }
  $("pause-close").addEventListener("click", () => {
    askHowLong(false);
    $("pause").focus();
  });

  /* ── Something's wrong in the tab ─────────────────────── */

  // Unplug may not run there by itself, isn't running there yet (the page was
  // open before it was installed or updated), or another copy of it is running
  // there too.
  function paintNotice() {
    let text = "";
    let fix = null;
    if (here() && !tab.allowed) {
      // Pressing the button lets Unplug run, but only for that one page. It's
      // what Firefox does with a site that came with an update, without a word
      // to anybody, and what "On click" means in Chrome and Edge.
      text = "Your browser only lets Unplug run on " + site.label + " when you press its button.";
      fix = button("", "Always allow", allow);
    } else if (here() && tab.running === false) {
      text = "Unplug isn't running in this tab yet. The page was open before Unplug was installed or updated.";
      fix = button("", "Reload tab", reloadTab);
    } else if (here() && tab.otherCopy) {
      text = "Another copy of Unplug is running in this tab, and the two overwrite each other. So what you change here may seem to do nothing. Turn one of them off on your browser's extensions page.";
    } else if (here() && newLook) {
      text = "Unplug has a new look: this is a map of the page you're on. Click a part to hide it, and its outline to bring it back. Your settings are the same.";
      fix = button("", "Got it", () => {
        newLook = false;
        browser.storage.local.remove("_newLook").catch(() => {});
        paintNotice();
      });
    }
    $("ask").hidden = $("wants").hidden = !!text;
    if (!text) $("notice").hidden = true;
    if (!text || (!$("notice").hidden && $("notice").firstChild.textContent === text)) return;
    $("notice").replaceChildren(el("p", "", text), ...(fix ? [fix] : []));
    $("notice").hidden = false;
  }

  // The browser asks whether that's all right, and Firefox can do so behind
  // the popup, where nobody sees it (its bug 1798454). So the popup goes. This
  // page has Unplug already: pressing the button started it.
  function allow() {
    browser.permissions.request(tab.access);
    window.close();
  }

  function reloadTab() {
    browser.tabs.reload(tab.id).then(
      () => window.close(),
      () => toast("Couldn't reload the tab. Try reloading it yourself.")
    );
  }

  /* ── On any other page ────────────────────────────────── */

  function drawElsewhere(all) {
    const names = UNPLUG_SITES.map((s) => s.label);
    const list = names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
    const text =
      tab.host === "old.reddit.com"
        ? "Old Reddit has its own layout, which Unplug doesn't know. It works on www.reddit.com."
        : tab.related
          ? "Unplug doesn't run on " + tab.host + ", only on " + tab.related.hosts[0] + "."
          : "Nothing to hide on " + tab.host + ". Unplug only touches " + list + ".";
    const sites = el("div", "sites");
    UNPLUG_SITES.forEach((s, i) => {
      const { values, pause } = all[i];
      const paused = unplugPauseInfo(pause, Date.now()).paused;
      const b = button("", "", () => openSite(s));
      b.dataset.site = s.id;
      const name = el("span", "", s.label);
      name.appendChild(el("i", "", paused ? "Paused" : unplugHiddenCount(s, values) + " hidden"));
      b.append(unplugPicture(s, unplugPlans(s).pages[0], paused ? {} : values), name);
      sites.appendChild(b);
    });
    $("elsewhere").replaceChildren(el("p", "", text), sites, button("settings", "All settings and backup", openSettings));
    view("elsewhere");
  }

  // Without them there's nothing to show, and nothing that would be safe to
  // change. The pages themselves go by the defaults then.
  function cantRead(e) {
    console.error("Unplug couldn't read your settings.", e);
    $("elsewhere").replaceChildren(el("p", "", "Can't read your settings. Your browser didn't hand them over. Try restarting it."));
    view("elsewhere");
  }

  /* ── Getting around ───────────────────────────────────── */

  function view(which) {
    for (const id of ["main", "picked", "elsewhere"]) $(id).hidden = id !== which;
    $("foot").hidden = $("site").disabled = which === "elsewhere";
    $("picked-open").setAttribute("aria-expanded", String(which === "picked"));
  }

  // Reads what's stored about the site on show. False if that's another one
  // by the time it's in.
  function load() {
    const wanted = site;
    return Promise.all([unplugLoadSite(wanted), browser.storage.local.get({ [UNPLUG_MIXES_KEY]: {}, _customHides: {}, _newLook: false })]).then(([data, more]) => {
      if (wanted !== site) return false;
      settings = data.values;
      pauseValue = data.pause;
      peeks = data.peeks;
      mix = unplugCleanMix(site, more[UNPLUG_MIXES_KEY]);
      rules = unplugSanitizeRules(unplugIsPlainObject(more._customHides) ? more._customHides[site.id] : []);
      newLook = more._newLook;
      return true;
    });
  }

  function openSite(next) {
    openMenu(false);
    askHowLong(false);
    site = next;
    page = unplugPlanAt(site, here() ? tab.path : "").page;
    $("picked").hidden = true;
    return load().then((current) => current && draw(), cantRead);
  }

  function tellTab(message) {
    if (tab.id === null) return Promise.resolve(undefined);
    return browser.tabs.sendMessage(tab.id, message).catch(() => undefined);
  }

  let toastTimer = null;

  function toast(text) {
    $("toast").textContent = text;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2400);
  }

  // As tall as the browser lets it be (see popup.css), which it has usually
  // settled by now. It may start out tiny, though: a size nobody could use
  // isn't the one it ends up with.
  function fit() {
    if (innerHeight > 300 && innerHeight < 600) document.body.style.height = innerHeight + "px";
  }
  addEventListener("resize", fit);
  fit();

  /* ── Starting ─────────────────────────────────────────── */

  // An address on one of the sites' domains that Unplug doesn't run on - old
  // Reddit, YouTube Music - gets told so, rather than "nothing to hide".
  function relatedSite(host) {
    const base = (h) => h.replace(/^(www|m|mobile|new|sh)\./, "");
    return UNPLUG_SITES.find((s) => s.hosts.some((h) => host === base(h) || host.endsWith("." + base(h)))) || null;
  }

  function readTab() {
    return browser.tabs.query({ active: true, currentWindow: true }).then(
      ([current]) => {
        let url = null;
        try {
          url = new URL(current.url);
        } catch (e) {
          /* no tab, no address (no access), or an about: page */
        }
        const host = url ? url.hostname.toLowerCase() : "";
        tab.id = current ? current.id : null;
        tab.site = host ? unplugSiteForHost(host) : null;
        tab.host = host.replace(/^www\./, "") || "this page";
        tab.path = url ? url.pathname : "";
        tab.related = tab.site || !host ? null : relatedSite(host);
        tab.access = { origins: ["*://" + host + "/*"] };
      },
      () => (tab.host = "this page")
    );
  }

  // Asks the content script how things are: no answer means it isn't running.
  // And the browser whether it may run there by itself.
  function checkTab() {
    return Promise.all([tellTab({ type: "unplug:status" }), browser.permissions.contains(tab.access)]).then(([res, allowed]) => {
      tab.running = !!(res && res.ok);
      tab.otherCopy = !!(res && res.otherCopy);
      tab.allowed = allowed;
      paint();
    });
  }

  unplugMarkTestCopy($("test-copy"));
  readTab().then(() => {
    if (tab.site) {
      // The page usually answers in well under this, and then the counts are
      // there from the start instead of changing the colours a moment later.
      const counted = Promise.race([connect(), new Promise((r) => setTimeout(r, 250))]);
      return counted.then(() => openSite(tab.site)).then(checkTab);
    }
    return Promise.all(UNPLUG_SITES.map(unplugLoadSite)).then(drawElsewhere, cantRead);
  });
})();
