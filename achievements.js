"use strict";

(function exposeAchievements(root) {
  // Order and IDs match macromate_achievement_status in supabase/achievements.sql.
  const catalog = [
    ["first_log", "First log", "Log your first food."],
    ["day_goal", "Today's goal", "Meet your daily goal on one day."],
    ["protein_goal", "Protein goal reached", "Reach your protein goal on one day, regardless of calories."],
    ["calorie_goal", "Calorie hit", "Stay within your calorie range on one day, regardless of protein."],
    ["streak_3", "Three in a row", "Meet your daily goal 3 days in a row."],
    ["calendar_week", "Full week", "Meet your daily goal every day of a calendar week (Mon–Sun)."],
    ["streak_14", "Two weeks in a row", "Meet your daily goal 14 days in a row."],
    ["streak_30", "30 in a row", "Meet your daily goal 30 days in a row."],
    ["perfect_month", "Perfect month", "Meet your daily goal every day of a calendar month."],
    ["goal_days_10", "10 goal days", "Meet your daily goal on 10 days in total."],
    ["goal_days_50", "50 goal days", "Meet your daily goal on 50 days in total."],
    ["goal_days_100", "100 goal days", "Meet your daily goal on 100 days in total."],
    ["goal_days_365", "365 goal days", "Meet your daily goal on 365 days in total."],
    ["protein_streak_7", "Protein week", "Reach your protein goal 7 days in a row."],
    ["common_collection", "Common collector", "Own every Common theme."],
    ["full_collection", "Full collection", "Own every reward theme. Daybreak is not included."],
    ["first_rare", "First Rare", "Unlock your first Rare theme."],
    ["first_legendary", "Legendary find", "Unlock your first Legendary theme."],
    ["rare_collection", "Rare collector", "Own every Rare theme."],
    ["half_collection", "Half the collection", "Own at least half of all reward themes."],
    ["first_weigh_in", "First weigh-in", "Log your first dated weigh-in."],
    ["weekly_weigh_ins_4", "Weigh-in routine", "Weigh in at least once per calendar week, 4 weeks in a row."],
    ["halfway_target", "Halfway there", "Get halfway from your first dated weigh-in to your target weight."],
    ["target_weight", "Target weight reached", "Log a weigh-in at or past your target weight."],
    ["boxes_opened_5", "Box opener", "Open 5 reward boxes."],
  ].map(([id, name, condition]) => ({ id, name, condition, percent: ["halfway_target", "target_weight"].includes(id) }));

  function init({ byId, appText }) {
    let userId = null;
    let status = null;
    let request = null;
    let failed = false;
    let pending = false;
    let rendered = "";
    const list = byId("achievement-list");

    function render() {
      const key = JSON.stringify([document.documentElement.lang, userId, status, Boolean(request), failed]);
      if (key === rendered) return;
      rendered = key;
      const items = new Map((status?.achievements || []).map((item) => [item.id, item]));
      const unlocked = catalog.filter((entry) => items.get(entry.id)?.unlocked_on).length;
      byId("achievement-summary").textContent = status ? appText(`${unlocked} of ${catalog.length} unlocked`) : "";
      byId("achievement-message").textContent = appText(!userId ? "Sign in to unlock achievements."
        : failed ? "Achievements unavailable. Check your connection and try again."
          : request && !status ? "Checking achievements…" : "");
      byId("achievement-retry").hidden = !userId || !failed;
      byId("achievement-retry").disabled = Boolean(request);
      list.setAttribute("aria-busy", String(Boolean(request)));
      list.replaceChildren();
      for (const entry of catalog) {
        const item = items.get(entry.id);
        const row = document.createElement("li");
        row.className = item?.unlocked_on ? "achievement is-unlocked" : "achievement";
        const name = document.createElement("strong");
        name.textContent = appText(entry.name);
        const condition = document.createElement("span");
        condition.className = "achievement-condition";
        condition.textContent = appText(entry.condition);
        row.append(name, condition);
        if (item) {
          const meter = document.createElement("progress");
          meter.max = item.target;
          meter.value = Math.min(item.progress, item.target);
          meter.setAttribute("aria-label", appText(entry.name));
          const detail = document.createElement("small");
          const count = entry.percent ? `${item.progress}% / ${item.target}%` : `${item.progress}/${item.target}`;
          const unlockedText = item.unlocked_on ? appText(`Unlocked ${item.unlocked_on}`) : "";
          // Collection totals can grow after an unlock, so keep showing their live count.
          // Separate text nodes let page translation handle each part.
          if (!unlockedText) detail.textContent = count;
          else if (item.progress < item.target) detail.append(unlockedText, " · ", count);
          else detail.textContent = unlockedText;
          row.append(meter, detail);
        }
        list.append(row);
      }
    }

    async function refresh() {
      if (!userId) return render();
      if (request) {
        pending = true;
        return;
      }
      const active = {};
      request = active;
      failed = false;
      render();
      try {
        const data = await root.MacroMateSupabase.achievementStatus(userId);
        if (request !== active) return;
        status = data;
      } catch (error) {
        if (request !== active) return;
        console.error("Could not load achievements:", error);
        failed = true;
      } finally {
        if (request === active) {
          request = null;
          render();
          if (pending) {
            pending = false;
            refresh();
          }
        }
      }
    }

    function switchUser(id) {
      if (id === userId) return;
      userId = id;
      status = request = null;
      failed = pending = false;
      render();
    }

    byId("achievement-retry").addEventListener("click", () => refresh());
    render();
    return { switchUser, refresh, render };
  }

  root.MacroTrackerAchievements = Object.freeze({ init, catalog });
  if (typeof module !== "undefined") module.exports = root.MacroTrackerAchievements;
})(globalThis);
