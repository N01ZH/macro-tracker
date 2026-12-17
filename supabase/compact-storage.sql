-- Install only after the updated MacroTracker client has been published.
-- Older clients will no longer be able to sync and must be reloaded.
begin;

create or replace function public.macromate_read_storage_v2()
returns setof public.macromate_data
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select d.* from public.macromate_data as d where d.user_id = auth.uid();
$$;

create or replace function public.macromate_write_storage_v2(
  p_goals jsonb,
  p_entries jsonb,
  p_profile jsonb,
  p_revision uuid,
  p_updated_at timestamptz,
  p_expected_revision uuid
)
returns table(revision uuid)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in to sync your account.' using errcode = '42501';
  end if;
  if p_goals is null or p_entries is null or p_revision is null or p_updated_at is null
    or (jsonb_typeof(p_entries) <> 'array'
      and (jsonb_typeof(p_entries) = 'object'
        and p_entries ->> 'format' = 'macromate-food-cache-1'
        and jsonb_typeof(p_entries -> 'products') = 'array'
        and jsonb_typeof(p_entries -> 'records') = 'array') is not true) then
    raise exception 'Invalid MacroTracker account data.' using errcode = '22023';
  end if;
  if p_expected_revision is null then
    return query
      insert into public.macromate_data as d (user_id, goals, entries, profile, revision, updated_at)
      values (current_user_id, p_goals, p_entries, p_profile, p_revision, p_updated_at)
      on conflict (user_id) do nothing
      returning d.revision;
  else
    return query
      update public.macromate_data as d
      set goals = p_goals, entries = p_entries, profile = p_profile,
          revision = p_revision, updated_at = p_updated_at
      where d.user_id = current_user_id and d.revision = p_expected_revision
      returning d.revision;
  end if;
end;
$$;

revoke all on function public.macromate_read_storage_v2() from public, anon, authenticated;
revoke all on function public.macromate_write_storage_v2(jsonb, jsonb, jsonb, uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.macromate_read_storage_v2() to authenticated;
grant execute on function public.macromate_write_storage_v2(jsonb, jsonb, jsonb, uuid, timestamptz, uuid) to authenticated;

drop policy if exists "Block legacy MacroTracker clients" on public.macromate_data;
create policy "Block legacy MacroTracker clients" on public.macromate_data
  as restrictive for all to authenticated
  using (false) with check (false);
revoke select, insert, update on public.macromate_data from authenticated;

commit;
