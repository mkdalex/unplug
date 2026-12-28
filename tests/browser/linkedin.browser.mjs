/**
 * LinkedIn, in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";
import { checkSwitches } from "./switches.mjs";

const FEED = "https://www.linkedin.com/feed/";
const NETWORK = FEED + "?network";
const MESSAGING = "https://www.linkedin.com/messaging/"; // still LinkedIn's older site

let unplug;
before(async () => { unplug = await startBrowser(); });
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("each switch hides its own things and nothing else", () =>
  checkSwitches(unplug, "linkedin", "content/linkedin.css", [FEED, NETWORK, MESSAGING]));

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

test("a hidden feed isn't sorted until you ask to see it", async () => {
  await unplug.reset("linkedinSortRecent", "linkedinHideFeed");
  const page = await unplug.open(FEED);
  await page.until(() => document.querySelector("[data-unplug-card]"));
  await settled(500);
  assert.deepEqual(await page.run(() => window.pressed), []);

  await unplug.set({ _peeks: { linkedinHideFeed: Date.now() + 60000 } });
  await page.until(() => document.getElementById("sort-value").textContent === "Recent");
});

// The card is in a closed shadow root; its box is all there is to see from here.
const boxes = () => {
  const box = (el) => (el && el.checkVisibility() ? el.getBoundingClientRect().toJSON() : null);
  return {
    post: box(document.getElementById("friend")),
    startAPost: box(document.getElementById("draft-text-replaceable-component")),
    card: box(document.querySelector("[data-unplug-card]")),
  };
};

test("with the feed hidden you can still start a post, and search and other pages stay", async () => {
  await unplug.reset("linkedinHideFeed");
  const page = await unplug.open(FEED);
  await page.until(() => document.querySelector("[data-unplug-card]") && !document.getElementById("friend").checkVisibility());
  const { startAPost, card } = await page.run(boxes);
  assert.ok(startAPost && card && card.top > startAPost.bottom, "the card goes under the box");

  await page.run(() => window.go("/search/results/all/"));
  await page.until(() => document.getElementById("results").checkVisibility() && !document.querySelector("[data-unplug-card]"));
  assert.deepEqual(page.errors, []);
});

test("the feed's second tab is hidden just the same", async () => {
  await unplug.reset("linkedinHideFeed");
  const page = await unplug.open(NETWORK);
  await page.until(() => document.querySelector("[data-unplug-card]"));
  const { post, card } = await page.run(boxes);
  assert.ok(!post && card);
});

test("what loads later in a hidden feed is never seen", async () => {
  await unplug.reset("linkedinHideFeed");
  const page = await unplug.open(FEED);
  await page.until(() => !document.getElementById("friend").checkVisibility());
  const seen = await page.run(() => {
    const more = document.createElement("div");
    more.textContent = "One more post.";
    document.querySelector("[data-testid=mainFeed]").append(more);
    return more.checkVisibility();
  });
  assert.equal(seen, false);
});

const inTheChat = () => [...document.getElementById("interop-outlet").shadowRoot.querySelectorAll("#msg-overlay > *, #toast")]
  .filter((el) => el.checkVisibility()).map((el) => el.textContent.trim());

test("a conversation you open is there, but none that comes up by itself", async () => {
  await unplug.reset("linkedinHideMsgOverlay");
  const page = await unplug.open("https://www.linkedin.com/in/someone-else/");
  await page.until(() => !document.getElementById("interop-outlet").shadowRoot.querySelector(".msg-overlay-list-bubble").checkVisibility());
  await page.run(() => window.getMessage());
  await settled(200);
  assert.deepEqual(await page.run(inTheChat), ["Post successful."]);

  await page.click("#write-to");
  await settled(600);
  assert.deepEqual(await page.run(inTheChat), ["Someone Else", "Post successful."]);
});

test("a page LinkedIn opens in a frame over another one works like any other", async () => {
  await unplug.reset("linkedinHidePromoted", "linkedinHideProfileCard", "linkedinSortRecent");
  const page = await unplug.open(MESSAGING);
  await page.run(() => window.goInFrame("/feed/"));
  await page.until(() => {
    const doc = document.querySelector(".over-everything").contentDocument;
    const value = doc && doc.getElementById("sort-value");
    return value && value.textContent === "Recent";
  });
  const shown = await page.run(() => {
    const doc = document.querySelector(".over-everything").contentDocument;
    const is = (css) => doc.querySelector(css).checkVisibility();
    return { ad: is("[data-hidden-by~=linkedinHidePromoted]"), you: is("#feedIdentityModuleComponentRef"), friend: is("#friend") };
  });
  assert.deepEqual(shown, { ad: false, you: false, friend: true });
  assert.deepEqual(page.errors, []);
});

test("and so do the popup and the picker there", async () => {
  await unplug.reset();
  const page = await unplug.open(MESSAGING);
  await page.run(() => window.goInFrame("/feed/"));
  await page.until(() => document.querySelector(".over-everything").contentDocument.getElementById("friend"));
  const popup = await unplug.popup(page);
  const promoted = 'button.part[data-key="linkedinHidePromoted"]';
  await popup.until((css) => !document.querySelector(css).classList.contains("pale"), promoted);
  await popup.click(promoted);
  await page.until(() => !document.querySelector(".over-everything").contentDocument.querySelector("[data-hidden-by~=linkedinHidePromoted]").checkVisibility());

  // One bar, on the page in front, and the keys go there.
  const bars = () => [document, document.querySelector(".over-everything").contentDocument].map((doc) => doc.querySelectorAll("div[data-unplug-ui]").length);
  await popup.click("#point");
  await page.until(() => document.querySelector(".over-everything").contentDocument.querySelector("div[data-unplug-ui]"));
  assert.deepEqual(await page.run(bars), [0, 1]);
  await page.press("Escape");
  await page.until(() => !document.querySelector(".over-everything").contentDocument.querySelector("div[data-unplug-ui]"));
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
