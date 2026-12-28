// What the picker trusts to last, and what the popup reads from the
// stylesheets. The parts that need a real page are checked in tests/browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, plain, read } from "./load.mjs";

const run = loadScripts(["lib/settings.js", "lib/target.js", "lib/selectors.js"]);
const target = run("unplugTarget");

test("names people chose are trusted, generated ones aren't", () => {
  for (const name of [
    "video-title", "primary", "img", "AppTabBar_Home_Link", "SideNav_NewTweet_Button", "UserCell",
    "ytLockupMetadataViewModelTitle", "feed-shared-update-v2", "update-components-actor__name", "right-sidebar-container",
  ]) assert.equal(target.steadyName(name), true, name);
  for (const name of [
    "", null, "css-175oi2r", "r-bcqeeo", "sc-bdvvtL", "ember482", "t3_1abc9d", "urn:li:activity:7123", ":r1:",
    "_5f0a1b2c", "kMbWqYxJ", "vNxzwQGhGoMPQ", "dQw4w9WgXcQ", "comment-91827364", "a".repeat(80),
  ]) assert.equal(target.steadyName(name), false, String(name));
});

test("addresses of places are trusted, addresses of posts and people aren't", () => {
  const steady = (href, base = "https://www.youtube.com/watch?v=x") => target.steadyPath(href, base);
  for (const href of ["/", "/feed/subscriptions", "/playlist?list=WL", "/gaming", "https://www.youtube.com/feed/history"]) {
    assert.equal(steady(href), true, href);
  }
  for (const href of [
    "/watch?v=dQw4w9WgXcQ", "/results?search_query=cats", "/@RickAstleyYT", "/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ",
    "/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf", "https://example.com/feed", "javascript:void(0)", "http://",
  ]) assert.equal(steady(href), false, href);
  assert.equal(steady("/i/grok", "https://x.com/home"), true);
  assert.equal(steady("/jack/status/20", "https://x.com/home"), false);
  assert.equal(steady("/r/aww/comments/1abc9d/a_cat/", "https://www.reddit.com/"), false);
});

test("a label can't break out of the selector it's put in", () => {
  assert.equal(target.cssString('Say "hi" \\ bye'), '"Say \\"hi\\" \\\\ bye"');
  assert.equal(target.cssString("two\nlines"), '"two\\a lines"');
  assert.equal(target.cssString("nul\0"), '"nul\\fffd "');
});

test("selectors are read from a stylesheet, minus the switch's own condition", () => {
  const css = `
    /* html[data-unplug-a="true"] .commented-out { display: none } */
    html[data-unplug-a="true"] :is(.one, .two):has(a[href="/x,y"]),
    html[data-unplug-a="true"][data-unplug-route="home"] .three { display: none !important; }
    html[data-unplug-b="true"] img { filter: grayscale(1) !important; }
    html[data-unplug-b="true"] img:hover { filter: none !important; }
    html[data-unplug-a="true"] [data-unplug-card="c"] { display: block !important; }
    html[data-unplug-c="true"] a-component.big::part(unplug-inner),
    html[data-unplug-c="true"] .four { display: none !important; }
    html[data-unplug-d="true"] .feed > :not(:has(#box)) { display: none !important; }
    html[data-unplug-e="true"] .page > :not(aside, :has(aside)) > :not(#box, .card) { display: none !important; }
    [data-unplug-card] { display: none !important; }`;
  run(`globalThis.css = ${JSON.stringify(css)}`);
  const a = 'html :is(.one, .two):has(a[href="/x,y"]), html[data-unplug-route="home"] .three';
  assert.deepEqual(plain(run("unplugSelectorsFrom(css)")), {
    a: { css: a, whole: a, inside: [], hides: true },
    b: { css: "html img", whole: "html img", inside: [], hides: false },
    c: { css: "html .four", whole: "html .four", inside: [["html a-component.big", "unplug-inner"]], hides: true },
    d: { css: "html .feed > :not(:has(#box))", whole: "html .feed", inside: [], hides: true },
    e: { css: "html .page > :not(aside, :has(aside)) > :not(#box, .card)", whole: "html .page > :not(aside, :has(aside))", inside: [], hides: true },
  });
});

test("the popup can show what every switch does, except the few that hide nothing", () => {
  // These act on the page instead: a feed's order, a title's words, a picture.
  const NOTHING_TO_SHOW = ["calmTitles", "realFrames", "redditOpenFollowing", "xForceFollowing", "linkedinSortRecent"];
  const STYLE = { youtube: "content/unplug.css", reddit: "content/reddit.css", x: "content/x.css", linkedin: "content/linkedin.css" };
  for (const site of plain(run("UNPLUG_SITES"))) {
    run(`globalThis.css = ${JSON.stringify(read(STYLE[site.id]))}`);
    const found = plain(run("unplugSelectorsFrom(css)"));
    const keys = site.settings.filter((s) => s.type !== "select").map((s) => s.key);
    assert.deepEqual(keys.filter((k) => !found[k] && !NOTHING_TO_SHOW.includes(k)), [], site.id);
    assert.deepEqual(Object.keys(found).filter((k) => !keys.includes(k)), [], `${site.id}: rules for a setting that doesn't exist`);
    for (const s of site.settings) {
      if (found[s.key]) assert.equal(found[s.key].hides, s.kind !== "feature", `${s.key}: hides or only restyles`);
    }
  }
});
