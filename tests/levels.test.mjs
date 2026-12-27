// Levels (lib/settings.js): Gentle, Balanced, Strict and your own mix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, mockStorage, plain } from "./load.mjs";

function setup(initial) {
  const storage = mockStorage(initial);
  const run = loadScripts(["lib/settings.js"], { browser: storage.browser });
  const set = (site, level) => run(`unplugSetLevel(unplugSiteById("${site}"), "${level}")`);
  const levelOf = async (site) => run(`unplugLoadSite(unplugSiteById("${site}")).then((d) => unplugLevelOf(unplugSiteById("${site}"), d.values))`);
  return { store: storage.store, run, set, levelOf };
}

const valueOf = (t, key) => t.run(`unplugLoadSite(unplugSiteById("reddit")).then((d) => d.values.${key})`);

const { run } = setup();
const SITES = plain(run("UNPLUG_SITES"));
const LEVELS = plain(run("UNPLUG_LEVELS.map((l) => l.id)"));
const values = (site, level) => plain(run(`unplugLevelValues(unplugSiteById("${site.id}"), "${level}")`));
const hidden = (site, level) => Object.entries(values(site, level)).filter(([, v]) => v === true).map(([k]) => k);

test("each level hides everything the one before does, and more", () => {
  for (const site of SITES) {
    const [gentle, balanced, strict] = LEVELS.map((l) => hidden(site, l));
    for (const k of gentle) assert.ok(balanced.includes(k), `${k} is in Gentle but not Balanced`);
    for (const k of balanced) assert.ok(strict.includes(k), `${k} is in Balanced but not Strict`);
    assert.ok(gentle.length > 0 && gentle.length < balanced.length && balanced.length < strict.length, site.id);
  }
});

test("level lists name real settings, once, and nothing the defaults already cover", () => {
  for (const site of SITES) {
    const byKey = new Map(site.settings.map((s) => [s.key, s]));
    const all = [...site.gentle, ...site.strict];
    assert.equal(new Set(all).size, all.length, site.id);
    for (const k of all) assert.ok(byKey.has(k), `${site.id}: ${k}`);
    for (const k of site.strict) assert.equal(byKey.get(k).default, false, `${k} is on by default anyway`);
  }
});

test("a level is recognised by its settings; one change makes it your own mix", () => {
  for (const site of SITES) {
    for (const level of LEVELS) {
      const v = values(site, level);
      const of = (x) => run(`unplugLevelOf(unplugSiteById("${site.id}"), ${JSON.stringify(x)})`);
      assert.equal(of(v), level);
      const key = site.settings[0].key;
      assert.equal(of({ ...v, [key]: !v[key] }), null, `${site.id} ${level} minus ${key}`);
    }
  }
});

test("the clickbait sensitivity only counts while the filter is on", () => {
  const youtube = SITES.find((s) => s.id === "youtube");
  const of = (level) => run(`unplugLevelOf(unplugSiteById("youtube"), ${JSON.stringify({ ...values(youtube, level), clickbaitSensitivity: "high" })})`);
  assert.equal(of("balanced"), "balanced", "filter off");
  assert.equal(of("strict"), null, "filter on");
});

test("your own mix is set aside and comes back", async () => {
  const t = setup({ hideComments: true, hideShorts: false, xHideReplies: true });
  assert.equal(await t.levelOf("youtube"), null);
  await t.set("youtube", "strict");
  assert.equal(await t.levelOf("youtube"), "strict");
  assert.equal(t.store.hideShorts, true);
  await t.set("youtube", "gentle");
  assert.equal(await t.levelOf("youtube"), "gentle");
  await t.set("youtube", "yours");
  assert.equal(await t.levelOf("youtube"), null);
  assert.equal(t.store.hideShorts, false);
  assert.equal(t.store.hideComments, true);
  assert.equal(t.store.xHideReplies, true, "other sites untouched");
  assert.deepEqual(Object.keys(t.store._mixes), ["youtube"]);
});

test("changing level never leaves junk or a level posing as your mix", async () => {
  const t = setup({ _mixes: { youtube: "junk", reddit: { redditHideAds: "yes" } } });
  const mix = (site) => plain(run(`unplugCleanMix(unplugSiteById("${site}"), ${JSON.stringify(t.store._mixes)})`));
  assert.equal(mix("youtube"), null);
  assert.equal(mix("reddit"), null, "all invalid, so it's just the defaults");
  await t.set("youtube", "yours");
  assert.equal(await t.levelOf("youtube"), "balanced", "no mix to go back to, nothing changes");
});

test("choosing a level ends the site's pause and peeks, not other sites'", async () => {
  const soon = Date.now() + 60_000;
  const t = setup({ hideShorts: false, _allDisabled: soon, _xAllDisabled: soon, _peeks: { hideFeed: soon, linkedinHideFeed: soon } });
  await t.set("youtube", "balanced");
  assert.equal(t.store.hideShorts, true);
  assert.equal(t.store._allDisabled, false);
  assert.equal(t.store._xAllDisabled, soon);
  assert.deepEqual(Object.keys(t.store._peeks), ["linkedinHideFeed"]);
});

test("a switch that comes with an update fits in with the level you picked", async () => {
  const t = setup();
  await t.set("reddit", "gentle");
  delete t.store.redditOpenFollowing; // on by default, and new since then
  assert.equal(await t.levelOf("reddit"), "gentle");
  const open = async () => valueOf(t, "redditOpenFollowing");
  assert.equal(await open(), false);

  // Going back to the start, or never having picked a level, means the default.
  await t.set("reddit", "balanced");
  delete t.store.redditOpenFollowing;
  assert.equal(await open(), true);
  assert.equal(await valueOf(setup({ redditHideAds: false }), "redditOpenFollowing"), true);
  assert.equal(await valueOf(setup({ _levels: "junk" }), "redditOpenFollowing"), true);
  assert.equal(await valueOf(setup({ _levels: { reddit: "junk" } }), "redditOpenFollowing"), true);
});
