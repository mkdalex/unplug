/**
 * X, in a real browser. See driver.mjs.
 *
 * X is moving everybody to a rebuilt site, country by country. Until that's
 * over, everything has to work on both.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";
import { checkSwitches } from "./switches.mjs";

let unplug;
before(async () => { unplug = await startBrowser(); });
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isShown = (selector) => document.querySelector(selector).checkVisibility({ visibilityProperty: true });

for (const [version, query] of [["the older X", "?"], ["the rebuilt X", "?new"]]) {
  const at = (path) => "https://x.com" + path + query;

  test(version + ": each switch hides its own things and nothing else", () =>
    checkSwitches(unplug, "x", "content/x.css", [
      at("/home"), at("/bob/status/200"), at("/alice"),
      [at("/home"), "/dan/status/300/photo/1"], [at("/bob/status/200"), "/bob/status/200/photo/1"],
    ]));

  if (query === "?new") test(version + ": and still does when X drops one kind of name", async () => {
    const paths = ["/home", "/bob/status/200"];
    const variants = ["", "&reused", "&without=data", "&without=id", "&without=aria-label", "&without=class"];
    const addresses = variants.flatMap((variant) => paths.map((path) => at(path) + variant));
    const seen = await checkSwitches(unplug, "x", "content/x.css", addresses);
    seen.forEach((keys, i) => assert.deepEqual(keys, seen[i % paths.length], addresses[i] + " is missing more than a name"));
  });

  if (query === "?new") test(version + ": posts stay if X changes and they all look like ads", async () => {
    await unplug.reset("xHideAds");
    const page = await unplug.open(at("/home"));
    const shown = () => [...document.querySelectorAll("li article")].filter((el) => el.checkVisibility({ visibilityProperty: true })).length;
    await page.until((fn) => new Function("return (" + fn + ")()")() === 4, String(shown));
    await page.run(() => {
      for (const menu of document.querySelectorAll("li button[aria-label=More]")) menu.insertAdjacentHTML("beforebegin", '<a href="/somebody">Somebody</a>');
    });
    await page.until((fn) => new Function("return (" + fn + ")()")() === 7, String(shown));
  });

  if (query === "?new") test(version + ": replies stay hidden when you scroll past the post", async () => {
    await unplug.reset("xHideReplies");
    const page = await unplug.open(at("/bob/status/200"));
    await page.until(() => !document.querySelector('li[data-index="3"]').checkVisibility({ visibilityProperty: true }));
    // X takes out what's far off screen, and puts what comes next in any row.
    // This one links to the post but isn't a post itself.
    const isShown = await page.run(async () => {
      const row = (n) => document.querySelector(`li[data-index="${n}"]`);
      const next = row(4).cloneNode(true);
      next.dataset.index = 5;
      next.removeAttribute("data-unplug-x-reply");
      next.querySelector("[tabindex]").removeAttribute("tabindex");
      row(1).replaceWith(next);
      row(0).remove();
      await new Promise((done) => setTimeout(done, 400));
      return next.checkVisibility({ visibilityProperty: true });
    });
    assert.equal(isShown, false);
  });

  test(version + ": you land on Following, in any language", async () => {
    await unplug.reset("xForceFollowing");
    const page = await unplug.open(at("/home"));
    await page.until(() => document.getElementById("following").getAttribute("aria-selected") === "true");
    assert.deepEqual(await page.run(() => window.pressed), ["following"]);

    // X put you back on For you, now in Spanish.
    await page.run(() => {
      document.querySelector("#for-you span").textContent = "Para ti";
      document.querySelector("#following span").textContent = "Siguiendo";
      document.getElementById("for-you").click();
      document.body.append(document.createElement("i"));
    });
    await page.until(() => document.getElementById("following").getAttribute("aria-selected") === "true");
  });

  test(version + ": going to For You yourself, you're left there until you come back", async () => {
    await unplug.reset("xForceFollowing");
    const page = await unplug.open(at("/home"));
    const isOpen = (id) => document.getElementById(id).getAttribute("aria-selected") === "true";
    await page.until(isOpen, "following");
    await page.click("#for-you");
    await page.run(() => document.body.append(document.createElement("i")));
    await settled(1300);
    assert.equal(await page.run(isOpen, "for-you"), true);

    await page.run(() => window.go("/notifications"));
    await settled(300);
    await page.run(() => window.go("/home"));
    await page.until(isOpen, "following");
    assert.deepEqual(await page.run(() => window.pressed), ["following", "for-you", "following"]);
  });

  test(version + ": looking at a photo isn't leaving", async () => {
    await unplug.reset("xForceFollowing");
    const page = await unplug.open(at("/home"));
    const isOpen = (id) => document.getElementById(id).getAttribute("aria-selected") === "true";
    await page.until(isOpen, "following");
    await settled(1100);
    await page.click("#for-you");
    await page.run(() => window.go("/dan/status/300/photo/1"));
    await settled(300);
    await page.run(() => window.go("/home"));
    await settled(1300);
    assert.equal(await page.run(isOpen, "for-you"), true);
  });

  test(version + ": the tabs on somebody's profile are left alone", async () => {
    await unplug.reset("xForceFollowing", "xHideForYouTab");
    const page = await unplug.open(at("/alice"));
    await settled(300);
    assert.deepEqual(await page.run(() => window.pressed), []);
    assert.equal(await page.run(isShown, "#posts"), true);
  });

  test(version + ": a tab that has stopped working is pressed a few times, not for ever", async () => {
    await unplug.reset("xForceFollowing");
    const page = await unplug.open(at("/home") + "&broken");
    // A busy page, which is what used to set off another press each time.
    await page.run(() => void setInterval(() => document.body.append(document.createElement("i")), 50));
    await page.until(() => window.pressed.length === 5);
    await settled(1300);
    assert.equal(await page.run(() => window.pressed.length), 5);
  });

  test(version + ": things are shown again once they turn into something else", async () => {
    await unplug.reset("xHideReplies", "xHideWhoToFollow", "xHideNavChat");
    const page = await unplug.open(at("/bob/status/200"));
    await page.until(() => document.querySelectorAll("[data-unplug-x-reply]").length === 3);
    await page.run(() => {
      // X reuses its elements: the replies become the next page's posts, and a
      // sidebar box or a menu row another one.
      window.replies = [...document.querySelectorAll("[data-unplug-x-reply]")];
      history.pushState({}, "", "/home");
      const box = document.getElementById("who-to-follow");
      for (const el of box.querySelectorAll("[aria-label]")) el.setAttribute("aria-label", "Live on X");
      for (const el of box.querySelectorAll("h2")) el.innerHTML = "<span>Live on X</span>";
      for (const el of box.querySelectorAll("[data-testid=UserCell], [data-who-to-follow]")) el.remove();
      const row = document.getElementById("nav-chat");
      row.removeAttribute("href");
      [...row.querySelectorAll("span")].at(-1).textContent = "Lists";
    });
    await page.until(() => window.replies.every((el) => el.checkVisibility({ visibilityProperty: true })));
    await page.until(isShown, "#who-to-follow");
    await page.until(isShown, "#nav-chat");
  });
}

test("the older X: a box goes without the one it shares a wrapper with", async () => {
  await unplug.reset();
  const page = await unplug.open("https://x.com/home");
  await page.run(() => document.getElementById("happening").append(document.querySelector("#who-to-follow aside")));
  await unplug.set({ xHideWhoToFollow: true });
  await page.until(() => !document.querySelector("#happening aside").checkVisibility());
  await settled(200);
  assert.equal(await page.run(isShown, "#happening section"), true);
});

test("the rebuilt X: boxes are told apart in any language, and the column itself is never one", async () => {
  await unplug.reset();
  const page = await unplug.open("https://x.com/home?new");
  await page.run(() => {
    for (const title of document.querySelectorAll("main + aside h2")) title.textContent = "Was es Neues gibt";
    // The small print, and a link that isn't in any box.
    document.querySelector("main + aside nav").insertAdjacentHTML("beforeend", " <span>News</span> <span>Premium</span>");
  });
  await unplug.set({ xHideTrending: true, xHideWhoToFollow: true, xHidePremiumNag: true });
  await page.until(() => ["todays-news", "happening", "who-to-follow"].every((id) => !document.getElementById(id).checkVisibility()));
  await page.until(() => !document.querySelector("main + aside a[href^='/i/premium_sign_up']").checkVisibility());
  for (const shown of ["main + aside", "main + aside input", "main + aside nav", "#live"]) assert.equal(await page.run(isShown, shown), true, shown);
});

test("the rebuilt X: hidden replies leave the page as long as it was, so X doesn't keep loading more", async () => {
  await unplug.reset();
  const page = await unplug.open("https://x.com/bob/status/200?new");
  const height = () => document.querySelector("main ul").offsetHeight;
  const before = await page.run(height);
  await unplug.set({ xHideReplies: true });
  await page.until(() => !document.querySelector("[data-index='4'] article").checkVisibility({ visibilityProperty: true }));
  assert.equal(await page.run(height), before);
});
