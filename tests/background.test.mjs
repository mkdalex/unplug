// The background script (background/background.js) and the manifest's files.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadScripts, plain, read, ROOT } from "./load.mjs";

const manifest = JSON.parse(read("manifest.json"));

function setup() {
  const calls = [];
  const listeners = {};
  const record = (name) => (arg) => {
    calls.push([name, plain(arg)]);
    return Promise.resolve();
  };
  const browser = {
    runtime: {
      getURL: (p) => "ext://" + p,
      onInstalled: { addListener: (f) => (listeners.installed = f) },
      onMessage: { addListener: (f) => (listeners.message = f) },
    },
    tabs: { create: record("tab") },
    action: { setIcon: record("icon"), setTitle: record("title") },
    storage: { local: { remove: record("remove"), set: record("set") } },
  };
  loadScripts([manifest.background.service_worker], { browser });
  return { calls, listeners };
}

test("every file the manifest names exists", () => {
  const files = [
    ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
    manifest.action.default_popup, manifest.options_ui.page,
    manifest.background.service_worker, ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap((b) => [...b.js, ...b.css]),
  ];
  for (const f of files) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

test("the popup and settings page only load files that exist", () => {
  for (const page of ["popup/popup.html", "options/options.html"]) {
    for (const [, ref] of read(page).matchAll(/(?:src|href)="([^"#:]+)"/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, path.dirname(page), ref)), `${page}: ${ref}`);
    }
  }
});

test("Chrome and Firefox run the same background script", () => {
  assert.deepEqual(manifest.background.scripts, [manifest.background.service_worker]);
});

test("the welcome page opens after installing, not after updating", () => {
  const { calls, listeners } = setup();
  listeners.installed({ reason: "update", previousVersion: "1.4.0" });
  listeners.installed({ reason: "browser_update" });
  assert.deepEqual(calls.filter(([name]) => name === "tab"), []);
  listeners.installed({ reason: "install" });
  assert.deepEqual(calls.filter(([name]) => name === "tab"), [["tab", { url: "ext://options/options.html#welcome" }]]);
});

test("an update forgets what older versions kept for nothing", () => {
  const { calls, listeners } = setup();
  listeners.installed({ reason: "update", previousVersion: "1.7.0" });
  assert.deepEqual(plain(calls), [["remove", ["_channelScores", "_zoneChoice", "_seenCustomIds", "_activeTab"]]]);
});

test("the popup explains its new look to people who knew the old one", () => {
  const isTold = (previousVersion) => {
    const { calls, listeners } = setup();
    listeners.installed({ reason: "update", previousVersion });
    return calls.some(([name, arg]) => name === "set" && arg._newLook === true);
  };
  assert.deepEqual(["1.4.0", "1.6.0", "1.7.0", "1.10.0", "2.0.0"].map(isTold), [true, true, false, false, false]);
});

test("the toolbar icon is gray only in the tab that's paused", () => {
  const { calls, listeners } = setup();
  listeners.message({ type: "unplug:paused", paused: true }, { tab: { id: 7 } });
  listeners.message({ type: "unplug:paused", paused: false }, { tab: { id: 7 } });
  const icons = calls.filter(([name]) => name === "icon").map(([, arg]) => arg);
  assert.deepEqual(icons.map((i) => [i.tabId, i.path[16]]), [[7, "ext://icons/paused-16.png"], [7, "ext://icons/icon-16.png"]]);
  for (const { path: p } of icons) for (const file of Object.values(p)) assert.ok(fs.existsSync(path.join(ROOT, file.slice(6))), file);

  const before = calls.length;
  listeners.message({ type: "unplug:paused", paused: true }, {}); // from the popup, not a tab
  listeners.message({ type: "something-else" }, { tab: { id: 7 } });
  listeners.message(null, { tab: { id: 7 } });
  assert.equal(calls.length, before);
});
