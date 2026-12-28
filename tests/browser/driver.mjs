/**
 * Unplug - A real browser for the tests
 *
 * Runs the extension for real, with no network: every page a test opens comes
 * from tests/browser/pages/, at the site's own address. The manifest, the
 * stylesheets, storage, the toolbar button, the mouse and the keyboard are the
 * browser's own. Only the pages are stand-ins.
 *
 *   const unplug = await startBrowser();
 *   await unplug.reset("xHideTrending");       // just this switch on
 *   const page = await unplug.open("https://x.com/home");
 *   await page.run(() => document.title);      // a function, run in the page
 *   await unplug.close();
 *
 * That's Chrome or Edge (chromium.mjs), or Firefox (firefox.mjs) if BROWSER is
 * "firefox". Set BROWSER_PATH to use a particular one. What's the same for all
 * of them is in here.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PACKED, ROOT, loadScripts } from "../load.mjs";

const PAGES = fileURLToPath(new URL("./pages/", import.meta.url));

const PAGE_FOR = {
  "www.youtube.com": "youtube.html",
  "www.reddit.com": "reddit.html",
  "x.com": "x.html",
  "x.com?new": "x-new.html", // the site X is moving everybody to
  "www.youtube.com?new": "youtube-new.html", // the watch page some people get
  "www.linkedin.com": "linkedin.html",
};

const SITES = loadScripts(["lib/settings.js"])("UNPLUG_SITES");

export const inFirefox = process.env.BROWSER === "firefox";

export async function startBrowser(options = {}) {
  const { start } = await import(inFirefox ? "./firefox.mjs" : "./chromium.mjs");
  return start(options);
}

// Every on/off switch on every site, off.
export function allOff() {
  const values = {};
  for (const site of SITES) for (const s of site.settings) if (s.type !== "select") values[s.key] = false;
  return values;
}

export const switchesOf = (siteId) => SITES.find((s) => s.id === siteId).settings.filter((s) => s.type !== "select");

/* ── For the browsers ───────────────────────────────────────────────── */

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// For something that should happen soon, but mustn't be waited for for ever.
export function within(ms, promise) {
  let timer;
  const enough = new Promise((resolve) => { timer = setTimeout(resolve, ms); });
  return Promise.race([promise, enough]).finally(() => clearTimeout(timer));
}

// Takes a browser's folder away. Windows can hold on to one for a while after
// the browser has gone. It's in the temporary folder, so it may stay then.
export function takeAway(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch (e) {
    console.log("Left behind: " + dir);
  }
}

// Starts the first of these there is. It doesn't outlive the tests, however
// they end.
export function launch(name, places, args, options) {
  const found = process.env.BROWSER_PATH || places.find((p) => fs.existsSync(p));
  if (!found) throw new Error(`Couldn't find ${name}. Set BROWSER_PATH to where it is.`);
  const child = spawn(found, args, options);
  process.once("exit", () => child.kill());
  return child;
}

// Calls to a browser and what comes back, whichever way they travel: `post`
// sends a message, and every one that comes in goes to receive().
export function conversation(post) {
  const waiting = new Map();
  const listeners = new Set();
  let lastId = 0;
  return {
    receive(msg) {
      const call = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (!call) for (const listener of listeners) listener(msg);
      else if (msg.error) call.reject(new Error(call.method + ": " + (msg.message || msg.error.message)));
      else call.resolve(msg.result);
    },
    // Calls back with every event from here on. Returns how to stop.
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send(method, params = {}, sessionId) {
      const id = ++lastId;
      post({ id, method, params, sessionId });
      return new Promise((resolve, reject) => waiting.set(id, { method, resolve, reject }));
    },
  };
}

// YouTube's pictures: a thumbnail of every video, all stills of the first
// search result, only the small one of the second, and none of the others.
// For what it hasn't got, YouTube sends a small placeholder.
function picture(url) {
  const [, , video, name] = url.pathname.split("/");
  const has = !name.endsWith("2.jpg") || video === "search00001" || (video === "search00002" && name === "hq2.jpg");
  const [width, height] = !has ? [120, 90] : name.startsWith("hq720") ? [1280, 720] : [480, 360];
  return {
    status: has ? 200 : 404,
    type: "image/svg+xml",
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`,
  };
}

// What's at an address. Only the pages themselves exist, and YouTube's
// pictures; the rest is "not found".
export async function fetchStandIn(address, isPage) {
  const url = new URL(address);
  if (url.hostname === "i.ytimg.com") return picture(url);
  const site = url.hostname + (url.searchParams.has("new") ? "?new" : "");
  const file = isPage ? PAGE_FOR[site] : url.pathname === "/stand-in.js" && "stand-in.js";
  const slow = /^\/slow-(\d+)\.js$/.exec(url.pathname); // a script that takes a while
  if (slow) await sleep(+slow[1]);
  // For many people YouTube has no normal player for Shorts.
  const refused = isPage && url.pathname === "/watch" && /^refused/.test(url.searchParams.get("v")) && url.searchParams.get("v");
  return {
    status: refused ? 303 : file || isPage ? 200 : 404,
    location: refused && url.origin + "/shorts/" + refused,
    type: (isPage ? "text/html" : "text/javascript") + "; charset=utf-8",
    body: file ? fs.readFileSync(PAGES + file) : "<!DOCTYPE html><title>Somewhere else</title>",
  };
}

// Unplug with more permissions, and with some code that runs before its own,
// everywhere.
export function changedCopy(dir, { permissions = [], code }) {
  const to = path.join(dir, "extension");
  for (const part of PACKED) fs.cpSync(path.join(ROOT, part), path.join(to, part), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(to, "manifest.json"), "utf8"));
  manifest.permissions.push(...permissions);
  fs.writeFileSync(path.join(to, "manifest.json"), JSON.stringify(manifest));
  fs.appendFileSync(path.join(to, "lib/browser-polyfill.js"), "\n;" + code);
  return to;
}

// Code for storage that takes its time to answer, as it can when the browser
// has only just started.
export const slowStorage = (ms) => `if (location.protocol === "https:") {
  const area = browser.storage.local;
  const get = area.get.bind(area);
  area.get = (keys) => new Promise((done) => setTimeout(done, ${ms})).then(() => get(keys));
}`;

// A page, or the popup. Functions passed in run over there, so they can't use
// anything from the test but their arguments. What a browser has its own way
// for: run(), inside(), early(), goto(), move(), down(), up(), press(),
// type(), close().
export class Page {
  asked = []; // every address it asked something of
  errors = [];

  constructor(browser) {
    this.browser = browser;
  }

  // Waits for fn to return something truthy, and returns that.
  async until(fn, ...args) {
    const end = Date.now() + 5000;
    for (;;) {
      const value = await this.run(fn, ...args).catch(() => null); // mid-navigation
      if (value) return value;
      if (Date.now() > end) throw new Error("Waited 5 s, and this never came true: " + fn);
      await sleep(30);
    }
  }

  reload() {
    return this.run(() => location.href).then((url) => this.goto(url));
  }

  // Where the middle of the first element matching a selector is, having
  // scrolled it into view. Its top left corner if something else is there.
  spot(selector) {
    return this.until((css) => {
      const el = document.querySelector(css);
      if (!el || !el.checkVisibility()) return null;
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const r = el.getBoundingClientRect();
      const middle = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const hit = document.elementFromPoint(middle.x, middle.y);
      return !hit || el.contains(hit) ? middle : { x: r.left + 6, y: r.top + 6 };
    }, selector);
  }

  // Both take a selector or a { x, y }.
  async point(at) {
    await this.move(typeof at === "string" ? await this.spot(at) : at);
  }

  async click(at) {
    const where = typeof at === "string" ? await this.spot(at) : at;
    await this.move(where);
    await this.down(where);
    await this.up(where);
  }

  // Goes there as a hand would, over whatever is in between. Says whether the
  // pointer is on it at the end: something can have come up on the way.
  async reach(selector) {
    const to = await this.run((css) => {
      const r = document.querySelector(css).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, selector);
    const from = this.pointer || { x: 1, y: 1 };
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 12) || 1;
    for (let i = 1; i <= steps; i++) {
      await this.move({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    }
    this.pointer = to;
    return this.run((css) => document.querySelector(css).matches(":hover"), selector);
  }

  // Picks a file for an <input type="file">.
  choose(selector, file) {
    return this.run((css, name, text) => {
      const picked = new DataTransfer();
      picked.items.add(new File([text], name));
      const input = document.querySelector(css);
      input.files = picked.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, selector, path.basename(file), fs.readFileSync(file, "utf8"));
  }

  // Presses at the first place, goes past the others, and lets go at the last.
  async drag(...places) {
    const spots = [];
    for (const at of places) spots.push(await this.spot(at));
    await this.move(spots[0]);
    await this.down(spots[0]);
    for (const at of spots.slice(1)) await this.move(at);
    await this.up(spots.at(-1));
  }
}

// Installing Unplug opens its welcome page. That's `welcome`, the tests' way to
// its storage.
export class Browser {
  pages = [];

  set(values) {
    return this.welcome.run((v) => browser.storage.local.set(v), values);
  }

  get(key) {
    return this.welcome.run((k) => browser.storage.local.get(k).then((d) => d[k]), key);
  }

  // A clean slate, with only these switches on.
  async reset(...keys) {
    await Promise.all(this.pages.splice(0).map((page) => page.close()));
    await this.welcome.run(() => browser.storage.local.clear());
    await this.set(Object.assign(allOff(), Object.fromEntries(keys.map((k) => [k, true]))));
  }

  // Sends every tab what the popup would send to one.
  tell(message) {
    return this.welcome.run(async (msg) => {
      for (const tab of await browser.tabs.query({})) await browser.tabs.sendMessage(tab.id, msg).catch(() => {});
    }, message);
  }
}
