/**
 * Unplug - Chrome or Edge, for the tests
 *
 * Driven over a DevTools pipe: the only way in that lets a test install an
 * extension and press its toolbar button. See driver.mjs.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT } from "../load.mjs";
import { Browser, Page, changedCopy, conversation, fetchStandIn, launch, sleep, slowStorage, within } from "./driver.mjs";

const WINDOWS = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
const PLACES = [
  ...WINDOWS.map((dir) => dir + "/Google/Chrome/Application/chrome.exe"),
  ...WINDOWS.map((dir) => dir + "/Microsoft/Edge/Application/msedge.exe"),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/microsoft-edge",
  "/usr/bin/chromium",
];

// DevTools messages are JSON with a zero byte after each.
function connect(child) {
  const [, , , toBrowser, fromBrowser] = child.stdio;
  toBrowser.on("error", () => {}); // the browser went away: whoever is waiting times out
  const talk = conversation((msg) => toBrowser.write(JSON.stringify(msg) + "\0"));
  let unread = "";
  fromBrowser.setEncoding("utf8");
  fromBrowser.on("data", (chunk) => {
    const messages = (unread + chunk).split("\0");
    unread = messages.pop();
    for (const text of messages) talk.receive(JSON.parse(text));
  });
  return talk;
}

class ChromiumPage extends Page {
  #unplugWorld = null; // where its content scripts run
  #held = false;

  constructor(browser, targetId, sessionId) {
    super(browser);
    Object.assign(this, { targetId, sessionId });
    browser.listen((msg) => {
      if (msg.sessionId === sessionId) this.#hear(msg);
    });
  }

  send(method, params) {
    return this.browser.send(method, params, this.sessionId);
  }

  #hear({ method, params }) {
    if (method === "Runtime.executionContextCreated" && params.context.origin === this.browser.origin) {
      const { frameId } = params.context.auxData; // the page's own has the tab's name
      if (frameId === this.targetId) this.#unplugWorld = params.context.id;
    } else if (method === "Runtime.executionContextsCleared") {
      this.#unplugWorld = null;
    } else if (method === "Runtime.exceptionThrown") {
      const { exception, text } = params.exceptionDetails;
      this.errors.push((exception && exception.description) || text);
    } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      this.errors.push(params.args.map((a) => a.value ?? a.description).join(" "));
    } else if (method === "Fetch.requestPaused") {
      this.#answer(params).catch(() => {}); // it navigated away
    }
  }

  async #answer({ requestId, request, resourceType }) {
    this.asked.push(request.url);
    const { status, type, body, location } = await fetchStandIn(request.url, resourceType === "Document");
    await this.send("Fetch.fulfillRequest", {
      requestId,
      responseCode: status,
      responseHeaders: [
        { name: "content-type", value: type },
        { name: "access-control-allow-origin", value: "*" },
        ...(location ? [{ name: "location", value: location }] : []),
      ],
      body: Buffer.from(body).toString("base64"),
    });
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
    for (let i = 0; i < 100 && !this.#unplugWorld; i++) await sleep(20);
    return this.#evaluate(this.#unplugWorld, fn, args);
  }

  // In every page that opens here from now on, before that page's own scripts.
  early(fn, ...args) {
    return this.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${fn})(...${JSON.stringify(args)})` });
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

  #mouse(type, { x, y }, more = {}) {
    return this.send("Input.dispatchMouseEvent", { type, x, y, ...more });
  }

  move(at) {
    return this.#mouse("mouseMoved", at, this.#held ? { button: "left", buttons: 1 } : {});
  }

  down(at) {
    this.#held = true;
    return this.#mouse("mousePressed", at, { button: "left", clickCount: 1 });
  }

  up(at) {
    this.#held = false;
    return this.#mouse("mouseReleased", at, { button: "left", clickCount: 1 });
  }

  async press(key) {
    const codes = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Tab: 9 };
    const event = { key, code: key, windowsVirtualKeyCode: codes[key], text: key === "Enter" ? "\r" : undefined };
    await this.send("Input.dispatchKeyEvent", { type: event.text ? "keyDown" : "rawKeyDown", ...event });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...event, text: undefined });
  }

  type(text) {
    return this.send("Input.insertText", { text });
  }

  async close() {
    await this.browser.send("Target.closeTarget", { targetId: this.targetId }).catch(() => {}); // closed itself
    await this.browser.gone(this.targetId); // the next popup would be taken for this one
  }
}

class Chromium extends Browser {
  async #find(matches) {
    const { targetInfos } = await this.send("Target.getTargets", { filter: [{}] });
    return targetInfos.find(matches);
  }

  async target(matches) {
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

  async attach(targetId) {
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new ChromiumPage(this, targetId, sessionId);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    return page;
  }

  // Opens an address in a window of its own: a tab behind another one isn't
  // drawn, so Unplug wouldn't look at it.
  async open(url) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank", newWindow: true });
    const page = await this.attach(targetId);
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
    const targetId = await this.target((t) => t.type === "tab" && t.url === url);
    await this.send("Extensions.triggerAction", { id: this.id, targetId });
    const popup = await this.attach(await this.target((t) => t.url === this.origin + "/popup/popup.html"));
    this.pages.push(popup);
    await popup.until(() => document.querySelector(".chip, .sites button"));
    return popup;
  }

  // Where Unplug may run by itself: "ON_ALL_SITES" is everywhere it asks for,
  // "ON_CLICK" nowhere. People choose on the browser's page for extensions, so
  // that's where this does it.
  async access(how) {
    if (!this.extensions) {
      const { targetId } = await this.send("Target.createTarget", { url: "chrome://extensions/" });
      this.extensions = await this.attach(targetId);
    }
    await this.extensions.until(() => !!chrome.developerPrivate);
    await this.extensions.run((extensionId, hostAccess) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId, hostAccess }), this.id, how);
  }

  async close() {
    const gone = new Promise((resolve) => this.child.once("exit", resolve));
    this.send("Browser.close").catch(() => {});
    await within(3000, gone);
    this.child.kill(); // if it hasn't by now
    fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

export async function start({ storageDelay, screen = "1600x1200" }) {
  const browser = new Chromium();
  browser.dir = fs.mkdtempSync(path.join(os.tmpdir(), "unplug-test-"));
  browser.child = launch(
    "Chrome or Edge",
    PLACES,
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

  const from = storageDelay ? changedCopy(browser.dir, { code: slowStorage(storageDelay) }) : path.resolve(ROOT);
  const { id } = await browser.send("Extensions.loadUnpacked", { path: from });
  browser.origin = "chrome-extension://" + id;
  browser.id = id;
  browser.welcome = await browser.attach(await browser.target((t) => t.url.startsWith(browser.origin + "/options/")));
  await browser.welcome.until(() => typeof browser === "object" && document.readyState === "complete");
  return browser;
}
