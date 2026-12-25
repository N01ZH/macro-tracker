"use strict";

(function exposeRewards(root) {
  const originals = [
    { id: "plain", name: "Classic black", rarity: "og", swatches: ["#080808", "#151413", "#ff9a35"] },
    { id: "light", name: "Black & orange", rarity: "og", swatches: ["#111110", "#332617", "#ff9a35"] },
    { id: "girly", name: "Girly Pop", rarity: "og", swatches: ["#fff5fb", "#f6cfe5", "#9c347f"] },
  ];
  const roles = { free: "Free", goat: "Goat", ultra_instinkt: "Ultra instinkt" };
  const categories = { starter: "Starter", common: "Common", rare: "Rare", legendary: "Legendary", og: "OG" };
  const weights = { common: 25, rare: 10, legendary: 4, og: 1 };

  function availableOdds(themes, owned) {
    const pools = Object.keys(weights).filter((rarity) =>
      themes.some((theme) => theme.rarity === rarity && !owned.includes(theme.id)));
    const total = pools.reduce((sum, rarity) => sum + weights[rarity], 0);
    return pools.map((rarity) => [categories[rarity], 100 * weights[rarity] / total]);
  }

  function init({ byId, appText, showModal, closeModal, showToast, onRoleChange = () => {}, onPrize = () => {} }) {
    const themes = [...root.MacroTrackerThemes, ...originals];
    const oldPreference = localStorage.getItem("macromate.theme");
    const originalGuest = ["light", "plain", "girly", "dark", "gray"].includes(oldPreference);
    let userId, status, request, message, preview, refreshPending, calendar, trialEnd, trialTimer;
    const modal = byId("rewards-modal");
    const collection = byId("reward-collection");
    const find = (id) => themes.find((item) => item.id === id);
    const key = () => `macromate.appearance.${userId || "guest"}`;
    const cacheKey = (name) => `macromate.${name}.${userId}`;
    function readCache(name) {
      try {
        return JSON.parse(localStorage.getItem(cacheKey(name)) || "null");
      } catch (error) {
        return null;
      }
    }
    function writeCache(data) {
      try {
        localStorage.setItem(cacheKey("owned-themes"), JSON.stringify(Array.isArray(data.owned) ? data.owned : []));
        localStorage.setItem(cacheKey("role"), JSON.stringify(data.role));
        localStorage.setItem(cacheKey("trial-end"), JSON.stringify(trialEnd));
      } catch (error) {
        console.error("Could not cache account rewards for this device:", error);
      }
    }
    const cachedOwned = () => {
      const list = readCache("owned-themes");
      return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
    };
    const owned = () => userId ? status?.owned || cachedOwned() : originalGuest ? originals.map((item) => item.id) : [];
    const role = () => {
      if (!userId) return null;
      const value = status?.role ?? readCache("role");
      return Object.hasOwn(roles, value) ? value : "free";
    };
    const PAID = ["goat", "ultra_instinkt"];
    const trialEndsAt = () => {
      if (!userId) return null;
      const value = trialEnd ?? readCache("trial-end");
      return Number.isFinite(value) ? value : null;
    };
    const trialActive = () => trialEndsAt() > Date.now();
    const plus = () => Boolean(userId) && (PAID.includes(role()) || trialActive());
    const unlocked = (id) => id === "starter" || owned().includes(id);
    const mayTest = () => status?.role === "ultra_instinkt";
    const mayPreview = () => status?.role === "goat" || mayTest();
    let reportedRole;

    function setCalendar(zone) {
      calendar = null;
      if (!zone) return;
      try {
        calendar = new Intl.DateTimeFormat("sv-SE", {
          timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
        });
      } catch (error) {
        console.error("Could not load the reward time zone:", error);
      }
    }

    function apply(id) {
      document.documentElement.dataset.theme = id;
      document.querySelector('meta[name="theme-color"]').content = find(id).swatches[0];
      document.querySelectorAll('input[name="theme"]').forEach((input) => { input.checked = input.value === id; });
    }

    function restore() {
      const saved = localStorage.getItem(key()) || (["dark", "gray"].includes(oldPreference) ? "light" : oldPreference);
      apply(find(saved) && unlocked(saved) ? saved : "starter");
    }

    function select(id) {
      if (!find(id) || !unlocked(id)) return;
      localStorage.setItem(key(), id);
      preview = null;
      apply(id);
      render();
    }

    function stopPreview() {
      preview = null;
      restore();
      render();
    }

    function showPreview(theme) {
      if (!mayPreview() || unlocked(theme.id)) return;
      preview = theme.id;
      apply(theme.id);
      closeModal(byId("settings-modal"));
      render();
      byId("end-preview").focus();
    }

    const items = new Map();
    for (const [rarity, label] of Object.entries(categories)) {
      const group = document.createElement("section");
      const heading = document.createElement("h3");
      heading.textContent = label;
      group.append(heading);
      for (const theme of themes.filter((item) => item.rarity === rarity)) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "collection-item";
        const swatch = document.createElement("span");
        swatch.className = "theme-swatch";
        swatch.style.background = `linear-gradient(110deg, ${theme.swatches.join(", ")})`;
        const title = document.createElement("span");
        title.dataset.userContent = "true";
        title.textContent = theme.name;
        const action = document.createElement("small");
        button.append(swatch, title, action);
        button.addEventListener("click", () => unlocked(theme.id) ? select(theme.id) : showPreview(theme));
        group.append(button);
        items.set(theme.id, { button, action });
      }
      collection.append(group);
    }
    byId("theme-choices").hidden = true;

    function render() {
      const locale = document.documentElement.lang || "en";
      const selected = document.documentElement.dataset.theme;
      for (const [id, { button, action }] of items) {
        const ownedTheme = unlocked(id);
        button.disabled = !ownedTheme && !mayPreview();
        button.setAttribute("aria-pressed", String(selected === id));
        action.textContent = appText(ownedTheme ? selected === id ? "Selected" : "Use theme"
          : mayTest() ? "Dev test" : mayPreview() ? "Preview" : "Locked");
      }
      byId("theme-preview").hidden = !preview;
      byId("preview-title").textContent = preview ? `${appText(mayTest() ? "Dev test" : "Preview")} · ${find(preview).name}` : "";
      byId("account-role").textContent = status
        ? `${roles[status.role]}${!PAID.includes(status.role) && trialActive() ? ` · ${appText("Plus test period")}` : ""}`
        : appText(userId ? "Role unavailable" : "Guest");
      const currentRole = role();
      const access = `${currentRole}|${plus()}`;
      clearTimeout(trialTimer);
      if (trialActive()) trialTimer = setTimeout(render, Math.min(trialEndsAt() - Date.now() + 500, 2 ** 31 - 1));
      if (access !== reportedRole) {
        reportedRole = access;
        onRoleChange(currentRole);
      }
      byId("reward-count").textContent = status?.boxes || "";
      byId("reward-count").hidden = !status?.boxes;
      byId("reward-progress").value = status?.streak ?? 0;
      byId("reward-progress").hidden = !status;
      byId("reward-streak").textContent = status
        ? `${status.streak}/7 ${appText("completed days")} · ${status.boxes} ${appText(status.boxes === 1 ? "box" : "boxes")}` : "";
      byId("reward-today").textContent = status
        ? `${appText(status.today ? "Today qualifies so far." : "Today's goals are not met yet.")} ${status.zone}` : "";
      const odds = availableOdds(themes, owned());
      const chances = byId("reward-odds");
      chances.replaceChildren();
      if (status || !userId) {
        for (const [label, chance] of odds) {
          const pool = document.createElement("span");
          pool.textContent = `${label} ${chance.toLocaleString(locale, { maximumFractionDigits: 2 })}%`;
          chances.append(pool);
        }
        if (!odds.length) chances.textContent = appText("Collection complete. Your boxes are saved.");
      }
      byId("open-box").disabled = Boolean(request) || !status?.next_box || !odds.length;
      byId("reward-retry").hidden = !userId || !message;
      byId("reward-retry").disabled = Boolean(request);
      byId("reward-message").textContent = appText(!userId ? "Sign in to earn boxes." : message || (request ? "Checking rewards…" : ""));
      byId("collection-note").textContent = appText(message || (mayTest() ? "Developer mode: test any theme without changing your collection."
        : mayPreview() ? "Goat: preview locked themes without unlocking them." : "Earn new themes in weekly boxes."));
    }

    async function refresh(openDate = null) {
      if (!userId) return;
      if (request) {
        if (!openDate) refreshPending = true;
        return;
      }
      const active = {};
      request = active;
      message = "";
      render();
      try {
        const data = await root.MacroMateSupabase.rewardStatus(userId, openDate);
        if (openDate) await new Promise((resolve) => setTimeout(resolve, 1600));
        if (request !== active) return;
        status = data;
        const serverOffset = Date.now() - (Date.parse(data.server_now) || Date.now());
        trialEnd = data.trial_ends_at ? Date.parse(data.trial_ends_at) + serverOffset : null;
        writeCache(data);
        setCalendar(data.zone);
        try {
          localStorage.setItem(`macromate.zone.${userId}`, data.zone);
        } catch (error) {
          console.error("Could not cache the reward time zone for offline logging:", error);
        }
        if (!mayPreview() || unlocked(preview)) preview = null;
        if (!preview) restore();
        if (data.prize) {
          const theme = find(data.prize);
          if (!theme) throw new Error("Unknown theme. Reload MacroTracker.");
          byId("reward-prize").textContent = `${appText("Unlocked")}: ${theme.name} · ${categories[theme.rarity]}`;
          revealBox(theme);
          onPrize();
          byId("wear-prize").hidden = false;
          byId("wear-prize").onclick = () => {
            select(theme.id);
            closeModal(modal);
            showToast(theme.name);
          };
        }
      } catch (error) {
        if (request !== active) return;
        console.error("Could not load account rewards:", error);
        message = "Rewards unavailable. Check your connection and try again.";
        if (openDate) {
          byId("reward-box-scene").classList.remove("is-opening");
          byId("reward-box-scene").classList.add("is-error");
          byId("reward-box-reveal").textContent = appText("The box couldn't be opened. Your reward is still safe; try again.");
        }
        status = null;
        preview = null;
        restore();
      } finally {
        if (request === active) {
          if (openDate && !status?.prize && byId("reward-box-scene").classList.contains("is-opening")) {
            byId("reward-box-scene").classList.remove("is-opening");
            byId("reward-box-scene").classList.add("is-error");
            byId("reward-box-reveal").textContent = appText("No theme was returned. Your box is still safe; try again.");
          }
          request = null;
          render();
          if (refreshPending) {
            refreshPending = false;
            refresh();
          }
        }
      }
    }

    function clearPrize() {
      byId("reward-prize").textContent = "";
      byId("wear-prize").hidden = true;
      byId("wear-prize").onclick = null;
      byId("reward-box-scene").hidden = true;
      byId("reward-box-scene").classList.remove("is-opening", "is-revealed", "is-error");
      byId("reward-box-reveal").textContent = "";
    }

    function startBoxOpening() {
      const scene = byId("reward-box-scene");
      scene.hidden = false;
      scene.classList.remove("is-revealed", "is-error");
      scene.classList.add("is-opening");
      byId("reward-box-reveal").textContent = appText("Opening your box…");
    }

    function revealBox(theme) {
      const scene = byId("reward-box-scene");
      scene.hidden = false;
      scene.classList.remove("is-opening", "is-error");
      scene.classList.add("is-revealed");
      byId("reward-box-reveal").textContent = `${theme.name} · ${categories[theme.rarity]}`;
    }

    function switchUser(id) {
      if (id === userId) return;
      userId = id;
      setCalendar(id && localStorage.getItem(`macromate.zone.${id}`));
      refreshPending = false;
      status = request = preview = trialEnd = null;
      message = "";
      clearPrize();
      restore();
      render();
    }
    byId("rewards-button").addEventListener("click", () => {
      clearPrize();
      showModal(modal);
      render();
      refresh();
    });
    byId("open-box").addEventListener("click", () => {
      if (request || !status?.next_box) return;
      clearPrize();
      startBoxOpening();
      refresh(status.next_box);
    });
    byId("reward-retry").addEventListener("click", () => refresh());
    byId("end-preview").addEventListener("click", stopPreview);
    return { switchUser, select, render, refresh, role, plus, trialActive, trialEndsAt, day: () => calendar?.format(new Date()) };
  }

  root.MacroTrackerRewards = Object.freeze({ init, availableOdds });
  if (typeof module !== "undefined") module.exports = root.MacroTrackerRewards;
})(globalThis);
