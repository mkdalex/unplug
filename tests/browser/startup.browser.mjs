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

// Everything a switch has been set to, from the very start of the page.
function record(attribute) {
  window.had = [];
  const note = () => {
    const value = document.documentElement && document.documentElement.getAttribute(attribute);
    if (value && value !== window.had.at(-1)) window.had.push(value);
  };
  new MutationObserver(note).observe(document, { attributes: true, childList: true, subtree: true });
  note();
}

// Opens a page and waits for the settings to be in. Until then it goes by the
// defaults, which hide things: that's fine, and saves the feed from flashing up.
// Going somewhere or pressing a button can't be undone.
async function open(address, key) {
  const page = await unplug.open(address);
  await page.early(record, "data-unplug-" + key);
  await page.goto(address);
  await page.until(() => window.had.at(-1) === "false");
  assert.deepEqual(await page.run(() => window.had), ["true", "false"]);
  return page;
}

test("a Short stays open if you allow Shorts", async () => {
  const page = await open("https://www.youtube.com/shorts/abc-DEF_123", "hideShorts");
  assert.equal(await page.run(() => location.pathname), "/shorts/abc-DEF_123");
});

test("autoplay isn't touched if you allow it", async () => {
  const page = await open("https://www.youtube.com/watch?v=search00001", "hideAutoplay");
  assert.equal(await page.run(() => window.autoplayPresses), 0);
});

test("X stays on For you if you allow it", async () => {
  const page = await open("https://x.com/home", "xForceFollowing");
  assert.deepEqual(await page.run(() => window.pressed), []);
});

test("LinkedIn's sort order isn't touched if you like it", async () => {
  const page = await open("https://www.linkedin.com/feed/", "linkedinSortRecent");
  assert.deepEqual(await page.run(() => window.pressed), []);
});
