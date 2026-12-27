/**
 * "Point at something to hide it", in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { startBrowser } from "./driver.mjs";

const SEARCH = "https://www.youtube.com/results?search_query=bread";
const WATCH = "https://www.youtube.com/watch?v=search00001";

let unplug;
before(async () => { unplug = await startBrowser(); });
beforeEach(() => unplug.reset());
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// What Unplug has drawn over the page: runs where its scripts do.
function drawn() {
  const layers = [...document.querySelectorAll("div[data-unplug-ui]")].map((host) => chrome.dom.openOrClosedShadowRoot(host));
  const all = (css) => layers.flatMap((layer) => [...layer.querySelectorAll(css)]);
  const text = (css) => all(css).map((el) => el.textContent).join(" ");
  return {
    title: text(".what"),
    note: text(".note"),
    toast: text(".toast"),
    boxes: all(".box").filter((box) => box.style.display !== "none").length,
    rect: all(".toast button").map((b) => b.getBoundingClientRect()).map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))[0],
  };
}

async function start(page) {
  await page.run(() => {
    window.seen = [...document.body.querySelectorAll("*")].filter((el) => el.checkVisibility());
    window.describe = (el) => `${window.seen.indexOf(el)} <${el.localName}${el.id && "#" + el.id}> ${el.textContent.replace(/\s+/g, " ").trim().slice(0, 30)}`;
  });
  await unplug.tell({ type: "unplug:enter-pick-mode" });
  assert.match((await page.inside(drawn)).title, /Click what you want gone/);
}

const rules = async () => ((await unplug.get("_customHides")) || {}).youtube || [];

// What was there when the picker started and has gone since, outermost first.
const vanished = (page) =>
  page.run(() => window.seen.filter((el) => !el.checkVisibility() && el.parentElement.checkVisibility()).map(window.describe));
const matching = (page, css) => page.run((c) => window.seen.filter((el) => el.matches(c)).map(window.describe), css);

async function saved(page, howMany = 1) {
  for (let i = 0; i < 50 && (await rules()).length < howMany; i++) await settled(20);
  await page.until(() => document.getElementById("unplug-custom-style").textContent !== "");
  return (await rules()).at(-1);
}

// Each spot was wrong at one time: what's pointed at, the keys pressed before
// Enter, and everything that may go.
const SPOTS = [
  [SEARCH, "the Filters button", "#filter-button button", [], "#filter-button"],
  [SEARCH, "the microphone", "#voice-search-button button", [], "#voice-search-button"],
  [SEARCH, "a menu entry", "a[title=Subscriptions]", [], "a[title=Subscriptions]"],
  [SEARCH, "a menu's section", "ytd-guide-section-renderer h3", ["ArrowUp"], "ytd-guide-section-renderer:has(h3)"],
  [SEARCH, "a menu's section and the others like it", "ytd-guide-section-renderer h3", ["ArrowUp", "ArrowRight"], "ytd-guide-section-renderer"],
  [SEARCH, "a video's title", "#first-video #video-title", [], "ytd-item-section-renderer > div > ytd-video-renderer #video-title, ytd-shelf-renderer ytd-video-renderer #video-title"],
  [SEARCH, "a video's description", "#first-video .metadata-snippet-text", [], ".metadata-snippet-container"],
  [WATCH, "the Save button", "[aria-label='Save to playlist']", [], "#flexible-item-buttons yt-button-view-model"],
  [WATCH, "the video's title", "ytd-watch-metadata h1", [], "ytd-watch-metadata #title"],
  [WATCH, "the channel's picture", "ytd-watch-metadata #avatar", [], "ytd-video-owner-renderer > a"],
  [WATCH, "a comment", "#content-text", [], "ytd-comment-thread-renderer #content-text"],
];

for (const [address, what, spot, keys, gone] of SPOTS) {
  test("hides just " + what, async () => {
    const page = await unplug.open(address);
    await start(page);
    await page.click(spot);
    for (const key of keys) await page.press(key);
    const promised = (await page.inside(drawn)).boxes;
    await page.press("Enter");
    await saved(page);
    const expected = await matching(page, gone);
    assert.ok(expected.length > 0, "the stand-in page has no " + gone);
    assert.deepEqual(await vanished(page), expected);
    // Everything that went was outlined first, as far as it was on screen.
    assert.ok(promised >= 1 && promised <= expected.length, `${promised} outlined, ${expected.length} gone`);

    // It's still gone on the next page load, before the site has finished.
    await page.reload();
    await page.until((c) => ![...document.querySelectorAll(c)].some((el) => el.checkVisibility()), gone);
    assert.deepEqual(page.errors, []);
  });
}

test("bigger and smaller", async () => {
  const page = await unplug.open(SEARCH);
  await start(page);
  await page.click("#first-video .metadata-snippet-text");
  const { title } = await page.inside(drawn);
  await page.press("ArrowUp");
  assert.notEqual((await page.inside(drawn)).title, title);
  await page.press("ArrowDown");
  assert.equal((await page.inside(drawn)).title, title);
});

test("Undo brings it back, and only a real click counts", async () => {
  const page = await unplug.open(SEARCH);
  await start(page);
  await page.click("#filter-button button");
  await page.press("Enter");
  await saved(page);
  const { toast, rect } = await page.inside(drawn);
  assert.match(toast, /Hid “Filters”/);
  assert.equal(await page.run(() => document.querySelector("#filter-button").checkVisibility()), false);
  await page.click(rect);
  await page.until(() => document.querySelector("#filter-button").checkVisibility());
  assert.deepEqual(await rules(), []);
});

test("Esc leaves everything as it was", async () => {
  const page = await unplug.open(SEARCH);
  await page.run(() => {
    window.clicks = 0;
    document.querySelector("#filter-button button").addEventListener("click", () => window.clicks++);
  });
  await start(page);
  await page.click("#filter-button button");
  assert.equal(await page.run(() => window.clicks), 0, "the click that chose it didn't reach the site");
  await page.press("Escape");
  assert.deepEqual(await page.inside(drawn), { title: "", note: "", toast: "", boxes: 0 });
  await page.click("#filter-button button");
  assert.equal(await page.run(() => window.clicks), 1);
  assert.deepEqual(await rules(), []);
});

test("the page can't pick or confirm anything by itself", async () => {
  const page = await unplug.open(SEARCH);
  await start(page);
  const pretend = () => {
    const button = document.querySelector("#filter-button button");
    const { left, top } = button.getBoundingClientRect();
    for (const type of ["pointermove", "click"]) button.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: left + 5, clientY: top + 5 }));
    button.click();
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  };
  await page.run(pretend);
  assert.match((await page.inside(drawn)).title, /Click what you want gone/);

  // Nor once you've chosen something. And its own UI is out of the page's reach.
  await page.click("#filter-button button");
  await page.run(pretend);
  assert.equal(await page.run(() => [...document.querySelectorAll("[data-unplug-ui]")].some((el) => el.shadowRoot)), false);
  await settled(200);
  assert.deepEqual(await rules(), []);
});

test("says so when it can't save", async () => {
  const page = await unplug.open(SEARCH);
  await page.inside(() => {
    browser.storage.local.set = () => Promise.reject(new Error("The disk is full"));
  });
  await start(page);
  await page.click("#filter-button button");
  await page.press("Enter");
  await page.until(() => document.querySelector("div[data-unplug-ui]"));
  assert.match((await page.inside(drawn)).toast, /couldn't be saved/);
  assert.equal(await page.run(() => document.querySelector("#filter-button").checkVisibility()), true);
});

test("a bad rule only loses itself, and can't reach the rest of the page", async () => {
  const rule = (id, selector) => ({ id, selector, tier: 1, label: id, enabled: true, createdAt: 1 });
  await unplug.set({
    _customHides: { youtube: [rule("broken", "ytd-thing[unclosed"), rule("greedy", "x), html, :is(y"), rule("good", "#filter-button")] },
  });
  const page = await unplug.open(SEARCH);
  await page.until(() => !document.querySelector("#filter-button").checkVisibility());
  assert.equal(await page.run(() => document.querySelector("#first-video").checkVisibility()), true);
});
