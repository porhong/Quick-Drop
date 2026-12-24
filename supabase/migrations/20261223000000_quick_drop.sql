-- Quick Drop: schema, access rules and database functions.
--
-- Browsers can only read their own open session. Every write goes through a
-- security definer function that checks the caller. Supabase never receives the
-- QR secret, a private key, a file name or a file type.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  pc_user_id uuid not null references auth.users (id) on delete cascade,
  -- X-Wing public key: 1216 bytes, base64url.
  public_key text not null check (length(public_key) = 1622 and public_key ~ '^[A-Za-z0-9_-]+$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 minutes',
  last_seen_at timestamptz not null default now(),
  closed_at timestamptz,
  -- Set each time the cleanup job picks the session, so failures cannot starve others.
  cleanup_attempted_at timestamptz
);
create index sessions_pc_user_id_idx on public.sessions (pc_user_id);
create index sessions_open_idx on public.sessions (expires_at) where closed_at is null;
create index sessions_closed_idx on public.sessions (cleanup_attempted_at nulls first)
  where closed_at is not null;

create table public.join_tokens (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '5 minutes',
  used_at timestamptz
);
create index join_tokens_session_id_idx on public.join_tokens (session_id);

create table public.session_members (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  join_token_id uuid not null unique references public.join_tokens (id) on delete cascade,
  -- X-Wing ciphertext: 1120 bytes. Confirmation tag: 32 bytes. Both base64url.
  kem_ciphertext text check (length(kem_ciphertext) = 1494 and kem_ciphertext ~ '^[A-Za-z0-9_-]+$'),
  confirm_tag text check (confirm_tag ~ '^[A-Za-z0-9_-]{43}$'),
  joined_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check ((kem_ciphertext is null) = (confirm_tag is null)),
  check (confirmed_at is null or confirm_tag is not null)
);
create index session_members_session_id_idx on public.session_members (session_id);
create index session_members_user_id_idx on public.session_members (user_id);

create table public.files (
  id uuid primary key,
  session_id uuid not null references public.sessions (id) on delete cascade,
  member_id uuid not null references public.session_members (id) on delete cascade,
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes between 16 and 47200000),
  header text not null check (length(header) between 40 and 6000 and header ~ '^[A-Za-z0-9_-]+$'),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_at timestamptz not null default now()
);
create index files_session_id_idx on public.files (session_id);
create index files_member_id_idx on public.files (member_id);

-- ---------------------------------------------------------------------------
-- Access helpers. Security definer, so policies do not recurse into each other.
-- ---------------------------------------------------------------------------

create function private.session_is_open(s public.sessions)
returns boolean language sql stable set search_path = '' as $$
  select s.closed_at is null
     and s.expires_at > now()
     and s.last_seen_at > now() - interval '5 minutes';
$$;

create function private.owns_open_session(p_session_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions s
    where s.id = p_session_id
      and s.pc_user_id = (select auth.uid())
      and private.session_is_open(s));
$$;

create function private.joined_open_session(p_session_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.session_members m
    join public.sessions s on s.id = m.session_id
    where m.session_id = p_session_id
      and m.user_id = (select auth.uid())
      and private.session_is_open(s));
$$;

create function private.owns_open_member(p_member_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.session_members m
    join public.sessions s on s.id = m.session_id
    where m.id = p_member_id
      and m.user_id = (select auth.uid())
      and private.session_is_open(s));
$$;

create function private.can_upload(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.files f
    join public.session_members m on m.id = f.member_id
    join public.sessions s on s.id = f.session_id
    where f.storage_path = p_path
      and f.status = 'pending'
      and m.user_id = (select auth.uid())
      and m.confirmed_at is not null
      and private.session_is_open(s));
$$;

create function private.can_download(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.files f
    join public.sessions s on s.id = f.session_id
    where f.storage_path = p_path
      and f.status = 'ready'
      and s.pc_user_id = (select auth.uid())
      and private.session_is_open(s));
$$;

create function private.can_listen(p_topic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_topic ~ '^session:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      private.owns_open_session(substr(p_topic, 9)::uuid)
      or private.joined_open_session(substr(p_topic, 9)::uuid)
    else false
  end;
$$;

-- An empty signal. The browser then reads the tables again, under its own rules.
create function private.signal_changed(p_session_id uuid)
returns void language sql security definer set search_path = '' as $$
  select realtime.send('{}'::jsonb, 'changed', 'session:' || p_session_id, true);
$$;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.session_is_open(public.sessions),
  private.owns_open_session(uuid),
  private.joined_open_session(uuid),
  private.owns_open_member(uuid),
  private.can_upload(text),
  private.can_download(text),
  private.can_listen(text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: read only, own open session only
-- ---------------------------------------------------------------------------

alter table public.sessions enable row level security;
alter table public.join_tokens enable row level security;
alter table public.session_members enable row level security;
alter table public.files enable row level security;

revoke all on public.sessions, public.join_tokens, public.session_members, public.files
  from public, anon, authenticated;
grant select (id, public_key, created_at, expires_at) on public.sessions to authenticated;
grant select on public.session_members, public.files to authenticated;
-- join_tokens: no grant and no policy, so browsers cannot read it at all.

create policy "read own open session" on public.sessions
  for select to authenticated
  using (private.owns_open_session(id) or private.joined_open_session(id));

create policy "pc reads all members, phone reads itself" on public.session_members
  for select to authenticated
  using (private.owns_open_session(session_id) or private.owns_open_member(id));

create policy "pc reads all files, phone reads its own" on public.files
  for select to authenticated
  using (private.owns_open_session(session_id) or private.owns_open_member(member_id));

-- ---------------------------------------------------------------------------
-- PC functions
-- ---------------------------------------------------------------------------

create function public.start_session(p_public_key text)
returns table (session_id uuid, expires_at timestamptz, server_now timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_old uuid;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;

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

create function public.create_join_token(p_session_id uuid, p_token_hash text)
returns table (token_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  -- The row lock makes token replacement and joining take turns.
  perform 1 from public.sessions s where s.id = p_session_id for update;
  if not private.owns_open_session(p_session_id) then
    raise exception 'session_closed';
  end if;

  delete from public.join_tokens t where t.session_id = p_session_id and t.used_at is null;

  return query
    insert into public.join_tokens as t (session_id, token_hash)
    values (p_session_id, p_token_hash)
    returning t.id, t.expires_at;
end;
$$;

create function public.confirm_member(p_member_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
begin
  update public.session_members m set confirmed_at = now()
  where m.id = p_member_id
    and m.confirm_tag is not null
    and m.confirmed_at is null
    and private.owns_open_session(m.session_id)
  returning m.session_id into v_session;

  if v_session is null then raise exception 'handshake_rejected'; end if;
  perform private.signal_changed(v_session);
end;
$$;

create function public.touch_session(p_session_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions s set last_seen_at = now()
  where s.id = p_session_id and private.owns_open_session(s.id);
end;
$$;

create function public.end_session(p_session_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions s set closed_at = now()
  where s.id = p_session_id
    and s.pc_user_id = (select auth.uid())
    and s.closed_at is null;
  if found then perform private.signal_changed(p_session_id); end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Phone functions
-- ---------------------------------------------------------------------------

create function public.join_session(p_token text)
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

  update public.join_tokens t set used_at = now() where t.id = v_token.id;
  insert into public.session_members (session_id, user_id, join_token_id)
  values (v_session.id, v_uid, v_token.id)
  returning id into v_member;

  perform private.signal_changed(v_session.id);
  return query select v_session.id, v_member, v_session.public_key, v_session.expires_at, now();
end;
$$;

create function public.submit_handshake(p_member_id uuid, p_ciphertext text, p_tag text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
begin
  update public.session_members m
  set kem_ciphertext = p_ciphertext, confirm_tag = p_tag
  where m.id = p_member_id
    and m.kem_ciphertext is null
    and p_ciphertext is not null
    and p_tag is not null
    and private.owns_open_member(m.id)
  returning m.session_id into v_session;

  if v_session is null then raise exception 'handshake_rejected'; end if;
  perform private.signal_changed(v_session);
end;
$$;

create function public.add_file(p_member_id uuid, p_file_id uuid, p_size bigint, p_header text)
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

  v_path := v_session_id || '/' || p_file_id;
  insert into public.files (id, session_id, member_id, storage_path, size_bytes, header)
  values (p_file_id, v_session_id, p_member_id, v_path, p_size, p_header);
  return v_path;
end;
$$;

create function public.complete_file(p_file_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_file public.files;
begin
  select f.* into v_file from public.files f
  where f.id = p_file_id and private.owns_open_member(f.member_id)
  for update;
  if not found then raise exception 'upload_missing'; end if;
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

-- Gives back the place of a cancelled upload. If the object already arrived, the
-- row stays and keeps counting, so cancelling cannot be used to pass the limits.
create function public.cancel_file(p_file_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.files f
  where f.id = p_file_id
    and f.status = 'pending'
    and private.owns_open_member(f.member_id)
    and not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'drops' and o.name = f.storage_path);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cleanup functions, for the Edge Function only
-- ---------------------------------------------------------------------------

create function public.cleanup_claim_sessions()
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
      order by c.cleanup_attempted_at nulls first, c.closed_at
      limit 50)
    returning s.id;
end;
$$;

-- Deletes the row 10 minutes after closing, and only once its folder is empty.
create function public.cleanup_delete_session(p_session_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.sessions s
  where s.id = p_session_id
    and s.closed_at < now() - interval '10 minutes'
    and not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'drops' and o.name like s.id || '/%');
  return found;
end;
$$;

create function public.cleanup_stale_users()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u
  where u.is_anonymous
    and u.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.sessions s where s.pc_user_id = u.id)
    and not exists (select 1 from public.session_members m where m.user_id = u.id)
  order by u.created_at
  limit 50;
$$;

-- ---------------------------------------------------------------------------
-- Function grants. Supabase grants new public functions to everyone by default.
-- ---------------------------------------------------------------------------

revoke all on function
  public.start_session(text),
  public.create_join_token(uuid, text),
  public.confirm_member(uuid),
  public.touch_session(uuid),
  public.end_session(uuid),
  public.join_session(text),
  public.submit_handshake(uuid, text, text),
  public.add_file(uuid, uuid, bigint, text),
  public.complete_file(uuid),
  public.cancel_file(uuid),
  public.cleanup_claim_sessions(),
  public.cleanup_delete_session(uuid),
  public.cleanup_stale_users()
from public, anon, authenticated, service_role;

grant execute on function
  public.start_session(text),
  public.create_join_token(uuid, text),
  public.confirm_member(uuid),
  public.touch_session(uuid),
  public.end_session(uuid),
  public.join_session(text),
  public.submit_handshake(uuid, text, text),
  public.add_file(uuid, uuid, bigint, text),
  public.complete_file(uuid),
  public.cancel_file(uuid)
to authenticated;

grant execute on function
  public.cleanup_claim_sessions(),
  public.cleanup_delete_session(uuid),
  public.cleanup_stale_users()
to service_role;

-- ---------------------------------------------------------------------------
-- Storage and Realtime
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drops', 'drops', false, 47200000, array['application/octet-stream'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "phone uploads to a reserved path" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'drops' and private.can_upload(name));

create policy "pc downloads ready files" on storage.objects
  for select to authenticated
  using (bucket_id = 'drops' and private.can_download(name));

create policy "listen to own open session" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and private.can_listen((select realtime.topic())));
