/**
 * Unplug - Settings Page
 *
 * Levels for every site, with a plan (lib/plan.js) of what each one leaves of
 * it, backup and restore, and starting over. Straight after installing, a
 * welcome as well.
 *
 * Backup and restore live in a tab rather than the popup because Firefox
 * closes a popup the moment a file picker opens.
 */

(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const MAX_FILE_BYTES = 5 * 1024 * 1024;

  function setStatus(el, text, kind) {
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }

  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  }

  $("version").textContent = "Unplug " + browser.runtime.getManifest().version;
  unplugMarkTestCopy($("test-copy"));

  /* ── Welcome ── */

  if (location.hash === "#welcome") {
    const [youtube] = UNPLUG_SITES;
    const [watching] = unplugPlans(youtube).pages;
    $("before").prepend(unplugPicture(youtube, watching, {}, true));
    $("after").prepend(unplugPicture(youtube, watching, unplugDefaults(youtube), true));
    $("welcome-card").hidden = false;
  }

  /* ── How much to hide ── */

  const YOURS = { id: "yours", label: "Yours", text: "The mix you put together yourself. It's kept while you try the others." };

  let trying = null; // { sites, level } while the pointer is on a level

  function levelButton(sites, level, ...content) {
    const b = unplugMake("button");
    b.dataset.level = level.id;
    b.append(...content);
    b.addEventListener("click", () => setLevel(sites, level.id));
    // The plans show what a level would do before you choose it.
    const tryOut = (on) => () => {
      trying = on ? { sites, level: level.id } : null;
      drawPlans();
    };
    b.addEventListener("pointerenter", tryOut(true));
    b.addEventListener("pointerleave", tryOut(false));
    b.addEventListener("focus", () => b.matches(":focus-visible") && tryOut(true)());
    b.addEventListener("blur", tryOut(false));
    return b;
  }

  const forAll = UNPLUG_LEVELS.map((level) =>
    levelButton(UNPLUG_SITES, level, unplugMake("strong", "", level.label), unplugMake("span", "", level.text))
  );
  $("all-sites").append(...forAll);

  const cards = UNPLUG_SITES.map((site) => {
    const root = unplugMake("div", "site");
    root.dataset.site = site.id;
    const count = unplugMake("p", "site-count");
    const plan = unplugMake("div");
    const levels = unplugMake("div", "site-levels");
    levels.setAttribute("role", "group");
    levels.setAttribute("aria-label", "How much to hide on " + site.label);
    const buttons = UNPLUG_LEVELS.concat(YOURS).map((level) => {
      const b = levelButton([site], level, level.label);
      b.title = level.text;
      return b;
    });
    levels.append(...buttons);
    root.append(unplugMake("h3", "", site.label), count, plan, levels);
    $("sites").appendChild(root);
    return { site, count, plan, buttons, values: {}, mix: null, paused: false };
  });

  function drawPlans() {
    for (const card of cards) {
      const { site, values, mix, paused } = card;
      const level = trying && trying.sites.includes(site) ? trying.level : null;
      const shown = !level ? (paused ? {} : values) : level === "yours" ? mix || values : unplugLevelValues(site, level);
      card.plan.replaceChildren(unplugPicture(site, unplugPlans(site).pages[0], shown));
    }
  }

  function setLevel(sites, level) {
    // One after another: each site's change also updates the mixes they share.
    // The buttons light up through the storage listener below.
    sites
      .reduce((before, site) => before.then(() => unplugSetLevel(site, level)), Promise.resolve())
      .then(
        () => setStatus($("levels-status"), ""),
        () => setStatus($("levels-status"), "Couldn't change that. Try again?", "err")
      );
  }

  function refreshLevels() {
    return Promise.all([
      Promise.all(UNPLUG_SITES.map(unplugLoadSite)),
      browser.storage.local.get({ [UNPLUG_MIXES_KEY]: {} }),
    ]).then(([all, stored]) => {
      const levels = cards.map((card, i) => {
        const { site, count, buttons } = card;
        const { values, pause } = all[i];
        const level = unplugLevelOf(site, values) || "yours";
        Object.assign(card, { values, mix: unplugCleanMix(site, stored[UNPLUG_MIXES_KEY]), paused: unplugPauseInfo(pause, Date.now()).paused });
        count.textContent = card.paused ? "Paused" : unplugHiddenCount(site, values) + " hidden";
        for (const b of buttons) {
          b.setAttribute("aria-pressed", String(b.dataset.level === level));
          if (b.dataset.level === "yours") b.hidden = level !== "yours" && !card.mix;
        }
        return level;
      });
      for (const b of forAll) b.setAttribute("aria-pressed", String(levels.every((l) => l === b.dataset.level)));
      drawPlans();
    });
  }

  /* ── Undo ── */
  //
  // Restoring a file and starting over both replace things nobody has another
  // copy of. What was there before is kept for as long as this page is open.

  function undoably(button, status, change) {
    return browser.storage.local.get(null).then((before) =>
      change().then((result) => {
        button.hidden = false;
        button.onclick = () => {
          button.hidden = true;
          putBack(before).then(
            () => setStatus(status, "Everything's back how it was."),
            () => setStatus(status, "Couldn't undo that.", "err")
          );
        };
        return result;
      })
    );
  }

  // First what was there, then away with what wasn't: stopping halfway loses
  // nothing.
  function putBack(before) {
    const area = browser.storage.local;
    return area
      .set(before)
      .then(() => area.get(null))
      .then((now) => area.remove(Object.keys(now).filter((k) => !(k in before))));
  }

  /* ── Back up ── */

  const backupStatus = $("backup-status");

  $("download").addEventListener("click", () => {
    unplugBuildBackup()
      .then((data) => {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "unplug-backup-" + new Date().toISOString().slice(0, 10) + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        const rules = Object.values(data._customHides).reduce((n, list) => n + list.length, 0);
        setStatus(backupStatus, "Saved — settings for every site" + (rules ? " and " + plural(rules, "picked element", "picked elements") : "") + ".");
      })
      .catch(() => setStatus(backupStatus, "Couldn't create the backup.", "err"));
  });

  /* ── Restore ── */

  const fileInput = $("restore-file");
  $("restore").addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setStatus(backupStatus, "That file is far too big to be an Unplug backup.", "err");
      return;
    }

    file
      .text()
      .then((text) => {
        let data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          throw new Error("not-json");
        }
        return undoably($("undo-restore"), backupStatus, () => unplugRestoreBackup(data, unplugSelectorValidator()));
      })
      .then((res) => {
        const parts = [];
        if (res.settings) parts.push(plural(res.settings, "setting", "settings"));
        if (res.rules) parts.push(plural(res.rules, "picked element", "picked elements"));
        const what = parts.length ? parts.join(" and ") : "an empty picked-elements list";
        setStatus(backupStatus, "Restored " + what + " for " + res.sites.join(", ") + ".");
      })
      .catch((err) => {
        const msg =
          err && err.message === "not-json"
            ? "That isn't a backup file - it couldn't be read as JSON."
            : err && (err.message === "not-a-backup" || err.message === "nothing-to-restore")
              ? "That file doesn't contain any Unplug settings."
              : "Couldn't restore that file.";
        setStatus(backupStatus, msg, "err");
      });
  });

  /* ── Keeping up with changes made here, in the popup or on a page ── */

  let refreshTimer = null;

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      refreshLevels();
    }, 50);
  });
  refreshLevels();

  /* ── Start over ── */

  const resetBtn = $("reset-all");
  let resetTimer = null;

  function disarm() {
    clearTimeout(resetTimer);
    resetTimer = null;
    resetBtn.classList.remove("armed");
    resetBtn.textContent = "Reset everything";
  }

  resetBtn.addEventListener("click", () => {
    const status = $("reset-status");
    if (!resetTimer) {
      resetBtn.classList.add("armed");
      resetBtn.textContent = "Click again to reset everything";
      resetTimer = setTimeout(disarm, 5000);
      return;
    }
    disarm();
    const patch = {};
    for (const site of UNPLUG_SITES) {
      Object.assign(patch, unplugDefaults(site));
      patch[site.disabledKey] = false;
      patch[site.savedKey] = null;
    }
    const gone = ["_customHides", UNPLUG_PEEKS_KEY, UNPLUG_MIXES_KEY, UNPLUG_PICKED_KEY];
    undoably($("undo-reset"), status, () => browser.storage.local.set(patch).then(() => browser.storage.local.remove(gone)))
      .then(() => setStatus(status, "Done — every site is back to Balanced."))
      .catch(() => setStatus(status, "Couldn't reset.", "err"));
  });
})();
