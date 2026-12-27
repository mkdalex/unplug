/**
 * LinkedIn, in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";
import { checkSwitches } from "./switches.mjs";

const FEED = "https://www.linkedin.com/feed/";

let unplug;
before(async () => { unplug = await startBrowser(); });
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("each switch hides its own things and nothing else", () =>
  checkSwitches(unplug, "linkedin", "content/linkedin.css", [FEED]));

test("the feed is switched to Recent, and the menu closed again", async () => {
  await unplug.reset("linkedinSortRecent");
  const page = await unplug.open(FEED);
  await page.until(() => document.getElementById("sort-value").textContent === "Recent");
  assert.equal(await page.run(() => !!document.getElementById("sort-menu")), false);
  // There's a "Recent" heading in the sidebar too.
  assert.ok(!(await page.run(() => window.pressed)).includes("recent-heading"));

  // Already how you like it: nothing to press.
  const before = await page.run(() => window.pressed.length);
  await page.run(() => void document.body.append(document.createElement("i")));
  await settled(300);
  assert.equal(await page.run(() => window.pressed.length), before);
});

test("hiding the feed leaves search and other pages alone", async () => {
  await unplug.reset("linkedinHideFeed");
  const page = await unplug.open(FEED);
  await page.until(() => !document.querySelector("[data-testid=mainFeed]").checkVisibility());
  await page.run(() => window.go("/search/results/all/"));
  await page.until(() => document.getElementById("results").checkVisibility());
  assert.deepEqual(page.errors, []);
});

test("only your own profile card is hidden, and only on the feed page", async () => {
  await unplug.reset("linkedinHideProfileCard");
  const page = await unplug.open("https://www.linkedin.com/in/someone-else/");
  await settled(300);
  assert.equal(await page.run(() => document.getElementById("someone").checkVisibility()), true);
  assert.equal(await page.run(() => document.querySelectorAll("[data-unplug-li-profilecard]").length), 0);
});

test("an ad on somebody's profile goes with its card, and nothing else does", async () => {
  await unplug.reset("linkedinHideAds");
  const page = await unplug.open("https://www.linkedin.com/in/someone-else/");
  await page.until(() => !document.querySelector("#profile-ad iframe").checkVisibility());
  await settled(200);
  const shown = await page.run(() => ["someone", "also-viewed", "profile-ad"].filter((id) => document.getElementById(id).checkVisibility()));
  assert.deepEqual(shown, ["someone", "also-viewed"]);
});
