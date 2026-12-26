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
 *     "_customHides": { "youtube": [rule, …], "reddit": […], … }
 *   }
 */

/* exported UNPLUG_BACKUP_VERSION, unplugBuildBackup, unplugRestoreBackup */

const UNPLUG_BACKUP_VERSION = 2;

// What you'd get back on restore: for a site that's currently switched off
// with "Show everything again", that's the configuration it will return to,
// not the all-off state it's in right now.
function unplugBuildBackup() {
  const keys = { _customHides: {} };
  for (const site of UNPLUG_SITES) {
    Object.assign(keys, unplugDefaults(site));
    keys[site.disabledKey] = false;
    keys[site.savedKey] = null;
  }
  return browser.storage.local.get(keys).then((data) => {
    const out = {
      _app: "unplug",
      _version: UNPLUG_BACKUP_VERSION,
      _exportedAt: new Date().toISOString(),
    };
    for (const site of UNPLUG_SITES) {
      const saved = data[site.disabledKey] && unplugIsPlainObject(data[site.savedKey]) ? data[site.savedKey] : null;
      for (const s of site.settings) {
        const v = saved ? saved[s.key] : data[s.key];
        out[s.key] = unplugIsValidValue(s, v) ? v : s.default;
      }
    }
    const hides = {};
    const all = unplugIsPlainObject(data._customHides) ? data._customHides : {};
    for (const site of UNPLUG_SITES) {
      const rules = unplugSanitizeRules(all[site.id]);
      if (rules.length) hides[site.id] = rules;
    }
    out._customHides = hides;
    return out;
  });
}

// Restores whatever the file holds, validated setting by setting. For each
// site the file covers, its settings switch back on (out of "Show everything
// again") and its picked elements are replaced by the file's. Sites the file
// doesn't mention are left exactly as they are.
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

  return browser.storage.local
    .get({ _customHides: {} })
    .then((d) => {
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
