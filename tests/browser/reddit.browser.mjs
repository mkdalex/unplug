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

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isShown = (selector) => document.querySelector(selector).checkVisibility();
const isOpen = (id) => document.getElementById(id).tabIndex === 0;

test("each switch hides its own things and nothing else", () =>
  checkSwitches(unplug, "reddit", "content/reddit.css", [HOME, COMMUNITY, POST]));

// Counts the frames that show something from inside a component.
function countFlashes(css) {
  const roots = () => [...document.querySelectorAll("shreddit-post, left-nav-top-section")].map((el) => el.shadowRoot).filter(Boolean);
  window.found = () => roots().flatMap((root) => [...root.querySelectorAll(css)]);
  window.flashes = 0;
  // Counts frames that are drawn with one in it. This kind of observer is told
  // after everything else that runs before a frame.
  const look = () => requestAnimationFrame(() => {
    const last = new ResizeObserver(() => {
      last.disconnect();
      if (window.found().some((el) => el.checkVisibility())) window.flashes++;
    });
    last.observe(document.documentElement);
    look();
  });
  look();
}

// Reddit's components draw their buttons once their script has loaded, some
// only when you scroll near them, and may draw them anew at any time.
test("buttons that turn up late are gone before anybody sees them", async () => {
  await unplug.reset("redditHideVoting", "redditHidePopular");
  const page = await unplug.open(HOME + "?later");
  await page.run(countFlashes, "[upvote], [href='/r/popular/']");
  await settled(300);
  await page.run(() => window.arrive());
  await page.until(() => window.found().length > 1);
  await settled(300);
  await page.run(() => {
    for (const el of window.found()) {
      const root = el.getRootNode();
      root.innerHTML = root.innerHTML.replaceAll(/ part="[^"]*"/g, "");
    }
  });
  await settled(300);
  assert.equal(await page.run(() => window.flashes), 0);
  assert.equal(await page.run(() => window.found().every((el) => !el.checkVisibility())), true);
  assert.deepEqual(page.errors, []);
});

test("and those of a post that arrives whole, right after something else did", async () => {
  await unplug.reset("redditHideVoting");
  const page = await unplug.open(HOME);
  await page.until(() => !document.querySelector("shreddit-post").shadowRoot.querySelector("[upvote]").checkVisibility());
  await page.run(countFlashes, "[upvote]");
  await page.run(async () => {
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    for (let i = 0; i < 4; i++) {
      document.body.append(document.createElement("i"));
      await wait(40);
      const post = document.querySelector("shreddit-post");
      post.after(post.cloneNode(true));
      await wait(200);
    }
  });
  assert.equal(await page.run(() => window.flashes), 0);
  assert.equal(await page.run(() => window.found().length > 5 && window.found().every((el) => !el.checkVisibility())), true);
});

test("so is what comes in while the page is still loading", async () => {
  await unplug.reset("redditHideVoting");
  const page = await unplug.open(COMMUNITY);
  await page.early(countFlashes, "[upvote]");
  await page.goto(HOME + "?slow");
  assert.equal(await page.run(() => window.found().length > 1), true);
  assert.equal(await page.run(() => window.flashes), 0);
  assert.deepEqual(page.errors, []);
});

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
      const card = document.querySelector("[data-unplug-card=reddit-home]");
      (card.openOrClosedShadowRoot || chrome.dom.openOrClosedShadowRoot(card)).querySelector("input").focus();
    });
    await page.type(text);
    await page.press("Enter");
  };
  await type("r/AskHistorians");
  await page.until(() => location.pathname === "/r/AskHistorians/");
  await page.goto(HOME);
  await type("bread & butter");
  await page.until(() => location.pathname === "/search/" && location.search === "?q=bread%20%26%20butter");
});

test("the home page opens on Following", async () => {
  await unplug.reset("redditOpenFollowing");
  const page = await unplug.open(HOME);
  await page.until(isOpen, "following");
  await settled(300);
  assert.deepEqual(await page.run(() => window.pressed), ["following"]);

  // Somebody who picks For You is left there, until they come back.
  await page.click("#for-you");
  await settled(1300);
  assert.equal(await page.run(isOpen, "for-you"), true);
  await page.run(() => window.go("/r/test/"));
  await settled(300);
  await page.run(() => window.go("/"));
  await page.until(isOpen, "following");
  assert.deepEqual(await page.run(() => window.pressed), ["following", "for-you", "following"]);
  assert.deepEqual(page.errors, []);
});

test("Following is found in other languages, and nothing else is taken for it", async () => {
  await unplug.reset();
  const page = await unplug.open(HOME);
  await page.run(() => {
    document.documentElement.lang = "de";
    document.getElementById("for-you").textContent = "Fuer dich";
    document.getElementById("following").textContent = "Abonniert";
  });
  await unplug.set({ redditOpenFollowing: true });
  await page.until(isOpen, "following");

  // In English, with other names, it's something else. So is any row of tabs
  // on another page.
  await unplug.reset();
  const other = await unplug.open(HOME);
  await other.run(() => {
    document.getElementById("for-you").textContent = "Posts";
    document.getElementById("following").textContent = "Communities";
  });
  const community = await unplug.open(COMMUNITY);
  await unplug.set({ redditOpenFollowing: true });
  await settled(300);
  assert.deepEqual(await other.run(() => window.pressed), []);
  assert.deepEqual(await community.run(() => window.pressed), []);
});

test("with the home feed hidden, there's nothing to open until you ask to see it", async () => {
  await unplug.reset("redditOpenFollowing", "redditHideFeed");
  const page = await unplug.open(HOME);
  await page.until(() => !document.getElementById("feed-tabs").checkVisibility());
  await settled(300);
  assert.deepEqual(await page.run(() => window.pressed), []);
  await unplug.set({ _peeks: { redditHideFeed: Date.now() + 60000 } });
  await page.until(isOpen, "following");
});

test("without the wall for people who aren't logged in, the page scrolls again", async () => {
  await unplug.reset();
  const page = await unplug.open(COMMUNITY);
  await page.run(() => {
    document.body.style.height = "5000px";
    document.body.classList.add("rpl-scroll-lock");
  });
  const scrolls = async () => {
    await page.run(() => scrollTo(0, 0));
    await page.press("ArrowDown");
    await settled(400);
    return (await page.run(() => scrollY)) > 0;
  };
  assert.equal(await scrolls(), false);
  await unplug.set({ redditHideLoginNag: true });
  await page.until(() => !document.getElementById("desktop-dynamic-upsell-dialog").shadowRoot.querySelector(".dialog").checkVisibility());
  assert.equal(await scrolls(), true);
  assert.equal(await page.run(() => getComputedStyle(document.body).paddingRight), "0px");

  // Behind any other dialog of Reddit's it stays where it is.
  await page.run(() => document.getElementById("desktop-dynamic-upsell-dialog").remove());
  assert.equal(await scrolls(), false);
});

test("a box is shown again once it turns into something else", async () => {
  await unplug.reset("redditHideRelated");
  const page = await unplug.open(POST);
  await page.run(() => { document.querySelector("#widget h3").textContent = "More posts you may like"; });
  await page.until(() => !document.getElementById("widget").checkVisibility());
  await page.run(() => {
    window.go("/r/test/");
    document.querySelector("#widget h3").textContent = "About this community";
  });
  await page.until(isShown, "#widget");
});
