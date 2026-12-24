-- Limits against misuse. One person can be both the PC and the phone, so the limits
-- inside a session are not enough on their own.

-- Total size of all shared files at one time. The Free plan includes 1 GB; raise this
-- on a paid plan.
create function private.storage_limit()
returns bigint language sql immutable set search_path = '' as $$
  select 900000000::bigint;
$$;

-- Files of sessions still marked open, and files of closed sessions not deleted yet.
create function private.storage_reserved()
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(f.size_bytes), 0)::bigint
  from public.files f
  join public.sessions s on s.id = f.session_id
  where s.closed_at is null
     or exists (
       select 1 from storage.objects o
       where o.bucket_id = 'drops' and o.name = f.storage_path);
$$;

revoke all on function private.storage_limit(), private.storage_reserved()
  from public, anon, authenticated;

-- Replacing a function keeps its grants.

-- New: at most 10 sessions in 10 minutes per PC.
create or replace function public.start_session(p_public_key text)
returns table (session_id uuid, expires_at timestamptz, server_now timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_old uuid;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;

  -- One start at a time per PC, so parallel calls cannot pass the limit below.
  perform pg_advisory_xact_lock(hashtextextended('start_session:' || v_uid, 0));

  -- Session rows are kept for 10 minutes after closing, so they are a complete count.
  if (select count(*) from public.sessions s
      where s.pc_user_id = v_uid and s.created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too_many';
  end if;

  for v_old in
    update public.sessions s set closed_at = now()
    where s.pc_user_id = v_uid and s.closed_at is null
    returning s.id
  loop
    perform private.signal_changed(v_old);
  end loop;

  return query
    insert into public.sessions as s (pc_user_id, public_key)
    values (v_uid, p_public_key)
    returning s.id, s.expires_at, now();
end;
$$;

-- New: at most 30 joins per session, counting repeated scans.
create or replace function public.join_session(p_token text)
returns table (
  session_id uuid, member_id uuid, public_key text,
  expires_at timestamptz, server_now timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_hash text;
  v_token public.join_tokens;
  v_session public.sessions;
  v_member uuid;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'qr_expired'; end if;
  v_hash := encode(sha256(decode(p_token, 'hex')), 'hex');

  select t.* into v_token from public.join_tokens t where t.token_hash = v_hash;
  if not found then raise exception 'qr_expired'; end if;

  -- Lock the session, then read the token again: only one phone can win.
  select s.* into v_session from public.sessions s where s.id = v_token.session_id for update;
  if not found or not private.session_is_open(v_session) then
    raise exception 'session_closed';
  end if;
  select t.* into v_token from public.join_tokens t where t.token_hash = v_hash;
  if not found or v_token.used_at is not null or v_token.expires_at <= now() then
    raise exception 'qr_expired';
  end if;

  -- A phone that reloads and scans again does not take a second place.
  if (select count(distinct m.user_id) from public.session_members m
      where m.session_id = v_session.id and m.user_id <> v_uid) >= 5 then
    raise exception 'session_full';
  end if;
  -- Rescans add a row each, so they need an end too.
  if (select count(*) from public.session_members m where m.session_id = v_session.id) >= 30 then
    raise exception 'session_full';
  end if;

  update public.join_tokens t set used_at = now() where t.id = v_token.id;
  insert into public.session_members (session_id, user_id, join_token_id)
  values (v_session.id, v_uid, v_token.id)
  returning id into v_member;

  perform private.signal_changed(v_session.id);
  return query select v_session.id, v_member, v_session.public_key, v_session.expires_at, now();
end;
$$;

-- New: a limit on the total size across all sessions.
create or replace function public.add_file(p_member_id uuid, p_file_id uuid, p_size bigint, p_header text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_session_id uuid;
  v_path text;
  v_count bigint;
  v_total bigint;
begin
  select m.session_id into v_session_id from public.session_members m
  where m.id = p_member_id and m.confirmed_at is not null and private.owns_open_member(m.id);
  if not found then raise exception 'session_closed'; end if;

  -- Serialise limit checks for the session, then check it is still open.
  perform 1 from public.sessions s where s.id = v_session_id for update;
  if not private.owns_open_member(p_member_id) then raise exception 'session_closed'; end if;

  -- Safe to repeat: a phone that lost the reply gets the same path back.
  select f.storage_path into v_path from public.files f
  where f.id = p_file_id and f.member_id = p_member_id
    and f.size_bytes = p_size and f.header = p_header;
  if found then return v_path; end if;

  select count(*), coalesce(sum(f.size_bytes), 0) into v_count, v_total
  from public.files f where f.session_id = v_session_id;
  -- 300 MiB of content plus the 16-byte tag on each encrypted chunk.
  if p_size > 47200000 or v_count >= 20 or v_total + p_size > 314580000 then
    raise exception 'session_limit';
  end if;

  -- One reservation at a time across the project, so the total stays correct.
  perform pg_advisory_xact_lock(hashtextextended('storage_total', 0));
  if private.storage_reserved() + p_size > private.storage_limit() then
    raise exception 'storage_busy';
  end if;

  v_path := v_session_id || '/' || p_file_id;
  insert into public.files (id, session_id, member_id, storage_path, size_bytes, header)
  values (p_file_id, v_session_id, p_member_id, v_path, p_size, p_header);
  return v_path;
end;
$$;

-- New: sessions with stored files go first, so a flood of empty ones cannot delay deletion.
create or replace function public.cleanup_claim_sessions()
returns setof uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  for v_id in
    update public.sessions s set closed_at = now()
    where s.closed_at is null and not private.session_is_open(s)
    returning s.id
  loop
    perform private.signal_changed(v_id);
  end loop;

  return query
    update public.sessions s set cleanup_attempted_at = now()
    where s.id in (
      select c.id from public.sessions c
      where c.closed_at is not null
      order by
        exists (
          select 1 from public.files f
          join storage.objects o on o.bucket_id = 'drops' and o.name = f.storage_path
          where f.session_id = c.id) desc,
        c.cleanup_attempted_at nulls first, c.closed_at
      limit 50)
    returning s.id;
end;
$$;
