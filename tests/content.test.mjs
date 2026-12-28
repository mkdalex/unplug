// What the site scripts share (lib/site-runtime.js), and the YouTube script's
// Shorts redirect (content/unplug.js), with stand-ins for the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, mockStorage, plain, read } from "./load.mjs";

class FakeElement {
  attrs = {};
  writes = 0;
  hasAttribute(name) { return name in this.attrs; }
  getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
  setAttribute(name, value) { this.attrs[name] = value; this.writes++; }
  removeAttribute(name) { delete this.attrs[name]; this.writes++; }
}

test("a mark comes off an element that no longer needs it", () => {
  const mark = loadScripts(["lib/site-runtime.js"])("unplugMark");
  const [a, b] = [new FakeElement(), new FakeElement()];
  mark("data-short", new Set([a]));
  assert.equal(a.getAttribute("data-short"), "true");
  mark("data-short", new Set([b]));
  assert.equal(a.getAttribute("data-short"), null, "the tile shows something else now");
  assert.equal(b.getAttribute("data-short"), "true");
  mark("data-other", new Set([b]));
  mark("data-short", new Set([b]));
  assert.equal(b.writes, 2, "marks that are already there aren't rewritten");
  mark("data-short", new Set());
  assert.deepEqual(b.attrs, { "data-other": "true" });
});

test("a button that does nothing isn't pressed for ever", () => {
  const presser = loadScripts(["lib/site-runtime.js"], {
    document: { readyState: "complete" },
    setTimeout: (fn) => timers.push(fn),
  })("unplugPresser");
  const timers = [];
  let clicks = 0;
  let page = "/home";
  let wrong = true;
  const press = presser({ find: () => (wrong ? { click: () => clicks++ } : null), every: 1000, tries: 3, subject: () => page });
  const wait = () => timers.shift()();

  press();
  press();
  press();
  assert.equal(clicks, 1, "one press, however often the page changes");
  while (timers.length) wait();
  press();
  assert.equal(clicks, 3, "then it gives up");
  page = "/other";
  press();
  assert.equal(clicks, 4, "and tries again on another page");

  wrong = false; // it worked
  wait();
  assert.equal(timers.length, 0, "nothing left to check");
  wrong = true; // switched back again
  press();
  assert.equal(clicks, 5);
});

test("it doesn't give up while the page is still loading", () => {
  const document = { readyState: "loading" };
  const timers = [];
  let clicks = 0;
  const presser = loadScripts(["lib/site-runtime.js"], { document, setTimeout: (fn) => timers.push(fn) })("unplugPresser");
  presser({ find: () => ({ click: () => clicks++ }), every: 1000, tries: 3, subject: () => "/home" })();
  for (let i = 0; i < 9; i++) timers.shift()();
  assert.equal(clicks, 10, "nothing may be listening yet");
  document.readyState = "interactive";
  while (timers.length) timers.shift()();
  assert.equal(clicks, 13);
});

// A site with a few passes on a page that never changes by itself.
// `answer` can hold back what storage says, or make it fail.
function startSite(stored, passes, { answer = (d) => d, onApply } = {}) {
  const storage = mockStorage(stored);
  const { get } = storage.browser.storage.local;
  storage.browser.storage.local.get = (keys) => get(keys).then(answer);
  const frames = [];
  const listeners = [];
  const errors = [];
  const shared = {}; // what the runtime lends lib/show-me.js
  const listen = { addListener() {}, removeListener() {} };
  const run = loadScripts(["lib/settings.js", "lib/site-runtime.js"], {
    document: { documentElement: new FakeElement(), body: {}, hidden: false, addEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {} },
    location: { pathname: "/" },
    performance: { now: () => 1e6 },
    MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn) => frames.push(fn),
    setTimeout: (fn) => frames.push(fn),
    clearTimeout() {},
    console: { warn() {}, error: (...a) => errors.push(a.join(" ")) },
    unplugShowMe: (page) => ((shared.page = page), { refresh() {} }),
    unplugPicker() {},
    browser: {
      runtime: { id: "test", sendMessage: () => Promise.resolve(), onMessage: listen },
      storage: { ...storage.browser.storage, onChanged: { addListener: (fn) => listeners.push(fn), removeListener() {} } },
    },
  });
  run("unplugStartSite")({ site: run('unplugSiteById("youtube")'), passes, onApply });
  const settle = async () => {
    await new Promise(setImmediate); // lets everything already answered through
    while (frames.length) frames.shift()();
  };
  const set = (key, newValue) => listeners.forEach((fn) => fn({ [key]: { newValue } }, "local"));
  return { settle, set, errors, shared };
}

test("a pass runs only while one of its settings is on, and once more to tidy up", async () => {
  const runs = [];
  const page = startSite({ hideShorts: true, hideComments: false }, [
    { keys: ["hideShorts"], run: () => runs.push("shorts") },
    { keys: ["hideComments", "hideLiveChat"], run: () => runs.push("comments") },
  ]);
  await page.settle();
  assert.ok(runs.includes("shorts") && !runs.includes("comments"));

  runs.length = 0;
  page.set("hideShorts", false);
  await page.settle();
  assert.deepEqual(runs, ["shorts"], "once, to put things back");
  page.set("hideLiveChat", true);
  await page.settle();
  assert.deepEqual(runs, ["shorts", "comments"]);
});

test("a pass that breaks doesn't stop the others, and says so once", async () => {
  const runs = [];
  const page = startSite({}, [
    { keys: ["hideShorts"], run: () => { throw new Error("the site changed"); } },
    { keys: ["hideSponsored"], run: () => runs.push("sponsored") },
  ]);
  await page.settle();
  const before = runs.length;
  assert.ok(before > 0);
  page.set("hideComments", true);
  await page.settle();
  assert.ok(runs.length > before, "still running");
  assert.equal(page.errors.length, 1);
  assert.match(page.errors[0], /hideShorts/);
});

test("nothing acts on the page before the stored settings are in", async () => {
  const seen = [];
  let release;
  const page = startSite(
    { hideShorts: false },
    [{ keys: ["hideShorts"], run: () => seen.push("redirected") }],
    { answer: (d) => new Promise((r) => (release = () => r(d))), onApply: () => seen.push("applied") }
  );
  await page.settle();
  page.set("hideComments", false); // another tab's popup, meanwhile
  await page.settle();
  assert.deepEqual(seen, [], "the defaults say Shorts are hidden; the user said otherwise");
  release();
  await page.settle();
  assert.deepEqual(seen, ["applied"]);
});

test("settings that can't be read leave the defaults working", async () => {
  const seen = [];
  const page = startSite({}, [{ keys: ["hideShorts"], run: () => seen.push("ran") }], {
    answer: () => Promise.reject(new Error("storage is broken")),
  });
  await page.settle();
  assert.ok(seen.length > 0);
  assert.match(page.errors[0], /couldn't read your settings/);
});

// A site script's configuration, without a page to run on.
function siteConfig(file, location = { origin: "https://example.com", pathname: "/", search: "" }) {
  let config = null;
  const window = {
    location,
    document: { documentElement: new FakeElement(), addEventListener() {} },
    addEventListener() {},
  };
  loadScripts(["lib/settings.js", file], {
    ...window,
    window: Object.assign(window, { top: window }),
    ResizeObserver: class { observe() {} unobserve() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    performance: { now: () => 0 },
    unplugCalmCard: () => ({}),
    unplugInside: (components, find) => Object.assign(() => {}, { components: components.split(", "), find }),
    unplugLabel: () => "",
    unplugPresser: () => () => {},
    unplugStartSite: (c) => (config = c),
  });
  return config;
}

// The CSS hides what the passes mark, and passes only run for the settings
// they list - so a mark used by a setting that isn't listed would never be
// there, and the switch would do nothing. The same goes for the parts they
// give to what's inside a component.
test("every mark a setting's CSS relies on is made by a pass that runs for it", () => {
  for (const [file, css] of [
    ["content/unplug.js", "content/unplug.css"],
    ["content/reddit.js", "content/reddit.css"],
    ["content/x.js", "content/x.css"],
    ["content/linkedin.js", "content/linkedin.css"],
  ]) {
    const config = siteConfig(file);
    const keys = new Set(plain(config.site.settings).map((s) => s.key));
    for (const pass of config.passes) for (const k of pass.keys) assert.ok(keys.has(k), `${file}: no setting called ${k}`);

    // Each pass's source, with everything in the script it uses.
    const parts = new Map(
      read(file).replace(/\r/g, "").split(/\n(?=  (?:const|let|function) \w)/).map((text) => [(/^  (?:const|let|function) (\w+)/.exec(text) || [])[1], text])
    );
    const sourceOf = (name, seen = new Set()) => {
      if (seen.has(name) || !parts.has(name)) return "";
      seen.add(name);
      return parts.get(name) + [...new Set(parts.get(name).match(/\w+/g))].map((word) => sourceOf(word, seen)).join("");
    };

    let checked = 0;
    for (const selector of read(css).replace(/\/\*[\s\S]*?\*\//g, "").split(/[,{}]/)) {
      const key = (/html\[data-unplug-(\w+)="true"\]/.exec(selector) || [])[1];
      if (!keys.has(key)) continue;
      const [, component, part] = /([#\w-]+)::part\(([\w-]+)\)/.exec(selector) || [];
      if (part) {
        const given = config.passes.some(
          (p) => p.keys.includes(key) && p.run.find && p.run.components.includes(component) && sourceOf(p.run.find.name).includes(`"${part}"`)
        );
        assert.ok(given, `${key} needs ${part} in ${component}, which no pass gives it`);
        checked++;
      }
      for (const [, mark] of selector.matchAll(/[^l]\[(data-unplug-[a-z-]+)="true"\]/g)) {
        const made = config.passes.some((p) => p.keys.includes(key) && sourceOf(p.run.name).includes(mark));
        assert.ok(made, `${key} needs ${mark}, which no pass makes for it`);
        checked++;
      }
    }
    assert.ok(checked > 1, `${file}: ${checked} marks checked`);
  }
});

// LinkedIn moved its feed once without anything here noticing, and then the
// popup said it was on the feed while the page thought it wasn't.
test("LinkedIn's page and the popup agree on which addresses are the feed", () => {
  const location = { origin: "https://www.linkedin.com", pathname: "/", search: "" };
  const { route } = siteConfig("content/linkedin.js", location);
  const run = loadScripts(["lib/settings.js", "lib/plan.js"]);
  const at = (path) => ((location.pathname = path), route());

  const feed = ["/", "/feed", "/feed/", "/feed/foryou", "/feed/foryou/", "/feed/network/"];
  const others = ["/feed/update/urn:li:activity:1/", "/feed/hashtag/bread/", "/feed/following/", "/feed/news/", "/feedback/", "/jobs/", "/in/somebody/"];
  for (const path of [...feed, ...others]) {
    assert.equal(at(path), feed.includes(path) ? "feed" : "", path);
    assert.equal(run(`unplugPlanAt(unplugSiteById("linkedin"), "${path}").exact`), feed.includes(path), path + " in the popup");
  }

  // Writing a post has an address of its own, over the page you were on.
  assert.deepEqual([at("/feed/foryou/"), at("/sharing/compose")], ["feed", "feed"]);
  assert.deepEqual([at("/in/somebody/"), at("/sharing/compose")], ["", ""]);
});

const storage = (map) => ({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) });

// The YouTube script on a page at `path`, opened from `from` in `tab`, which
// is what sessionStorage holds: where it sent the page, what it asked of
// YouTube's app, and its timers, which only run when told to.
function youtube(path, on = ["hideShorts"], from = "", tab = new Map(), browser = new Map()) {
  const sentTo = [];
  const askedApp = [];
  const timers = new Map();
  const listeners = {};
  let config = null;
  let nextTimer = 1;
  let wentBack = 0;
  const location = { origin: "https://www.youtube.com", pathname: path, search: "", replace: (url) => sentTo.push(url) };
  const app = { dispatchEvent: (e) => askedApp.push([e.type, plain(e.detail.endpoint)]) };
  const addEventListener = (type, fn) => (listeners[type] = fn);
  loadScripts(["content/unplug.js"], {
    location,
    document: {
      documentElement: new FakeElement(), querySelectorAll: () => [], querySelector: (css) => (css === "ytd-app" ? app : null),
      referrer: from, addEventListener,
    },
    window: { addEventListener },
    history: { back: () => wentBack++ },
    CustomEvent: class { constructor(type, { detail }) { Object.assign(this, { type, detail }); } },
    ResizeObserver: class { observe() {} unobserve() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    sessionStorage: storage(tab),
    localStorage: storage(browser),
    setTimeout: (fn, ms) => (timers.set(nextTimer, { fn, ms }), nextTimer++),
    clearTimeout: (id) => timers.delete(id),
    unplugIsOn: (key) => on.includes(key),
    unplugSiteById: () => ({}),
    unplugCalmCard: () => ({}),
    unplugMark: () => {},
    unplugPresser: () => () => {},
    unplugStartSite: (c) => (config = c),
  });
  const runTimer = () => {
    const [[id, { fn, ms }]] = timers;
    timers.delete(id);
    fn();
    return ms;
  };
  return {
    sentTo, askedApp, timers, location, on, runTimer,
    open: () => config.onApply(null),
    scan: () => config.passes.forEach((p) => p.run()),
    appIsReady: () => listeners["yt-navigate-finish"](),
    goBackTo(where) {
      location.pathname = where;
      wentBack = 0;
      listeners.popstate();
      return wentBack > 0;
    },
  };
}

test("a Shorts link opens in the normal player", () => {
  for (const [from, to] of [
    ["/shorts/abc123_-XYZ", "/watch?v=abc123_-XYZ"],
    ["/shorts/abc123_-XYZ/", "/watch?v=abc123_-XYZ"],
    ["/shorts", "/"],
    ["/shorts/", "/"],
  ]) {
    const page = youtube(from);
    page.open();
    assert.deepEqual(page.sentTo, ["https://www.youtube.com" + to], from);
  }
});

test("a channel's Shorts tab opens its other videos instead of a blank page", () => {
  for (const [from, to] of [
    ["/@MrBeast/shorts", "/@MrBeast/videos"],
    ["/@MrBeast/shorts/", "/@MrBeast/videos"],
    ["/channel/UC123/shorts", "/channel/UC123/videos"],
    ["/c/name/shorts", "/c/name/videos"],
  ]) {
    const page = youtube(from);
    page.open();
    assert.deepEqual(page.sentTo, ["https://www.youtube.com" + to], from);
  }
});

test("nothing is redirected when Shorts are allowed, or on other pages", () => {
  const allowed = youtube("/shorts/abc123", []);
  allowed.open();
  allowed.scan();
  assert.deepEqual(allowed.sentTo, []);
  for (const path of ["/", "/watch", "/@shorts/videos", "/@shorts", "/shortsfilm", "/hashtag/cats/shorts"]) {
    const page = youtube(path);
    page.open();
    page.scan();
    assert.deepEqual(page.sentTo, [], path);
  }
});

test("a Short that YouTube sends back is left alone, but only that one", () => {
  const isSentAway = (path, from) => {
    const page = youtube(path, ["hideShorts"], "https://www.youtube.com" + from);
    page.open();
    return page.sentTo.length > 0;
  };
  for (const from of ["/watch?v=abc123", "/watch?v=abc123&themeRefresh=1"]) {
    assert.equal(isSentAway("/shorts/abc123", from), false, from);
  }
  for (const from of ["/shorts/other45", "/watch?v=other45", "/results?search_query=cats", "/"]) {
    assert.equal(isSentAway("/shorts/abc123", from), true, from);
  }
  assert.equal(isSentAway("/shorts/", "/results?search_query=cats"), true, "every address starts with a slash");
});

test("so it is in Firefox, which doesn't say where a page was opened from", () => {
  const tab = new Map();
  const open = (path) => {
    const page = youtube(path, ["hideShorts"], "", tab);
    page.open();
    return page;
  };
  open("/shorts/abc123");
  const next = open("/watch"); // which then changes its address
  next.location.pathname = "/shorts/abc123";
  next.scan();
  assert.deepEqual(next.sentTo, []);
  next.location.pathname = "/shorts/other45";
  next.scan();
  assert.equal(next.sentTo.length, 1);

  assert.deepEqual(open("/shorts/other45").sentTo, [], "answered with the Short straight away");
  assert.equal(open("/shorts/other45").sentTo.length, 1, "opened again, it gets another chance");

  const noStorage = youtube("/shorts/abc123", ["hideShorts"], "", null);
  noStorage.open();
  assert.equal(noStorage.sentTo.length, 1);
});

test("when YouTube's server sends a Short back, its app is asked for it", () => {
  const tab = new Map();
  const browser = new Map();
  const open = (path, inTab = tab) => {
    const page = youtube(path, ["hideShorts"], "", inTab, browser);
    page.open();
    return page;
  };
  assert.equal(open("/shorts/abc123").sentTo.length, 1);
  const page = open("/shorts/abc123");
  page.scan();
  assert.deepEqual(page.askedApp, [], "it hears nothing until it's ready");
  page.appIsReady();
  page.scan();
  assert.equal(page.askedApp.length, 1);
  const [type, { commandMetadata, watchEndpoint }] = page.askedApp[0];
  assert.deepEqual(
    [type, watchEndpoint, commandMetadata.webCommandMetadata],
    ["yt-navigate", { videoId: "abc123" }, { url: "/watch?v=abc123", webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 }]
  );

  // Going back to where the app went on from, you're taken past it.
  page.location.pathname = "/watch";
  page.scan();
  assert.equal(page.goBackTo("/shorts/abc123"), true);
  page.scan();
  assert.equal(page.askedApp.length, 1, "not forward again while it's going back");
  assert.equal(page.goBackTo("/results"), false);
  page.on.length = 0;
  assert.equal(page.goBackTo("/shorts/abc123"), false, "Shorts are allowed now");

  // The next one goes to the app straight away, in any tab, for a day.
  const next = open("/shorts/other45", new Map());
  next.appIsReady();
  assert.deepEqual([next.sentTo.length, next.askedApp.length], [0, 1]);
  const [[key, noted]] = browser;
  assert.ok(Math.abs(Date.now() - noted) < 5000);
  browser.set(key, String(Date.now() - 25 * 60 * 60 * 1000));
  const later = open("/shorts/other45", new Map());
  later.appIsReady();
  assert.deepEqual([later.sentTo.length, later.askedApp.length], [1, 0]);
});

test("a Short waits for your settings, even if YouTube is ready before they're in", () => {
  const hasRefused = () => new Map([["unplug-refused", String(Date.now())]]);
  for (const browser of [new Map(), hasRefused()]) {
    const allowed = youtube("/shorts/abc123", ["hideShorts"], "", new Map(), browser);
    allowed.appIsReady(); // so far these are only the defaults
    allowed.on.length = 0;
    allowed.open();
    assert.deepEqual([allowed.sentTo, allowed.askedApp], [[], []]);
  }
  const page = youtube("/shorts/abc123", ["hideShorts"], "", new Map(), hasRefused());
  page.appIsReady();
  page.open();
  assert.deepEqual([page.sentTo.length, page.askedApp.length], [0, 1]);
});

test("a channel's videos aren't something to ask the app for", () => {
  const page = youtube("/@MrBeast/shorts", ["hideShorts"], "", new Map(), new Map([["unplug-refused", String(Date.now())]]));
  page.open();
  page.appIsReady();
  assert.deepEqual([page.sentTo, page.askedApp], [["https://www.youtube.com/@MrBeast/videos"], []]);

  const sentBack = youtube("/@MrBeast/shorts", ["hideShorts"], "https://www.youtube.com/@MrBeast/videos");
  sentBack.open();
  sentBack.appIsReady();
  assert.deepEqual([sentBack.sentTo, sentBack.askedApp], [[], []]);
});

test("a Short opened from inside YouTube is caught by the next scan", () => {
  const page = youtube("/results");
  page.open();
  page.location.pathname = "/shorts/abc123";
  page.scan();
  assert.deepEqual(page.sentTo, ["https://www.youtube.com/watch?v=abc123"]);
});

test("the redirect is asked for once, then again only if it got lost", () => {
  const page = youtube("/shorts/abc123");
  page.open();
  page.scan();
  page.scan();
  assert.equal(page.sentTo.length, 1, "asking again would start the request over");
  const first = page.runTimer();
  assert.equal(page.sentTo.length, 2);
  assert.ok(page.runTimer() > first, "each wait is longer, for slow connections");

  page.on.length = 0; // Shorts switched back on
  page.runTimer();
  assert.equal(page.sentTo.length, 3);
  assert.equal(page.timers.size, 0);
});
