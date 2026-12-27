/**
 * YouTube, in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";
import { checkSwitches } from "./switches.mjs";

const HOME = "https://www.youtube.com/";
const SEARCH = "https://www.youtube.com/results?search_query=bread";
const WATCH = "https://www.youtube.com/watch?v=search00001";
const SHORT = "https://www.youtube.com/shorts/abc-DEF_123";

let unplug;
before(async () => { unplug = await startBrowser(); });
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("each switch hides its own things and nothing else", () =>
  checkSwitches(unplug, "youtube", "content/unplug.css", [HOME, SEARCH, WATCH, "https://www.youtube.com/@bakery/videos"]));

test("on the watch page YouTube is trying out, hidden panels are closed and lose their button", async () => {
  await unplug.reset();
  const page = await unplug.open(WATCH + "&new");
  const PANEL = { comments: "[target-id=engagement-panel-comments-section]", description: "[target-id=engagement-panel-structured-description]" };
  const look = () => page.run((panel) => {
    const isThere = (css) => { const el = document.querySelector(css); return !!el && el.checkVisibility(); };
    return {
      related: isThere("#related"), comments: isThere(panel.comments), description: isThere(panel.description),
      buttons: [...document.querySelectorAll("yt-side-rail-view-model [role=tab]")].filter((b) => b.checkVisibility()).map((b) => b.getAttribute("aria-label")),
      open: [...document.querySelectorAll("[visibility$=EXPANDED]")].map((p) => p.getAttribute("target-id")),
      presses: window.presses,
    };
  }, PANEL);
  const all = { related: true, comments: true, description: false, buttons: ["Description", "Comments"], open: ["engagement-panel-comments-section"], presses: 0 };
  await settled(300);
  assert.deepEqual(await look(), all, "nothing on, nothing touched");

  await unplug.set({ hideSidebar: true });
  await page.until(() => !document.querySelector("#related").checkVisibility());
  assert.deepEqual(await look(), { ...all, related: false });

  await unplug.set({ hideSidebar: false, hideComments: true });
  await page.until(() => !document.querySelector("[visibility$=EXPANDED]"));
  assert.deepEqual(await look(), { ...all, comments: false, buttons: ["Description"], open: [], presses: 1 });

  // The description opens from the title as well.
  await unplug.set({ hideComments: false, hideDescription: true });
  await page.until(() => document.querySelector("yt-side-rail-view-model [aria-label=Comments]").checkVisibility());
  await page.click("#title");
  await page.until(() => !document.querySelector("[visibility$=EXPANDED]") && window.presses === 2);
  assert.deepEqual(await look(), { ...all, comments: false, buttons: ["Comments"], open: [], presses: 2 });
});

test("a Short opens in the normal player, however it's reached", async () => {
  await unplug.reset("hideShorts");
  const page = await unplug.open(SHORT);
  await page.until(() => location.pathname === "/watch" && location.search === "?v=abc-DEF_123");

  // From inside YouTube the address changes without a page being loaded.
  await page.goto(SEARCH);
  await page.run(() => window.go("/shorts/xyz_98765-4"));
  await page.until(() => location.search === "?v=xyz_98765-4");

  // A channel's page of Shorts becomes its page of videos.
  await page.goto("https://www.youtube.com/@bakery/shorts");
  await page.until(() => location.pathname === "/@bakery/videos" && document.getElementById("channel-videos"));
});

test("a Short that YouTube sends back is left open, instead of going round and round", async () => {
  await unplug.reset("hideShorts");
  for (const id of ["sent-back01", "sent-back02"]) {
    const page = await unplug.open("https://www.youtube.com/shorts/" + id);
    await settled(1500);
    const loads = page.asked.filter((url) => url.includes(id)).length;
    assert.ok(loads <= 3, id + ": loaded " + loads + " pages in 1.5 s");
    assert.equal(await page.run(() => location.pathname), "/shorts/" + id);
  }
});

test("with Shorts allowed, a Short stays open", async () => {
  await unplug.reset();
  const page = await unplug.open(SHORT);
  await settled(500);
  assert.equal(await page.run(() => location.pathname), "/shorts/abc-DEF_123");
});

test("autoplay is switched off, not just hidden", async () => {
  await unplug.reset("hideAutoplay");
  const page = await unplug.open(WATCH);
  // The player ignores the first press.
  await page.until(() => document.querySelector(".ytp-autonav-toggle-button").getAttribute("aria-checked") === "false");
  assert.equal(await page.run(() => window.autoplayPresses), 2);
});

const LOUD = '[title^="YOU WON\'T"]';
const isDimmed = (css) => !!document.querySelector(css).closest("[data-unplug-clickbait]");

test("a tile that shows another video is looked at again", async () => {
  await unplug.reset("hideShorts", "clickbaitFilter");
  const page = await unplug.open(SEARCH);
  await page.until(isDimmed, LOUD);
  assert.equal(await page.run(isDimmed, "#first-video #video-title"), false);

  // Another search: YouTube puts new videos in the elements it has.
  await page.run((css) => {
    const fill = (link, id, title) => {
      link.href = "/watch?v=" + id;
      link.title = title;
      link.querySelector("yt-formatted-string").textContent = title;
    };
    const calm = document.querySelector("#first-video #video-title");
    const bait = document.querySelector(css);
    bait.id = "video-title";
    fill(bait, "other000001", "Rye bread, step by step");
    fill(calm, "other000002", "YOU WON'T BELIEVE THIS SECRET TRICK!!! (SHOCKING)");
    document.body.append(document.createElement("i"));
  }, LOUD);
  await page.until(() => document.querySelector("#first-video[data-unplug-clickbait]"));
  assert.equal(await page.run(() => document.querySelectorAll("[data-unplug-clickbait]").length), 1);
});

test("a dimmed video can be seen once the keyboard gets to it", async () => {
  await unplug.reset("clickbaitFilter");
  const page = await unplug.open(SEARCH);
  await page.until(isDimmed, LOUD);
  await page.run((css) => {
    const links = [...document.querySelectorAll("a[href]")];
    const first = document.querySelector(css).closest("ytd-video-renderer").querySelector("a[href]");
    links[links.indexOf(first) - 1].focus();
  }, LOUD);
  await page.press("Tab");
  await page.until((css) => getComputedStyle(document.querySelector(css).closest("[data-unplug-clickbait]")).opacity > 0.6, LOUD);
});

test("a harmless title isn't dimmed for who posted it", async () => {
  await unplug.reset("clickbaitFilter");
  // Nothing but clickbait from the channel that also has the harmless one.
  await unplug.set({ clickbaitSensitivity: "high", _channelScores: { "The Bakery": { total: 400, count: 5 } } });
  const page = await unplug.open(SEARCH);
  await page.until(isDimmed, LOUD);
  assert.equal(await page.run(isDimmed, "#first-video #video-title"), false);
});

test("the clickbait filter works without its memory of channels", async () => {
  await unplug.reset();
  const page = await unplug.open(SEARCH);
  await page.inside(() => {
    browser.storage.local.get = () => Promise.reject(new Error("The disk is gone"));
  });
  await unplug.set({ clickbaitFilter: true });
  await page.until(isDimmed, LOUD);
  await settled(2300); // it saves what it learned after two seconds
  assert.deepEqual(page.errors, []);
});

test("calm titles are rewritten in place, and put back", async () => {
  await unplug.reset("calmTitles");
  const page = await unplug.open(SEARCH);
  const title = () => page.run(() => [...document.querySelectorAll("#video-title")][1].textContent);
  await page.until(() => ![...document.querySelectorAll("#video-title")][1].textContent.includes("YOU"));
  assert.equal(await title(), "You Won't Believe What Happened Next! (Gone Wrong)");
  await unplug.set({ calmTitles: false });
  await page.until(() => [...document.querySelectorAll("#video-title")][1].textContent === "YOU WON'T BELIEVE WHAT HAPPENED NEXT!!! (GONE WRONG)");
});

test("the only pictures Unplug asks for are the ones it needs to judge", async () => {
  await unplug.reset("clickbaitFilter");
  const page = await unplug.open(SEARCH);
  await page.until(() => document.querySelector("[data-unplug-clickbait]"));
  await settled(300);
  const elsewhere = page.asked.filter((url) => !url.startsWith("https://www.youtube.com/"));
  assert.ok(elsewhere.every((url) => url.startsWith("https://i.ytimg.com/vi/")), elsewhere.join("\n"));
  // Nothing in a harmless title for a picture to settle.
  assert.ok(!elsewhere.some((url) => url.includes("search00001")), elsewhere.join("\n"));
});
