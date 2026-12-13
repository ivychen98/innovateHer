-- UW-34 Block and report.
--   * Blocking works both ways: neither member sees the other in Discover, in the inbox or on a
--     member page, and neither can send the other a request or change their shared episode.
--     The blocked member is not told; to her the card is simply unavailable.
--   * A report stores the reason for later review. Members can write reports but never read them,
--     so the reported member cannot learn who reported her.
--   * Only the blocker can see or lift her own blocks.
begin;

create table if not exists public.uw_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.uw_blocks enable row level security;
revoke all on public.uw_blocks from public, anon, authenticated;

create table if not exists public.uw_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references auth.users(id) on delete cascade,
  reported uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('uncomfortable','fake','private','other')),
  details text not null default '' check (char_length(details) <= 500),
  day date not null default current_date,
  created_at timestamptz not null default now(),
  unique (reporter, reported, day),
  check (reporter <> reported)
);
alter table public.uw_reports enable row level security;
revoke all on public.uw_reports from public, anon, authenticated;

-- True when either member has blocked the other.
create or replace function public.uw_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.uw_blocks
    where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;
revoke all on function public.uw_blocked_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.uw_block(partner uuid, block boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if partner is null or partner = actor then raise exception 'Choose another member.' using errcode = 'P0001'; end if;
  if block then
    insert into public.uw_blocks (blocker, blocked)
      select actor, partner where exists (select 1 from auth.users where id = partner)
      on conflict do nothing;
  else
    delete from public.uw_blocks where blocker = actor and blocked = partner;
  end if;
  return block;
end;
$$;
revoke all on function public.uw_block(uuid, boolean) from public, anon;
grant execute on function public.uw_block(uuid, boolean) to authenticated;

create or replace function public.uw_report(partner uuid, reason text, details text default '', also_block boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if partner is null or partner = actor or not exists (select 1 from auth.users where id = partner) then
    raise exception 'Choose another member.' using errcode = 'P0001';
  end if;
  if reason is null or reason not in ('uncomfortable','fake','private','other') or char_length(coalesce(details, '')) > 500 then
    raise exception 'Choose a reason.' using errcode = 'P0001';
  end if;
  -- One report per member per day; a repeat the same day is accepted silently.
  insert into public.uw_reports (reporter, reported, reason, details)
    values (actor, partner, reason, coalesce(btrim(details), ''))
    on conflict (reporter, reported, day) do nothing;
  if also_block then perform public.uw_block(partner, true); end if;
  return true;
end;
$$;
revoke all on function public.uw_report(uuid, text, text, boolean) from public, anon;
grant execute on function public.uw_report(uuid, text, text, boolean) to authenticated;

-- The caller's own blocks, so she can lift them. Shows the nickname she last saw, if any.
create or replace function public.uw_my_blocks()
returns table (partner uuid, nickname text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.blocked, coalesce(c.published ->> 'nickname', ''), b.created_at
  from public.uw_blocks b left join public.uw_cards c on c.owner = b.blocked
  where b.blocker = auth.uid()
  order by b.created_at desc
$$;
revoke all on function public.uw_my_blocks() from public, anon;
grant execute on function public.uw_my_blocks() to authenticated;

-- Discover leaves out anyone the caller blocked or who blocked her.
create or replace function public.uw_discover()
returns table (id uuid, card jsonb, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.owner, c.published, coalesce(c.owner = auth.uid(), false)
  from public.uw_cards c
  where c.show_in_discover and c.published is not null
    and (auth.uid() is null or not public.uw_blocked_between(auth.uid(), c.owner))
  order by c.published_at desc
  limit 200
$$;
revoke all on function public.uw_discover() from public;
grant execute on function public.uw_discover() to anon, authenticated;

-- The inbox leaves out blocked pairs.
create or replace function public.uw_my_pairs()
returns table (partner uuid, nickname text, exchange text, invite text, started boolean,
  booking text, waiting_on_me boolean, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.member_low = auth.uid() then p.member_high else p.member_low end,
    coalesce(c.published ->> 'nickname', ''),
    p.exchange_status, p.invite_status, p.started, p.booking_status,
    (p.exchange_status = 'pending' and p.exchange_by <> auth.uid())
      or (p.invite_status = 'pending' and p.invite_by <> auth.uid())
      or (p.invite_status = 'accepted' and not p.topic_confirmed and p.topic is not null and p.proposed_by <> auth.uid())
      or (p.booking_status = 'pending' and p.booking_by <> auth.uid()),
    p.updated_at
  from public.uw_pairs p
  left join public.uw_cards c on c.owner = case when p.member_low = auth.uid() then p.member_high else p.member_low end
  where auth.uid() in (p.member_low, p.member_high) and p.exchange_status <> 'none'
    and not public.uw_blocked_between(p.member_low, p.member_high)
  order by p.updated_at desc
$$;
revoke all on function public.uw_my_pairs() from public, anon;
grant execute on function public.uw_my_pairs() to authenticated;

-- Pair actions: the existing functions keep their rules and are wrapped by a block check.
-- Run once: the renames are skipped when the core functions already exist.
do $$ begin
  if to_regprocedure('public.uw_pair_action_core(uuid, text, text, text)') is null then
    alter function public.uw_pair_action(uuid, text, text, text) rename to uw_pair_action_core;
  end if;
  if to_regprocedure('public.uw_pair_episode_core(uuid, text, text, timestamptz, text, text, integer)') is null then
    alter function public.uw_pair_episode(uuid, text, text, timestamptz, text, text, integer) rename to uw_pair_episode_core;
  end if;
end $$;
revoke all on function public.uw_pair_action_core(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.uw_pair_episode_core(uuid, text, text, timestamptz, text, text, integer) from public, anon, authenticated;

create or replace function public.uw_pair_action(
  partner uuid, action text default 'read', proposed_topic text default null, expected_topic text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and partner is not null and public.uw_blocked_between(auth.uid(), partner) then
    raise exception 'This card isn''t available.' using errcode = 'P0002';
  end if;
  return public.uw_pair_action_core(partner, action, proposed_topic, expected_topic);
end;
$$;
revoke all on function public.uw_pair_action(uuid, text, text, text) from public, anon;
grant execute on function public.uw_pair_action(uuid, text, text, text) to authenticated;

create or replace function public.uw_pair_episode(
  partner uuid, action text default 'read', body text default null, at timestamptz default null,
  talk_language text default null, zone text default null, expected_version integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and partner is not null and public.uw_blocked_between(auth.uid(), partner) then
    raise exception 'This card isn''t available.' using errcode = 'P0002';
  end if;
  return public.uw_pair_episode_core(partner, action, body, at, talk_language, zone, expected_version);
end;
$$;
revoke all on function public.uw_pair_episode(uuid, text, text, timestamptz, text, text, integer) from public, anon;
grant execute on function public.uw_pair_episode(uuid, text, text, timestamptz, text, text, integer) to authenticated;
commit;
