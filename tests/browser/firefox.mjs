/**
 * Unplug - Firefox, for the tests
 *
 * Driven over WebDriver BiDi, which Firefox comes with. See driver.mjs.
 *
 * What runs is a copy of Unplug with two more permissions: they let a test look
 * at a page from inside Unplug, and tell the tabs apart. And there's no way to
 * press a toolbar button, so the popup opens in a window, for the tab that's
 * named in its address.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { read } from "../load.mjs";
import { Browser, Page, changedCopy, conversation, fetchStandIn, launch, sleep, slowStorage, takeAway, within } from "./driver.mjs";

const PLACES = [
  process.env.PROGRAMFILES + "/Mozilla Firefox/firefox.exe",
  "/Applications/Firefox.app/Contents/MacOS/firefox",
  "/usr/bin/firefox",
  "/snap/bin/firefox",
];

const ID = JSON.parse(read("manifest.json")).browser_specific_settings.gecko.id;
const ORIGIN = "moz-extension://11111111-2222-4333-8444-555555555555"; // instead of a new one each time

const POPUP_FOR_TAB = `if (location.pathname === "/popup/popup.html") {
  browser.tabs.query = () => browser.tabs.get(+location.hash.slice(1)).then((tab) => [tab]);
}`;

const SETTINGS = {
  "extensions.webextensions.uuids": JSON.stringify({ [ID]: ORIGIN.split("//")[1] }),
  "browser.shell.checkDefaultBrowser": false,
  "browser.startup.homepage_override.mstone": "ignore",
  "browser.aboutwelcome.enabled": false,
  "datareporting.policy.dataSubmissionEnabled": false,
  "media.volume_scale": "0.0",
  "dom.allow_scripts_to_close_windows": true, // as the popup does
  "extensions.webextOptionalPermissionPrompts": false, // yes to all of them
  // Nothing gets out, whatever asks: the pages are answered before this.
  "network.proxy.type": 1,
  "network.proxy.http": "127.0.0.1",
  "network.proxy.http_port": 9,
  "network.proxy.ssl": "127.0.0.1",
  "network.proxy.ssl_port": 9,
};

const KEYS = { Enter: "\uE007", Escape: "\uE00C", ArrowLeft: "\uE012", ArrowUp: "\uE013", ArrowRight: "\uE014", ArrowDown: "\uE015", Tab: "\uE004" };

class FirefoxPage extends Page {
  constructor(browser, context, tabId) {
    super(browser);
    Object.assign(this, { context, tabId });
    const frames = new Set([context]); // with the page they're in
    browser.listen((msg) => {
      const { params } = msg;
      if (msg.method === "browsingContext.contextCreated" && frames.has(params.parent)) frames.add(params.context);
      if (frames.has(params.context) || (params.source && frames.has(params.source.context))) this.#hear(msg);
    });
  }

  send(method, params) {
    return this.browser.send(method, { context: this.context, ...params });
  }

  #hear({ method, params }) {
    if (method === "log.entryAdded" && params.level === "error") this.errors.push(params.text);
    else if (method === "network.beforeRequestSent" && params.isBlocked) this.#answer(params.request, params.navigation).catch(() => {}); // it navigated away
  }

  async #answer({ request, url }, navigation) {
    this.asked.push(url);
    const { status, type, body, location } = await fetchStandIn(url, !!navigation);
    const header = (name, value) => ({ name, value: { type: "string", value } });
    await this.browser.send("network.provideResponse", {
      request,
      statusCode: status,
      reasonPhrase: "",
      headers: [header("content-type", type), header("access-control-allow-origin", "*"), ...(location ? [header("location", location)] : [])],
      body: { type: "base64", value: Buffer.from(body).toString("base64") },
    });
  }

  async #evaluate(code) {
    const { result, exceptionDetails } = await this.browser.send("script.evaluate", {
      expression: `(async () => JSON.stringify(await ${code}))()`,
      target: { context: this.context },
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value && JSON.parse(result.value);
  }

  // In the page, as its own scripts would.
  run(fn, ...args) {
    return this.#evaluate(`(${fn})(...${JSON.stringify(args)})`);
  }

  // Where Unplug's scripts run: with browser.* and into its closed shadow roots.
  inside(fn, ...args) {
    const { welcome } = this.browser;
    return welcome.#evaluate(
      `browser.scripting.executeScript({ target: { tabId: ${this.tabId} }, func: ${fn}, args: ${JSON.stringify(args)} }).then(([{ result, error }]) => {
        if (error) throw error;
        return result;
      })`
    );
  }

  // In every page that opens here from now on, before that page's own scripts.
  early(fn, ...args) {
    return this.browser.send("script.addPreloadScript", {
      functionDeclaration: `() => { (${fn})(...${JSON.stringify(args)}); }`,
      contexts: [this.context],
    });
  }

  async goto(url) {
    let stop;
    const loaded = new Promise((resolve) => {
      let there = false; // the page being left can still finish loading
      stop = this.browser.listen(({ method, params }) => {
        if (params.context !== this.context) return;
        if (method === "browsingContext.navigationCommitted") there = true;
        if (method === "browsingContext.load" && there) resolve();
      });
    });
    await this.send("browsingContext.navigate", { url, wait: "none" }).catch((e) => {
      if (!e.message.includes("NS_BINDING_ABORTED")) throw e; // that's a page that went elsewhere at once
    });
    await within(5000, loaded);
    stop();
  }

  #act(type, id, actions, more) {
    return this.send("input.performActions", { actions: [{ type, id, actions, ...more }] });
  }

  #mouse(action) {
    return this.#act("pointer", "mouse", [action], { parameters: { pointerType: "mouse" } });
  }

  move({ x, y }) {
    return this.#mouse({ type: "pointerMove", x: Math.round(x), y: Math.round(y) });
  }

  down() {
    return this.#mouse({ type: "pointerDown", button: 0 });
  }

  up() {
    return this.#mouse({ type: "pointerUp", button: 0 });
  }

  type(text) {
    return this.#act("key", "keyboard", [...text].flatMap((value) => [{ type: "keyDown", value }, { type: "keyUp", value }]));
  }

  press(key) {
    return this.type(KEYS[key]);
  }

  async close() {
    await this.send("browsingContext.close").catch(() => {}); // closed itself
  }
}

class Firefox extends Browser {
  #last = Promise.resolve();

  // One at a time, to know which tab is whose.
  #window() {
    const tabs = () => this.welcome.run(() => browser.tabs.query({}).then((list) => list.map((tab) => tab.id)));
    this.#last = this.#last.then(async () => {
      const others = await tabs();
      const { context } = await this.send("browsingContext.create", { type: "window" });
      return new FirefoxPage(this, context, (await tabs()).find((id) => !others.includes(id)));
    });
    return this.#last;
  }

  // Opens an address in a window of its own: a tab behind another one isn't
  // drawn, so Unplug wouldn't look at it.
  async open(url) {
    const page = await this.#window();
    this.pages.push(page);
    await page.send("browsingContext.setViewport", { viewport: { width: 1400, height: 1000 } });
    await page.goto(url);
    return page;
  }

  async popup(page) {
    const popup = await this.#window();
    this.pages.push(popup);
    await popup.send("browsingContext.setViewport", { viewport: { width: 400, height: Math.min(600, this.height - 100) } });
    // Not goto(): Firefox doesn't say when an extension's own page has loaded.
    await popup.send("browsingContext.navigate", { url: `${ORIGIN}/popup/popup.html#${page.tabId}`, wait: "none" });
    await popup.until(() => document.querySelector(".chip, .sites button"));
    return popup;
  }

  // See chromium.mjs. Only what comes of a click may ask for permissions.
  async access(how) {
    await this.welcome.run((what) => {
      const origins = browser.runtime.getManifest().content_scripts.flatMap((it) => it.matches);
      window.answer = new Promise((done) => {
        addEventListener("click", () => done(browser.permissions[what]({ origins })), { once: true });
      });
    }, how === "ON_CLICK" ? "remove" : "request");
    await this.welcome.click("h1");
    await this.welcome.run(() => window.answer);
  }

  async close() {
    const gone = new Promise((resolve) => this.child.once("exit", resolve));
    this.send("browser.close").catch(() => {});
    await within(5000, gone);
    this.child.kill(); // if it hasn't by now
    takeAway(this.dir);
  }
}

export async function start({ storageDelay, screen = "1600x1200" }) {
  const browser = new Firefox();
  browser.height = +screen.split("x")[1];
  browser.dir = fs.mkdtempSync(path.join(os.tmpdir(), "unplug-test-"));
  const profile = path.join(browser.dir, "profile");
  fs.mkdirSync(profile);
  fs.writeFileSync(
    path.join(profile, "user.js"),
    Object.entries(SETTINGS).map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`).join("")
  );
  // The last setting lets the tests into Unplug's own page.
  const env = { ...process.env, MOZ_HEADLESS_WIDTH: "1400", MOZ_HEADLESS_HEIGHT: "1000", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" };
  browser.child = launch(
    "Firefox",
    PLACES,
    ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port=0", "about:blank"],
    { stdio: ["ignore", "ignore", "pipe"], env }
  );

  // It says where to reach it once it's ready.
  const address = await within(30000, new Promise((resolve) => {
    let said = "";
    browser.child.stderr.setEncoding("utf8").on("data", (text) => {
      said += text;
      const [, url] = /WebDriver BiDi listening on (ws:\S+)/.exec(said) || [];
      if (url) resolve(url);
    });
  }));
  if (!address) throw new Error("Firefox didn't start");
  const socket = new WebSocket(address + "/session");
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));
  const talk = conversation((msg) => socket.send(JSON.stringify(msg)));
  socket.onmessage = ({ data }) => talk.receive(JSON.parse(data));
  Object.assign(browser, talk);

  await browser.send("session.new", { capabilities: {} });
  await browser.send("session.subscribe", {
    events: ["log.entryAdded", "network.beforeRequestSent", "browsingContext.contextCreated", "browsingContext.navigationCommitted", "browsingContext.load"],
  });
  await browser.send("network.addIntercept", {
    phases: ["beforeRequestSent"],
    urlPatterns: ["http", "https"].map((protocol) => ({ type: "pattern", protocol })),
  });
  const copy = changedCopy(browser.dir, {
    permissions: ["scripting", "tabs"],
    code: POPUP_FOR_TAB + (storageDelay ? "\n" + slowStorage(storageDelay) : ""),
  });
  await browser.send("webExtension.install", { extensionData: { type: "path", path: copy } });

  let welcome;
  for (let i = 0; i < 200 && !welcome; i++) {
    if (i) await sleep(50);
    const { contexts } = await browser.send("browsingContext.getTree");
    welcome = contexts.find((it) => it.url.startsWith(ORIGIN));
  }
  browser.welcome = new FirefoxPage(browser, welcome.context);
  await browser.welcome.until(() => typeof browser === "object" && document.readyState === "complete");
  return browser;
}
