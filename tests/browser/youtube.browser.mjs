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
  checkSwitches(unplug, "youtube", "content/unplug.css", [HOME, SEARCH, WATCH, "https://www.youtube.com/@bakery", "https://www.youtube.com/@bakery/videos"]));

test("the video gets the room the recommendations had, unless something else needs it", async () => {
  await unplug.reset("hideSidebar", "hideLiveChat", "hideMerch", "hideSponsored");
  const page = await unplug.open(WATCH);
  const wide = () => document.querySelector("#secondary").offsetWidth === 0 && document.querySelector("#movie_player").offsetWidth > 1000;
  const usual = () => document.querySelector("#secondary").offsetWidth === 370 && document.querySelector("#movie_player").offsetWidth < 720;
  await page.until(wide);

  // Live chat, or the shop that opens by itself when it's allowed to.
  for (const key of ["hideLiveChat", "hideMerch"]) {
    await unplug.set({ [key]: false });
    await page.until(usual);
    await unplug.set({ [key]: true });
    await page.until(wide);
  }

  await unplug.set({ hideSidebar: false });
  await page.until(usual);
  assert.ok(await page.run(() => document.querySelector("#related").checkVisibility()));

  // Allowed again before there's anything to show: YouTube fills the column
  // once it can be seen.
  await page.run(() => document.querySelector("#related").replaceChildren());
  await unplug.set({ hideSidebar: true });
  await page.until(wide);
  await unplug.set({ hideSidebar: false });
  await page.until(usual);
});

test("on the watch page YouTube is trying out, what's hidden takes its button and its panel along", async () => {
  await unplug.reset();
  const page = await unplug.open(WATCH + "&new");
  const look = () => page.run(() => {
    const seen = (css) => [...document.querySelectorAll(css)].filter((el) => el.checkVisibility());
    return {
      buttons: seen("yt-side-rail-view-model [role=tab]").map((b) => b.getAttribute("aria-label")).join(),
      beside: seen("#related, #chat, #panels > *").map((el) => el.getAttribute("target-id") || el.id).join(),
      column: document.querySelector("#secondary").offsetWidth,
      presses: window.presses,
    };
  });
  const becomes = async (want) => {
    const end = Date.now() + 4000;
    let now = await look();
    while (JSON.stringify(now) !== JSON.stringify(want) && Date.now() < end) {
      await settled(50);
      now = await look();
    }
    assert.deepEqual(now, want);
  };
  const press = (name) => page.click(`yt-side-rail-view-model [aria-label="${name}"]`);

  const all = { buttons: "More videos,Description,Comments,Live chat", beside: "related", column: 376, presses: 0 };
  await settled(300);
  await becomes(all); // nothing on, nothing touched

  await unplug.set({ hideSidebar: true });
  await becomes({ buttons: "Description,Comments,Live chat", beside: "", column: 0, presses: 0 });

  // The rest still opens there, and needs the room.
  await press("Comments");
  await becomes({ buttons: "Description,Comments,Live chat", beside: "engagement-panel-comments-section", column: 376, presses: 1 });

  // Hidden while open. With recommendations allowed, Unplug has to close it:
  // YouTube would keep the empty panel there.
  await unplug.set({ hideSidebar: false, hideComments: true });
  await becomes({ buttons: "More videos,Description,Live chat", beside: "", column: 376, presses: 2 });

  await press("Live chat");
  await becomes({ buttons: "More videos,Description,Live chat", beside: "chat", column: 376, presses: 3 });
  await unplug.set({ hideComments: false, hideLiveChat: true });
  await becomes({ buttons: "More videos,Description,Comments", beside: "", column: 376, presses: 4 });

  // The description opens from the title as well.
  await unplug.set({ hideLiveChat: false, hideDescription: true });
  await page.until(() => document.querySelector("yt-side-rail-view-model [aria-label='Live chat']").checkVisibility());
  await page.click("#title");
  await becomes({ buttons: "More videos,Comments,Live chat", beside: "", column: 376, presses: 5 });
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

// In a narrower window YouTube has a small sidebar, with nothing but icons.
test("a channel's Shorts tab goes, whatever Shorts are called", async () => {
  await unplug.reset("hideShorts");
  const page = await unplug.open("https://www.youtube.com/@bakery/videos");
  const isGone = (name) => !document.querySelector(`yt-tab-shape[tab-title="${name}"]`).checkVisibility();
  await page.until(isGone, "Shorts");
  await page.run(() => {
    document.querySelector('yt-tab-shape[tab-title="Shorts"]').setAttribute("tab-title", "ショート");
    const path = document.querySelector("ytd-guide-renderer path").outerHTML;
    document.querySelector("ytd-guide-renderer").outerHTML =
      `<ytd-mini-guide-entry-renderer><a aria-label="ショート" href="/shorts/"><svg>${path}</svg></a></ytd-mini-guide-entry-renderer>`;
  });
  await settled(300);
  assert.equal(await page.run(isGone, "ショート"), true);
  assert.equal(await page.run(isGone, "Videos"), false);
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

// What YouTube's server has done to more and more people since December 2026.
test("a Short that YouTube refuses to open in the normal player is opened there by its own app", async () => {
  await unplug.reset("hideShorts");
  const asked = (page, id) => page.asked.filter((url) => url.endsWith("/watch?v=" + id)).length;
  const plays = (id) => location.search === "?v=" + id && window.playing === id;

  const page = await unplug.open(SEARCH);
  await page.goto("https://www.youtube.com/shorts/refused0001");
  await page.until(plays, "refused0001");
  assert.equal(asked(page, "refused0001"), 1);

  // From then on it's the first thing to try, in other tabs too.
  await page.run(() => window.go("/shorts/refused0002"));
  await page.until(plays, "refused0002");
  const other = await unplug.open("https://www.youtube.com/shorts/refused0003");
  await other.until(plays, "refused0003");
  assert.equal(asked(page, "refused0002") + asked(other, "refused0003"), 0);

  // Going back leads to where you came from, not to the Shorts player.
  await page.run(() => history.back());
  await page.until(() => location.search === "?v=refused0001");
  await page.run(() => history.back());
  await page.until(() => location.pathname === "/results");
  await settled(300);
  assert.equal(await page.run(() => location.pathname), "/results");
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

test("calm titles are rewritten in place, and put back", async () => {
  await unplug.reset("calmTitles");
  const page = await unplug.open(SEARCH);
  const title = () => page.run(() => [...document.querySelectorAll("#video-title")][1].textContent);
  await page.until(() => ![...document.querySelectorAll("#video-title")][1].textContent.includes("YOU"));
  assert.equal(await title(), "You Won't Believe What Happened Next! (Gone Wrong)");
  await unplug.set({ calmTitles: false });
  await page.until(() => [...document.querySelectorAll("#video-title")][1].textContent === "YOU WON'T BELIEVE WHAT HAPPENED NEXT!!! (GONE WRONG)");
});

test("thumbnails become frames of the video where there are any, and come back", async () => {
  await unplug.reset("realFrames");
  const page = await unplug.open(SEARCH);
  const PICTURES = "ytd-search ytd-video-renderer ytd-thumbnail img[src]";
  const shown = (css) => [...document.querySelectorAll(css)].map((img) => img.src.replace(/^https:\/\/i\.ytimg\.com\/vi\/search0000|\.jpg(\?.*)?$/g, "") + " " + img.naturalWidth);
  const becomes = (...names) => page.until((css, all, fn) => {
    const now = (0, eval)(fn)(css);
    return now.join() === all.join();
  }, PICTURES, names, `(${shown})`);
  await becomes("1/hq720_2 1280", "2/hq2 480", "3/hq720 1280");

  // Another search: the same elements get other videos.
  await page.run((css) => {
    const [first, , third] = document.querySelectorAll(css);
    first.src = third.src;
    third.src = "https://i.ytimg.com/vi/search00001/hqdefault.jpg?sqp=x";
  }, PICTURES);
  await becomes("3/hq720 1280", "2/hq2 480", "1/hq2 480");
  assert.ok(page.asked.length < 20, page.asked.join("\n")); // it isn't going round in circles

  await unplug.set({ realFrames: false });
  await becomes("3/hq720 1280", "2/hq720 1280", "1/hqdefault 480");
  assert.deepEqual(page.errors, []);
});

test("the only pictures Unplug asks for are the ones it needs to judge", async () => {
  await unplug.reset("clickbaitFilter");
  const page = await unplug.open(SEARCH);
  await page.until(() => document.querySelector("[data-unplug-clickbait]"));
  await settled(300);
  // The page's own thumbnails have a ?sqp.
  const elsewhere = page.asked.filter((url) => !url.startsWith("https://www.youtube.com/") && !url.includes("?sqp="));
  assert.ok(elsewhere.every((url) => url.startsWith("https://i.ytimg.com/vi/")), elsewhere.join("\n"));
  // Nothing in a harmless title for a picture to settle.
  assert.ok(!elsewhere.some((url) => url.includes("search00001")), elsewhere.join("\n"));
});
