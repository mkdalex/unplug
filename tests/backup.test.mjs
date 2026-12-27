// Backup and restore (lib/backup.js), against an in-memory storage.local.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, mockStorage, plain } from "./load.mjs";

// The options page validates selectors with a real CSS parser; any
// predicate will do to check that restore honours it.
const VALIDATOR = "(s) => !/[{};@]/.test(s)";

function setup(initial) {
  const storage = mockStorage(initial);
  const run = loadScripts(["lib/settings.js", "lib/backup.js"], { browser: storage.browser });
  return { storage, run };
}

const rule = (id, selector, extra = {}) => ({ id, selector, tier: 1, label: selector, enabled: true, createdAt: 1, ...extra });

test("a backup holds every setting, the picked elements and no channel scores", async () => {
  const { run } = setup({
    hideShorts: false,
    redditHideFeed: true,
    _customHides: { youtube: [rule("a", "#masthead")], reddit: "not a list" },
    _channelScores: { SomeChannel: { total: 3, flagged: 2 } },
  });
  const backup = plain(await run("unplugBuildBackup()"));
  const keys = plain(run("UNPLUG_SITES.flatMap((s) => s.settings.map((x) => x.key))"));
  assert.equal(backup._app, "unplug");
  assert.equal(backup._version, 2);
  for (const k of keys) assert.ok(k in backup, k);
  assert.equal(backup.hideShorts, false);
  assert.equal(backup.redditHideFeed, true);
  assert.deepEqual(Object.keys(backup._customHides), ["youtube"]);
  assert.equal(backup._customHides.youtube[0].selector, "#masthead");
  assert.equal("_channelScores" in backup, false);
});

test("a paused site backs up the settings it will return to", async () => {
  const { run } = setup({ _xAllDisabled: true, xHideTrending: false, _xSavedSettings: { xHideTrending: true, xHideReplies: true } });
  const backup = plain(await run("unplugBuildBackup()"));
  assert.equal(backup.xHideTrending, true);
  assert.equal(backup.xHideReplies, true);
});

test("restore round-trips a backup into empty storage", async () => {
  const source = setup({ hideShorts: false, xHideReplies: true, _customHides: { linkedin: [rule("l1", ".feed")] } });
  const backup = plain(await source.run("unplugBuildBackup()"));
  const target = setup({ _xAllDisabled: true, _xSavedSettings: { xHideReplies: false } });
  const result = plain(await target.run(`unplugRestoreBackup(${JSON.stringify(backup)}, ${VALIDATOR})`));
  assert.equal(result.rules, 1);
  assert.equal(target.storage.store.hideShorts, false);
  assert.equal(target.storage.store.xHideReplies, true);
  assert.equal(target.storage.store._xAllDisabled, false, "restoring a site's settings un-pauses it");
  assert.equal(target.storage.store._xSavedSettings, null);
  assert.equal(target.storage.store._customHides.linkedin[0].selector, ".feed");
});

test("your own mixes travel with a backup, junk doesn't", async () => {
  const source = setup({ _mixes: { youtube: { hideShorts: false, hideComments: "junk" }, x: { xHideTrending: true } } });
  const backup = plain(await source.run("unplugBuildBackup()"));
  assert.deepEqual(Object.keys(backup._mixes), ["youtube"], "X's is no different from Balanced");
  assert.equal(backup._mixes.youtube.hideShorts, false);
  assert.equal(backup._mixes.youtube.hideComments, false);

  const target = setup({ _mixes: { youtube: { hideFeed: false }, reddit: { redditHideChat: true } } });
  await target.run(`unplugRestoreBackup(${JSON.stringify(backup)}, ${VALIDATOR})`);
  assert.equal(target.storage.store._mixes.youtube.hideShorts, false);
  assert.equal(target.storage.store._mixes.youtube.hideFeed, true, "replaced, not blended");
  assert.equal(target.storage.store._mixes.reddit.redditHideChat, true, "sites the file has no mix for keep theirs");

  assert.equal("_mixes" in plain(await setup({}).run("unplugBuildBackup()")), false);
});

test("restore drops invalid values and rejected selectors, and fixes duplicate ids", async () => {
  const { storage, run } = setup({ _customHides: { reddit: [rule("keep", "#other")] } });
  const file = {
    hideShorts: "yes",
    clickbaitSensitivity: "extreme",
    hideComments: true,
    _customHides: {
      youtube: [rule("dup", "#a"), rule("dup", "#b"), rule("bad", "a{} body{display:none}"), { selector: 42 }],
      x: "not a list",
    },
  };
  const result = plain(await run(`unplugRestoreBackup(${JSON.stringify(file)}, ${VALIDATOR})`));
  assert.equal(result.settings, 1);
  assert.equal(result.rules, 2);
  assert.equal("hideShorts" in storage.store, false);
  assert.equal("clickbaitSensitivity" in storage.store, false);
  assert.equal(storage.store.hideComments, true);
  const yt = storage.store._customHides.youtube;
  assert.deepEqual(yt.map((r) => r.selector), ["#a", "#b"]);
  assert.notEqual(yt[0].id, yt[1].id);
  assert.equal(storage.store._customHides.reddit[0].id, "keep", "sites the file doesn't cover are left alone");
  assert.equal("x" in storage.store._customHides, false);
});

test("restore rejects files that aren't backups", async () => {
  const { run } = setup();
  for (const bad of ["null", "[]", '"text"', "42"]) {
    await assert.rejects(run(`unplugRestoreBackup(${bad}, ${VALIDATOR})`), /not-a-backup/, bad);
  }
  await assert.rejects(run(`unplugRestoreBackup({ unrelated: true }, ${VALIDATOR})`), /nothing-to-restore/);
});
