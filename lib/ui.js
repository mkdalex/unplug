/**
 * Unplug - Shared UI
 *
 * The few pieces the popup and the settings page both show. Styled by
 * lib/ui.css.
 */

/* exported unplugHiddenCount, unplugLevelButtons, unplugMarkTestCopy */

function unplugHiddenCount(site, values) {
  return site.settings.filter((s) => s.type !== "select" && values[s.key]).length;
}

// Gentle | Balanced | Strict, plus Yours once there's a mix of your own to go
// back to. paint(level, hasMix) shows which one is on (null means yours).
function unplugLevelButtons(site, onPick) {
  const root = document.createElement("div");
  root.className = "levels";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "How much to hide on " + site.label);

  const levels = UNPLUG_LEVELS.concat({
    id: "yours",
    label: "Yours",
    text: "The mix you put together yourself. It's kept while you try the others.",
  });
  const buttons = new Map();
  for (const level of levels) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "level";
    btn.dataset.level = level.id;
    btn.textContent = level.label;
    btn.title = level.text;
    btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-pressed") !== "true") onPick(level.id);
    });
    buttons.set(level.id, btn);
    root.appendChild(btn);
  }

  function paint(level, hasMix) {
    for (const [id, btn] of buttons) btn.setAttribute("aria-pressed", String(id === (level || "yours")));
    buttons.get("yours").hidden = !!level && !hasMix;
  }

  return { root, paint };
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
