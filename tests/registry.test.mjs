// The settings registry (lib/settings.js) is the one list of sites and
// toggles that the manifest, the content scripts and the popup all rely on.
// These tests keep the three in step.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { PACKED, loadScripts, read, plain } from "./load.mjs";

const run = loadScripts(["lib/settings.js"]);
const SITES = plain(run("UNPLUG_SITES"));
const manifest = JSON.parse(read("manifest.json"));

const SCRIPT = { youtube: "content/unplug.js", reddit: "content/reddit.js", x: "content/x.js", linkedin: "content/linkedin.js" };
const STYLE = { youtube: "content/unplug.css", reddit: "content/reddit.css", x: "content/x.css", linkedin: "content/linkedin.css" };
const SHARED = [
  "lib/browser-polyfill.js", "lib/settings.js", "lib/highlight.js", "lib/target.js", "lib/picked.js", "lib/picker.js",
  "lib/show-me.js", "lib/calm-card.js", "lib/site-runtime.js",
];

test("every site has a content script block matching exactly its hosts", () => {
  assert.equal(manifest.content_scripts.length, SITES.length + 1);
  for (const site of SITES) {
    const block = manifest.content_scripts.find((b) => b.js.includes(SCRIPT[site.id]));
    assert.ok(block, `no content script block for ${site.id}`);
    assert.deepEqual([...block.matches].sort(), site.hosts.map((h) => `*://${h}/*`).sort(), site.id);
    assert.deepEqual(block.js.slice(0, SHARED.length), SHARED, `${site.id}: shared scripts first, in order`);
    assert.equal(block.js[block.js.length - 1], SCRIPT[site.id], `${site.id}: site script last`);
    assert.deepEqual(block.css, [STYLE[site.id]]);
    assert.equal(block.run_at, "document_start");
  }
});

test("LinkedIn's pages in a frame get what its other pages do, and only once", () => {
  const [page, frame] = manifest.content_scripts.filter((b) => b.js.includes(SCRIPT.linkedin));
  const { exclude_matches: framed, ...rest } = page;
  assert.deepEqual(frame, { ...rest, matches: framed, all_frames: true });
  assert.ok(manifest.content_scripts.every((b) => b === frame || !b.all_frames), "adverts and embeds are frames too");
});

test("the package holds what the extension uses, and nothing else", () => {
  const pages = [manifest.action.default_popup, manifest.options_ui.page];
  const used = [
    "manifest.json",
    manifest.background.service_worker,
    ...manifest.background.scripts,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap((block) => [...block.js, ...block.css]),
    ...pages,
    ...pages.flatMap((page) =>
      [...read(page).matchAll(/(?:src|href)="([^":#]+)"/g)].map(([, link]) => path.posix.join(path.posix.dirname(page), link))
    ),
  ];
  for (const css of used.filter((file) => file.endsWith(".css"))) {
    for (const [, link] of read(css).matchAll(/url\("(?!data:)([^"]+)"\)/g)) used.push(path.posix.join(path.posix.dirname(css), link));
  }
  for (const file of used) assert.ok(read(file), file + " is empty");
  assert.deepEqual([...PACKED].sort(), [...new Set(used.map((file) => file.split("/")[0]))].sort());
});

test("permissions stay minimal", () => {
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "storage"]);
  assert.equal(manifest.host_permissions, undefined);
});

test("sites are recognised by exact hostname only", () => {
  for (const site of SITES) {
    for (const host of site.hosts) {
      assert.equal(run(`unplugSiteForHost(${JSON.stringify(host)}).id`), site.id, host);
      assert.equal(run(`unplugSiteForHost(${JSON.stringify(host.toUpperCase())}).id`), site.id, host + " in capitals");
    }
  }
  for (const host of ["old.reddit.com", "example.com", "youtube.com.evil.example", "notreddit.com", "studio.youtube.com", "music.youtube.com", ""]) {
    assert.equal(run(`unplugSiteForHost(${JSON.stringify(host)})`), null, host);
  }
});

test("setting keys and storage keys are unique, defaults are valid", () => {
  const keys = SITES.flatMap((s) => s.settings.map((x) => x.key));
  assert.equal(new Set(keys).size, keys.length, "duplicate setting key");
  const storageKeys = SITES.flatMap((s) => [s.disabledKey, s.savedKey]);
  assert.equal(new Set([...keys, ...storageKeys]).size, keys.length + storageKeys.length);
  assert.equal(run("UNPLUG_SITES.every((site) => site.settings.every((s) => unplugIsValidValue(s, s.default)))"), true);
});

test("every toggle is wired to its site's code", () => {
  const extra = { youtube: ["lib/clickbait.js"] };
  for (const site of SITES) {
    const code = [SCRIPT[site.id], STYLE[site.id], ...(extra[site.id] || [])].map(read).join("\n");
    const unwired = site.settings
      .filter((s) => !code.includes("data-unplug-" + s.key) && !code.includes(`"${s.key}"`))
      .map((s) => s.key);
    assert.deepEqual(unwired, [], `${site.id}: toggles that would do nothing`);
  }
});

// YouTube puts "Show anyway" and other help for searches about suicide and
// self-harm in the inner part of a fact-check panel, without the container.
test("no switch can hide help for people in a crisis", () => {
  const rules = read(STYLE.youtube).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!rules.includes("ytd-info-panel-content-renderer"));
  assert.deepEqual([...rules.matchAll(/data-unplug-(\w+)="true"\]\s+ytd-info-panel/g)].map((m) => m[1]), ["hideInfoPanels"]);
  const youtube = SITES.find((s) => s.id === "youtube");
  assert.equal(youtube.settings.find((s) => s.key === "hideInfoPanels").default, false);
  assert.ok(![...youtube.gentle, ...youtube.strict].includes("hideInfoPanels"), "fact-check panels are in no level");
});

test("every setting the CSS keys off exists", () => {
  for (const site of SITES) {
    const own = new Set(site.settings.map((s) => s.key));
    const used = [...read(STYLE[site.id]).matchAll(/html\[data-unplug-([A-Za-z]+)=/g)].map((m) => m[1]);
    const unknown = [...new Set(used)].filter((k) => !own.has(k) && k !== "route");
    assert.deepEqual(unknown, [], `${site.id}: CSS refers to settings that don't exist`);
  }
});
