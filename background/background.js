/**
 * Unplug - Background Script
 *
 * Does what only a background script can: opens the welcome page after a first
 * install, tidies up after an update, and turns the toolbar icon gray in tabs
 * where Unplug is paused. It remembers nothing, so the browser is free to stop
 * it between events.
 *
 * Chrome runs this file as a service worker, Firefox as a background page.
 * manifest.json names it both ways, and each browser ignores the other's key.
 */

"use strict";

const api = typeof browser === "undefined" ? chrome : browser;

api.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    api.tabs.create({ url: api.runtime.getURL("options/options.html#welcome") });
  }
  // What older versions kept and nothing reads any more. The first is a score
  // for every YouTube channel the clickbait filter came across, up to 1.6: it
  // never changed what got dimmed, and names of channels somebody has seen
  // aren't Unplug's to keep. The others remembered where you were in the popup.
  if (details.reason === "update") {
    api.storage.local.remove(["_channelScores", "_zoneChoice", "_seenCustomIds", "_activeTab"]).catch(() => {});
    // Up to 1.6 the popup was a list of buttons. It explains itself, once.
    const [major, minor] = details.previousVersion.split(".").map(Number);
    if (major === 1 && minor < 7) api.storage.local.set({ _newLook: true }).catch(() => {});
  }
});

function iconPaths(name) {
  return {
    16: api.runtime.getURL("icons/" + name + "-16.png"),
    32: api.runtime.getURL("icons/" + name + "-32.png"),
  };
}

// Sent by lib/site-runtime.js when a pause starts or ends in its tab. An icon
// set for one tab lasts until that tab loads another page, which then reports
// for itself.
api.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== "unplug:paused" || !sender.tab) return;
  const tabId = sender.tab.id;
  const gone = () => {}; // the tab closed in the meantime
  api.action.setIcon({ tabId, path: iconPaths(msg.paused ? "paused" : "icon") }).catch(gone);
  api.action.setTitle({ tabId, title: msg.paused ? "Unplug (paused on this site)" : "Unplug" }).catch(gone);
});
