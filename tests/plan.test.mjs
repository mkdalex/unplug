// The plans the popup draws (lib/plan.js): each a picture in text, so this
// checks that it's one that can be drawn, and that nothing was left off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, plain } from "./load.mjs";

const run = loadScripts(["lib/settings.js", "lib/plan.js"]);
const SITES = run("UNPLUG_SITES");
const plansOf = run("unplugPlans");
const partsOf = run("unplugPlanParts");
const planAt = run("unplugPlanAt");
const everyPlan = SITES.flatMap((site) => plansOf(site).pages.map((page) => ({ site, page, name: site.id + " " + page.id })));

test("every switch has a place, and every place a switch", () => {
  for (const site of SITES) {
    const { also, pages } = plansOf(site);
    const twice = also.filter((key) => pages.some((page) => partsOf(site, page).some((p) => p.key === key)));
    const placed = new Set([...also, ...pages.flatMap((page) => partsOf(site, page).map((p) => p.key).filter(Boolean))]);
    const switches = plain(site.settings).filter((s) => s.type !== "select").map((s) => s.key);
    assert.deepEqual(switches.filter((key) => !placed.has(key)), [], site.id + ": nobody could reach these");
    assert.deepEqual([...placed].filter((key) => !switches.includes(key)), [], site.id + ": no such setting");
    assert.deepEqual(plain(twice), [], site.id + ": on the plan and under it");
  }
});

test("every letter in a drawing is a filled rectangle with a meaning", () => {
  for (const { page, name } of everyPlan) {
    const rows = page.drawing.trim().split(/\s+/);
    assert.deepEqual(rows.filter((row) => row.length !== 24), [], name + ": 24 letters to a line");
    const parts = partsOf(SITES.find((s) => name.startsWith(s.id)), page);
    for (const part of parts) {
      assert.ok(part.text, `${name}: ${part.letter} has no name`);
      assert.equal(part.letter === part.letter.toUpperCase(), !!part.key, `${name}: ${part.letter} should be a ${part.key ? "capital" : "small letter"}`);
      const inside = parts.filter((p) => p.within === part || (p.within && p.within.within === part));
      for (let y = part.top; y <= part.bottom; y++) {
        for (let x = part.left; x <= part.right; x++) {
          const there = inside.some((p) => y >= p.top && y <= p.bottom && x >= p.left && x <= p.right);
          if (!there) assert.equal(rows[y][x], part.letter, `${name}: ${part.letter} isn't a rectangle at line ${y + 1}, column ${x + 1}`);
        }
      }
      assert.equal(rows[part.top][part.left], part.letter, `${name}: ${part.letter} has no room for its name`);
    }
    const letters = new Set(rows.join("").replaceAll(".", ""));
    assert.equal(letters.size, parts.length, name);
  }
});

test("only parts that can be found are expected", () => {
  for (const { site, page, name } of everyPlan) {
    const switches = partsOf(site, page).filter((p) => p.key).map((p) => p.letter);
    assert.deepEqual([...(page.expect || "")].filter((letter) => !switches.includes(letter)), [], name);
  }
});

test("a part comes right before what's inside it", () => {
  for (const { site, page, name } of everyPlan) {
    const parts = partsOf(site, page);
    parts.forEach((part, i) => {
      if (part.within) assert.ok(parts.indexOf(part.within) < i, `${name}: ${part.letter} before ${part.within.letter}`);
    });
  }
  const order = partsOf(SITES[0], plansOf(SITES[0]).pages[0]).map((p) => p.letter).join("");
  assert.equal(order, "ysCBvEWPtFINSLQHMDGXOAKUZ", "the top bar, the video and what's under it, then the column beside it");
});

test("the plan is the one of the page you're on", () => {
  const at = (id, path) => {
    const { page, exact } = planAt(SITES.find((s) => s.id === id), path);
    return page.id + (exact ? "" : "?");
  };
  assert.equal(at("youtube", "/watch"), "watch");
  assert.equal(at("youtube", "/live/abc"), "watch");
  assert.equal(at("youtube", "/"), "home");
  assert.equal(at("youtube", "/results"), "search");
  assert.equal(at("youtube", "/@somebody/videos"), "home?");
  assert.equal(at("reddit", "/"), "home");
  assert.equal(at("reddit", "/best/"), "home");
  assert.equal(at("reddit", "/r/bread/comments/abc/how_to/"), "post");
  assert.equal(at("reddit", "/r/bread/"), "home?");
  assert.equal(at("x", "/home"), "home");
  assert.equal(at("x", "/bob/status/123"), "post");
  assert.equal(at("x", "/bob"), "home?");
  assert.equal(at("linkedin", "/feed/"), "feed");
  assert.equal(at("linkedin", "/jobs/"), "feed?");
  assert.equal(at("linkedin", undefined), "feed?");
});

test("what a switch is after is one of three things, or nothing", () => {
  const wants = run("UNPLUG_WANTS");
  for (const site of SITES) {
    for (const s of site.settings) assert.ok(s.wants === undefined || wants.includes(s.wants), s.key);
    // The big switches only reach what's drawn.
    for (const key of plansOf(site).also) assert.equal(site.settings.find((s) => s.key === key).wants, undefined, key);
  }
});
