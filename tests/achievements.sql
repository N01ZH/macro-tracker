-- Isolated PostgreSQL test fixture only, with a mock auth.users and auth.uid().
begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000201';
insert into auth.users(id, raw_user_meta_data) values (auth.uid(), '{"username":"test_achievements"}');

do $$
declare
  today date := (now() at time zone 'Europe/Stockholm')::date;
  month_start date := date_trunc('month', (now() at time zone 'Europe/Stockholm')::date::timestamp)::date;
  result jsonb;
  item jsonb;
  ids text[];
begin
  assert not has_table_privilege('authenticated', 'public.macromate_achievements', 'select');
  assert not has_function_privilege('anon', 'public.macromate_achievement_status(text)', 'execute');
  assert has_function_privilege('authenticated', 'public.macromate_achievement_status(text)', 'execute');

  -- A new account without saved data sees all 25 achievements locked.
  result := public.macromate_achievement_status('Europe/Stockholm');
  select array_agg(value ->> 'id') into ids from jsonb_array_elements(result -> 'achievements');
  assert ids = array['first_log','day_goal','protein_goal','calorie_goal','streak_3','calendar_week',
    'streak_14','streak_30','perfect_month','goal_days_10','goal_days_50','goal_days_100','goal_days_365',
    'protein_streak_7','common_collection','full_collection','first_rare','first_legendary','rare_collection',
    'half_collection','first_weigh_in','weekly_weigh_ins_4','halfway_target','target_weight','boxes_opened_5'];
  assert not exists (select 1 from jsonb_array_elements(result -> 'achievements') a
    where a ->> 'unlocked_on' is not null or (a ->> 'progress')::int <> 0
      and a ->> 'id' not in ('perfect_month'));
  assert (select (a ->> 'target')::int from jsonb_array_elements(result -> 'achievements') a
    where a ->> 'id' = 'full_collection') = 23;
  assert (select (a ->> 'target')::int from jsonb_array_elements(result -> 'achievements') a
    where a ->> 'id' = 'half_collection') = 12;

  update public.macromate_rewards set started_on = month_start - 70 where user_id = auth.uid();
  -- Fifteen met days in a row through today, a protein-only day, a calorie-only day,
  -- a missing-goal guest food and dated, undated, invalid and future weigh-ins.
  insert into public.macromate_data(user_id, entries, profile) values (auth.uid(),
    (select jsonb_agg(jsonb_build_object('date', today - i, 'calories', 1900, 'protein', 160,
      'rewardGoal', jsonb_build_array(2000,150,'lose'))) from generate_series(0,14) i)
    || jsonb_build_array(
      jsonb_build_object('date', today - 20, 'calories', 2500, 'protein', 160, 'rewardGoal', jsonb_build_array(2000,150,'lose')),
      jsonb_build_object('date', today - 25, 'calories', 1900, 'protein', 100, 'rewardGoal', jsonb_build_array(2000,150,'lose')),
      jsonb_build_object('date', today - 30, 'calories', 1900, 'protein', 160)),
    jsonb_build_object('weightKg', 95, 'targetWeightKg', 90, 'weightHistory', jsonb_build_object(
      (today - 21)::text, 100, (today - 14)::text, 99, (today - 7)::text, 96, today::text, 95,
      '2025-02-30', 80, 'unknown', 70, (today + 3)::text, 89)));
  insert into public.macromate_boxes(user_id, earned_on, theme)
    select auth.uid(), month_start - 200 - n::int, theme
    from unnest(array['c01','c02','c03','c04','c05','c06','c07','c08','c09','c10','c11','c12','r01'])
      with ordinality as t(theme, n);

  result := public.macromate_achievement_status('UTC');
  for item in select value from jsonb_array_elements(result -> 'achievements') loop
    if item ->> 'id' in ('first_log','day_goal','protein_goal','calorie_goal','streak_3','calendar_week',
        'streak_14','goal_days_10','protein_streak_7','common_collection','first_rare','half_collection',
        'first_weigh_in','weekly_weigh_ins_4','halfway_target','boxes_opened_5') then
      assert item ->> 'unlocked_on' = today::text, item::text;
    else
      assert item ->> 'unlocked_on' is null, item::text;
    end if;
  end loop;
  select jsonb_object_agg(value ->> 'id', (value ->> 'progress')::int) into item
    from jsonb_array_elements(result -> 'achievements');
  assert (item ->> 'streak_30')::int = 15 and (item ->> 'goal_days_50')::int = 15, item::text;
  assert (item ->> 'full_collection')::int = 13 and (item ->> 'rare_collection')::int = 1, item::text;
  assert (item ->> 'target_weight')::int = 50 and (item ->> 'first_legendary')::int = 0, item::text;

  -- Unlocks are kept after foods, weights and goals are removed; collections show live counts.
  update public.macromate_data set entries = '[]', profile = null where user_id = auth.uid();
  delete from public.macromate_reward_days where user_id = auth.uid();
  result := public.macromate_achievement_status('UTC');
  select jsonb_object_agg(value ->> 'id', value) into item from jsonb_array_elements(result -> 'achievements');
  assert item #>> '{streak_14,unlocked_on}' = today::text and (item #>> '{streak_14,progress}')::int = 14;
  assert item #>> '{halfway_target,unlocked_on}' = today::text and item #>> '{target_weight,unlocked_on}' is null;
  assert (item #>> '{common_collection,progress}')::int = 12 and (item #>> '{streak_30,progress}')::int = 0;

  -- Every day of the previous calendar month completes a perfect month.
  update public.macromate_data set entries = (select jsonb_agg(jsonb_build_object('date', d::date,
      'calories', 2100, 'protein', 150, 'rewardGoal', jsonb_build_array(2000,150,'maintain')))
    from generate_series((month_start - interval '1 month')::date, month_start - 1, interval '1 day') d)
    where user_id = auth.uid();
  result := public.macromate_achievement_status('UTC');
  select jsonb_object_agg(value ->> 'id', value) into item from jsonb_array_elements(result -> 'achievements');
  assert item #>> '{perfect_month,unlocked_on}' = today::text;

  -- Owning every reward theme, including originals granted before rewards existed.
  update public.macromate_rewards set owns_originals = true where user_id = auth.uid();
  insert into public.macromate_boxes(user_id, earned_on, theme)
    select auth.uid(), month_start - 300 - n::int, theme
    from unnest(array['r02','r03','r04','r05','l01','l02','l03']) with ordinality as t(theme, n);
  result := public.macromate_achievement_status('UTC');
  select jsonb_object_agg(value ->> 'id', value) into item from jsonb_array_elements(result -> 'achievements');
  assert item #>> '{full_collection,unlocked_on}' = today::text and (item #>> '{full_collection,progress}')::int = 23;
  assert item #>> '{rare_collection,unlocked_on}' = today::text and item #>> '{first_legendary,unlocked_on}' = today::text;
end;
$$;
rollback;
