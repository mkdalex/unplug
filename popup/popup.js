/**
 * Unplug - Popup Script
 *
 * Dynamically generates collapsible category dropdowns with toggle switches.
 * Supports multiple sites via tabs (YouTube, Reddit).
 * Reads/writes browser.storage.local.
 */

(function () {
  "use strict";

  const container = document.getElementById("toggles");
  const resetBtn = document.getElementById("reset");
  const toggleAllBtn = document.getElementById("toggle-all");
  const tabBar = document.getElementById("tab-bar");

  // Site tab definitions
  const SITES = [
    { id: "youtube", label: "YouTube", settings: UNPLUG_SETTINGS, getDefaults: getDefaultSettings, disabledKey: "_allDisabled", savedKey: "_savedSettings" },
    { id: "reddit",  label: "Reddit",  settings: REDDIT_SETTINGS, getDefaults: getRedditDefaults, disabledKey: "_redditAllDisabled", savedKey: "_redditSavedSettings" },
  ];

  let activeSite = SITES[0];

  // Track which categories are open (persisted in storage)
  let openCategories = {};

  // Build the grouped structure from a settings array
  function groupSettings(settingsArray) {
    const categories = [];
    const catMap = {};

    for (const s of settingsArray) {
      const catName = s.category;
      if (!catMap[catName]) {
        catMap[catName] = { name: catName, items: [], subcategories: {} };
        categories.push(catMap[catName]);
      }

      if (s.subcategory) {
        if (!catMap[catName].subcategories[s.subcategory]) {
          catMap[catName].subcategories[s.subcategory] = [];
        }
        catMap[catName].subcategories[s.subcategory].push(s);
      } else {
        catMap[catName].items.push(s);
      }
    }

    return categories;
  }

  // Count how many toggles are ON in a category (skip non-boolean settings)
  function countActive(cat, settings) {
    let count = 0;
    for (const s of cat.items) {
      if (s.type === "select") continue;
      if (settings[s.key] != null ? settings[s.key] : s.default) count++;
    }
    for (const subName of Object.keys(cat.subcategories)) {
      for (const s of cat.subcategories[subName]) {
        if (s.type === "select") continue;
        if (settings[s.key] != null ? settings[s.key] : s.default) count++;
      }
    }
    return count;
  }

  // Total boolean settings in a category
  function countTotal(cat) {
    let total = 0;
    for (const s of cat.items) {
      if (s.type !== "select") total++;
    }
    for (const subName of Object.keys(cat.subcategories)) {
      for (const s of cat.subcategories[subName]) {
        if (s.type !== "select") total++;
      }
    }
    return total;
  }

  // Create a toggle row for a single boolean setting
  function createToggleRow(s, settings) {
    const row = document.createElement("div");
    row.className = "toggle-row";

    const label = document.createElement("span");
    label.className = "toggle-label";
    label.textContent = s.label;

    const toggle = document.createElement("label");
    toggle.className = "toggle-switch";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = s.key;
    input.checked = settings[s.key] != null ? settings[s.key] : s.default;

    const slider = document.createElement("span");
    slider.className = "slider";

    input.addEventListener("change", () => {
      browser.storage.local.set({ [s.key]: input.checked }).catch(() => {
        input.checked = !input.checked; // revert on failure
      });
      updateCounts();
      // Show/hide child settings that depend on this toggle
      updateChildVisibility(s.key, input.checked);
    });

    label.addEventListener("click", () => {
      input.checked = !input.checked;
      input.dispatchEvent(new Event("change"));
    });

    toggle.appendChild(input);
    toggle.appendChild(slider);
    row.appendChild(label);
    row.appendChild(toggle);

    return row;
  }

  // Create a segmented control row for a select-type setting
  function createSelectRow(s, settings) {
    const row = document.createElement("div");
    row.className = "toggle-row select-row";
    row.setAttribute("data-parent", s.parent || "");

    const label = document.createElement("span");
    label.className = "toggle-label";
    label.textContent = s.label;

    const segmented = document.createElement("div");
    segmented.className = "segmented-control";

    const current = settings[s.key] != null ? settings[s.key] : s.default;

    for (const opt of s.options) {
      const btn = document.createElement("button");
      btn.className = "seg-btn";
      btn.textContent = opt.charAt(0).toUpperCase() + opt.slice(1);
      if (opt === current) btn.classList.add("active");

      btn.addEventListener("click", () => {
        segmented.querySelectorAll(".seg-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        browser.storage.local.set({ [s.key]: opt });
      });

      segmented.appendChild(btn);
    }

    row.appendChild(label);
    row.appendChild(segmented);

    // Hide if parent is off
    if (s.parent) {
      const parentVal = settings[s.parent] != null ? settings[s.parent] : false;
      if (!parentVal) row.style.display = "none";
    }

    return row;
  }

  // Show/hide child select rows based on parent toggle state
  function updateChildVisibility(parentKey, isOn) {
    const children = container.querySelectorAll('[data-parent="' + parentKey + '"]');
    for (const child of children) {
      child.style.display = isOn ? "" : "none";
    }
  }

  // Store references to count badges for live updates
  let countBadges = {};

  // Build the entire UI for the active site
  function buildUI(settings) {
    container.innerHTML = "";
    countBadges = {};
    const categories = groupSettings(activeSite.settings);

    for (const cat of categories) {
      const wrapper = document.createElement("div");
      wrapper.className = "category";
      if (openCategories[cat.name]) wrapper.classList.add("open");

      // Category header
      const header = document.createElement("div");
      header.className = "category-header";

      const titleWrap = document.createElement("div");
      titleWrap.style.display = "flex";
      titleWrap.style.alignItems = "center";

      const title = document.createElement("span");
      title.className = "category-title";
      title.textContent = cat.name;

      const count = document.createElement("span");
      count.className = "category-count";
      const active = countActive(cat, settings);
      const total = countTotal(cat);
      count.textContent = active + "/" + total;
      countBadges[cat.name] = { element: count, cat: cat };

      titleWrap.appendChild(title);
      titleWrap.appendChild(count);

      const arrow = document.createElement("span");
      arrow.className = "category-arrow";
      arrow.textContent = "\u25BC";

      header.appendChild(titleWrap);
      header.appendChild(arrow);

      header.addEventListener("click", () => {
        wrapper.classList.toggle("open");
        openCategories[cat.name] = wrapper.classList.contains("open");
        browser.storage.local.set({ _openCategories: openCategories });
      });

      // Category body (collapsible content)
      const body = document.createElement("div");
      body.className = "category-body";

      // Direct items (no subcategory)
      for (const s of cat.items) {
        if (s.type === "select") {
          body.appendChild(createSelectRow(s, settings));
        } else {
          body.appendChild(createToggleRow(s, settings));
        }
      }

      // Subcategories
      const subNames = Object.keys(cat.subcategories);
      for (const subName of subNames) {
        const subHeader = document.createElement("div");
        subHeader.className = "subcategory-header";
        subHeader.textContent = subName;
        body.appendChild(subHeader);

        for (const s of cat.subcategories[subName]) {
          if (s.type === "select") {
            body.appendChild(createSelectRow(s, settings));
          } else {
            body.appendChild(createToggleRow(s, settings));
          }
        }
      }

      wrapper.appendChild(header);
      wrapper.appendChild(body);
      container.appendChild(wrapper);
    }
  }

  // Update count badges and toggle-all button state
  function updateCounts() {
    const keys = Object.keys(countBadges);
    if (keys.length === 0) return;

    browser.storage.local.get(activeSite.getDefaults()).then((settings) => {
      for (const catName of keys) {
        const { element, cat } = countBadges[catName];
        const active = countActive(cat, settings);
        const total = countTotal(cat);
        element.textContent = active + "/" + total;
      }
      updateToggleAllBtn(settings);
    });
  }

  // Update the master toggle button text and style
  function updateToggleAllBtn(data) {
    const disabled = data[activeSite.disabledKey] || false;
    toggleAllBtn.textContent = disabled ? "Restore Settings" : "Disable All";
    toggleAllBtn.classList.toggle("all-on", !disabled);
  }

  // Switch to a site tab
  function switchTab(site) {
    activeSite = site;

    // Update tab button states
    const btns = tabBar.querySelectorAll(".tab-btn");
    for (const btn of btns) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === site.id);
    }

    // Persist active tab
    browser.storage.local.set({ _activeTab: site.id });

    // Rebuild UI for the new site
    const storageKeys = Object.assign(
      {},
      activeSite.getDefaults(),
      { _openCategories: {}, [activeSite.disabledKey]: false, [activeSite.savedKey]: null }
    );
    browser.storage.local.get(storageKeys).then((data) => {
      openCategories = data._openCategories || {};
      buildUI(data);
      updateToggleAllBtn(data);
    });

    renderCustomHides(site);
    updatePickBtnState();
  }

  // ── Custom Hides (element picker) ───────────────────────────────────

  const customHidesList = document.getElementById("custom-hides-list");
  const customHidesCount = document.getElementById("custom-hides-count");
  const pickElementBtn = document.getElementById("pick-element");
  const pickBtnHint = document.getElementById("pick-btn-hint");

  // Which site the *actual current browser tab* is on, from detectSite()
  // at popup-open time - used to gate the picker button, since a content
  // script only exists on the tab you're really looking at.
  let currentTabSiteId = null;

  function updatePickBtnState() {
    const enabled = currentTabSiteId === activeSite.id;
    pickElementBtn.disabled = !enabled;
    if (enabled) {
      pickBtnHint.textContent = "Click it, then click anything on the page to hide it. You can always remove it again below.";
      pickBtnHint.classList.remove("warning");
    } else {
      pickBtnHint.textContent = "Only works on a YouTube or Reddit tab — open one to use this.";
      pickBtnHint.classList.add("warning");
    }
  }

  function renderCustomHides(site) {
    browser.storage.local.get({ _customHides: {} }).then((data) => {
      const rules = (data._customHides && data._customHides[site.id]) || [];
      customHidesCount.textContent = String(rules.length);
      customHidesList.innerHTML = "";

      if (rules.length === 0) {
        const empty = document.createElement("div");
        empty.className = "custom-hides-empty";
        empty.textContent = "No custom hides yet — pick an element on the page.";
        customHidesList.appendChild(empty);
        return;
      }

      for (const rule of rules) {
        const row = document.createElement("div");
        row.className = "custom-hide-row";

        // Hidden elements are display:none - the only way to see what a
        // rule actually points at is to ask the page to reveal it while
        // you're looking at this row.
        row.addEventListener("mouseenter", () => sendToActiveTab({ type: "unplug:preview-start", id: rule.id }));
        row.addEventListener("mouseleave", () => sendToActiveTab({ type: "unplug:preview-end" }));

        const label = document.createElement("span");
        label.className = "custom-hide-label" + (rule.tier >= 3 ? " unstable" : "");
        label.textContent = rule.label || rule.selector;
        label.title = rule.tier >= 3 ? rule.selector + " (may break on site updates)" : rule.selector;

        const removeBtn = document.createElement("button");
        removeBtn.className = "custom-hide-remove";
        removeBtn.textContent = "×";
        removeBtn.title = "Remove";
        removeBtn.addEventListener("click", () => {
          browser.storage.local.get({ _customHides: {} }).then((d) => {
            const all = d._customHides || {};
            all[site.id] = (all[site.id] || []).filter((r) => r.id !== rule.id);
            browser.storage.local.set({ _customHides: all }).then(() => renderCustomHides(site));
          });
        });

        row.appendChild(label);
        row.appendChild(removeBtn);
        customHidesList.appendChild(row);
      }
    });
  }

  function sendToActiveTab(message) {
    return browser.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (!tabs.length) return;
      return browser.tabs.sendMessage(tabs[0].id, message).catch(() => {});
    });
  }

  pickElementBtn.addEventListener("click", () => {
    sendToActiveTab({ type: "unplug:enter-pick-mode" }).then((res) => {
      if (res) window.close();
      else showToast("Couldn't start picker — reload the page and try again");
    });
  });

  // Tab click handlers
  tabBar.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    const tabId = btn.getAttribute("data-tab");
    const site = SITES.find(s => s.id === tabId);
    if (site && site !== activeSite) {
      switchTab(site);
    }
  });

  // Auto-detect which site the user is currently on
  function detectSite() {
    return browser.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs.length > 0 && tabs[0].url) {
        const url = tabs[0].url;
        if (url.includes("reddit.com")) return "reddit";
        if (url.includes("youtube.com")) return "youtube";
      }
      return null;
    }).catch(() => null);
  }

  // Load settings and build UI
  function init() {
    // Try to detect current site, fall back to saved tab, then default to YouTube
    Promise.all([
      detectSite(),
      browser.storage.local.get({ _activeTab: "youtube" }),
    ]).then(([detectedSite, stored]) => {
      currentTabSiteId = detectedSite;
      const tabId = detectedSite || stored._activeTab || "youtube";
      const site = SITES.find(s => s.id === tabId) || SITES[0];
      switchTab(site);
    });
  }

  init();

  // Master toggle - disable all / restore saved settings (per-site)
  toggleAllBtn.addEventListener("click", () => {
    const storageKeys = Object.assign(
      {},
      activeSite.getDefaults(),
      { [activeSite.disabledKey]: false, [activeSite.savedKey]: null }
    );
    browser.storage.local.get(storageKeys).then((data) => {
      const disabled = data[activeSite.disabledKey] || false;

      if (!disabled) {
        // Save current settings, then turn everything off
        const saved = {};
        for (const s of activeSite.settings) {
          saved[s.key] = data[s.key] != null ? data[s.key] : s.default;
        }
        const updated = { [activeSite.savedKey]: saved, [activeSite.disabledKey]: true };
        for (const s of activeSite.settings) {
          if (s.type === "select") {
            updated[s.key] = data[s.key] != null ? data[s.key] : s.default;
          } else {
            updated[s.key] = false;
          }
        }
        browser.storage.local.set(updated).then(() => {
          buildUI(updated);
          updateToggleAllBtn(updated);
        });
      } else {
        // Restore saved settings
        const restored = data[activeSite.savedKey] || activeSite.getDefaults();
        restored[activeSite.disabledKey] = false;
        restored[activeSite.savedKey] = null;
        browser.storage.local.set(restored).then(() => {
          buildUI(restored);
          updateToggleAllBtn(restored);
        });
      }
    });
  });

  // Reset to defaults (per-site)
  resetBtn.addEventListener("click", () => {
    const defaults = activeSite.getDefaults();
    defaults._openCategories = {};
    defaults[activeSite.disabledKey] = false;
    defaults[activeSite.savedKey] = null;
    browser.storage.local.set(defaults).then(() => {
      openCategories = {};
      buildUI(defaults);
      updateToggleAllBtn(defaults);
    });
  });

  // ── Import / Export ─────────────────────────────────────────────────

  const exportBtn = document.getElementById("export");
  const importBtn = document.getElementById("import");
  const importFile = document.getElementById("import-file");

  function showToast(msg) {
    let toast = document.querySelector(".io-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "io-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 1800);
  }

  // Export all settings (both sites) as a JSON file
  exportBtn.addEventListener("click", () => {
    const allKeys = {};
    for (const s of UNPLUG_SETTINGS) allKeys[s.key] = s.default;
    for (const s of REDDIT_SETTINGS) allKeys[s.key] = s.default;
    allKeys._customHides = {};

    browser.storage.local.get(allKeys).then((data) => {
      // Only include actual setting keys, not internal state
      const exportData = { _version: 1 };
      for (const s of UNPLUG_SETTINGS) exportData[s.key] = data[s.key];
      for (const s of REDDIT_SETTINGS) exportData[s.key] = data[s.key];
      exportData._customHides = data._customHides;

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "unplug-settings.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Settings exported");
    });
  });

  // Import settings from a JSON file
  importBtn.addEventListener("click", () => importFile.click());

  importFile.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);

        // Only import known setting keys
        const toSet = {};
        for (const s of UNPLUG_SETTINGS) {
          if (data[s.key] != null) toSet[s.key] = data[s.key];
        }
        for (const s of REDDIT_SETTINGS) {
          if (data[s.key] != null) toSet[s.key] = data[s.key];
        }
        if (data._customHides != null) toSet._customHides = data._customHides;

        if (Object.keys(toSet).length === 0) {
          showToast("No valid settings found");
          return;
        }

        browser.storage.local.set(toSet).then(() => {
          showToast("Settings imported");
          // Rebuild current tab UI
          switchTab(activeSite);
        });
      } catch {
        showToast("Invalid file");
      }
    };
    reader.readAsText(file);
    importFile.value = "";
  });
})();
