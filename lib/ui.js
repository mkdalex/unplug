/**
 * Unplug - Shared UI
 *
 * The few pieces the popup and the settings page both use. Styled by
 * lib/ui.css.
 */

/* exported unplugMake, unplugHiddenCount, unplugMarkTestCopy */

// An element with its class and its text.
function unplugMake(tag, cls, text) {
  const el = document.createElement(tag);
  if (tag === "button") el.type = "button";
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}

function unplugHiddenCount(site, values) {
  return site.settings.filter((s) => s.type !== "select" && values[s.key]).length;
}

// A copy loaded from a folder (Load unpacked / Load Temporary Add-on) says so:
// it keeps its own settings, separate from a store copy's.
function unplugMarkTestCopy(label) {
  try {
    browser.management.getSelf().then(
      (self) => {
        label.hidden = !(self && self.installType === "development");
      },
      () => {}
    );
  } catch (e) {
    /* not available here */
  }
}
