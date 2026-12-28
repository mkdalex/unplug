/**
 * "Point at something to hide it", in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { startBrowser } from "./driver.mjs";

const SEARCH = "https://www.youtube.com/results?search_query=bread";
const WATCH = "https://www.youtube.com/watch?v=search00001";
const LINKEDIN = "https://www.linkedin.com/feed/foryou/";

let unplug;
before(async () => { unplug = await startBrowser(); });
beforeEach(() => unplug.reset());
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// What Unplug has drawn over the page: runs where its scripts do.
function drawn() {
  const layers = [...document.querySelectorAll("div[data-unplug-ui]")].map((host) => host.openOrClosedShadowRoot || chrome.dom.openOrClosedShadowRoot(host));
  const all = (css) => layers.flatMap((layer) => [...layer.querySelectorAll(css)]);
  const text = (css) => all(css).map((el) => el.textContent).join(" ");
  return {
    title: text(".what"),
    note: text(".note"),
    toast: text(".toast"),
    boxes: all(".box").filter((box) => box.style.display !== "none").length,
    height: Math.max(0, ...all(".box").map((box) => box.offsetHeight)),
    width: Math.max(0, ...all(".box").map((box) => box.offsetWidth)),
    rect: all(".toast button").map((b) => b.getBoundingClientRect()).map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))[0],
  };
}

async function start(page) {
  // The defaults hide a few things until your settings are in.
  await page.until(() => !document.documentElement.matches('[data-unplug-hideShorts="true"]'));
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

// Started from the popup, as people do: that's how the picker gets to know what
// Unplug's own switches hide.
async function startFromPopup(address, ...off) {
  await unplug.set(Object.fromEntries(off.map((key) => [key, false])));
  const page = await unplug.open(address);
  const popup = await unplug.popup(page);
  await popup.click("#point");
  await page.until(() => document.querySelector("div[data-unplug-ui]"));
  return page;
}

// What's pointed at, the switch it should find, and what the bar says first.
const KNOWN = [
  [WATCH, "the Subscribe button", "#subscribe-button button", "hideSubscribeBtn", "Hide “Subscribe”?"],
  [SEARCH, "a Short among the results, by its title", "ytd-video-renderer[data-hidden-by=hideShorts] #video-title", "hideShorts", "Hide “Shorts”?"],
  ["https://www.reddit.com/", "an ad, by its title", "shreddit-post[data-hidden-by=redditHideAds] a", "redditHideAds", "Hide “Promoted posts”?"],
  ["https://x.com/home", "an ad on the older X", "[data-hidden-by=xHideAds] article div", "xHideAds", "Hide “Promoted posts”?"],
  ["https://x.com/home?new", "an ad on the rebuilt X", "[data-hidden-by=xHideAds] article div", "xHideAds", "Hide “Promoted posts”?"],
  ["https://x.com/bob/status/200?new", "a reply on the rebuilt X", "li[data-index='3'] article div", "xHideReplies", "Hide “Replies”?"],
  ["https://x.com/home?new", "a box, by its title", "#who-to-follow h2", "xHideWhoToFollow", "Hide “Who to follow”?"],
  ["https://x.com/home?new", "one of two such boxes", "#happening h2", "xHideTrending", "Hide “Trending”?"],
  ["https://www.linkedin.com/feed/", "an ad, by a line in it", "[data-hidden-by~=linkedinHidePromoted] [data-testid=expandable-text-box]", "linkedinHidePromoted", "Hide “Promoted posts”?"],
  [LINKEDIN, "your card, by the line under your name", "[data-hidden-by=linkedinHideProfileCard] a + p", "linkedinHideProfileCard", "Hide “Profile card”?"],
];

for (const [address, what, spot, key, title] of KNOWN) {
  test("pointing at something Unplug has a switch for uses the switch: " + what, async () => {
    const page = await startFromPopup(address, key);
    await page.click(spot);
    const bar = await page.inside(drawn);
    assert.equal(bar.title, title);
    assert.match(bar.note, /switch/);
    await page.press("Enter");
    await page.until((css) => !document.querySelector(css).checkVisibility({ visibilityProperty: true }), spot);
    assert.equal(await unplug.get(key), true);
    assert.equal(await unplug.get("_customHides"), undefined);
    const { toast, rect } = await page.inside(drawn);
    assert.match(toast, /^Hid “/);
    await page.click(rect);
    await page.until((css) => document.querySelector(css).checkVisibility({ visibilityProperty: true }), spot);
    assert.equal(await unplug.get(key), false);
    assert.deepEqual(page.errors, []);
  });
}

test("so does pointing at something Reddit seals off", async () => {
  const page = await startFromPopup("https://www.reddit.com/", "redditHideVoting", "redditHidePopular");
  const middle = (component, css) => page.run((c, inner) => {
    window.aimed = document.querySelector(c).shadowRoot.querySelector(inner);
    const r = window.aimed.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, component, css);
  await page.click(await middle("shreddit-post", "[upvote]"));
  assert.equal((await page.inside(drawn)).title, "Hide “Votes”?");
  // The next size up is the post, which is no secret.
  await page.press("ArrowUp");
  assert.doesNotMatch((await page.inside(drawn)).title, /Votes/);
  await page.press("ArrowDown");
  await page.press("Enter");
  await page.until(() => !window.aimed.checkVisibility());
  assert.equal(await unplug.get("redditHideVoting"), true);

  await unplug.tell({ type: "unplug:enter-pick-mode" });
  await page.click(await middle("left-nav-top-section", "[href='/news/']"));
  const bar = await page.inside(drawn);
  assert.match(bar.title, /^Hide “Popular”\?/);
  assert.match(bar.note, /News/);
  assert.deepEqual(page.errors, []);
});

for (const address of ["https://www.linkedin.com/feed/", LINKEDIN, LINKEDIN + "?without=section"]) {
  test("pointing at one post isn't asking for the whole feed to go: " + address, async () => {
    const page = await startFromPopup(address, "linkedinHideFeed");
    await page.click("[role=listitem]:has(#friend) [data-testid=expandable-text-box]");
    const { height, width } = await page.run(() => ({
      height: document.getElementById("friend").closest("[role=list]").getBoundingClientRect().height,
      width: document.getElementById("column").getBoundingClientRect().width,
    }));
    const sizes = [];
    for (let i = 0; i < 14; i++) {
      sizes.push(await page.inside(drawn));
      await page.press("ArrowUp");
    }
    const offered = sizes.filter((it) => it.title === "Hide “Home feed”?");
    assert.ok(offered.length > 0, "the feed itself has a switch");
    assert.ok(offered.every((it) => it.height > height - 1), "but a post in it doesn't");
    assert.ok(sizes.some((it) => it.width > width + 100), "the page is wider than the feed");
    assert.ok(offered.every((it) => it.width < width + 20), "and has no switch either");
  });
}

test("the box in a feed has a switch of its own, and that one comes first", async () => {
  const page = await startFromPopup(LINKEDIN, "linkedinHideFeed", "linkedinHideComposer");
  await page.click("#draft-text-replaceable-component");
  let bar = await page.inside(drawn);
  for (let i = 0; i < 10 && !/switch/.test(bar.note); i++) {
    await page.press("ArrowUp");
    bar = await page.inside(drawn);
  }
  assert.equal(bar.title, "Hide “Start a post”?");
  await page.press("Enter");
  await page.until(() => !document.querySelector("[data-hidden-by=linkedinHideComposer]").checkVisibility());
  assert.deepEqual([await unplug.get("linkedinHideComposer"), await unplug.get("linkedinHideFeed")], [true, false]);
  assert.equal(await page.run(() => document.getElementById("friend").checkVisibility()), true);
});

test("a link among those a switch covers can go by itself, or with the rest", async () => {
  const page = await startFromPopup(SEARCH, "hideExplore");
  await page.click("[title=Gaming]");
  assert.equal((await page.inside(drawn)).title, "Hide “Gaming”?");
  await page.press("ArrowRight");
  assert.equal((await page.inside(drawn)).title, "Hide “Explore”?");
  await page.press("ArrowLeft");
  await page.press("Enter");
  assert.match((await saved(page)).selector, /gaming/);
  assert.equal(await unplug.get("hideExplore"), false);
  assert.equal(await page.run(() => document.querySelector("[title=Music]").checkVisibility()), true);
});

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
  assert.deepEqual(await page.inside(drawn), { title: "", note: "", toast: "", boxes: 0, height: 0, width: 0 });
  await page.click("#filter-button button");
  assert.equal(await page.run(() => window.clicks), 1);
  assert.deepEqual(await rules(), []);
});

test("the page holds still while you point", async () => {
  const page = await unplug.open(SEARCH);
  const spot = "#first-video #video-title";
  await page.run((css) => {
    window.noticed = [];
    const types = ["pointerover", "pointerenter", "pointermove", "mouseover", "mouseenter", "mousemove"];
    for (const type of types) document.querySelector(css).addEventListener(type, () => window.noticed.push(type));
  }, spot);
  await start(page);
  await page.point({ x: 2, y: 2 });
  await page.point(spot);
  assert.deepEqual(await page.run(() => window.noticed), []);
  await page.press("Escape");
  await page.point({ x: 2, y: 2 });
  await page.point(spot);
  assert.equal(await page.run(() => new Set(window.noticed).size), 6);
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

test("a crafted backup can't put styles of its own on the page", async () => {
  // CSS closes whatever is still open where the text ends, so by itself the
  // first of each pair looks fine. Behind it, the second one isn't a string.
  const load = (name) => `{} #first-video { background: url(https://www.youtube.com/${name}) }`;
  const pairs = [
    ["a{--x:/*", `b[title="*/ } ) ${load("one")} /*"]`],
    ["a{display:none}/*", `b[title="*/ ) ${load("two")} /*"]`],
    ["a/*", `b[title="*/ ) ${load("three")} /*"]`],
    ["a{--x:", `b{--y:1} } ) ${load("four")}`],
  ];
  const list = ["#filter-button", ...pairs.flat()];
  const rules = list.map((selector, i) => ({ id: "r" + i, selector, tier: 1, label: "", enabled: true, createdAt: 1 }));
  await unplug.set({ _customHides: { youtube: rules } });
  const page = await unplug.open(SEARCH);
  await page.until(() => !document.querySelector("#filter-button").checkVisibility());
  assert.equal(await page.run(() => getComputedStyle(document.querySelector("#first-video")).backgroundImage), "none");
  const css = await page.inside(() => [...document.querySelector("#unplug-custom-style").sheet.cssRules].map((rule) => rule.cssText));
  assert.deepEqual(css.filter((rule) => !/^html:not.*\{ display: none !important; \}$/.test(rule)), []);
});
