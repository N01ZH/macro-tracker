-- Run once in the Supabase SQL Editor after rewards.sql. Safe to rerun.
-- Achievements reuse the reward account, time zone, frozen daily goals and boxes.
-- They are computed on the server only; an unlocked achievement is never removed.
begin;

create table if not exists public.macromate_achievements (
  user_id uuid not null references public.macromate_rewards(user_id) on delete cascade,
  achievement text not null,
  unlocked_on date not null,
  primary key (user_id, achievement)
);
alter table public.macromate_achievements enable row level security;
revoke all on public.macromate_achievements from public, anon, authenticated;

create or replace function public.macromate_try_date(p_value text)
returns date language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  return case when to_char(p_value::date, 'YYYY-MM-DD') = p_value then p_value::date end;
exception when others then
  return null;
end;
$$;
revoke all on function public.macromate_try_date(text) from public, anon, authenticated;

-- Every theme that can be won from a box. Keep in sync with the box pools in
-- rewards.sql; the starter theme (Daybreak) is built in and never counted.
create or replace function public.macromate_reward_themes()
returns table(theme text, rarity text) language sql immutable set search_path = pg_catalog, pg_temp as $$
  select theme, rarity from (values
    ('c01','common'),('c02','common'),('c03','common'),('c04','common'),('c05','common'),('c06','common'),
    ('c07','common'),('c08','common'),('c09','common'),('c10','common'),('c11','common'),('c12','common'),
    ('r01','rare'),('r02','rare'),('r03','rare'),('r04','rare'),('r05','rare'),
    ('l01','legendary'),('l02','legendary'),('l03','legendary'),
    ('plain','og'),('light','og'),('girly','og')) as catalog(theme, rarity);
$$;
revoke all on function public.macromate_reward_themes() from public, anon, authenticated;

create or replace function public.macromate_achievement_status(p_zone text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  uid uuid := auth.uid();
  account public.macromate_rewards%rowtype;
  entries jsonb;
  profile jsonb;
  today date;
  logged integer := 0;
  met_total integer := 0;
  protein_days integer := 0;
  calorie_days integer := 0;
  best_run integer := 0;
  current_run integer := 0;
  best_protein_run integer := 0;
  current_protein_run integer := 0;
  full_weeks integer := 0;
  week_days integer := 0;
  full_months integer := 0;
  month_days integer := 0;
  weigh_ins integer := 0;
  best_weeks integer := 0;
  current_weeks integer := 0;
  start_weight numeric;
  target_weight numeric;
  best_share numeric := 0;
  opened integer := 0;
  reward jsonb;
  themes_total integer := 0;
  themes_owned integer := 0;
  common_total integer := 0;
  common_owned integer := 0;
  rare_total integer := 0;
  rare_owned integer := 0;
  legendary_owned integer := 0;
  progress jsonb;
  result jsonb;
begin
  if uid is null then raise exception 'Sign in to access achievements.' using errcode = '42501'; end if;
  -- Reconcile frozen reward days and boxes first, using the same rules and lock.
  reward := public.macromate_reward_status(p_zone);
  select * into strict account from public.macromate_rewards where user_id = uid;
  today := (now() at time zone account.zone)::date;
  select m.entries, m.profile into entries, profile from public.macromate_data m where m.user_id = uid;

  logged := coalesce(jsonb_array_length(case when jsonb_typeof(entries) = 'array' then entries
    when jsonb_typeof(entries -> 'records') = 'array' then entries -> 'records' end), 0);

  -- Same qualification as macromate_reward_status: protein at least the goal and
  -- calories within the goal band for the frozen direction. Saved qualified days
  -- stay counted even if their foods were later removed.
  with logged_days as (
    select d.day_key, d.kcal, d.protein, coalesce(saved.goal, d.goal) as goal
    from public.macromate_meal_days(coalesce(entries, '[]'::jsonb), account.started_on, today) d
    left join public.macromate_reward_days saved on saved.user_id = uid and saved.day_key = d.day_key
  ), checks as (
    select day_key,
      valid and protein >= (goal ->> 1)::numeric as protein_met,
      valid and kcal >= (goal ->> 0)::numeric * case when goal ->> 2 = 'gain' then 1 else 0.9 end
        and kcal <= (goal ->> 0)::numeric * case when goal ->> 2 = 'lose' then 1 else 1.1 end as calories_met
    from (select *, (goal ->> 0)::numeric between 500 and 10000
      and (goal ->> 1)::numeric between 1 and 1000 as valid from logged_days) g
  ), days as (
    select day_key,
      coalesce(c.protein_met and c.calories_met, false) or coalesce(s.qualified, false) as met,
      coalesce(c.protein_met, false) or coalesce(s.qualified, false) as protein_met,
      coalesce(c.calories_met, false) or coalesce(s.qualified, false) as calories_met
    from checks c
    full join (select day_key, qualified from public.macromate_reward_days
      where user_id = uid and qualified and day_key between account.started_on and today) s using (day_key)
  ), met_runs as (
    select min(day_key) as first_day, max(day_key) as last_day, count(*)::int as n from (
      select day_key, day_key - (row_number() over (order by day_key))::int as run from days where met
    ) r group by run
  ), protein_runs as (
    select max(day_key) as last_day, count(*)::int as n from (
      select day_key, day_key - (row_number() over (order by day_key))::int as run from days where protein_met
    ) r group by run
  )
  select
    (select count(*) from days where met),
    (select count(*) from days where protein_met),
    (select count(*) from days where calories_met),
    (select coalesce(max(n), 0) from met_runs),
    (select coalesce(max(n), 0) from met_runs where last_day >= today - 1),
    (select coalesce(max(n), 0) from protein_runs),
    (select coalesce(max(n), 0) from protein_runs where last_day >= today - 1),
    (select count(*) from (select 1 from days where met
      group by date_trunc('week', day_key::timestamp) having count(*) = 7) w),
    (select count(*) from days where met and day_key >= date_trunc('week', today::timestamp)::date),
    (select count(*) from (select 1 from days where met
      group by date_trunc('month', day_key::timestamp)
      having count(*) = extract(day from date_trunc('month', min(day_key)::timestamp) + interval '1 month - 1 day')) m),
    (select count(*) from days where met and day_key >= date_trunc('month', today::timestamp)::date)
  into met_total, protein_days, calorie_days, best_run, current_run, best_protein_run,
    current_protein_run, full_weeks, week_days, full_months, month_days;

  -- Weigh-ins use the dated profile history (one per day); undated weights are ignored.
  with weights as (
    select public.macromate_try_date(key) as day_key, value::numeric as kg
    from jsonb_each(case when jsonb_typeof(profile -> 'weightHistory') = 'object'
      then profile -> 'weightHistory' else '{}'::jsonb end)
    where jsonb_typeof(value) = 'number'
  ), valid as (
    select * from weights where day_key <= today and kg between 30 and 350
  ), week_runs as (
    select max(week) as last_week, count(*)::int as n from (
      select week, week - 7 * (row_number() over (order by week))::int as run
      from (select distinct date_trunc('week', day_key::timestamp)::date as week from valid) w
    ) r group by run
  )
  select (select count(*) from valid),
    (select coalesce(max(n), 0) from week_runs),
    (select coalesce(max(n), 0) from week_runs where last_week >= date_trunc('week', today::timestamp)::date - 7),
    (select kg from valid order by day_key limit 1)
  into weigh_ins, best_weeks, current_weeks, start_weight;
  target_weight := case when jsonb_typeof(profile -> 'targetWeightKg') = 'number'
    and (profile ->> 'targetWeightKg')::numeric between 30 and 350 then (profile ->> 'targetWeightKg')::numeric end;
  if start_weight is not null and target_weight is not null and target_weight <> start_weight then
    select coalesce(max(least(1, greatest(0, (value::numeric - start_weight) / (target_weight - start_weight)))), 0)
      into best_share
      from jsonb_each(profile -> 'weightHistory')
      where jsonb_typeof(value) = 'number' and value::numeric between 30 and 350
        and public.macromate_try_date(key) <= today;
  end if;

  select count(*) into opened from public.macromate_boxes where user_id = uid and theme is not null;

  -- Owned themes include originals granted to accounts that predate rewards.
  select count(*), count(*) filter (where owned),
    count(*) filter (where rarity = 'common'), count(*) filter (where rarity = 'common' and owned),
    count(*) filter (where rarity = 'rare'), count(*) filter (where rarity = 'rare' and owned),
    count(*) filter (where rarity = 'legendary' and owned)
  into themes_total, themes_owned, common_total, common_owned, rare_total, rare_owned, legendary_owned
  from (select c.rarity, c.theme in (select jsonb_array_elements_text(reward -> 'owned')) as owned
    from public.macromate_reward_themes() c) t;

  -- [id, current progress, target, met now]
  progress := jsonb_build_array(
    jsonb_build_array('first_log', least(logged, 1), 1, logged >= 1),
    jsonb_build_array('day_goal', least(met_total, 1), 1, met_total >= 1),
    jsonb_build_array('protein_goal', least(protein_days, 1), 1, protein_days >= 1),
    jsonb_build_array('calorie_goal', least(calorie_days, 1), 1, calorie_days >= 1),
    jsonb_build_array('streak_3', least(current_run, 3), 3, best_run >= 3),
    jsonb_build_array('calendar_week', week_days, 7, full_weeks >= 1),
    jsonb_build_array('streak_14', least(current_run, 14), 14, best_run >= 14),
    jsonb_build_array('streak_30', least(current_run, 30), 30, best_run >= 30),
    jsonb_build_array('perfect_month', month_days,
      extract(day from date_trunc('month', today::timestamp) + interval '1 month - 1 day')::int, full_months >= 1),
    jsonb_build_array('goal_days_10', least(met_total, 10), 10, met_total >= 10),
    jsonb_build_array('goal_days_50', least(met_total, 50), 50, met_total >= 50),
    jsonb_build_array('goal_days_100', least(met_total, 100), 100, met_total >= 100),
    jsonb_build_array('goal_days_365', least(met_total, 365), 365, met_total >= 365),
    jsonb_build_array('protein_streak_7', least(current_protein_run, 7), 7, best_protein_run >= 7),
    jsonb_build_array('common_collection', common_owned, common_total, common_owned >= common_total),
    jsonb_build_array('full_collection', themes_owned, themes_total, themes_owned >= themes_total),
    jsonb_build_array('first_rare', least(rare_owned, 1), 1, rare_owned >= 1),
    jsonb_build_array('first_legendary', least(legendary_owned, 1), 1, legendary_owned >= 1),
    jsonb_build_array('rare_collection', rare_owned, rare_total, rare_owned >= rare_total),
    jsonb_build_array('half_collection', least(themes_owned, ceil(themes_total / 2.0)::int),
      ceil(themes_total / 2.0)::int, themes_owned >= ceil(themes_total / 2.0)),
    jsonb_build_array('first_weigh_in', least(weigh_ins, 1), 1, weigh_ins >= 1),
    jsonb_build_array('weekly_weigh_ins_4', least(current_weeks, 4), 4, best_weeks >= 4),
    jsonb_build_array('halfway_target', least(floor(best_share * 100)::int, 50), 50, best_share >= 0.5),
    jsonb_build_array('target_weight', floor(best_share * 100)::int, 100, best_share >= 1),
    jsonb_build_array('boxes_opened_5', least(opened, 5), 5, opened >= 5)
  );

  insert into public.macromate_achievements(user_id, achievement, unlocked_on)
    select uid, p.item ->> 0, today from jsonb_array_elements(progress) as p(item)
    where (item ->> 3)::boolean
    on conflict do nothing;

  select jsonb_agg(jsonb_build_object(
      'id', p.item ->> 0,
      -- Collection totals can grow with the catalog; show their live count.
      'progress', case when a.unlocked_on is null
        or p.item ->> 0 in ('common_collection', 'full_collection', 'rare_collection', 'half_collection')
        then (p.item ->> 1)::int else (p.item ->> 2)::int end,
      'target', (p.item ->> 2)::int,
      'unlocked_on', a.unlocked_on) order by p.n)
    into result
    from jsonb_array_elements(progress) with ordinality as p(item, n)
    left join public.macromate_achievements a on a.user_id = uid and a.achievement = p.item ->> 0;
  return jsonb_build_object('user_id', uid, 'zone', account.zone, 'today', today, 'achievements', result);
end;
$$;
revoke all on function public.macromate_achievement_status(text) from public, anon, authenticated;
grant execute on function public.macromate_achievement_status(text) to authenticated;
commit;
