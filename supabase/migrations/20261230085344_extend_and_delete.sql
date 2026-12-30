-- The PC can extend its session, and a phone can delete what it shared.

-- ---------------------------------------------------------------------------
-- Extend a session
-- ---------------------------------------------------------------------------

-- 5 to 240 minutes at a time, and never past 8 hours after the start, so files
-- cannot be kept on the server without end.
create function public.extend_session(p_session_id uuid, p_minutes integer)
returns table (expires_at timestamptz, server_now timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.sessions;
  v_until timestamptz;
begin
  select s.* into v_session from public.sessions s where s.id = p_session_id for update;
  if not private.owns_open_session(p_session_id) then raise exception 'session_closed'; end if;
  if p_minutes is null or p_minutes not between 5 and 240 then
    raise exception 'extend_limit';
  end if;

  v_until := least(
    v_session.expires_at + make_interval(mins => p_minutes),
    v_session.created_at + interval '8 hours');
  if v_until <= v_session.expires_at then raise exception 'extend_limit'; end if;

  update public.sessions s set expires_at = v_until where s.id = p_session_id;
  -- Phones read the new end time from the session row.
  perform private.signal_changed(p_session_id);
  return query select v_until, now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete a shared file
-- ---------------------------------------------------------------------------

-- "removed" hides a file from the PC at once: downloads need the status "ready".
alter table public.files drop constraint files_status_check;
alter table public.files add constraint files_status_check
  check (status in ('pending', 'ready', 'removed'));

-- The phone calls this twice. The first call hides the file and returns its path, which
-- the phone then deletes through the Storage API. The second call finds the object gone
-- and deletes the row, which frees its place. If the phone disappears in between, the
-- cleanup job deletes the object with the rest of the session.
create function public.remove_file(p_file_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_file public.files;
begin
  select f.* into v_file from public.files f
  where f.id = p_file_id
    and f.status in ('ready', 'removed')
    and private.owns_open_member(f.member_id)
  for update;
  -- Already deleted by a call whose reply was lost, or never this phone's file.
  if not found then return null; end if;

  if v_file.status = 'ready' then
    update public.files f set status = 'removed' where f.id = p_file_id;
    perform private.signal_changed(v_file.session_id);
  end if;

  if exists (
    select 1 from storage.objects o
    where o.bucket_id = 'drops' and o.name = v_file.storage_path) then
    return v_file.storage_path;
  end if;
  delete from public.files f where f.id = p_file_id;
  return null;
end;
$$;

-- New: a removed file cannot be made ready again.
create or replace function public.complete_file(p_file_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_file public.files;
begin
  select f.* into v_file from public.files f
  where f.id = p_file_id and private.owns_open_member(f.member_id)
  for update;
  if not found or v_file.status = 'removed' then raise exception 'upload_missing'; end if;
  if v_file.status = 'ready' then return; end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'drops'
      and o.name = v_file.storage_path
      and (o.metadata ->> 'size')::bigint = v_file.size_bytes
  ) then
    raise exception 'upload_missing';
  end if;

  update public.files f set status = 'ready' where f.id = p_file_id;
  perform private.signal_changed(v_file.session_id);
end;
$$;

create function private.can_remove(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.files f
    join public.session_members m on m.id = f.member_id
    join public.sessions s on s.id = f.session_id
    where f.storage_path = p_path
      and f.status = 'removed'
      and m.user_id = (select auth.uid())
      and private.session_is_open(s));
$$;

-- The Storage API needs to see an object to delete it, so both policies are required.
create policy "phone sees its removed files" on storage.objects
  for select to authenticated
  using (bucket_id = 'drops' and private.can_remove(name));

create policy "phone deletes its removed files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'drops' and private.can_remove(name));

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function
  public.extend_session(uuid, integer),
  public.remove_file(uuid),
  private.can_remove(text)
from public, anon, authenticated, service_role;

grant execute on function
  public.extend_session(uuid, integer),
  public.remove_file(uuid),
  private.can_remove(text)
to authenticated;
