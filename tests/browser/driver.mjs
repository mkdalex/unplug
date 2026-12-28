/**
 * Unplug - A real browser for the tests
 *
 * Runs the extension for real, in Chrome or Edge, with no network: every page
 * a test opens comes from tests/browser/pages/, at the site's own address. The
 * manifest, the stylesheets, storage, the toolbar button, the mouse and the
 * keyboard are the browser's own. Only the pages are stand-ins.
 *
 *   const unplug = await startBrowser();
 *   await unplug.reset("xHideTrending");       // just this switch on
 *   const page = await unplug.open("https://x.com/home");
 *   await page.run(() => document.title);      // a function, run in the page
 *   await unplug.close();
 *
 * Set BROWSER_PATH to use a particular Chromium browser. It's driven over a
 * DevTools pipe: the only way in that lets a test install an extension and
 * press its toolbar button.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PACKED, loadScripts } from "../load.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// YouTube's pictures: a thumbnail of every video, all stills of the first
// search result, only the small one of the second, and none of the others.
// For what it hasn't got, YouTube sends a small placeholder.
function picture(url) {
  const [, , video, name] = url.pathname.split("/");
  const has = !name.endsWith("2.jpg") || video === "search00001" || (video === "search00002" && name === "hq2.jpg");
  const [width, height] = !has ? [120, 90] : name.startsWith("hq720") ? [1280, 720] : [480, 360];
  return { status: has ? 200 : 404, body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>` };
}

// For something that should happen soon, but mustn't be waited for for ever.
function within(ms, promise) {
  let timer;
  const enough = new Promise((resolve) => { timer = setTimeout(resolve, ms); });
  return Promise.race([promise, enough]).finally(() => clearTimeout(timer));
}

function findBrowser() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const windows = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
  const places = [
    ...windows.map((dir) => dir + "/Google/Chrome/Application/chrome.exe"),
    ...windows.map((dir) => dir + "/Microsoft/Edge/Application/msedge.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/microsoft-edge",
    "/usr/bin/chromium",
  ];
  const found = places.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Couldn't find Chrome or Edge. Set BROWSER_PATH to where one is.");
  return found;
}

// DevTools messages are JSON with a zero byte after each.
function connect(child) {
  const [, , , toBrowser, fromBrowser] = child.stdio;
  const waiting = new Map();
  const listeners = new Set();
  let lastId = 0;
  let unread = "";
  fromBrowser.setEncoding("utf8");
  fromBrowser.on("data", (chunk) => {
    const messages = (unread + chunk).split("\0");
    unread = messages.pop();
    for (const text of messages) {
      const msg = JSON.parse(text);
      const call = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (!call) for (const listener of listeners) listener(msg);
      else if (msg.error) call.reject(new Error(call.method + ": " + msg.error.message));
      else call.resolve(msg.result);
    }
  });
  toBrowser.on("error", () => {}); // the browser went away: whoever is waiting times out
  return {
    // Calls back with every event from here on. Returns how to stop.
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send(method, params = {}, sessionId) {
      const id = ++lastId;
      toBrowser.write(JSON.stringify({ id, method, params, sessionId }) + "\0");
      return new Promise((resolve, reject) => waiting.set(id, { method, resolve, reject }));
    },
  };
}

// A page, or the popup. Functions passed in run over there, so they can't use
// anything from the test but their arguments.
class Page {
  constructor(browser, targetId, sessionId) {
    Object.assign(this, { browser, targetId, sessionId, asked: [], errors: [], unplugWorld: null });
    browser.listen((msg) => {
      if (msg.sessionId === sessionId) this.#hear(msg);
    });
  }

  send(method, params) {
    return this.browser.send(method, params, this.sessionId);
  }

  #hear({ method, params }) {
    if (method === "Runtime.executionContextCreated" && params.context.origin === this.browser.origin) {
      this.unplugWorld = params.context.id;
    } else if (method === "Runtime.executionContextsCleared") {
      this.unplugWorld = null;
    } else if (method === "Runtime.exceptionThrown") {
      const { exception, text } = params.exceptionDetails;
      this.errors.push((exception && exception.description) || text);
    } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      this.errors.push(params.args.map((a) => a.value ?? a.description).join(" "));
    } else if (method === "Fetch.requestPaused") {
      this.#answer(params);
    }
  }

  // Only the page itself exists, and YouTube's pictures; the rest is "not
  // found".
  #answer({ requestId, request, resourceType }) {
    const url = new URL(request.url);
    this.asked.push(request.url);
    if (url.hostname === "i.ytimg.com") {
      const { status, body } = picture(url);
      this.send("Fetch.fulfillRequest", {
        requestId,
        responseCode: status,
        responseHeaders: [{ name: "content-type", value: "image/svg+xml" }, { name: "access-control-allow-origin", value: "*" }],
        body: btoa(body),
      }).catch(() => {});
      return;
    }
    const site = url.hostname + (url.searchParams.has("new") ? "?new" : "");
    const file = resourceType === "Document" ? PAGE_FOR[site] : url.pathname === "/stand-in.js" && "stand-in.js";
    const type = resourceType === "Document" ? "text/html" : "text/javascript";
    const slow = /^\/slow-(\d+)\.js$/.exec(url.pathname); // a script that takes a while
    sleep(slow ? +slow[1] : 0).then(() => this.send("Fetch.fulfillRequest", {
      requestId,
      responseCode: file || resourceType === "Document" ? 200 : 404,
      responseHeaders: [{ name: "content-type", value: type + "; charset=utf-8" }],
      body: file ? fs.readFileSync(PAGES + file, "base64") : btoa("<!DOCTYPE html><title>Somewhere else</title>"),
    })).catch(() => {}); // it navigated away
  }

  async #evaluate(contextId, fn, args) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      returnByValue: true,
      awaitPromise: true,
      contextId,
    });
    if (exceptionDetails) throw new Error((exceptionDetails.exception && exceptionDetails.exception.description) || exceptionDetails.text);
    return result.value;
  }

  // In the page, as its own scripts would.
  run(fn, ...args) {
    return this.#evaluate(undefined, fn, args);
  }

  // Where Unplug's scripts run: with browser.* and into its closed shadow roots.
  async inside(fn, ...args) {
    for (let i = 0; i < 100 && !this.unplugWorld; i++) await sleep(20);
    return this.#evaluate(this.unplugWorld, fn, args);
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

  async goto(url) {
    let stop;
    const loaded = new Promise((resolve) => {
      let there = false; // the page being left can still finish loading
      stop = this.browser.listen((msg) => {
        if (msg.sessionId !== this.sessionId) return;
        if (msg.method === "Page.frameNavigated" && !msg.params.frame.parentId) there = true;
        if (msg.method === "Page.loadEventFired" && there) resolve();
      });
    });
    await this.send("Page.navigate", { url });
    await within(5000, loaded);
    stop();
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

  #mouse(type, { x, y }, more = {}) {
    return this.send("Input.dispatchMouseEvent", { type, x, y, ...more });
  }

  // Both take a selector or a { x, y }.
  async point(at) {
    await this.#mouse("mouseMoved", typeof at === "string" ? await this.spot(at) : at);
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
      await this.#mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    }
    this.pointer = to;
    return this.run((css) => document.querySelector(css).matches(":hover"), selector);
  }

  async click(at) {
    const where = typeof at === "string" ? await this.spot(at) : at;
    await this.#mouse("mouseMoved", where);
    await this.#mouse("mousePressed", where, { button: "left", clickCount: 1 });
    await this.#mouse("mouseReleased", where, { button: "left", clickCount: 1 });
  }

  // Presses at the first place, goes past the others, and lets go at the last.
  async drag(...places) {
    const spots = [];
    for (const at of places) spots.push(await this.spot(at));
    await this.#mouse("mouseMoved", spots[0]);
    await this.#mouse("mousePressed", spots[0], { button: "left", clickCount: 1 });
    for (const at of spots.slice(1)) await this.#mouse("mouseMoved", at, { button: "left", buttons: 1 });
    await this.#mouse("mouseReleased", spots.at(-1), { button: "left", clickCount: 1 });
  }

  async press(key) {
    const codes = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Tab: 9 };
    const event = { key, code: key, windowsVirtualKeyCode: codes[key], text: key === "Enter" ? "\r" : undefined };
    await this.send("Input.dispatchKeyEvent", { type: event.text ? "keyDown" : "rawKeyDown", ...event });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...event, text: undefined });
  }

  async close() {
    await this.browser.send("Target.closeTarget", { targetId: this.targetId }).catch(() => {}); // closed itself
    await this.browser.gone(this.targetId); // the next popup would be taken for this one
  }
}

class Browser {
  pages = [];

  static async start({ storageDelay, screen = "1600x1200" }) {
    const browser = new Browser();
    browser.dir = fs.mkdtempSync(path.join(os.tmpdir(), "unplug-test-"));
    browser.child = spawn(
      findBrowser(),
      [
        "--headless=new",
        "--remote-debugging-pipe",
        "--enable-unsafe-extension-debugging",
        "--user-data-dir=" + path.join(browser.dir, "profile"),
        "--window-size=1400,1000",
        `--screen-info={${screen}}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--mute-audio",
        // Nothing gets out, whatever asks: the pages are answered before this.
        "--host-resolver-rules=MAP * ~NOTFOUND",
        ...(process.env.CI ? ["--no-sandbox"] : []),
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] }
    );
    Object.assign(browser, connect(browser.child));

    const from = storageDelay ? browser.#slowCopy(storageDelay) : REPO;
    const { id } = await browser.send("Extensions.loadUnpacked", { path: from });
    browser.origin = "chrome-extension://" + id;
    browser.id = id;
    // Installing opens the welcome page: the tests' way to Unplug's storage.
    browser.welcome = await browser.#attach(await browser.#target((t) => t.url.startsWith(browser.origin + "/options/")));
    await browser.welcome.until(() => typeof browser === "object" && document.readyState === "complete");
    return browser;
  }

  // Unplug with storage that takes its time to answer, as it can when the
  // browser has only just started.
  #slowCopy(ms) {
    const to = path.join(this.dir, "extension");
    for (const part of PACKED) fs.cpSync(path.join(REPO, part), path.join(to, part), { recursive: true });
    fs.appendFileSync(
      path.join(to, "lib/browser-polyfill.js"),
      `;if (location.protocol === "https:") {
        const area = browser.storage.local;
        const get = area.get.bind(area);
        area.get = (keys) => new Promise((done) => setTimeout(done, ${ms})).then(() => get(keys));
      }`
    );
    return to;
  }

  async #find(matches) {
    const { targetInfos } = await this.send("Target.getTargets", { filter: [{}] });
    return targetInfos.find(matches);
  }

  async #target(matches) {
    for (let i = 0; i < 100; i++) {
      const found = await this.#find(matches);
      if (found) return found.targetId;
      await sleep(50);
    }
    throw new Error("No such page: " + matches);
  }

  async gone(targetId) {
    for (let i = 0; i < 100 && (await this.#find((t) => t.targetId === targetId)); i++) await sleep(20);
  }

  async #attach(targetId) {
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new Page(this, targetId, sessionId);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    return page;
  }

  // Opens an address in a window of its own: a tab behind another one isn't
  // drawn, so Unplug wouldn't look at it.
  async open(url) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank", newWindow: true });
    const page = await this.#attach(targetId);
    this.pages.push(page);
    await page.send("Fetch.enable", { patterns: [{ urlPattern: "http*://*" }] });
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await page.goto(url);
    return page;
  }

  // Presses the toolbar button on a page's tab, and returns the popup.
  async popup(page) {
    await this.send("Target.activateTarget", { targetId: page.targetId });
    const url = await page.run(() => location.href);
    const targetId = await this.#target((t) => t.type === "tab" && t.url === url);
    await this.send("Extensions.triggerAction", { id: this.id, targetId });
    const popup = await this.#attach(await this.#target((t) => t.url === this.origin + "/popup/popup.html"));
    this.pages.push(popup);
    await popup.until(() => document.querySelector(".chip, .sites button"));
    return popup;
  }

  // ── Unplug's storage ──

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

  // Where Unplug may run by itself: "ON_ALL_SITES" is everywhere it asks for,
  // "ON_CLICK" nowhere. People choose on the browser's page for extensions, so
  // that's where this does it.
  async access(how) {
    if (!this.extensions) {
      const { targetId } = await this.send("Target.createTarget", { url: "chrome://extensions/" });
      this.extensions = await this.#attach(targetId);
    }
    await this.extensions.until(() => !!chrome.developerPrivate);
    await this.extensions.run((extensionId, hostAccess) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId, hostAccess }), this.id, how);
  }

  // Sends every tab what the popup would send to one.
  tell(message) {
    return this.welcome.run(async (msg) => {
      for (const tab of await chrome.tabs.query({})) await chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
    }, message);
  }

  async close() {
    const gone = new Promise((resolve) => this.child.once("exit", resolve));
    this.send("Browser.close").catch(() => {});
    await within(3000, gone);
    this.child.kill(); // if it hasn't by now
    fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

// Every on/off switch on every site, off.
export function allOff() {
  const values = {};
  for (const site of SITES) for (const s of site.settings) if (s.type !== "select") values[s.key] = false;
  return values;
}

export const switchesOf = (siteId) => SITES.find((s) => s.id === siteId).settings.filter((s) => s.type !== "select");

export const startBrowser = (options = {}) => Browser.start(options);
