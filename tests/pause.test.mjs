// Pauses and peeks (lib/settings.js): what applies on the page right now,
// and moving the old "Show everything again" state over.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, mockStorage, plain } from "./load.mjs";

function setup(initial) {
  const storage = mockStorage(initial);
  const run = loadScripts(["lib/settings.js"], { browser: storage.browser });
  return { storage, run };
}

const NOW = 1_800_000_000_000;

test("a pause is off, until resumed, or until a time that hasn't passed", () => {
  const { run } = setup();
  const info = (v) => plain(run(`unplugPauseInfo(${JSON.stringify(v)}, ${NOW})`));
  assert.deepEqual(info(false), { paused: false, until: null });
  assert.deepEqual(info(true), { paused: true, until: null });
  assert.deepEqual(info(NOW + 5000), { paused: true, until: NOW + 5000 });
  assert.deepEqual(info(NOW - 1), { paused: false, until: null }, "a pause that has run out");
  for (const junk of [null, "true", 1, {}, []]) assert.equal(info(junk).paused, false, JSON.stringify(junk));
});

test("overrides cover the site's own peeks and know when they next change", () => {
  const { run } = setup();
  const o = (pause, peeks) => {
    const r = run(`(() => { const r = unplugOverrides(unplugSiteById("youtube"), ${JSON.stringify(pause)}, ${JSON.stringify(peeks)}, ${NOW});
      return { paused: r.paused, until: r.until, peeked: [...r.peeked.keys()], nextChange: r.nextChange }; })()`);
    return plain(r);
  };
  assert.deepEqual(o(false, {}), { paused: false, until: null, peeked: [], nextChange: null });
  assert.deepEqual(o(true, {}), { paused: true, until: null, peeked: [], nextChange: null });
  const peeks = { hideFeed: NOW + 60_000, hideShorts: NOW - 1, redditHideFeed: NOW + 10_000 };
  assert.deepEqual(o(false, peeks), { paused: false, until: null, peeked: ["hideFeed"], nextChange: NOW + 60_000 },
    "expired peeks and other sites' peeks don't count");
  assert.equal(o(NOW + 30_000, peeks).nextChange, NOW + 30_000, "the sooner of pause and peek");
  assert.equal(o(false, "junk").peeked.length, 0);
});

test("the page sees a setting as off while paused or peeked, except the sensitivity", () => {
  const { run } = setup();
  const eff = (key, value, pause, peeks) =>
    run(`(() => { const site = unplugSiteById("youtube"); const s = site.settings.find((x) => x.key === ${JSON.stringify(key)});
      return unplugEffectiveValue(s, ${JSON.stringify(value)}, unplugOverrides(site, ${JSON.stringify(pause)}, ${JSON.stringify(peeks)}, ${NOW})); })()`);
  assert.equal(eff("hideShorts", true, false, {}), true);
  assert.equal(eff("hideShorts", true, true, {}), false);
  assert.equal(eff("hideShorts", true, NOW + 1000, {}), false);
  assert.equal(eff("hideShorts", true, NOW - 1000, {}), true, "pause over");
  assert.equal(eff("hideFeed", true, false, { hideFeed: NOW + 1000 }), false);
  assert.equal(eff("hideShorts", true, false, { hideFeed: NOW + 1000 }), true, "a peek is for one setting");
  assert.equal(eff("clickbaitSensitivity", "high", true, {}), "high");
});

test("an old-style pause moves its parked settings back and stays paused", async () => {
  const { storage, run } = setup({
    _allDisabled: true,
    hideShorts: false,
    hideFeed: false,
    _savedSettings: { hideShorts: true, hideFeed: false, hideComments: "junk" },
  });
  const data = plain(await run(`unplugLoadSite(unplugSiteById("youtube"))`));
  assert.equal(data.values.hideShorts, true, "the real setting is back");
  assert.equal(data.values.hideFeed, false);
  assert.equal(data.values.hideComments, false, "invalid parked value falls back to the default");
  assert.equal(data.pause, true, "still paused, so nothing visibly changes");
  assert.equal(storage.store.hideShorts, true, "written back to storage");
  assert.equal(storage.store._savedSettings, null);
  assert.equal(storage.store._allDisabled, true);
});

test("a stray parked copy on a running site is just dropped", () => {
  const { run } = setup();
  const patch = plain(run(`unplugLegacyPausePatch(unplugSiteById("x"), { _xAllDisabled: false, _xSavedSettings: { xHideReplies: true } })`));
  assert.deepEqual(patch, { _xSavedSettings: null });
  assert.equal(run(`unplugLegacyPausePatch(unplugSiteById("x"), { _xAllDisabled: false, _xSavedSettings: null })`), null);
});

test("loading a site validates what's stored", async () => {
  const { run } = setup({ hideShorts: "yes", clickbaitSensitivity: "extreme", hideFeed: false, _peeks: "junk" });
  const data = plain(await run(`unplugLoadSite(unplugSiteById("youtube"))`));
  assert.equal(data.values.hideShorts, true, "default instead of junk");
  assert.equal(data.values.clickbaitSensitivity, "medium");
  assert.equal(data.values.hideFeed, false);
  assert.deepEqual(data.peeks, {});
  assert.equal(data.pause, false);
});

test("pausing stores a end time, forever or nothing", async () => {
  const { storage, run } = setup();
  const before = Date.now();
  await run(`unplugSetPause(unplugSiteById("reddit"), 15)`);
  const until = storage.store._redditAllDisabled;
  assert.ok(until >= before + 15 * 60_000 && until <= Date.now() + 15 * 60_000, "15 minutes from now");
  await run(`unplugSetPause(unplugSiteById("reddit"), null)`);
  assert.equal(storage.store._redditAllDisabled, true);
  await run(`unplugSetPause(unplugSiteById("reddit"), 0)`);
  assert.equal(storage.store._redditAllDisabled, false);
});

test("peeks are added, ended, and expired ones are swept up", async () => {
  const { storage, run } = setup({ _peeks: { old: 1, hideShorts: Date.now() + 99_000 } });
  await run(`unplugSetPeek("hideFeed", 5)`);
  assert.deepEqual(Object.keys(storage.store._peeks).sort(), ["hideFeed", "hideShorts"]);
  assert.ok(storage.store._peeks.hideFeed > Date.now() + 4 * 60_000);
  await run(`unplugSetPeek("hideFeed", 0)`);
  assert.deepEqual(Object.keys(storage.store._peeks), ["hideShorts"]);
});

test("resetting a site clears its pause and its peeks, not other sites'", async () => {
  const { storage, run } = setup({
    hideShorts: false,
    _allDisabled: Date.now() + 60_000,
    _peeks: { hideFeed: Date.now() + 60_000, linkedinHideFeed: Date.now() + 60_000 },
    redditHideFeed: true,
  });
  await run(`unplugResetSite(unplugSiteById("youtube"))`);
  assert.equal(storage.store.hideShorts, true);
  assert.equal(storage.store._allDisabled, false);
  assert.deepEqual(Object.keys(storage.store._peeks), ["linkedinHideFeed"]);
  assert.equal(storage.store.redditHideFeed, true, "other sites untouched");
});
