/**
 * X, in a real browser. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startBrowser } from "./driver.mjs";
import { checkSwitches } from "./switches.mjs";

let unplug;
before(async () => { unplug = await startBrowser(); });
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isShown = (selector) => document.querySelector(selector).checkVisibility();

test("each switch hides its own things and nothing else", () =>
  checkSwitches(unplug, "x", "content/x.css", ["https://x.com/home", "https://x.com/bob/status/200", "https://x.com/alice"]));

test("you land on Following, in any language", async () => {
  await unplug.reset("xForceFollowing");
  const page = await unplug.open("https://x.com/home");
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

test("the tabs on somebody's profile are left alone", async () => {
  await unplug.reset("xForceFollowing", "xHideForYouTab");
  const page = await unplug.open("https://x.com/alice");
  await settled(300);
  assert.deepEqual(await page.run(() => window.pressed), []);
  assert.equal(await page.run(isShown, "#posts"), true);
});

test("a tab that has stopped working is pressed a few times, not for ever", async () => {
  await unplug.reset("xForceFollowing");
  const page = await unplug.open("https://x.com/home?broken");
  // A busy page, which is what used to set off another press each time.
  await page.run(() => void setInterval(() => document.body.append(document.createElement("i")), 50));
  await page.until(() => window.pressed.length === 5);
  await settled(1300);
  assert.equal(await page.run(() => window.pressed.length), 5);
});

test("things are shown again once they turn into something else", async () => {
  await unplug.reset("xHideReplies", "xHideWhoToFollow", "xHideNavChat");
  const page = await unplug.open("https://x.com/bob/status/200");
  await page.until(() => document.querySelectorAll("[data-unplug-x-reply]").length === 3);
  await page.run(() => {
    // X reuses its elements: the replies become the next page's posts, and a
    // sidebar box or a menu row another one.
    window.replies = [...document.querySelectorAll("[data-unplug-x-reply]")];
    history.pushState({}, "", "/home");
    const box = document.querySelector("#who-to-follow aside");
    box.setAttribute("aria-label", "Live on X");
    box.querySelector("h2 span").textContent = "Live on X";
    for (const cell of box.querySelectorAll("[data-testid=UserCell]")) cell.remove();
    document.querySelector("#nav-chat span").textContent = "Lists";
  });
  await page.until(() => window.replies.every((el) => el.checkVisibility()));
  await page.until(isShown, "#who-to-follow");
  await page.until(isShown, "#nav-chat");
});
