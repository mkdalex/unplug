/**
 * The popup, opened with a real press of the toolbar button. See driver.mjs.
 */

import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { startBrowser, switchesOf } from "./driver.mjs";

const SEARCH = "https://www.youtube.com/results?search_query=bread";
const WATCH = "https://www.youtube.com/watch?v=search00001";
const PAGES = [
  ["youtube", "https://www.youtube.com/"],
  ["youtube", SEARCH],
  ["youtube", WATCH],
  ["reddit", "https://www.reddit.com/"],
  ["reddit", "https://www.reddit.com/r/test/comments/1/x/"],
  ["x", "https://x.com/home"],
  ["x", "https://x.com/bob/status/200"],
  ["x", "https://x.com/home?new"],
  ["x", "https://x.com/bob/status/200?new"],
  ["linkedin", "https://www.linkedin.com/feed/"],
  ["linkedin", "https://www.linkedin.com/feed/foryou/"],
];

let unplug;
before(async () => { unplug = await startBrowser(); });
beforeEach(() => unplug.reset());
after(() => unplug.close());

const settled = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const said = (popup, id) => popup.run((i) => document.getElementById(i).textContent, id);
const part = (key) => `button.part[data-key="${key}"]`;
const chip = (key) => `.chip[data-key="${key}"] button`;
const want = (what) => `.want[data-want="${what}"]`;
const looks = (popup, css) => popup.run((c) => document.querySelector(c).className.split(" "), css);

// Whether something on the page can be seen.
const seen = (css) => [...document.querySelectorAll(css)].some((el) => el.checkVisibility());

// Opens the popup and waits for the page to have counted: what's hidden on it
// is only known then.
async function open(address, hidden = "Click a part", browser = unplug) {
  const page = await browser.open(address);
  const popup = await browser.popup(page);
  await popup.until((text) => document.getElementById("say").textContent.startsWith(text), hidden);
  return { page, popup };
}

// How many boxes Unplug has drawn around things on the page, and their look.
const outlined = () =>
  [...document.querySelectorAll("div[data-unplug-ui]")]
    .flatMap((host) => [...(host.openOrClosedShadowRoot || chrome.dom.openOrClosedShadowRoot(host)).querySelectorAll(".box")])
    .filter((box) => box.style.display !== "none")
    .map((box) => box.className);

// Things labelled as this switch's, that aren't inside another one. A line
// between two boxes goes with them, but isn't something to count.
const labelled = (key) => {
  const css = `[data-hidden-by~="${key}"], [data-restyled-by~="${key}"]`;
  const outermost = (root) => [...root.children].flatMap((el) =>
    el.matches(css) ? [el] : [...outermost(el), ...(el.shadowRoot ? outermost(el.shadowRoot) : [])]);
  return outermost(document).filter((el) => el.localName !== "hr").length;
};

// What the popup says about each switch as the pointer gets to it.
const explained = () => {
  const say = document.getElementById("say");
  // The heading has nothing to explain: that leaves what it says by itself.
  return [...document.querySelectorAll("#plan button, .chip, .want, #ask")].map((el) => {
    el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    const [, n] = /, (\d+) here\./.exec(say.textContent) || [];
    return {
      key: el.dataset.key || el.dataset.want,
      part: el.classList.contains("part"),
      whole: el.classList.contains("holds"),
      pale: el.classList.contains("pale"),
      text: say.textContent,
      count: /none found here/.test(say.textContent) ? 0 : Number(n || 1),
      cut: say.scrollHeight > say.clientHeight + 1,
    };
  });
};

for (const [siteId, address] of PAGES) {
  test("says how much each switch hides at " + address, async () => {
    const { page, popup } = await open(address);
    // These hide nothing, or only find out what once they're on.
    const unknown = ["calmTitles", "realFrames", "clickbaitFilter", "redditOpenFollowing", "xForceFollowing", "linkedinSortRecent"];
    const keys = switchesOf(siteId).map((s) => s.key).filter((key) => !unknown.includes(key));
    const shown = (await popup.run(explained)).filter((it) => keys.includes(it.key));
    assert.ok(shown.length > 8, "only " + shown.length);
    for (const it of shown) {
      const here = await page.run(labelled, it.key);
      assert.equal(it.count, it.whole ? Math.min(here, 1) : here, it.key);
      if (it.part) assert.equal(it.pale, here === 0, it.key + " looks as if it's " + (it.pale ? "not " : "") + "here");
    }
    const expected = await popup.run((id, path) => {
      const site = unplugSiteById(id);
      return unplugPlanParts(site, unplugPlanAt(site, path).page).filter((p) => p.expected).map((p) => p.key);
    }, siteId, new URL(address).pathname);
    assert.deepEqual(expected.filter((key) => !shown.find((it) => it.key === key).count), [], "expected, but not there");
    assert.deepEqual([...page.errors, ...popup.errors], []);
  });
}

test("every name on the plans fits, and nothing covers it", async () => {
  const wrong = await everyPlan(() => {
    const text = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
    const all = [...document.querySelectorAll("#plan .part, .want, .pages button, .foot > button")].filter((el) => el.checkVisibility());
    return all
      .filter((el) => {
        const name = text(el);
        const box = el.getBoundingClientRect();
        const cut = name.left < box.left || name.right > box.right || name.top < box.top - 1 || name.bottom > box.bottom + 1;
        // What's drawn inside it mustn't sit on its name.
        const covered = el.classList.contains("holds") &&
          all.some((o) => o !== el && o.classList.contains("within") && !apart(name, o.getBoundingClientRect()));
        return cut || covered;
      })
      .map((el) => el.textContent);
  });
  assert.deepEqual(wrong, {});
});

// A pointer that jumps from button to button never noticed that the feed came
// up over the ones drawn inside it as soon as it was touched.
test("every part can be reached with the mouse", async () => {
  const missed = [];
  for (const site of ["youtube", "reddit", "linkedin"]) {
    for (const [, address] of PAGES.filter(([id]) => id === site)) {
      const { popup } = await open(address);
      const inside = await popup.run(() => [...document.querySelectorAll("#plan button.part.within")].map((b) => b.dataset.key));
      for (const key of inside) if (!(await popup.reach(`#plan button.within[data-key="${key}"]`))) missed.push(key);
      await popup.close();
    }
  }
  assert.deepEqual(missed, []);
});

test("no explanation is cut off", async () => {
  const wrong = await everyPlan((explain) => {
    const say = document.getElementById("say");
    const cut = (0, eval)(`(${explain})`)().filter((it) => it.cut).map((it) => it.text);
    // The longest thing it ever says by itself.
    const [longest] = [...document.querySelectorAll("#plan button")].map((el) => el.textContent).sort((x, y) => y.length - x.length);
    say.innerHTML = `<b>Not found: ${longest} and 19 more.</b> If you can see them on the page, LinkedIn has changed. <button>Report it</button>`;
    if (say.scrollHeight > say.clientHeight + 1) cut.push(say.textContent);
    return cut;
  }, explained.toString());
  assert.deepEqual(wrong, {});
});

// Runs fn on each plan of each site, opened where little of what's on it is
// around: "none found here" makes the longest explanations.
async function everyPlan(fn, ...args) {
  const wrong = {};
  for (const address of ["https://www.youtube.com/@bakery", "https://www.reddit.com/r/bread/", "https://x.com/messages", "https://www.linkedin.com/jobs/"]) {
    const { popup } = await open(address);
    const plans = await popup.run(() => Math.max(1, document.querySelectorAll("#pages button").length));
    for (let i = 0; i < plans; i++) {
      await popup.run((n) => (document.querySelectorAll("#pages button")[n] || { click() {} }).click(), i);
      const found = await popup.run(fn, ...args);
      if (found.length) wrong[address + " " + i] = found;
    }
    await popup.close();
  }
  return wrong;
}

test("pointing at a part shows it on the page in its colour, and leaving hides it again", async () => {
  await unplug.reset("hideShorts", "hideSponsored");
  const { page, popup } = await open(SEARCH, "6 things are hidden on this page."); // five of them Shorts, one an advert
  const shorts = "[data-hidden-by=hideShorts]";
  const all = (css) => [...document.querySelectorAll(css)].every((el) => el.checkVisibility());
  assert.equal(await page.run(seen, shorts), false);

  await popup.point(part("hideShorts"));
  await page.until(all, shorts);
  assert.match(await said(popup, "say"), /^Shorts, 5 here\. Hides Shorts everywhere/);
  assert.deepEqual([...new Set(await page.inside(outlined))], ["box time"]);

  await popup.point("#ask");
  await page.until((css) => ![...document.querySelectorAll(css)].some((el) => el.checkVisibility()), shorts);
  assert.deepEqual(await page.inside(outlined), []);

  // Closing the popup while pointing counts as leaving.
  await popup.point(part("hideShorts"));
  await page.until(all, shorts);
  await popup.close();
  await page.until((css) => ![...document.querySelectorAll(css)].some((el) => el.checkVisibility()), shorts);
  assert.deepEqual(await page.inside(outlined), []);
  assert.equal(await unplug.get("hideShorts"), true); // looking changed nothing
  assert.deepEqual([...page.errors, ...popup.errors], []);
});

test("clicking a part changes the page straight away", async () => {
  const { page, popup } = await open(SEARCH);
  await popup.click(part("hideSponsored"));
  await page.until(() => !document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.equal(await unplug.get("hideSponsored"), true);
  assert.ok((await looks(popup, part("hideSponsored"))).includes("gone"));
  await popup.point("#ask");
  await popup.until(() => document.getElementById("say").textContent.startsWith("1 thing is hidden on this page."));
  await popup.click(part("hideSponsored"));
  await page.until(() => document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.equal(await unplug.get("hideSponsored"), false);
});

test("says so when something that's always there can't be found", async () => {
  const { page, popup } = await open("https://x.com/home?new");
  const drop = (css) => {
    const found = document.querySelectorAll(css);
    for (const el of found) el.remove();
    return found.length;
  };
  // As when X renames its tabs. Until the page has had a while, it may just
  // not be there yet.
  assert.equal(await page.run(drop, '[role="tab"][data-pinned-timeline="for-you"]'), 1);
  await new Promise((done) => setTimeout(done, 1500));
  assert.match(await said(popup, "say"), /^Click a part/);
  await page.run((age) => new Promise((done) => setTimeout(done, age - performance.now())), 5000);
  await popup.until(() => document.getElementById("say").textContent.startsWith("Not found"));
  assert.equal(await said(popup, "say"), "Not found: For you. If you can see it on the page, X has changed. Report it");
  await popup.point(part("xHideForYouTab"));
  assert.equal(await said(popup, "say"), "For you, not found. If you can see it on the page, X has changed.");
  await popup.point("#ask");

  await page.run(drop, "nav a");
  await popup.until(() => /^Not found: For you and \d more\. If you can see them on/.test(document.getElementById("say").textContent));
  await popup.run(() => {
    browser.tabs.create = ({ url }) => Promise.resolve((window.opened = url));
    window.close = () => {};
  });
  await popup.click(".say button");
  const url = new URL(await popup.until(() => window.opened));
  assert.equal(url.origin + url.pathname, "https://github.com/mkdalex/unplug/issues/new");
  assert.match(url.searchParams.get("title"), /^X, Home: .*For you.* not found$/);
  assert.match(url.searchParams.get("body"), /xHideForYouTab/);
  assert.deepEqual(popup.errors, []);
});

test("goes along when the page does, but not from a plan you picked", async () => {
  const { page, popup } = await open("https://www.youtube.com/");
  const shown = () => document.querySelector('#pages [aria-pressed="true"]').textContent;
  assert.equal(await popup.run(shown), "Home");
  await page.run((address) => window.go(address), WATCH);
  await popup.until(() => document.querySelector('#pages [aria-pressed="true"]').textContent === "Watching");
  assert.equal(await said(popup, "ask"), "This page wants your");

  await popup.run(() => [...document.querySelectorAll("#pages button")].find((b) => b.textContent === "Search").click());
  await page.run(() => window.go("/"));
  await popup.until(() => document.getElementById("ask").textContent.startsWith("YouTube"));
  await settled(1300);
  assert.equal(await popup.run(shown), "Search");
  assert.deepEqual([...page.errors, ...popup.errors], []);
  await popup.close();

  // LinkedIn does this a moment after it has opened.
  const linkedin = await open("https://www.linkedin.com/feed/");
  await linkedin.page.run(() => window.go("/feed/foryou/"));
  await settled(1300);
  assert.equal(await said(linkedin.popup, "ask"), "This page wants your");
  assert.ok(!(await looks(linkedin.popup, part("linkedinHideFeed"))).includes("pale"));
  assert.deepEqual(linkedin.popup.errors, []);
});

test("dragging across parts does the same to all of them", async () => {
  await unplug.reset("xHideNavGrok");
  const { popup } = await open("https://x.com/home", "1 thing is hidden");
  const menu = ["xHideNavHome", "xHideNavExplore", "xHideNavNotifs", "xHideNavChat", "xHideNavGrok", "xHideNavHistory"];
  const hidden = async () => {
    const all = await Promise.all(menu.map((key) => unplug.get(key)));
    return menu.filter((key, i) => all[i]);
  };
  await popup.drag(...menu.map(part));
  await popup.until((css) => document.querySelector(css).classList.contains("gone"), part("xHideNavHistory"));
  assert.deepEqual(await hidden(), menu); // Grok was, and stays so
  // Back over some of them. It ends where it began, and that isn't a click.
  await popup.drag(part("xHideNavHome"), part("xHideNavExplore"), part("xHideNavHome"));
  await popup.until((css) => !document.querySelector(css).classList.contains("gone"), part("xHideNavExplore"));
  assert.deepEqual(await hidden(), menu.slice(2));
  // A click is still a click after that, and so is Enter.
  await popup.click(part("xHideNavHome"));
  await popup.until((css) => document.querySelector(css).classList.contains("gone"), part("xHideNavHome"));
  await popup.press("Enter");
  await popup.until((css) => !document.querySelector(css).classList.contains("gone"), part("xHideNavHome"));
  assert.deepEqual(popup.errors, []);
});

test("a big switch hides everything after the same thing, and gives back just that", async () => {
  await unplug.reset("hideSidebar");
  const { page, popup } = await open(WATCH, "1 thing is hidden");
  const after = switchesOf("youtube").filter((s) => s.wants === "time").map((s) => s.key);
  const onPlan = await popup.run((keys) => keys.filter((k) => document.querySelector(`#plan [data-key="${k}"]`)), after);
  assert.ok(onPlan.length > 4, "only " + onPlan);
  const showing = onPlan.filter((key) => key !== "hideSidebar");
  assert.equal(await popup.run((css) => document.querySelector(css).lastChild.textContent, want("time")), String(showing.length));

  await popup.point(want("time"));
  await page.until(() => document.querySelector("#related").checkVisibility()); // it shows what it's about
  await popup.click(want("time"));
  await popup.until((css) => document.querySelector(css).classList.contains("gone"), want("time"));
  for (const key of onPlan) assert.equal(await unplug.get(key), true, key);
  await page.until(() => !document.querySelector("#related").checkVisibility());

  await popup.click(want("time"));
  await popup.until((css) => !document.querySelector(css).classList.contains("gone"), want("time"));
  for (const key of showing) assert.equal(await unplug.get(key), false, key);
  assert.equal(await unplug.get("hideSidebar"), true, "was hidden before");
});

test("the page is asked what it still wants", async () => {
  await unplug.reset("hideCreateBtn", "hideNotifBell", "hideShorts", "hideExplore", "hideSearchShelves");
  const { popup } = await open(SEARCH, "");
  await popup.until(() => document.getElementById("ask").textContent === "This page wants your");
  await popup.click(part("hideSponsored"));
  await popup.until(() => document.getElementById("ask").textContent === "This page wants nothing from you.");
  // Another page's plan can't know that.
  await popup.click("#pages button:first-child");
  await popup.until(() => document.getElementById("ask").textContent === "YouTube wants your");
});

test("what's inside a hidden part goes with it", async () => {
  const { popup } = await open("https://www.linkedin.com/feed/");
  const inside = ["linkedinHidePromoted", "linkedinHideMetrics", "linkedinHideComments"];
  const there = () => popup.run((keys) => keys.filter((k) => document.querySelector(`#plan [data-key="${k}"]`).checkVisibility()), inside);
  assert.deepEqual(await there(), inside);
  await popup.click(part("linkedinHideFeed"));
  await popup.until((css) => document.querySelector(css).classList.contains("gone"), part("linkedinHideFeed"));
  assert.deepEqual(await there(), []);
  assert.equal(await unplug.get("linkedinHidePromoted"), false, "it isn't switched along");
  await popup.click(part("linkedinHideFeed"));
  await popup.until((css) => document.querySelector(css).checkVisibility(), part("linkedinHidePromoted"));
});

test("arrow keys go around the plan as on a map", async () => {
  const { popup } = await open(WATCH);
  await popup.run((css) => document.querySelector(css).focus(), part("hideSubscribeBtn"));
  const way = [];
  for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowRight"]) {
    await popup.press(key);
    way.push(await popup.run(() => document.activeElement.dataset.key));
  }
  assert.deepEqual(way, ["hideLikeDislike", "hideMoreBtn", "hideShareBtn", "hideSubscribeBtn", "hideLikeDislike", "hideSidebar"]);
  assert.match(await said(popup, "say"), /^Up next/);
});

test("a switch that couldn't be saved goes back, and says so", async () => {
  const { popup } = await open(SEARCH);
  await popup.run(() => {
    browser.storage.local.set = () => Promise.reject(new Error("The disk is full"));
  });
  await popup.click(part("hideSponsored"));
  await popup.until(() => /couldn't be saved/.test(document.getElementById("toast").textContent));
  assert.equal(await popup.run((css) => document.querySelector(css).getAttribute("aria-pressed"), part("hideSponsored")), "false");
});

test("the site's name opens the levels and the other sites", async () => {
  await unplug.reset("hideComments"); // a mix of your own
  const { popup } = await open(WATCH, "");
  assert.equal(await said(popup, "level"), "Yours");
  await popup.click("#site");
  await popup.click("#menu [data-level=strict]");
  await popup.until(() => document.getElementById("level").textContent === "Strict");
  assert.equal(await unplug.get("calmTitles"), true);
  assert.equal(await popup.run(() => document.getElementById("menu").hidden), true);

  await popup.click("#site");
  await popup.click("#menu [data-level=yours]");
  await popup.until(() => document.getElementById("level").textContent === "Yours");
  assert.deepEqual([await unplug.get("calmTitles"), await unplug.get("hideComments")], [false, true]);

  await popup.click("#site");
  await popup.click("#menu [data-site=x]");
  await popup.until((css) => document.querySelector(css), part("xHideTrending"));
  assert.equal(await said(popup, "site-name"), "X");
  assert.equal(await said(popup, "ask"), "X wants your");
  assert.equal(await said(popup, "point-text"), "Open X to pick");
});

test("Escape closes what's open in the popup first", async () => {
  const { popup } = await open(WATCH);
  await popup.click("#site");
  await popup.press("Escape");
  assert.equal(await popup.run(() => document.getElementById("menu").hidden), true);
  await popup.click("#pause");
  await popup.press("Escape");
  assert.equal(await popup.run(() => document.getElementById("pause-for").hidden), true);
  assert.equal(await popup.run(() => document.activeElement.id), "pause");
});

test("the clickbait filter can be made stricter", async () => {
  const { popup } = await open(SEARCH);
  await popup.click(chip("clickbaitFilter"));
  // The longest name, that word and the switch share a row.
  await unplug.set({ clickbaitSensitivity: "medium" });
  const [name, word] = await popup.run(() => {
    const text = document.createRange();
    text.selectNodeContents(document.querySelector('[data-key="clickbaitFilter"] .switch'));
    return [text.getBoundingClientRect().right, document.querySelector(".strict").getBoundingClientRect().left];
  });
  assert.ok(name <= word, `the name ends at ${name}, the word starts at ${word}`);
  await popup.click(".chip .strict");
  await popup.until(() => document.querySelector(".strict").textContent === "high");
  assert.equal(await unplug.get("clickbaitFilter"), true);
  assert.equal(await unplug.get("clickbaitSensitivity"), "high");
});

test("the button for hiding something else says what it does", async () => {
  const { popup } = await open(SEARCH);
  await popup.point("#point");
  await popup.until(() => /click whatever you want gone/.test(document.getElementById("say").textContent));
  assert.equal(await popup.run(() => document.getElementById("say").scrollHeight <= 35), true);
});

// As Firefox has it for a site that an update added, until you say otherwise.
test("says so when it may only run when its button is pressed", async () => {
  const page = await unplug.open(SEARCH);
  await unplug.access("ON_CLICK");
  try {
    const popup = await unplug.popup(page);
    await popup.until(() => /only lets Unplug run on YouTube when you press its button/.test(document.getElementById("notice").textContent));
    // The browser's own question is in a window that no test can get at.
    await popup.run(() => {
      browser.permissions.request = (what) => (window.askedFor = what);
      window.close = () => (window.outOfTheWay = true);
    });
    await popup.click("#notice button");
    assert.deepEqual(await popup.run(() => [window.askedFor, window.outOfTheWay]), [{ origins: ["*://www.youtube.com/*"] }, true]);
  } finally {
    await unplug.access("ON_ALL_SITES");
  }
});

test("explains its new look, until you've seen it", async () => {
  await unplug.set({ _newLook: true });
  const page = await unplug.open(SEARCH);
  const popup = await unplug.popup(page);
  assert.match(await said(popup, "notice"), /new look/);
  await popup.click(part("hideShorts")); // it's no obstacle
  await popup.click("#notice button");
  assert.deepEqual(await popup.run(() => ["notice", "wants"].map((id) => document.getElementById(id).checkVisibility())), [false, true]);
  await popup.close();
  const again = await unplug.popup(page);
  assert.equal(await again.run(() => document.getElementById("notice").checkVisibility()), false);
  assert.equal(await unplug.get("hideShorts"), true);
});

test("says so when the settings can't be read", async () => {
  const { popup } = await open(SEARCH);
  await popup.run(() => {
    browser.storage.local.get = () => Promise.reject(new Error("The disk is gone"));
  });
  await popup.click("#site");
  await popup.click("#menu [data-site=reddit]");
  await popup.until(() => /^Can't read your settings/.test(document.getElementById("elsewhere").textContent));
  assert.equal(await popup.run(() => document.getElementById("main").checkVisibility()), false);
});

test("pausing shows everything, resuming puts it back", async () => {
  await unplug.reset("hideSponsored");
  const { page, popup } = await open(SEARCH, "1 thing is hidden");
  await page.until(() => !document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  await popup.click("#pause");
  await popup.click("#pause-for [data-minutes='5']");
  await page.until(() => document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.match(await said(popup, "ask"), /^Paused until .+\. Everything is showing\.$/);
  assert.ok(!(await looks(popup, part("hideSponsored"))).includes("gone"));
  assert.equal(await popup.run((css) => document.querySelector(css).disabled, part("hideSponsored")), true);
  await popup.click("#pause");
  await page.until(() => !document.querySelector("ytd-search-pyv-renderer").checkVisibility());
  assert.ok((await looks(popup, part("hideSponsored"))).includes("gone"));
});

test("a feed you're peeking at shows on the plan, until you click it away", async () => {
  await unplug.reset("hideFeed");
  await unplug.set({ _peeks: { hideFeed: Date.now() + 5 * 60000 } });
  const { page, popup } = await open("https://www.youtube.com/");
  assert.ok(!(await looks(popup, part("hideFeed"))).includes("gone"));
  await popup.point(part("hideFeed"));
  assert.match(await said(popup, "say"), /Showing for 5 more min/);
  await popup.click(part("hideFeed"));
  await popup.until((css) => document.querySelector(css).classList.contains("gone"), part("hideFeed"));
  await page.until(() => document.documentElement.getAttribute("data-unplug-hideFeed") === "true");
  assert.equal(await unplug.get("hideFeed"), true);
});

test("things you picked can be renamed, shown for a while and removed", async () => {
  const rule = (id, selector) => ({ id, selector, tier: 1, label: "The " + id, enabled: true, createdAt: 1 });
  await unplug.set({ _customHides: { youtube: [rule("button", "#subscribe-button"), rule("nothing", "#nowhere")] } });
  const { page, popup } = await open(WATCH, "");
  assert.equal(await said(popup, "picked-open"), "2 picked");
  await popup.click("#picked-open");
  const rows = () => popup.run(() => [...document.querySelectorAll(".pick")].map((row) => [...row.querySelectorAll(".pick-name, .pick-where, .pick-toggle")].map((e) => e.textContent).join(" | ")));
  await popup.until(() => document.querySelector(".pick-where").textContent === "1 on this page");
  assert.deepEqual(await rows(), ["The button | 1 on this page | Hidden", "The nothing | Not on this page | Hidden"]);

  await popup.click(".pick .pick-toggle");
  await page.until(seen, "#subscribe-button");
  await popup.click(".pick .pick-name");
  await popup.run(() => (document.querySelector(".pick input").value = "Follow button"));
  await popup.press("Enter");
  await popup.until(() => document.querySelector(".pick-name").textContent === "Follow button");
  const [first] = (await unplug.get("_customHides")).youtube;
  assert.deepEqual([first.customLabel, first.enabled], ["Follow button", false]);

  await popup.click(".pick .pick-remove");
  await popup.until(() => document.querySelectorAll(".pick").length === 1);
  await popup.click(".pick .pick-remove");
  await popup.until(() => document.getElementById("plan").checkVisibility()); // none left: back to the plan
  assert.equal(await popup.run(() => document.getElementById("picked-open").checkVisibility()), false);
  assert.deepEqual((await unplug.get("_customHides")).youtube, []);
  assert.deepEqual(popup.errors, []);
});

test("on any other page it shows what it does on its own sites", async () => {
  const page = await unplug.open("https://example.com/");
  const popup = await unplug.popup(page);
  assert.match(await said(popup, "elsewhere"), /^Nothing to hide on example\.com\./);
  assert.equal(await popup.run(() => document.querySelectorAll(".sites .mini").length), 4);
  await popup.click(".sites [data-site=reddit]");
  await popup.until((css) => document.querySelector(css), part("redditHideFeed"));
  assert.equal(await said(popup, "ask"), "Reddit wants your");
});

test("on a small screen the middle scrolls, and the top and bottom stay", async () => {
  const small = await startBrowser({ screen: "1280x600" });
  try {
    await small.reset();
    const { popup } = await open(WATCH, "Click a part", small);
    const at = await popup.run(() => {
      const box = (css) => document.querySelector(css).getBoundingClientRect();
      const { scrollHeight, clientHeight } = document.getElementById("main");
      return { window: innerHeight, page: document.documentElement.scrollHeight, top: box(".head").top, bottom: box(".foot").bottom, scrollHeight, clientHeight };
    });
    assert.ok(at.window < 520, "the popup got " + at.window);
    assert.ok(at.page <= at.window && at.top >= 0 && at.bottom <= at.window, JSON.stringify(at));
    assert.ok(at.scrollHeight > at.clientHeight, "the middle doesn't scroll");
  } finally {
    await small.close();
  }
});
