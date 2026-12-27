/**
 * The settings page: levels, backup and starting over. See driver.mjs.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { startBrowser } from "./driver.mjs";

const RULE = { id: "a", selector: "#filter-button", tier: 1, label: "Filters", enabled: true, createdAt: 1 };

let unplug;
let page; // the welcome page is the settings page
before(async () => {
  unplug = await startBrowser();
  page = unplug.welcome;
});
beforeEach(() => unplug.reset());
after(() => unplug.close());

const everything = () => page.run(() => browser.storage.local.get(null));
const says = (id, words) =>
  page.until(([i, w]) => document.getElementById(i).textContent.includes(w), [id, words]);

// Gives a file to the page as if it had been chosen in the dialog.
async function restore(contents) {
  const file = path.join(unplug.dir, "backup.json");
  fs.writeFileSync(file, contents);
  const { root } = await page.send("DOM.getDocument");
  const { nodeId } = await page.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#restore-file" });
  await page.send("DOM.setFileInputFiles", { nodeId, files: [file] });
}

const strictSites = (n) => document.querySelectorAll(".site-levels [data-level=strict][aria-pressed=true]").length === n;

test("a level is set for every site, or for one", async () => {
  await page.click("#all-sites [data-level=strict]");
  await page.until(strictSites, 4);
  assert.equal(await unplug.get("redditHideFeed"), true);
  await page.click(".site[data-site=reddit] [data-level=gentle]");
  await page.until(strictSites, 3);
  assert.equal(await unplug.get("redditHideFeed"), false);
  assert.equal(await unplug.get("hideFeed"), true);
});

test("pointing at a level shows on the plans what it would hide, and changes nothing", async () => {
  const hidden = () => [...document.querySelectorAll(".site")].map((site) => site.querySelectorAll(".plan .gone").length);
  await unplug.set({ hideComments: true }); // a mix of your own
  await page.until(() => document.querySelectorAll(".site[data-site=youtube] .plan .gone").length === 1);
  const before = await everything();
  await page.point(".site[data-site=youtube] [data-level=balanced]");
  const [youtube, ...others] = await page.run(hidden);
  assert.ok(youtube > 5, "only " + youtube);
  assert.deepEqual(others, [0, 0, 0]);
  await page.point("#all-sites [data-level=strict]");
  assert.ok((await page.run(hidden)).every((n) => n > 5));
  await page.point("h1");
  assert.deepEqual(await page.run(hidden), [1, 0, 0, 0]);
  assert.deepEqual(await everything(), before);
});

test("a page that's open goes by your level too, for a switch that isn't stored", async () => {
  await unplug.set({ _levels: { reddit: "gentle" }, redditHideTrending: true });
  const reddit = await unplug.open("https://www.reddit.com/r/bread/");
  const trending = (value) =>
    reddit.until((v) => document.documentElement.getAttribute("data-unplug-redditHideTrending") === v, value);
  await trending("true");
  await page.run(() => browser.storage.local.remove("redditHideTrending"));
  await trending("false"); // on by default, but not in Gentle
});

test("a restored backup can be undone", async () => {
  await unplug.set({ hideComments: true, _customHides: { youtube: [RULE] } });
  const before = await everything();
  await restore(JSON.stringify({ _app: "unplug", hideComments: false, hideFeed: true, _customHides: { youtube: [] } }));
  await says("backup-status", "Restored 2 settings for YouTube");
  assert.equal(await unplug.get("hideComments"), false);
  assert.deepEqual((await unplug.get("_customHides")).youtube, []);
  await page.click("#undo-restore");
  await says("backup-status", "back how it was");
  assert.deepEqual(await everything(), before);
});

test("a file that isn't a backup changes nothing", async () => {
  const before = await everything();
  await restore("not even JSON");
  await says("backup-status", "isn't a backup file");
  await restore('{"some": "other app"}');
  await says("backup-status", "doesn't contain any Unplug settings");
  assert.deepEqual(await everything(), before);
});

test("starting over takes two clicks, and can be undone", async () => {
  await unplug.set({ hideComments: true, _customHides: { youtube: [RULE] } });
  const before = await everything();
  await page.click("#reset-all");
  await says("reset-all", "Click again");
  assert.deepEqual(await everything(), before);
  await page.click("#reset-all");
  await says("reset-status", "back to Balanced");
  assert.equal(await unplug.get("hideComments"), false);
  assert.equal(await unplug.get("_customHides"), undefined);
  await page.click("#undo-reset");
  await says("reset-status", "back how it was");
  assert.deepEqual(await everything(), before);
  assert.deepEqual(page.errors, []);
});
