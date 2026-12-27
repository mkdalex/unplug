/**
 * Reddit, in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";
import { checkSwitches } from "./switches.mjs";

const HOME = "https://www.reddit.com/";
const COMMUNITY = "https://www.reddit.com/r/test/";
const POST = "https://www.reddit.com/r/test/comments/1/x/";

let unplug;
before(async () => { unplug = await startBrowser(); });
after(() => unplug.close());

test("each switch hides its own things and nothing else", () =>
  checkSwitches(unplug, "reddit", "content/reddit.css", [HOME, COMMUNITY, POST]));

test("hiding the home feed leaves the rest of Reddit alone", async () => {
  await unplug.reset("redditHideFeed");
  const page = await unplug.open(HOME);
  await page.until(() => !document.querySelector("shreddit-feed").checkVisibility());
  await page.until(() => document.querySelector("[data-unplug-card=reddit-home]"));

  // Into a community without loading a page: its posts show, the card goes.
  await page.run(() => window.go("/r/test/"));
  await page.until(() => document.querySelector("#in-a-community").checkVisibility());
  await page.until(() => ![...document.querySelectorAll("[data-unplug-card]")].some((card) => card.checkVisibility()));
  assert.deepEqual(page.errors, []);
});

test("the box on the empty home page searches, or goes straight to a community", async () => {
  await unplug.reset("redditHideFeed");
  const page = await unplug.open(HOME);
  const type = async (text) => {
    await page.until(() => document.querySelector("[data-unplug-card=reddit-home]"));
    await page.inside(() => {
      chrome.dom.openOrClosedShadowRoot(document.querySelector("[data-unplug-card=reddit-home]")).querySelector("input").focus();
    });
    await page.send("Input.insertText", { text });
    await page.press("Enter");
  };
  await type("r/AskHistorians");
  await page.until(() => location.pathname === "/r/AskHistorians/");
  await page.goto(HOME);
  await type("bread & butter");
  await page.until(() => location.pathname === "/search/" && location.search === "?q=bread%20%26%20butter");
});
