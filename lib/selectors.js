/**
 * Unplug - What each switch hides, read from the stylesheet
 *
 * The site stylesheets are the only place that says what a switch hides. The
 * popup reads the same files, so what it counts and outlines on the page can't
 * drift from what's really hidden.
 *
 * Every rule for a switch starts with html[data-unplug-<key>="true"]. This
 * takes that condition off, and keeps any other: the home feed's rule still
 * only matches on the home page. Rules that start with anything else are about
 * how the rest of the page is laid out.
 */

/* exported unplugSelectorsFrom */

// Splits a selector list at its commas, but not at those inside :is(a, b).
function unplugSplitSelectors(text) {
  const out = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === "," && !depth) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

// { key: { css, whole, inside, hides } } for every setting the stylesheet
// mentions. `whole` is what to go by when somebody points at something: a rule
// for everything in a feed but the box at the top is about that feed, and
// pointing at one post in it doesn't mean all the others too. `inside` is for
// what's in a component's shadow root, where no selector gets: [the component's
// selector, the part]. `hides` is false for the settings that only change how
// something looks. Unplug's own card, which such a condition brings in rather
// than hides, is left out.
function unplugSelectorsFrom(stylesheet) {
  const found = {};
  const plain = stylesheet.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selectors, declarations] of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of unplugSplitSelectors(selectors)) {
      const m = /^html\[data-unplug-(\w+)="true"\]/.exec(selector);
      if (!m || selector.includes("[data-unplug-card") || selector.endsWith(":hover")) continue;
      const entry = (found[m[1]] = found[m[1]] || { css: [], whole: [], inside: [], hides: false });
      const [css, part] = ("html" + selector.slice(m[0].length)).split("::part(");
      if (part) entry.inside.push([css, part.slice(0, -1)]);
      else {
        entry.css.push(css);
        entry.whole.push(css.replace(/ > :not\((?!.* > :not\().*\)$/, "")); // the last one
      }
      if (/display:\s*none|visibility:\s*hidden/.test(declarations)) entry.hides = true;
    }
  }
  for (const entry of Object.values(found)) for (const list of ["css", "whole"]) entry[list] = entry[list].join(", ");
  return found;
}
