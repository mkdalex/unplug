// Calm titles (lib/calm-titles.js): shouting goes, everything else stays.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load.mjs";

const run = loadScripts(["lib/calm-titles.js"]);
const calm = (title) => run(`unplugCalmTitle(${JSON.stringify(title)})`);
const table = (rows) => { for (const [from, to] of rows) assert.equal(calm(from), to); };

test("shouted titles become normal ones", () => {
  table([
    ["I SURVIVED 100 DAYS IN A BUNKER!!! \u{1F631}", "I Survived 100 Days in a Bunker!"],
    ["THE MOST DANGEROUS JOB ON EARTH", "The Most Dangerous Job on Earth"],
    ["YOU WON'T BELIEVE WHAT HAPPENED NEXT!!!", "You Won't Believe What Happened Next!"],
    ["WHAT IF WE'RE WRONG?!?!", "What If We're Wrong?"],
    ["HELLO", "Hello"],
  ]);
});

test("shouted words blend into the rest of the title", () => {
  table([
    ["I Spent 24 HOURS In The World's MOST Dangerous Jungle", "I Spent 24 Hours In The World's Most Dangerous Jungle"],
    ["This is WHY you should NEVER do that", "This is why you should never do that"],
    ["you NEED to see this", "you need to see this"],
    ["Is it REALLY worth it? (NOT WHAT I EXPECTED)", "Is it really worth it? (Not what I expected)"],
  ]);
});

test("names, acronyms and numbers keep their capitals", () => {
  table([
    ["NASA LIVE: Artemis II Launch Coverage | NBC NEWS", "NASA Live: Artemis II Launch Coverage | NBC News"],
    ["NBA FINALS GAME 7 FULL HIGHLIGHTS", "NBA Finals Game 7 Full Highlights"],
    ["GTA 6 TRAILER 2 IN 4K HDR", "GTA 6 Trailer 2 in 4K HDR"],
    ["ROCKY IV IS THE BEST ONE", "Rocky IV Is the Best One"],
    ["DO NOT WATCH THIS AT 3 AM", "Do Not Watch This at 3 AM"],
    ["MY 1ST DAY AT THE FBI", "My 1st Day at the FBI"],
    ["76ERS at LAKERS | FULL GAME HIGHLIGHTS", "76ers at Lakers | Full Game Highlights"],
    ["Lakers LAL vs Celtics BOS", "Lakers LAL vs Celtics BOS"],
    ["NASA'S PLAN FOR MARS", "NASA's Plan for Mars"],
  ]);
});

test("ordinary titles come back untouched", () => {
  for (const title of [
    "How to bake sourdough bread at home",
    "MrBeast's iPhone vs My Laptop",
    "Apple M5 MacBook Pro Review: Faster Than Ever?",
    "Ed Sheeran - Shape of You (Official Video)",
    "A Day In My Life | vlog",
    "Me at the zoo",
    "\u65E5\u672C\u8A9E\u306E\u30BF\u30A4\u30C8\u30EB", // no capitals in Japanese
    "",
  ]) {
    assert.equal(calm(title), title);
  }
});

test("emoji go, the words around them stay tidy", () => {
  table([
    ["\u{1F534} LIVE: Rocket launch", "Live: Rocket launch"],
    ["Best pizza \u{1F355}\u{1F355} in town \u{1F60D}!", "Best pizza in town!"],
    ["Family trip \u{1F468}\u200D\u{1F469}\u200D\u{1F467} (\u{1F1EF}\u{1F1F5})", "Family trip"],
    ["Coca-Cola\u00AE history", "Coca-Cola\u00AE history"],
    ["\u{1F631}\u{1F631}", "\u{1F631}\u{1F631}"], // nothing else to show
  ]);
});

test("other alphabets and languages", () => {
  table([
    ["NO VAS A CREER LO QUE PAS\u00D3", "No Vas a Creer Lo Que Pas\u00F3"],
    ["\u042F \u041F\u0420\u041E\u0416\u0418\u041B 100 \u0414\u041D\u0415\u0419", "\u042F \u041F\u0440\u043E\u0436\u0438\u043B 100 \u0414\u043D\u0435\u0439"],
    ["\u0130STANBUL'DA B\u0130R G\u00DCN", "\u0130stanbul'da Bir G\u00FCn"],
  ]);
});

test("hashtags and handles are left alone, and don't count as shouting or not", () => {
  table([
    ["THIS IS HUGE #BREAKINGNEWS", "This Is Huge #BREAKINGNEWS"],
    ["BRONNY VS LEBRON FULL GAME #lakers #76ers #lebron #basketball", "Bronny vs Lebron Full Game #lakers #76ers #lebron #basketball"],
    ["Ed's new song ft. @ARTIST", "Ed's new song ft. @ARTIST"],
  ]);
});

test("doing it twice changes nothing more", () => {
  for (const title of ["I SURVIVED 100 DAYS!!! \u{1F631}", "you NEED to see this", "NBA FINALS: WHO WINS?!", "MY DAD'S TRUCK VS A TRAIN"]) {
    assert.equal(calm(calm(title)), calm(title));
  }
});
