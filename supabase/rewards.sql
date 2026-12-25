-- Run once in the Supabase SQL Editor after supabase-schema.sql. Safe to rerun.
begin;

create table if not exists public.macromate_rewards (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_role text not null default 'free' check (account_role in ('free', 'goat', 'ultra_instinkt')),
  zone text,
  started_on date,
  owns_originals boolean not null default false
);
create table if not exists public.macromate_boxes (
  user_id uuid not null references public.macromate_rewards(user_id) on delete cascade,
  earned_on date not null,
  theme text,
  primary key (user_id, earned_on),
  unique (user_id, theme)
);
create table if not exists public.macromate_reward_days (
  user_id uuid not null references public.macromate_rewards(user_id) on delete cascade,
  day_key date not null,
  goal jsonb not null,
  qualified boolean not null,
  primary key (user_id, day_key)
);
-- One automatic Plus test period per account, set on the first status check.
alter table public.macromate_rewards add column if not exists plus_trial_ends_at timestamptz;
alter table public.macromate_rewards enable row level security;
alter table public.macromate_boxes enable row level security;
alter table public.macromate_reward_days enable row level security;
revoke all on public.macromate_rewards, public.macromate_boxes, public.macromate_reward_days from public, anon, authenticated;

create or replace function public.macromate_new_reward_account()
returns trigger language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  insert into public.macromate_rewards(user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.macromate_new_reward_account() from public, anon, authenticated;
drop trigger if exists macromate_reward_signup on auth.users;
create trigger macromate_reward_signup after insert on auth.users
  for each row execute function public.macromate_new_reward_account();

-- Only accounts predating installation receive all three original themes.
insert into public.macromate_rewards(user_id, owns_originals)
select id, true from auth.users on conflict do nothing;

-- Extract signed-in entries in either the original or compact storage format.
-- No client-supplied streak, role, ownership, clock or draw result is accepted.
create or replace function public.macromate_meal_days(p_entries jsonb, p_start date, p_today date)
returns table(day_key date, kcal numeric, protein numeric, goal jsonb)
language sql stable set search_path = pg_catalog, pg_temp as $$
  with records as (
    select item, case when jsonb_typeof(item) = 'array' and item -> 1 is not null
      then p_entries -> 'products' -> (item ->> 0)::int end as product
    from jsonb_array_elements(case when jsonb_typeof(p_entries) = 'array'
      then p_entries else p_entries -> 'records' end) as rows(item)
  ), expanded as (
    select case when product is not null then
      (product -> 1) || jsonb_build_object(
        'date', item -> 2,
        'calories', coalesce((item #>> '{4,calories}')::numeric, (product #>> '{2,0}')::numeric * (item ->> 3)::numeric / 100),
        'protein', coalesce((item #>> '{4,protein}')::numeric, (product #>> '{2,1}')::numeric * (item ->> 3)::numeric / 100))
      when jsonb_typeof(item) = 'array' then item -> 0 else item end as entry
    from records
  ), meals as (
    select coalesce(entry #>> '{rewardGoal,4}', entry ->> 'date')::date as meal_day, entry -> 'rewardGoal' as goal,
      (entry ->> 'calories')::numeric as kcal, (entry ->> 'protein')::numeric as protein
    from expanded
    where entry ->> 'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and jsonb_typeof(entry -> 'calories') = 'number' and jsonb_typeof(entry -> 'protein') = 'number'
      and entry #>> '{rewardGoal,2}' in ('gain','lose','maintain')
      and jsonb_typeof(entry #> '{rewardGoal,0}') = 'number'
      and jsonb_typeof(entry #> '{rewardGoal,1}') = 'number'
  )
  select meal_day, round(sum(kcal), 6), round(sum(protein), 6),
    (array_agg(goal order by (goal ->> 3)::bigint desc nulls last))[1]
  from meals where meal_day between p_start and p_today and kcal >= 0 and protein >= 0
  group by meal_day;
$$;
revoke all on function public.macromate_meal_days(jsonb, date, date) from public, anon, authenticated;

create or replace function public.macromate_reward_status(p_zone text, p_open date default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  uid uuid := auth.uid();
  account public.macromate_rewards%rowtype;
  today date;
  today_met boolean := false;
  meal record;
  met boolean;
  streak integer := 0;
  owned text[];
  prize text;
  next_box date;
  box_count integer;
begin
  if uid is null then raise exception 'Sign in to access rewards.' using errcode = '42501'; end if;
  select * into strict account from public.macromate_rewards where user_id = uid for update;
  if account.zone is null then
    if not exists (select 1 from pg_timezone_names where name = p_zone) then
      raise exception 'Unknown time zone.';
    end if;
    update public.macromate_rewards set zone = p_zone, started_on = (now() at time zone p_zone)::date
      where user_id = uid returning * into account;
  end if;
  if account.plus_trial_ends_at is null then
    update public.macromate_rewards set plus_trial_ends_at = now() + interval '1 day'
      where user_id = uid returning * into account;
  end if;
  today := (now() at time zone account.zone)::date;
  -- Freeze the day's goal at first reconciliation after midnight. Late meals can
  -- complete a missing day; already-earned rewards are never taken away.
  for meal in
    select d.day_key, d.protein, d.kcal, coalesce(saved.goal, d.goal) as goal
    from public.macromate_data m
    cross join lateral public.macromate_meal_days(m.entries, account.started_on, today) d
    left join public.macromate_reward_days saved on saved.user_id = uid and saved.day_key = d.day_key
    where m.user_id = uid and saved.qualified is not true
  loop
    met := (meal.goal ->> 0)::numeric between 500 and 10000
      and (meal.goal ->> 1)::numeric between 1 and 1000 and meal.protein >= (meal.goal ->> 1)::numeric
      and meal.kcal >= (meal.goal ->> 0)::numeric * case when meal.goal ->> 2 = 'gain' then 1 else 0.9 end
      and meal.kcal <= (meal.goal ->> 0)::numeric * case when meal.goal ->> 2 = 'lose' then 1 else 1.1 end;
    if meal.day_key = today then
      today_met := met;
    else
      insert into public.macromate_reward_days as saved(user_id, day_key, goal, qualified)
        values (uid, meal.day_key, meal.goal, met)
        on conflict (user_id, day_key) do update set qualified = excluded.qualified
          where saved.qualified is distinct from excluded.qualified;
    end if;
  end loop;

  -- A late day can join two runs. Count existing awards across the merged run
  -- rather than reissuing shifted weeks or discarding the earlier days.
  with days as (
    select day_key, day_key - (row_number() over (order by day_key))::int as run
    from public.macromate_reward_days where user_id = uid and qualified and day_key < today
  ), runs as (
    select min(day_key) as first_day, max(day_key) as last_day, count(*)::int as n
    from days group by run
  ), awarded as (
    select r.*, count(b.earned_on)::int as issued
    from runs r left join public.macromate_boxes b
      on b.user_id = uid and b.earned_on between r.first_day and r.last_day
    group by r.first_day, r.last_day, r.n
  ), grants as (
    insert into public.macromate_boxes(user_id, earned_on)
      select uid, unclaimed.day_key from awarded a
      cross join lateral (
        select a.first_day + 7 * i - 1 as day_key from generate_series(1, a.n / 7) i
        where not exists (select 1 from public.macromate_boxes b
          where b.user_id = uid and b.earned_on = a.first_day + 7 * i - 1)
        order by i desc limit greatest(0, a.n / 7 - a.issued)
      ) unclaimed
      where a.n / 7 > a.issued
      on conflict do nothing
  )
  select coalesce(max(n % 7) filter (where last_day = today - 1), 0) into streak from awarded;
  owned := case when account.owns_originals then array['plain','light','girly'] else '{}'::text[] end
    || array(select theme from public.macromate_boxes where user_id = uid and theme is not null);
  if p_open is not null then
    select theme into prize from public.macromate_boxes where user_id = uid and earned_on = p_open;
    if not found then raise exception 'Box not found.'; end if;
    -- The date is an idempotency key: a retry returns the original prize.
    if prize is null then
      with pools(weight, choices) as (values
        (25, array['c01','c02','c03','c04','c05','c06','c07','c08','c09','c10','c11','c12']),
        (10, array['r01','r02','r03','r04','r05']),
        (4, array['l01','l02','l03']),
        (1, array['plain','light','girly'])
      ), available as (
        select weight, array(select theme from unnest(choices) theme where not (theme = any(owned))) as choices
        from pools
      ), tickets as (
        select choices from available cross join lateral generate_series(1, weight)
        where cardinality(choices) > 0 order by random() limit 1
      )
      select choices[1 + floor(random() * cardinality(choices))::int] into prize from tickets;
      if prize is not null then
        update public.macromate_boxes set theme = prize where user_id = uid and earned_on = p_open;
        owned := array_append(owned, prize);
      end if;
    end if;
  end if;
  select min(earned_on), count(*) into next_box, box_count from public.macromate_boxes
    where user_id = uid and theme is null;
  return jsonb_build_object('user_id', uid, 'role', account.account_role, 'zone', account.zone,
    'streak', streak, 'today', today_met, 'boxes', box_count, 'next_box', next_box,
    'owned', owned, 'prize', prize, 'trial_ends_at', account.plus_trial_ends_at, 'server_now', now());
end;
$$;
revoke all on function public.macromate_reward_status(text, date) from public, anon, authenticated;
grant execute on function public.macromate_reward_status(text, date) to authenticated;
commit;
