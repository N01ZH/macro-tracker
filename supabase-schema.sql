create table if not exists public.macromate_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  goals jsonb not null default '{"calories":2000,"protein":150,"carbs":220,"fat":65}'::jsonb,
  entries jsonb not null default '[]'::jsonb,
  profile jsonb,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

alter table public.macromate_data add column if not exists revision uuid not null default gen_random_uuid();
alter table public.macromate_data enable row level security;
grant select, insert, update on public.macromate_data to authenticated;

drop policy if exists "Users can read their own MacroMate data" on public.macromate_data;
create policy "Users can read their own MacroMate data"
  on public.macromate_data for select
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own MacroMate data" on public.macromate_data;
create policy "Users can create their own MacroMate data"
  on public.macromate_data for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own MacroMate data" on public.macromate_data;
create policy "Users can update their own MacroMate data"
  on public.macromate_data for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.account_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  username_normalized text generated always as (lower(username)) stored unique,
  created_at timestamptz not null default now(),
  constraint account_profiles_username_format
    check (username ~ '^[A-Za-z0-9._-]{3,24}$')
);

alter table public.account_profiles enable row level security;
revoke all on public.account_profiles from anon, authenticated;
grant select on public.account_profiles to authenticated, service_role;

drop policy if exists "Users can read their own profile" on public.account_profiles;
create policy "Users can read their own profile"
  on public.account_profiles for select to authenticated
  using (auth.uid() = user_id);

create or replace function public.create_account_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested_username text;
begin
  requested_username := btrim(new.raw_user_meta_data ->> 'username');
  if requested_username is null or requested_username !~ '^[A-Za-z0-9._-]{3,24}$' then
    raise exception using
      errcode = '23514',
      message = 'Username must be 3-24 letters, numbers, periods, underscores, or hyphens.';
  end if;

  insert into public.account_profiles (user_id, username)
  values (new.id, requested_username);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_account_profile on auth.users;
create trigger on_auth_user_created_account_profile
  after insert on auth.users
  for each row execute function public.create_account_profile_for_auth_user();

create table if not exists public.username_login_limits (
  key_hash text primary key check (key_hash ~ '^[a-f0-9]{64}$'),
  window_started timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0)
);

alter table public.username_login_limits enable row level security;
revoke all on public.username_login_limits from public, anon, authenticated;
grant all on public.username_login_limits to service_role;

create or replace function public.consume_username_login_attempt(
  p_key_hash text,
  p_max_attempts integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  current_attempts integer;
begin
  if p_key_hash !~ '^[a-f0-9]{64}$'
    or p_max_attempts < 1
    or p_window_seconds < 60
    or p_window_seconds > 3600 then
    raise exception 'Invalid username sign-in rate limit parameters.';
  end if;

  delete from public.username_login_limits
  where window_started < v_now - interval '1 day';

  insert into public.username_login_limits (key_hash, window_started, attempts)
  values (p_key_hash, v_now, 1)
  on conflict (key_hash) do update
  set window_started = case
        when username_login_limits.window_started + make_interval(secs => p_window_seconds) <= v_now
        then v_now
        else username_login_limits.window_started
      end,
      attempts = case
        when username_login_limits.window_started + make_interval(secs => p_window_seconds) <= v_now
        then 1
        else username_login_limits.attempts + 1
      end
  returning attempts into current_attempts;

  return current_attempts <= p_max_attempts;
end;
$$;

revoke all on function public.consume_username_login_attempt(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_username_login_attempt(text, integer, integer) to service_role;
