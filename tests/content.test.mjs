// What the site scripts share (lib/site-runtime.js), and the YouTube script's
// Shorts redirect (content/unplug.js), with stand-ins for the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load.mjs";

class FakeElement {
  attrs = {};
  writes = 0;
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

// The YouTube script on a page at `path`: where it sent the page, and its
// timers, which only run when told to.
function youtube(path, on = ["hideShorts"]) {
  const sentTo = [];
  const timers = new Map();
  let config = null;
  let nextTimer = 1;
  const location = { origin: "https://www.youtube.com", pathname: path, search: "", replace: (url) => sentTo.push(url) };
  loadScripts(["content/unplug.js"], {
    location,
    document: { documentElement: new FakeElement(), querySelectorAll: () => [], querySelector: () => null },
    setTimeout: (fn, ms) => (timers.set(nextTimer, { fn, ms }), nextTimer++),
    clearTimeout: (id) => timers.delete(id),
    unplugIsOn: (key) => on.includes(key),
    unplugSiteById: () => ({}),
    unplugCalmCard: () => ({}),
    unplugMark: () => {},
    unplugStartSite: (c) => (config = c),
  });
  const runTimer = () => {
    const [[id, { fn, ms }]] = timers;
    timers.delete(id);
    fn();
    return ms;
  };
  return { sentTo, timers, location, on, runTimer, open: () => config.onApply(null), scan: () => config.scan() };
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
