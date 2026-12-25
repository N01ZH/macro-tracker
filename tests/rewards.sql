-- Isolated PostgreSQL test fixture only, with a mock auth.users and auth.uid().
begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
insert into auth.users(id, raw_user_meta_data) values (auth.uid(), '{"username":"test_rewards"}');
insert into public.macromate_data(user_id) values (auth.uid());

do $$
declare
  today date := (now() at time zone 'Europe/Stockholm')::date;
  result jsonb;
  first_prize text;
  sample jsonb;
begin
  assert not has_table_privilege('authenticated', 'public.macromate_rewards', 'update');
  assert not has_table_privilege('authenticated', 'public.macromate_boxes', 'insert');
  assert not has_table_privilege('authenticated', 'public.macromate_reward_days', 'update');
  assert not has_function_privilege('anon', 'public.macromate_reward_status(text,date)', 'execute');
  result := public.macromate_reward_status('Europe/Stockholm');
  assert result ->> 'role' = 'free' and result -> 'owned' = '[]'::jsonb;
  -- The Plus test period starts once, lasts one day and is never renewed.
  assert (result ->> 'trial_ends_at')::timestamptz = now() + interval '1 day';
  update public.macromate_rewards set plus_trial_ends_at = now() - interval '1 hour' where user_id = auth.uid();
  result := public.macromate_reward_status('Europe/Stockholm');
  assert (result ->> 'trial_ends_at')::timestamptz = now() - interval '1 hour';
  assert (select started_on = today from public.macromate_rewards where user_id = auth.uid());
  update public.macromate_rewards set started_on = today - 14 where user_id = auth.uid();
  -- Seven days including today do not yet qualify. Ignore old logs and guest foods.
  select jsonb_agg(jsonb_build_object('date', today - i, 'calories', 1800, 'protein', 150,
    'rewardGoal', jsonb_build_array(2000,150,'lose'))) into sample
    from generate_series(0,21) i where i not between 7 and 14;
  update public.macromate_data set entries = sample ||
    jsonb_build_array(jsonb_build_object('date', today - 7, 'calories', 2000, 'protein', 170))
    where user_id = auth.uid();
  result := public.macromate_reward_status('UTC');
  assert result ->> 'zone' = 'Europe/Stockholm' and result ->> 'streak' = '6';
  assert result ->> 'boxes' = '0' and result ->> 'today' = 'true';
  -- Compact and raw rows, including a calorie override and changing daily targets.
  update public.macromate_data set entries = jsonb_build_object(
    'format','macromate-food-cache-1',
    'products','[["12345678",{"rewardGoal":[2000,150,"gain"]},[100,7.5,0,0]]]'::jsonb,
    'records',(select jsonb_agg(jsonb_build_array(0, i::text, today-i, 2000,
      jsonb_build_object('calories', case when i = 7 then 2201 else 2200 end))) from generate_series(1,7) i)
      || jsonb_build_array(jsonb_build_array(jsonb_build_object('date', today,
        'calories', 1800, 'protein', 100, 'rewardGoal', jsonb_build_array(1800,101,'maintain')))))
    where user_id = auth.uid();
  result := public.macromate_reward_status('UTC');
  assert result ->> 'streak' = '6' and result ->> 'today' = 'false';
  update public.macromate_data set entries = jsonb_set(entries, '{records,6,4,calories}', '2200')
    where user_id = auth.uid();
  result := public.macromate_reward_status('UTC');
  assert result ->> 'boxes' = '1' and result ->> 'streak' = '0';
  result := public.macromate_reward_status('UTC', today - 1);
  first_prize := result ->> 'prize';
  assert first_prize is not null and result ->> 'boxes' = '0';
  -- An earlier offline week can be added without losing or duplicating the existing award.
  update public.macromate_data set entries = (select jsonb_agg(jsonb_build_object('date',today-i,
    'calories', 1800, 'protein', 130, 'rewardGoal',jsonb_build_array(1800,130,'maintain')))
    from generate_series(8,14) i) where user_id = auth.uid();
  result := public.macromate_reward_status('UTC', today - 1);
  assert result ->> 'prize' = first_prize and result ->> 'boxes' = '1';
  assert result ->> 'next_box' = (today - 8)::text;
  begin
    perform public.macromate_reward_status('UTC', today);
    raise exception 'Unexpected award for today';
  exception when raise_exception then
    assert sqlerrm = 'Box not found.';
  end;
  insert into public.macromate_boxes(user_id, earned_on)
    select auth.uid(), today - i from generate_series(30,51) i;
  for i in 2..23 loop
    result := public.macromate_reward_status('UTC', (result ->> 'next_box')::date);
    assert jsonb_array_length(result -> 'owned') = i;
    assert result ->> 'prize' is not null;
  end loop;
  result := public.macromate_reward_status('UTC', (result ->> 'next_box')::date);
  assert result ->> 'prize' is null and result ->> 'boxes' = '1';
end;
$$;
rollback;
