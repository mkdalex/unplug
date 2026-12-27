/**
 * Unplug - Settings Page
 *
 * Levels for every site, backup and restore, the clickbait filter's memory
 * and starting over - and, straight after installing, a short welcome.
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

  // "YouTube, Reddit, X and LinkedIn"
  const labels = UNPLUG_SITES.map((s) => s.label);
  const siteList = labels.length > 1 ? labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1] : labels[0];
  for (const el of document.querySelectorAll(".site-list")) el.textContent = siteList;

  $("version").textContent = "Unplug " + browser.runtime.getManifest().version;
  $("welcome-card").hidden = location.hash !== "#welcome";
  unplugMarkTestCopy($("dev-pill"));

  /* ── How much to hide ── */

  const allCards = UNPLUG_LEVELS.map((level) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "level-card";
    btn.dataset.level = level.id;
    const name = document.createElement("strong");
    name.textContent = level.label;
    const text = document.createElement("span");
    text.textContent = level.text;
    btn.append(name, text);
    btn.addEventListener("click", () => setLevel(UNPLUG_SITES, level.id));
    $("level-cards").appendChild(btn);
    return btn;
  });

  const rows = UNPLUG_SITES.map((site) => {
    const row = document.createElement("div");
    row.className = "level-row";
    const name = document.createElement("span");
    name.className = "level-site";
    name.dataset.site = site.id;
    const dot = document.createElement("span");
    dot.className = "site-dot";
    dot.setAttribute("aria-hidden", "true");
    name.append(dot, site.label);
    const count = document.createElement("span");
    count.className = "level-count";
    const buttons = unplugLevelButtons(site, (level) => setLevel([site], level));
    row.append(name, count, buttons.root);
    $("level-rows").appendChild(row);
    return { site, count, buttons };
  });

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
    ]).then(([all, d]) => {
      const levels = rows.map(({ site, count, buttons }, i) => {
        const level = unplugLevelOf(site, all[i].values);
        buttons.paint(level, !!unplugCleanMix(site, d[UNPLUG_MIXES_KEY]));
        count.textContent = unplugPauseInfo(all[i].pause, Date.now()).paused
          ? "Paused"
          : unplugHiddenCount(site, all[i].values) + " hidden";
        return level;
      });
      for (const btn of allCards) {
        btn.setAttribute("aria-pressed", String(levels.every((l) => l === btn.dataset.level)));
      }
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
            () => setStatus(status, "Everything's back how it was.", "ok"),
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
        setStatus(backupStatus, "Saved — settings for every site" + (rules ? " and " + plural(rules, "picked element", "picked elements") : "") + ".", "ok");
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
        setStatus(backupStatus, "Restored " + what + " for " + res.sites.join(", ") + ".", "ok");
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

  /* ── Clickbait filter memory ── */

  function refreshChannelCount() {
    browser.storage.local.get({ _channelScores: {} }).then((d) => {
      const n = unplugIsPlainObject(d._channelScores) ? Object.keys(d._channelScores).length : 0;
      $("channel-count").textContent = n
        ? "It's tracking " + plural(n, "channel", "channels") + " right now."
        : "Nothing is stored at the moment.";
      $("clear-channels").disabled = n === 0;
    });
  }

  $("clear-channels").addEventListener("click", () => {
    browser.storage.local.remove("_channelScores").then(() => setStatus($("channels-status"), "Forgotten.", "ok"));
  });

  /* ── Keeping up with changes made here, in the popup or on a page ── */

  let refreshTimer = null;

  function refresh() {
    refreshTimer = null;
    refreshLevels();
    refreshChannelCount();
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && !refreshTimer) refreshTimer = setTimeout(refresh, 50);
  });
  refresh();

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
    const gone = ["_customHides", "_seenCustomIds", "_zoneChoice", UNPLUG_PEEKS_KEY, UNPLUG_MIXES_KEY, UNPLUG_PICKED_KEY];
    undoably($("undo-reset"), status, () => browser.storage.local.set(patch).then(() => browser.storage.local.remove(gone)))
      .then(() => setStatus(status, "Done — every site is back to Balanced.", "ok"))
      .catch(() => setStatus(status, "Couldn't reset.", "err"));
  });
})();
