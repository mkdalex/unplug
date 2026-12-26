// Title scoring (lib/clickbait.js). The thresholds are the ones the filter
// uses: a title at or above them gets dimmed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, plain } from "./load.mjs";

const run = loadScripts(["lib/clickbait.js"]);
const score = (title) => run(`scoreClickbait(${JSON.stringify(title)})`);
const { low, medium, high } = run("CLICKBAIT_SENSITIVITY_MAP");

test("thresholds are ordered", () => {
  assert.ok(high < medium && medium < low);
});

// Each of these used to be dimmed at the default sensitivity, or to score
// points from matches inside other words.
test("ordinary titles stay below even the strictest threshold", () => {
  for (const title of [
    "NASA LIVE: Artemis II Launch Coverage | NBC NEWS", // acronyms aren't shouting
    "BBC NEWS LIVE",
    "FIFA World Cup 2026 Highlights | USA vs MEX",
    "Apple M5 MacBook Pro Review: Faster Than Ever? | MKBHD", // channel tag isn't the title
    "NASA and ESA plan a new mission to Venus",
    "We review the new pasta restaurant downtown", // phrases match whole words only
    "My brother builds a treehouse in one weekend",
    "Bluetooth speaker teardown and repair",
    "Secretary of State holds press briefing",
  ]) {
    assert.ok(score(title) < high, `${score(title)}: ${title}`);
  }
});

test("clickbait clears the default threshold", () => {
  for (const title of [
    "YOU WON'T BELIEVE WHAT HAPPENED NEXT!!!",
    "You won't believe what this cat did",
    "The SECRET they don't want you to know",
    "LEAKED: iPhone 18 changes EVERYTHING",
    "$1 vs $1,000,000 Hotel Room",
    "Shocking truth about sugar (EMOTIONAL)",
  ]) {
    assert.ok(score(title) >= medium, `${score(title)}: ${title}`);
  }
});

test("curly apostrophes score like straight ones", () => {
  assert.equal(score("You won\u2019t believe what this cat did"), score("You won't believe what this cat did"));
  assert.equal(score("\u201CINSANE\u201D trick nobody tells you"), score('"INSANE" trick nobody tells you'));
});

test("odd input doesn't throw", () => {
  for (const title of ["", "   ", "!!!", "\u{1F631}\u{1F631}\u{1F631}", "a".repeat(5000)]) {
    assert.equal(typeof score(title), "number");
  }
});

test("channel names can't reach Object.prototype", () => {
  assert.equal(run(`getChannelBonus("constructor", clickbaitChannelTable({}))`), 0);
  assert.equal(run(`getChannelBonus("__proto__", clickbaitChannelTable({}))`), 0);
  const after = plain(run(`(() => {
    const t = clickbaitChannelTable(JSON.parse('{"__proto__": {"total": 300, "count": 3}}'));
    for (let i = 0; i < 3; i++) { updateChannelScore("__proto__", 90, t); updateChannelScore("constructor", 90, t); }
    return { keys: Object.keys(t), polluted: ({}).total !== undefined || ({}).count !== undefined,
      bonus: getChannelBonus("__proto__", t) };
  })()`));
  assert.equal(after.polluted, false);
  assert.deepEqual(after.keys.sort(), ["__proto__", "constructor"]);
  assert.equal(after.bonus, 20, "a channel with that name is still scored like any other");
});
