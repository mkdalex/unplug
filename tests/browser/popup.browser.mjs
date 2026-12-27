/**
 * The popup, opened with a real press of the toolbar button. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { startBrowser, switchesOf } from "./driver.mjs";

const SEARCH = "https://www.youtube.com/results?search_query=bread";

let unplug;
before(async () => { unplug = await startBrowser(); });
beforeEach(() => unplug.reset());
after(() => unplug.close());

const text = (popup, id) => popup.run((i) => document.getElementById(i).textContent, id);
const hasCounted = () => /on this page/.test(document.getElementById("bar-title").textContent);
const chip = (key) => `.chip[data-show*='"${key}"']`;

// How many boxes Unplug has drawn around things on the page.
const outlined = () =>
  [...document.querySelectorAll("div[data-unplug-ui]")]
    .flatMap((host) => [...chrome.dom.openOrClosedShadowRoot(host).querySelectorAll(".box.show")])
    .filter((box) => box.style.display !== "none").length;

// Things labelled as this switch's, that aren't inside another one.
const labelled = (key) => {
  const css = `[data-hidden-by~="${key}"], [data-restyled-by~="${key}"]`;
  return [...document.querySelectorAll(css)].filter((el) => !el.parentElement.closest(css)).length;
};

for (const [siteId, address] of [
  ["youtube", "https://www.youtube.com/"],
  ["youtube", SEARCH],
  ["youtube", "https://www.youtube.com/watch?v=search00001"],
  ["reddit", "https://www.reddit.com/"],
  ["reddit", "https://www.reddit.com/r/test/comments/1/x/"],
  ["x", "https://x.com/home"],
  ["x", "https://x.com/bob/status/200"],
  ["x", "https://x.com/home?new"],
  ["x", "https://x.com/bob/status/200?new"],
  ["linkedin", "https://www.linkedin.com/feed/"],
]) {
  test("says how much each switch hides at " + address, async () => {
    const page = await unplug.open(address);
    const popup = await unplug.popup(page);
    await popup.until(hasCounted);
    const shown = await popup.run(() =>
      Object.fromEntries(
        [...document.querySelectorAll(".chip[data-show]")].map((el) => {
          const n = el.querySelector(".chip-n").textContent;
          return [JSON.parse(el.dataset.show).keys.join(), el.classList.contains("absent") ? 0 : Number(n || 1)];
        })
      )
    );
    // These hide nothing, or only find out what once they're on.
    const unknown = new Set(["calmTitles", "clickbaitFilter", "redditOpenFollowing", "xForceFollowing", "linkedinSortRecent"]);
    let compared = 0;
    for (const { key } of switchesOf(siteId)) {
      if (unknown.has(key) || !(key in shown)) continue;
      assert.equal(shown[key], await page.run(labelled, key), key);
      compared++;
    }
    assert.ok(compared > 3, "only compared " + compared);
    assert.equal(await text(popup, "bar-title"), "Nothing hidden on this page");
    assert.deepEqual([...page.errors, ...popup.errors], []);
  });
}

test("pointing at a switch shows what it hides, and leaving hides it again", async () => {
  await unplug.reset("hideShorts", "hideSponsored");
  const page = await unplug.open(SEARCH);
  const popup = await unplug.popup(page);
  await popup.until(hasCounted);
  assert.equal(await text(popup, "bar-count"), "5"); // four kinds of Shorts, one advert
  const shorts = () => [...document.querySelectorAll("[data-hidden-by=hideShorts]")].filter((el) => el.checkVisibility()).length;
  assert.equal(await page.run(shorts), 0);

  await popup.point(chip("hideShorts"));
  await page.until(() => [...document.querySelectorAll("[data-hidden-by=hideShorts]")].every((el) => el.checkVisibility()));
  assert.match(await text(popup, "bar-sub"), /^Hides Shorts/);
  assert.ok((await page.inside(outlined)) >= 1);

  await popup.point("#bar-title");
  await page.until(() => ![...document.querySelectorAll("[data-hidden-by=hideShorts]")].some((el) => el.checkVisibility()));
  assert.equal(await page.inside(outlined), 0);

  // Closing the popup while pointing counts as leaving.
  await popup.point(chip("hideShorts"));
  await page.until(() => [...document.querySelectorAll("[data-hidden-by=hideShorts]")].every((el) => el.checkVisibility()));
  await popup.close();
  await page.until(() => ![...document.querySelectorAll("[data-hidden-by=hideShorts]")].some((el) => el.checkVisibility()));
  assert.equal(await page.inside(outlined), 0);
  assert.equal(await unplug.get("hideShorts"), true); // looking changed nothing
  assert.deepEqual([...page.errors, ...popup.errors], []);
});

test("no explanation is cut off", async () => {
  let explained = 0;
  // Where little of what the switches hide is around: "None here right now."
  // comes first then, so these are the longest.
  for (const address of [SEARCH, "https://www.reddit.com/r/bread/", "https://x.com/messages", "https://www.linkedin.com/jobs/"]) {
    const popup = await unplug.popup(await unplug.open(address));
    await popup.until(hasCounted);
    const lines = await popup.run(() => {
      const sub = document.getElementById("bar-sub");
      return [...document.querySelectorAll("[data-show]")].map((el) => {
        el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
        return { text: sub.textContent, cut: sub.scrollHeight > sub.clientHeight + 1 };
      });
    });
    assert.deepEqual(lines.filter((line) => line.cut).map((line) => line.text), [], address);
    explained += lines.filter((line) => line.text.startsWith("None here right now. ")).length;
    await popup.close();
  }
  assert.ok(explained >= 5, "only explained " + explained);
});

test("clicking a switch changes the page straight away", async () => {
  const page = await unplug.open(SEARCH);
  const popup = await unplug.popup(page);
  await popup.until(hasCounted);
  await popup.click(chip("hideSponsored"));
  await page.until(() => !document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.equal(await unplug.get("hideSponsored"), true);
  await popup.until(() => document.getElementById("bar-count").textContent === "1");
  await popup.click(chip("hideSponsored"));
  await page.until(() => document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.equal(await unplug.get("hideSponsored"), false);
});

test("a switch that couldn't be saved goes back, and says so", async () => {
  const page = await unplug.open(SEARCH);
  const popup = await unplug.popup(page);
  await popup.until(hasCounted);
  await popup.run(() => {
    browser.storage.local.set = () => Promise.reject(new Error("The disk is full"));
  });
  await popup.click(chip("hideSponsored"));
  await popup.until(() => /couldn't be saved/.test((document.querySelector(".toast") || {}).textContent));
  assert.equal(await popup.run((css) => document.querySelector(css).getAttribute("aria-pressed"), chip("hideSponsored")), "false");
});

test("says so when the settings can't be read", async () => {
  const popup = await unplug.popup(await unplug.open(SEARCH));
  await popup.run(() => {
    browser.storage.local.get = () => Promise.reject(new Error("The disk is gone"));
  });
  await popup.click(".site-tab[data-site=reddit]");
  await popup.until(() => document.getElementById("bar-title").textContent === "Can't read your settings");
  assert.equal(await popup.run(() => document.querySelectorAll(".chip").length), 0);
});

test("pausing shows everything, resuming puts it back", async () => {
  await unplug.reset("hideSponsored");
  const page = await unplug.open(SEARCH);
  const popup = await unplug.popup(page);
  await page.until(() => !document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  await popup.click("#pause-btn");
  await popup.click("#pause-menu [data-minutes='5']");
  await page.until(() => document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.equal(await text(popup, "bar-title"), "Paused on YouTube");
  await popup.click("#pause-btn");
  await page.until(() => !document.querySelector("ytd-search-pyv-renderer").checkVisibility());
});

// The test browser's screen is 600 pixels tall, so there isn't.
test("with little room under the toolbar, only the list scrolls", async () => {
  const popup = await unplug.popup(await unplug.open(SEARCH));
  await popup.until(hasCounted);
  const covered = await popup.run(() => {
    const edge = (css) => document.querySelector(css).getBoundingClientRect();
    if (document.documentElement.scrollHeight <= innerHeight) return "everything fitted";
    if (edge(".foot").bottom > innerHeight) return "the buttons at the bottom";
    return [...document.querySelectorAll("main button")]
      .filter((button) => button.checkVisibility())
      .filter((button) => {
        button.focus(); // as Tab would, which scrolls to it
        const { top, bottom } = button.getBoundingClientRect();
        return top < edge(".top").bottom || bottom > edge(".foot").top;
      })
      .map((button) => button.textContent);
  });
  assert.deepEqual(covered, []);
});

test("on any other page it says there's nothing to do", async () => {
  const page = await unplug.open("https://example.com/");
  const popup = await unplug.popup(page);
  assert.match(await text(popup, "bar-sub"), /Nothing to do on example\.com/);
  assert.equal(await popup.run(() => document.querySelectorAll(".site-row").length), 4);
  assert.equal(await popup.run(() => document.getElementById("pick-element").disabled), true);
});
