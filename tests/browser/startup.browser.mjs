/**
 * What happens before Unplug knows what you want: storage can take a while to
 * answer when the browser has only just started. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";

let unplug;
before(async () => {
  unplug = await startBrowser({ storageDelay: 1000 });
  await unplug.reset();
});
after(() => unplug.close());

const isOn = (key) => document.documentElement.getAttribute("data-unplug-" + key) === "true";
const isOff = (key) => document.documentElement.getAttribute("data-unplug-" + key) === "false";

// Each opens on the defaults, which hide things: that's fine, and saves the
// feed from flashing up. Going somewhere or pressing a button can't be undone.

test("a Short stays open if you allow Shorts", async () => {
  const page = await unplug.open("https://www.youtube.com/shorts/abc-DEF_123");
  assert.equal(await page.run(isOn, "hideShorts"), true);
  await page.until(isOff, "hideShorts");
  assert.equal(await page.run(() => location.pathname), "/shorts/abc-DEF_123");
});

test("autoplay isn't touched if you allow it", async () => {
  const page = await unplug.open("https://www.youtube.com/watch?v=search00001");
  assert.equal(await page.run(isOn, "hideAutoplay"), true);
  await page.until(isOff, "hideAutoplay");
  assert.equal(await page.run(() => window.autoplayPresses), 0);
});

test("X stays on For you if you allow it", async () => {
  const page = await unplug.open("https://x.com/home");
  assert.equal(await page.run(isOn, "xForceFollowing"), true);
  await page.until(isOff, "xForceFollowing");
  assert.deepEqual(await page.run(() => window.pressed), []);
});

test("LinkedIn's sort order isn't touched if you like it", async () => {
  const page = await unplug.open("https://www.linkedin.com/feed/");
  assert.equal(await page.run(isOn, "linkedinSortRecent"), true);
  await page.until(isOff, "linkedinSortRecent");
  assert.deepEqual(await page.run(() => window.pressed), []);
});
