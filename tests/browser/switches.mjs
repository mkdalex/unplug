/**
 * Unplug - Does every switch do what it says, and nothing else?
 *
 * Turns a site's switches on one at a time and compares what vanished with
 * what the page says should (data-hidden-by, see pages/stand-in.js). Both ways
 * round matter: a switch that misses something is a nuisance, but one that
 * takes something else with it hides things nobody can connect to it.
 */

import assert from "node:assert/strict";
import { loadScripts, read } from "../load.mjs";
import { switchesOf } from "./driver.mjs";

// The three below run where Unplug's scripts do.

// Notes how the page looks with nothing on, and which switches it has an
// example for. That goes for what's in the components' shadow roots too.
function remember() {
  const everything = (root) => [...root.querySelectorAll("*")].flatMap((el) => [el, ...(el.shadowRoot ? everything(el.shadowRoot) : [])]);
  window.isThere = (el) => el.checkVisibility({ visibilityProperty: true });
  window.around = (el, css) => el.closest(css) || (el.getRootNode() !== document && window.around(el.getRootNode().host, css));
  window.things = everything(document.body)
    .filter((el) => window.isThere(el) && !el.closest("[data-unplug-card]"))
    .map((el) => ({ el, filter: getComputedStyle(el).filter }));
  return window.things.flatMap(({ el }) => [el.dataset.hiddenBy, el.dataset.restyledBy].join(" ").split(" ")).filter(Boolean);
}

async function hasLooked(key) {
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  while (document.documentElement.getAttribute("data-unplug-" + key) !== "true") await frame();
  await new Promise((done) => setTimeout(done, 110)); // it looks at the page ten times a second
  await frame();
  await frame();
}

function whatsWrong(key) {
  const describe = (el) => `<${el.localName}${el.id ? " id=" + el.id : ""}> "${el.textContent.replace(/\s+/g, " ").trim().slice(0, 40)}"`;
  const hides = `[data-hidden-by~="${key}"]`;
  const restyles = `[data-restyled-by~="${key}"]`;
  const problems = [];
  for (const { el, filter } of window.things) {
    if (!window.isThere(el)) {
      if (!window.around(el, hides)) problems.push(`${key} also hides ${describe(el)}`);
      continue;
    }
    if (el.matches(hides)) problems.push(`${key} doesn't hide ${describe(el)}`);
    const restyled = getComputedStyle(el).filter !== filter;
    if (restyled && !el.matches(restyles)) problems.push(`${key} also changes ${describe(el)}`);
    if (!restyled && el.matches(restyles)) problems.push(`${key} doesn't change ${describe(el)}`);
  }
  return problems;
}

// `styles` is the site's stylesheet: whatever it mentions needs an example at
// one of the addresses. They're all open at once, and share Unplug's settings
// as tabs do. Two in one, [from, to], is going somewhere without loading a page.
// Returns which switches each of them has an example for.
export async function checkSwitches(unplug, siteId, styles, addresses) {
  await unplug.reset();
  const pages = await Promise.all(addresses.map(async (address) => {
    const [from, to] = [address].flat();
    const page = await unplug.open(from);
    if (to) await page.run((it) => window.go(it), to);
    return page;
  }));
  const onAll = (fn, ...args) => Promise.all(pages.map((page) => page.inside(fn, ...args)));

  const seen = (await onAll(remember)).map((keys) => [...new Set(keys)].sort());
  const examples = new Set(seen.flat());
  const run = loadScripts(["lib/settings.js", "lib/selectors.js"]);
  const needed = Object.keys(run(`unplugSelectorsFrom(${JSON.stringify(read(styles))})`));
  assert.deepEqual(needed.filter((key) => !examples.has(key)), [], "switches with no example on a stand-in page");

  const problems = [];
  let last = null;
  for (const { key } of switchesOf(siteId)) {
    await unplug.set({ ...(last && { [last]: false }), [key]: true });
    last = key;
    await onAll(hasLooked, key);
    const found = await onAll(whatsWrong, key);
    found.forEach((list, i) => problems.push(...list.map((text) => addresses[i] + ": " + text)));
  }
  assert.deepEqual(problems, []);
  for (const page of pages) assert.deepEqual(page.errors, []);
  return seen;
}
