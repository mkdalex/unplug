/**
 * Unplug - Pictures for the README and the stores
 *
 *   npm run pictures
 *
 * Photographs the real popup and settings page, so the pictures can't show
 * something Unplug doesn't have. Run it after changing how those look.
 *
 *   popup-light.png, popup-dark.png   the popup, for the README
 *   store-1.png to store-5.png        1280 x 800, the size the stores ask for
 */

import fs from "node:fs";
import { startBrowser } from "../tests/browser/driver.mjs";

const VIDEO = "https://www.youtube.com/watch?v=calm0000001";
const unplug = await startBrowser({ screen: "2800x2000 devicePixelRatio=2" }); // the popup can't be enlarged later
const { welcome } = unplug;

async function photograph(page, name, clip) {
  await page.run(() => document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 300))));
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip });
  if (name) fs.writeFileSync(new URL(name + ".png", import.meta.url), data, "base64");
  return "data:image/png;base64," + data;
}

const inTheme = (page, value) => page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });

// A picture for the stores: a heading, some words, and the real thing.
async function storePicture(name, content) {
  await welcome.run((html) => {
    document.querySelector('link[href="options.css"]')?.remove();
    document.body.innerHTML = `<style>
      body { width: 1280px; height: 800px; padding: 0 72px; display: grid; gap: 34px; align-content: center; overflow: hidden; }
      .beside { display: grid; gap: 56px; align-items: center; }
      h1 { font-size: 54px; line-height: 1.05; font-weight: 750; font-stretch: 88%; letter-spacing: -.02em; }
      p { margin-top: 20px; font-size: 21px; line-height: 1.45; }
      .plans { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
      .plans .plan { height: 476px; font-size: 16px; }
      b { padding: 1px 7px; border-radius: 4px; background: var(--fill); color: var(--on); }
      img { display: block; border: 1.5px solid var(--hair); border-radius: 14px; }
    </style>` + html;
    const [youtube] = UNPLUG_SITES;
    const [watching] = unplugPlans(youtube).pages;
    document.querySelector("#before")?.prepend(unplugPicture(youtube, watching, {}, true));
    document.querySelector("#after")?.prepend(unplugPicture(youtube, watching, unplugDefaults(youtube), true));
  }, content);
  await photograph(welcome, name, { x: 0, y: 0, width: 1280, height: 800, scale: 1 });
}

// As it is right after installing.
await welcome.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 2200, deviceScaleFactor: 1, mobile: false });
await inTheme(welcome, "light");
const page = await unplug.open(VIDEO);
const popup = await unplug.popup(page);
await popup.run(() => { document.getElementById("test-copy").hidden = true; });
await inTheme(popup, "dark");
await photograph(popup, "popup-dark");
await inTheme(popup, "light");
const popupPicture = await photograph(popup, "popup-light");

await popup.close();
await page.close();

async function popupOn(url) {
  const there = await unplug.open(url);
  const its = await unplug.popup(there);
  await its.run(() => { document.getElementById("test-copy").hidden = true; });
  await inTheme(its, "light");
  const picture = await photograph(its);
  await its.close();
  await there.close();
  return picture;
}
const linkedinPicture = await popupOn("https://www.linkedin.com/feed/");
const redditPicture = await popupOn("https://www.reddit.com/");

// What's there instead of a feed.
await unplug.set({ hideFeed: true });
const home = await unplug.open("https://www.youtube.com/");
await inTheme(home, "light");
await home.until(() => document.querySelector("[data-unplug-card]")?.checkVisibility());
const card = await home.run(() => {
  const { left, top, width, height } = document.querySelector("[data-unplug-card]").getBoundingClientRect();
  const wide = Math.min(width, 660);
  return { x: left + (width - wide) / 2, y: top, width: wide, height, scale: 2 };
});
const cardPicture = await photograph(home, null, card);

const levels = await welcome.run(() => {
  const from = document.getElementById("all-sites").getBoundingClientRect();
  const to = document.getElementById("sites").getBoundingClientRect();
  return { x: from.left - 20, y: from.top - 14, width: from.width + 40, height: to.bottom - from.top + 34, scale: 1 };
});
const levelsPicture = await photograph(welcome, null, levels);

await storePicture("store-1", `
  <h1>Every page wants something from you.</h1>
  <div class="plans">
    <div id="before"><p>A video on YouTube. What's <b class="time">red</b> wants your time, <b class="reactions">blue</b> your reactions, <b class="money">yellow</b> your money.</p></div>
    <div id="after"><p>The same page with Unplug. Reddit, X and LinkedIn get quieter too.</p></div>
  </div>`);
await storePicture("store-2", `
  <div class="beside" style="grid-template-columns: 1fr 440px">
    <div><h1>Click a part, and it's gone.</h1>
      <p>Unplug shows you a plan of the page you're on. Every part that can go is a button, in the place where that part is.</p>
      <p>Click an outline to bring it back.</p>
      <p>Anything else? Point at it on the page itself.</p></div>
    <img src="${popupPicture}" style="width: 440px" alt="">
  </div>`);
await storePicture("store-3", `
  <div class="beside" style="grid-template-columns: 1fr 780px">
    <div><h1>Or just pick how quiet.</h1><p>For all four sites at once, or for each by itself.</p><p>No account. Your settings stay on your device.</p></div>
    <img src="${levelsPicture}" style="width: 780px" alt="">
  </div>`);
await storePicture("store-4", `
  <div class="beside" style="grid-template-columns: 1fr 660px">
    <div><h1>No feed. Just what you came for.</h1>
      <p>Hide a feed, and a search box takes its place.</p>
      <p>Want it back for a while? Show it for five minutes, or pause Unplug for longer. Then it's hidden again, all by itself.</p></div>
    <img src="${cardPicture}" style="width: 660px" alt="">
  </div>`);
await storePicture("store-5", `
  <div class="beside" style="grid-template-columns: 1fr 400px 400px; gap: 28px">
    <div><h1>New: LinkedIn.</h1>
      <p>Four sites now, each with its own plan: YouTube, Reddit, X and LinkedIn.</p></div>
    <img src="${linkedinPicture}" style="width: 400px" alt=""><img src="${redditPicture}" style="width: 400px" alt="">
  </div>`);

await unplug.close();
