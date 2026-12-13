-- Recording room (UW-37 to UW-39b): a live voice call between the two members of a pair, recorded on each
-- member's own device only after both have agreed.
--   * The room opens once the pair has started co-creating, both outlines are submitted and a
--     time is confirmed by both. Blocked pairs (UW-34) cannot use it.
--   * Each member's consent is stored here. Recording can only start when both have agreed, and
--     withdrawing consent tells the other device to stop.
--   * Call set-up messages (WebRTC offer, answer, hello, bye, recording start/stop) go through
--     uw_room_signals. Only the two members can send or read them, and each reads only what was
--     addressed to her. Audio never passes through the database and nothing is uploaded.
begin;

alter table public.uw_pairs add column if not exists consent_low text not null default 'pending'
  check (consent_low in ('pending','agree','decline'));
alter table public.uw_pairs add column if not exists consent_high text not null default 'pending'
  check (consent_high in ('pending','agree','decline'));

-- A new or cancelled time means asking both members again.
create or replace function public.uw_room_consent_reset()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.booking_version is distinct from old.booking_version or new.booking_status <> 'accepted' then
    new.consent_low := 'pending';
    new.consent_high := 'pending';
  end if;
  return new;
end;
$$;
drop trigger if exists uw_room_consent_reset on public.uw_pairs;
create trigger uw_room_consent_reset before update on public.uw_pairs
  for each row execute function public.uw_room_consent_reset();

create table if not exists public.uw_room_signals (
  id bigint generated always as identity primary key,
  member_low uuid not null,
  member_high uuid not null,
  sender uuid not null,
  kind text not null check (kind in ('hello','hello-ack','offer','answer','bye','rec-start','rec-pause','rec-resume','rec-stop')),
  payload text not null default '' check (char_length(payload) <= 20000),
  created_at timestamptz not null default now(),
  foreign key (member_low, member_high) references public.uw_pairs(member_low, member_high) on delete cascade
);
create index if not exists uw_room_signals_pair on public.uw_room_signals (member_low, member_high, id);
alter table public.uw_room_signals enable row level security;
revoke all on public.uw_room_signals from public, anon, authenticated;

-- The caller's pair with this partner, locked, if the room is open for both of them.
create or replace function public.uw_room_pair(partner uuid)
returns public.uw_pairs language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pair public.uw_pairs%rowtype;
begin
  if actor is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if partner is null or partner = actor or public.uw_blocked_between(actor, partner) then
    raise exception 'This card isn''t available.' using errcode = 'P0002';
  end if;
  select * into pair from public.uw_pairs
    where member_low = least(actor, partner) and member_high = greatest(actor, partner) for update;
  if not found or not pair.started or pair.booking_status <> 'accepted' or not pair.submitted_low or not pair.submitted_high then
    raise exception 'room_closed' using errcode = 'P0001';
  end if;
  return pair;
end;
$$;
revoke all on function public.uw_room_pair(uuid) from public, anon, authenticated;

-- read · agree · decline · withdraw (back to undecided)
create or replace function public.uw_pair_room(partner uuid, action text default 'read')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pair public.uw_pairs%rowtype;
  is_low boolean;
  mine text;
  theirs text;
  latest bigint;
begin
  begin
    pair := public.uw_room_pair(partner);
  exception when sqlstate 'P0001' then
    if action = 'read' then return jsonb_build_object('open', false); end if;
    raise;
  end;
  is_low := actor = pair.member_low;
  mine := case when is_low then pair.consent_low else pair.consent_high end;
  if action in ('agree', 'decline', 'withdraw') then
    mine := case action when 'agree' then 'agree' when 'decline' then 'decline' else 'pending' end;
    if is_low then
      update public.uw_pairs set consent_low = mine, updated_at = now() where member_low = pair.member_low and member_high = pair.member_high;
    else
      update public.uw_pairs set consent_high = mine, updated_at = now() where member_low = pair.member_low and member_high = pair.member_high;
    end if;
    -- Taking consent back stops a recording that is running on either device.
    if mine <> 'agree' then
      insert into public.uw_room_signals (member_low, member_high, sender, kind) values (pair.member_low, pair.member_high, actor, 'rec-stop');
    end if;
  elsif action <> 'read' then
    raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
  end if;
  theirs := case when is_low then pair.consent_high else pair.consent_low end;
  select coalesce(max(id), 0) into latest from public.uw_room_signals where member_low = pair.member_low and member_high = pair.member_high;
  return jsonb_build_object('open', true, 'myConsent', mine, 'partnerConsent', theirs, 'caller', is_low, 'cursor', latest);
end;
$$;
revoke all on function public.uw_pair_room(uuid, text) from public, anon;
grant execute on function public.uw_pair_room(uuid, text) to authenticated;

create or replace function public.uw_room_send(partner uuid, kind text, payload text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pair public.uw_pairs%rowtype;
  new_id bigint;
begin
  pair := public.uw_room_pair(partner);
  if kind = 'rec-start' and not (pair.consent_low = 'agree' and pair.consent_high = 'agree') then
    raise exception 'consent_needed' using errcode = 'P0001';
  end if;
  -- Keep the table small: call messages are only useful for a few hours.
  delete from public.uw_room_signals where member_low = pair.member_low and member_high = pair.member_high
    and created_at < now() - interval '6 hours';
  insert into public.uw_room_signals (member_low, member_high, sender, kind, payload)
    values (pair.member_low, pair.member_high, actor, kind, coalesce(payload, ''))
    returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.uw_room_send(uuid, text, text) from public, anon;
grant execute on function public.uw_room_send(uuid, text, text) to authenticated;

-- Messages from the partner after the given id, oldest first.
create or replace function public.uw_room_poll(partner uuid, after bigint default 0)
returns table (id bigint, kind text, payload text)
language plpgsql security definer set search_path = '' as $$
declare
  pair public.uw_pairs%rowtype;
begin
  pair := public.uw_room_pair(partner);
  return query select s.id, s.kind, s.payload from public.uw_room_signals s
    where s.member_low = pair.member_low and s.member_high = pair.member_high
      and s.sender = partner and s.id > coalesce(after, 0)
    order by s.id limit 50;
end;
$$;
revoke all on function public.uw_room_poll(uuid, bigint) from public, anon;
grant execute on function public.uw_room_poll(uuid, bigint) to authenticated;
commit;
