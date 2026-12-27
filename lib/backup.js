/**
 * Unplug - Backup & Restore
 *
 * The file format is flat - one key per setting, plus `_customHides` - which
 * is what version 1 (the popup's old Export) wrote too, so old backups still
 * restore here and older versions of Unplug can still read new ones.
 *
 *   {
 *     "_app": "unplug", "_version": 2, "_exportedAt": "2026-…",
 *     "hideShorts": true, …every setting of every site…,
 *     "_customHides": { "youtube": [rule, …], "reddit": […], … },
 *     "_mixes": { "youtube": { …every setting… } }   // only if you have any
 *   }
 */

/* exported UNPLUG_BACKUP_VERSION, unplugBuildBackup, unplugRestoreBackup */

const UNPLUG_BACKUP_VERSION = 2;

// Your own mix of settings for each site that has one (see "Levels" in
// lib/settings.js), checked setting by setting.
function unplugCleanMixes(mixes) {
  const out = {};
  for (const site of UNPLUG_SITES) {
    const mix = unplugCleanMix(site, mixes);
    if (mix) out[site.id] = mix;
  }
  return out;
}

function unplugBuildBackup() {
  const keys = UNPLUG_SITES.flatMap(unplugKeysOf).concat("_customHides", UNPLUG_MIXES_KEY);
  return browser.storage.local.get(keys).then((data) => {
    const out = {
      _app: "unplug",
      _version: UNPLUG_BACKUP_VERSION,
      _exportedAt: new Date().toISOString(),
    };
    for (const site of UNPLUG_SITES) {
      // A pause from before 1.6 still has the real settings parked elsewhere.
      Object.assign(out, unplugSiteValues(site, Object.assign(data, unplugLegacyPausePatch(site, data))));
    }
    const hides = {};
    const all = unplugIsPlainObject(data._customHides) ? data._customHides : {};
    for (const site of UNPLUG_SITES) {
      const rules = unplugSanitizeRules(all[site.id]);
      if (rules.length) hides[site.id] = rules;
    }
    out._customHides = hides;
    const mixes = unplugCleanMixes(data[UNPLUG_MIXES_KEY]);
    if (Object.keys(mixes).length) out[UNPLUG_MIXES_KEY] = mixes;
    return out;
  });
}

// Restores whatever the file holds, validated setting by setting. For each
// site the file covers, a pause ends and its picked elements are replaced by
// the file's. Sites the file doesn't mention are left exactly as they are.
//
// Resolves to { settings, rules, sites } counts; rejects with an Error whose
// message is "not-a-backup" or "nothing-to-restore".
function unplugRestoreBackup(data, isValidSelector) {
  if (!unplugIsPlainObject(data)) return Promise.reject(new Error("not-a-backup"));

  const patch = {};
  const sites = new Set();
  let settingCount = 0;

  for (const site of UNPLUG_SITES) {
    for (const s of site.settings) {
      if (!Object.prototype.hasOwnProperty.call(data, s.key)) continue;
      if (!unplugIsValidValue(s, data[s.key])) continue;
      patch[s.key] = data[s.key];
      sites.add(site);
      settingCount++;
    }
  }

  const ruleLists = [];
  let ruleCount = 0;
  if (unplugIsPlainObject(data._customHides)) {
    for (const site of UNPLUG_SITES) {
      const list = data._customHides[site.id];
      if (!Array.isArray(list)) continue;
      const rules = unplugSanitizeRules(list, { isValidSelector, assignIds: true });
      ruleLists.push([site.id, rules]);
      ruleCount += rules.length;
      sites.add(site);
    }
  }

  if (!settingCount && !ruleLists.length) return Promise.reject(new Error("nothing-to-restore"));

  for (const site of sites) {
    if (site.settings.some((s) => s.key in patch)) {
      patch[site.disabledKey] = false;
      patch[site.savedKey] = null;
    }
  }

  const mixes = unplugCleanMixes(data[UNPLUG_MIXES_KEY]);

  return browser.storage.local
    .get({ _customHides: {}, [UNPLUG_MIXES_KEY]: {}, [UNPLUG_PICKED_KEY]: {} })
    .then((d) => {
      // These are the settings now, not the level picked before.
      const picked = Object.assign({}, unplugIsPlainObject(d[UNPLUG_PICKED_KEY]) ? d[UNPLUG_PICKED_KEY] : {});
      for (const site of sites) if (site.disabledKey in patch) delete picked[site.id];
      patch[UNPLUG_PICKED_KEY] = picked;
      if (Object.keys(mixes).length) {
        patch[UNPLUG_MIXES_KEY] = Object.assign(unplugCleanMixes(d[UNPLUG_MIXES_KEY]), mixes);
      }
      if (ruleLists.length) {
        const all = unplugIsPlainObject(d._customHides) ? d._customHides : {};
        for (const [id, rules] of ruleLists) all[id] = rules;
        patch._customHides = all;
      }
      return browser.storage.local.set(patch);
    })
    .then(() => ({
      settings: settingCount,
      rules: ruleCount,
      sites: Array.from(sites, (s) => s.label),
    }));
}
