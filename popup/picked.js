/**
 * Unplug - Things you picked
 *
 * One row of the popup's list of things hidden by pointing at them: its name
 * (press to change it), how many of it there are on this page, a switch and a
 * way to remove it.
 */

/* exported unplugPickedRow */

// `done` and `failed` hear how a change went. Returns { root, paint(count) }.
function unplugPickedRow(site, rule, { done, failed }) {
  // Rules from before 1.5 were called `tag - "text"`; only the text is a name.
  const old = /^[\w-]+ — "(.*)"$/.exec(rule.label || "");
  const name = () => rule.customLabel || (old ? old[1] : rule.label) || rule.selector;

  const change = (patch) =>
    unplugChangeRules(site.id, (list) => list.map((r) => (r && r.id === rule.id ? Object.assign({}, r, patch) : r))).then(() => {
      Object.assign(rule, patch);
    });

  const root = unplugMake("li", "pick");
  root.dataset.rule = rule.id;
  const main = unplugMake("div", "pick-main");
  const nameBtn = unplugMake("button", "pick-name");
  const where = unplugMake("span", "pick-where");
  // The selector is there for anyone who wants it.
  where.title = rule.selector + (rule.tier >= 3 ? " (may stop working when " + site.label + " changes)" : "");
  const toggle = unplugMake("button", "pick-toggle");
  const remove = unplugMake("button", "pick-remove", "Remove");
  main.append(nameBtn, where);
  root.append(main, toggle, remove);

  function paint(count) {
    const added = new Date(rule.createdAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
    root.classList.toggle("off", !rule.enabled);
    nameBtn.textContent = name();
    nameBtn.title = "Rename";
    where.textContent = count === null ? "Picked " + added : count ? count + " on this page" : "Not on this page";
    toggle.textContent = rule.enabled ? "Hidden" : "Showing";
    toggle.setAttribute("aria-label", "Hide " + name());
    toggle.setAttribute("aria-pressed", String(rule.enabled));
    remove.setAttribute("aria-label", "Remove " + name());
  }

  toggle.addEventListener("click", () => change({ enabled: !rule.enabled }).then(done, failed));

  remove.addEventListener("click", () => {
    unplugChangeRules(site.id, (list) => list.filter((r) => !r || r.id !== rule.id)).then(() => done("removed"), failed);
  });

  nameBtn.addEventListener("click", () => {
    const input = unplugMake("input");
    input.type = "text";
    input.maxLength = 200;
    input.value = name();
    input.setAttribute("aria-label", "New name");
    main.replaceChild(input, nameBtn);
    input.focus();
    input.select();

    let over = false;
    function finish(keep) {
      if (over) return;
      over = true;
      const value = input.value.trim();
      if (input.isConnected) main.replaceChild(nameBtn, input);
      nameBtn.focus();
      if (keep && value && value !== name()) change({ customLabel: value }).then(done, failed);
    }
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation(); // Escape is for the name, not the popup
      finish(e.key === "Enter");
    });
  });

  return { root, paint };
}
