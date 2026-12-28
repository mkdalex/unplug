/**
 * What the stand-in pages have in common: like the real sites, each is one
 * page that swaps its parts as the address changes.
 *
 * <template data-at="^/watch"> holds a part that's only there at addresses
 * matching the pattern. go(address) moves somewhere without loading a page.
 *
 * data-hidden-by="key" on an element says that this switch has to hide it, and
 * that no other one may. data-restyled-by says the same for the switches that
 * change how something looks. eachSwitchAlone() in ../switches.mjs holds every
 * page to it, so a new switch needs an example here before the tests pass.
 */

function showParts() {
  // LinkedIn's frame shows what the address bar says.
  const { pathname } = location.pathname === "/preload/" ? top.location : location;
  // One can hold others, which are only there after it: the list keeps growing.
  for (const template of document.getElementsByTagName("template")) {
    if (!template.dataset.at) continue;
    const here = new RegExp(template.dataset.at).test(pathname);
    if (here && !template.parts) {
      template.parts = [...template.content.cloneNode(true).childNodes];
      template.after(...template.parts);
    } else if (!here && template.parts) {
      for (const node of template.parts) node.remove();
      template.parts = null;
    }
  }
}

window.go = (address) => {
  history.pushState({}, "", address);
  showParts();
};
window.addEventListener("popstate", showParts);
showParts();
