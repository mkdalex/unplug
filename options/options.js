/**
 * Unplug - Options page: back up, restore, reset.
 *
 * This lives in a tab rather than the popup because Firefox closes a popup
 * the moment a file picker opens, which made restoring from the popup
 * impossible there.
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

  try {
    $("version").textContent = "Unplug " + browser.runtime.getManifest().version;
  } catch (e) {
    /* not fatal */
  }

  /* ── Back up ── */

  $("download").addEventListener("click", () => {
    const status = $("download-status");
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
        setStatus(status, "Saved — settings for every site" + (rules ? " and " + plural(rules, "picked element", "picked elements") : "") + ".", "ok");
      })
      .catch(() => setStatus(status, "Couldn't create the backup.", "err"));
  });

  /* ── Restore ── */

  const fileInput = $("restore-file");
  $("restore").addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    const status = $("restore-status");

    if (file.size > MAX_FILE_BYTES) {
      setStatus(status, "That file is far too big to be an Unplug backup.", "err");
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
        return unplugRestoreBackup(data, unplugSelectorValidator());
      })
      .then((res) => {
        const parts = [];
        if (res.settings) parts.push(plural(res.settings, "setting", "settings"));
        if (res.rules) parts.push(plural(res.rules, "picked element", "picked elements"));
        const what = parts.length ? parts.join(" and ") : "an empty picked-elements list";
        setStatus(status, "Restored " + what + " for " + res.sites.join(", ") + ".", "ok");
        refreshChannelCount();
      })
      .catch((err) => {
        const msg =
          err && err.message === "not-json"
            ? "That isn't a backup file - it couldn't be read as JSON."
            : err && (err.message === "not-a-backup" || err.message === "nothing-to-restore")
              ? "That file doesn't contain any Unplug settings."
              : "Couldn't restore that file.";
        setStatus(status, msg, "err");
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
    browser.storage.local.remove("_channelScores").then(() => {
      setStatus($("channels-status"), "Forgotten.", "ok");
      refreshChannelCount();
    });
  });

  refreshChannelCount();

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
    browser.storage.local
      .set(patch)
      .then(() => browser.storage.local.remove(["_customHides", "_seenCustomIds", "_zoneChoice", UNPLUG_PEEKS_KEY]))
      .then(() => setStatus(status, "Done — every site is back to its defaults.", "ok"))
      .catch(() => setStatus(status, "Couldn't reset.", "err"));
  });
})();
