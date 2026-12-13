-- UW-09b, UW-10, UW-11, UW-26a, UW-27, UW-29, UW-30, UW-31 between any two registered members.
-- One row per pair of members holds the whole journey: card exchange, co-creation invitation,
-- shared topic, start, both outlines and the booking. Nobody reads the table directly; every
-- change goes through uw_pair_action / uw_pair_episode, which check who may do what.
--   * Sending an exchange request needs your own confirmed card (UW-09a/b).
--   * The other person sees your published card while your request is open (UW-10), and
--     availability only after the exchange is accepted (UW-22).
--   * Only the person who did not send a request or invitation can answer it; only the sender
--     can withdraw it (UW-11, UW-27a). Row locks make simultaneous answers safe (UW-27b).
--   * The person who proposed a topic cannot confirm it (UW-29).
begin;

create table if not exists public.uw_pairs (
  member_low uuid not null references auth.users(id) on delete cascade,
  member_high uuid not null references auth.users(id) on delete cascade,
  exchange_status text not null default 'none' check (exchange_status in ('none','pending','accepted','declined','withdrawn')),
  exchange_by uuid,
  invite_status text not null default 'none' check (invite_status in ('none','pending','accepted','declined')),
  invite_by uuid,
  topic text check (char_length(topic) between 1 and 100),
  proposed_by uuid,
  topic_confirmed boolean not null default false,
  started boolean not null default false,
  outline_low text not null default '' check (char_length(outline_low) <= 2400),
  outline_high text not null default '' check (char_length(outline_high) <= 2400),
  submitted_low boolean not null default false,
  submitted_high boolean not null default false,
  zone_low text check (char_length(zone_low) <= 64),
  zone_high text check (char_length(zone_high) <= 64),
  booking_at timestamptz,
  booking_language text check (char_length(booking_language) <= 16),
  booking_by uuid,
  booking_status text not null default 'none' check (booking_status in ('none','pending','accepted','declined','cancelled')),
  booking_version integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (member_low, member_high),
  check (member_low < member_high)
);
alter table public.uw_pairs enable row level security;
revoke all on public.uw_pairs from public, anon, authenticated;

-- The card another member may see: published fields while she shows her card, has an open or
-- accepted exchange with the caller; availability only once the exchange is accepted.
create or replace function public.uw_partner_card(viewer uuid, partner uuid, exchange text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when c.published is null then null
    when exchange = 'accepted' then c.published || jsonb_build_object('availability', c.availability)
    when c.show_in_discover or exchange = 'pending' then c.published
    else null end
  from public.uw_cards c where c.owner = partner
$$;
revoke all on function public.uw_partner_card(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.uw_pair_action(
  partner uuid,
  action text default 'read',
  proposed_topic text default null,
  expected_topic text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  low uuid;
  high uuid;
  pair public.uw_pairs%rowtype;
  clean_topic text := nullif(btrim(proposed_topic), '');
  my_card_ready boolean;
  partner_shown boolean;
begin
  if actor is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if partner is null or partner = actor then
    raise exception 'Choose another member.' using errcode = 'P0001';
  end if;
  low := least(actor, partner);
  high := greatest(actor, partner);
  select published is not null into my_card_ready from public.uw_cards where owner = actor;
  select show_in_discover and published is not null into partner_shown from public.uw_cards where owner = partner;

  if action = 'read' then
    select * into pair from public.uw_pairs where member_low = low and member_high = high;
    if not found then
      if not coalesce(partner_shown, false) then
        raise exception 'This card isn''t available.' using errcode = 'P0002';
      end if;
      pair.exchange_status := 'none';
      pair.invite_status := 'none';
      pair.topic_confirmed := false;
      pair.started := false;
    end if;
  else
    insert into public.uw_pairs (member_low, member_high)
      select low, high where exists (select 1 from public.uw_pairs where member_low = low and member_high = high)
        or coalesce(partner_shown, false)
      on conflict do nothing;
    select * into pair from public.uw_pairs where member_low = low and member_high = high for update;
    if not found then
      raise exception 'This card isn''t available.' using errcode = 'P0002';
    end if;

    if action = 'send-exchange' and pair.exchange_status in ('none','declined','withdrawn') then
      if not coalesce(my_card_ready, false) then
        raise exception 'card_required' using errcode = 'P0001';
      end if;
      pair.exchange_status := 'pending';
      pair.exchange_by := actor;
    elsif action in ('accept-exchange','decline-exchange') and pair.exchange_status = 'pending' and pair.exchange_by <> actor then
      if action = 'accept-exchange' and not coalesce(my_card_ready, false) then
        raise exception 'card_required' using errcode = 'P0001';
      end if;
      pair.exchange_status := case when action = 'accept-exchange' then 'accepted' else 'declined' end;
    elsif action = 'withdraw-exchange' and pair.exchange_status = 'pending' and pair.exchange_by = actor then
      pair.exchange_status := 'withdrawn';
    elsif action = 'invite' and pair.exchange_status = 'accepted' and pair.invite_status in ('none','declined') then
      pair.invite_status := 'pending';
      pair.invite_by := actor;
    elsif action in ('accept-invite','decline-invite') and pair.invite_status = 'pending' and pair.invite_by <> actor then
      pair.invite_status := case when action = 'accept-invite' then 'accepted' else 'declined' end;
    elsif action = 'propose-topic' and pair.invite_status = 'accepted' and not pair.topic_confirmed
          and char_length(clean_topic) between 1 and 100 and expected_topic is not distinct from pair.topic then
      pair.topic := clean_topic;
      pair.proposed_by := actor;
    elsif action = 'confirm-topic' and pair.invite_status = 'accepted' and not pair.topic_confirmed
          and pair.topic = expected_topic and pair.proposed_by <> actor then
      pair.topic_confirmed := true;
    elsif action = 'start' and pair.invite_status = 'accepted' and pair.topic_confirmed and not pair.started then
      pair.started := true;
    else
      raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
    end if;

    update public.uw_pairs set exchange_status = pair.exchange_status, exchange_by = pair.exchange_by,
      invite_status = pair.invite_status, invite_by = pair.invite_by, topic = pair.topic, proposed_by = pair.proposed_by,
      topic_confirmed = pair.topic_confirmed, started = pair.started, updated_at = now()
      where member_low = low and member_high = high;
  end if;

  return jsonb_build_object(
    'ready', true,
    'exchange', pair.exchange_status, 'exchangeMine', coalesce(pair.exchange_by = actor, false),
    'invite', pair.invite_status, 'inviteMine', coalesce(pair.invite_by = actor, false),
    'topic', pair.topic, 'myProposal', coalesce(pair.proposed_by = actor, false),
    'confirmed', pair.topic_confirmed, 'started', pair.started,
    'myCardReady', coalesce(my_card_ready, false),
    'partner', public.uw_partner_card(actor, partner, pair.exchange_status));
end;
$$;
revoke all on function public.uw_pair_action(uuid, text, text, text) from public, anon;
grant execute on function public.uw_pair_action(uuid, text, text, text) to authenticated;

-- Outlines and booking for a pair that has started co-creating (same rules as the demo's UW-30/31).
create or replace function public.uw_pair_episode(
  partner uuid,
  action text default 'read',
  body text default null,
  at timestamptz default null,
  talk_language text default null,
  zone text default null,
  expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  is_low boolean;
  pair public.uw_pairs%rowtype;
  mine_submitted boolean;
  theirs_submitted boolean;
  clean_body text := coalesce(body, '');
begin
  if actor is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into pair from public.uw_pairs
    where member_low = least(actor, partner) and member_high = greatest(actor, partner) for update;
  if not found or not pair.started then
    if action <> 'read' then
      raise exception 'Start co-creating first.' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ready', true, 'started', false);
  end if;
  is_low := actor = pair.member_low;
  if zone is not null and char_length(zone) between 1 and 64 then
    if is_low then pair.zone_low := zone; else pair.zone_high := zone; end if;
  end if;
  mine_submitted := case when is_low then pair.submitted_low else pair.submitted_high end;

  if action = 'read' then
    null;
  elsif action = 'save-outline' and not mine_submitted and char_length(clean_body) <= 2400 then
    if is_low then pair.outline_low := clean_body; else pair.outline_high := clean_body; end if;
  elsif action = 'submit-outline' and not mine_submitted and char_length(btrim(clean_body)) between 1 and 2400 then
    if is_low then pair.outline_low := clean_body; pair.submitted_low := true;
    else pair.outline_high := clean_body; pair.submitted_high := true; end if;
  elsif action = 'reopen-outline' and mine_submitted then
    if is_low then pair.submitted_low := false; else pair.submitted_high := false; end if;
  elsif action = 'propose-time' and at > now() and char_length(coalesce(talk_language, '')) between 2 and 16 then
    pair.booking_at := at; pair.booking_language := talk_language; pair.booking_by := actor;
    pair.booking_status := 'pending'; pair.booking_version := pair.booking_version + 1;
  elsif action in ('accept-time', 'decline-time') and pair.booking_status = 'pending'
        and pair.booking_by <> actor and expected_version = pair.booking_version then
    pair.booking_status := case when action = 'accept-time' then 'accepted' else 'declined' end;
  elsif action = 'cancel-time' and (pair.booking_status = 'accepted'
        or (pair.booking_status = 'pending' and pair.booking_by = actor)) then
    pair.booking_status := 'cancelled'; pair.booking_version := pair.booking_version + 1;
  else
    raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
  end if;

  update public.uw_pairs set outline_low = pair.outline_low, outline_high = pair.outline_high,
    submitted_low = pair.submitted_low, submitted_high = pair.submitted_high, zone_low = pair.zone_low, zone_high = pair.zone_high,
    booking_at = pair.booking_at, booking_language = pair.booking_language, booking_by = pair.booking_by,
    booking_status = pair.booking_status, booking_version = pair.booking_version,
    updated_at = case when action = 'read' then pair.updated_at else now() end
    where member_low = pair.member_low and member_high = pair.member_high;

  mine_submitted := case when is_low then pair.submitted_low else pair.submitted_high end;
  theirs_submitted := case when is_low then pair.submitted_high else pair.submitted_low end;
  return jsonb_build_object(
    'ready', true, 'started', true,
    'myOutline', case when is_low then pair.outline_low else pair.outline_high end,
    'mySubmitted', mine_submitted, 'partnerSubmitted', theirs_submitted,
    'partnerOutline', case when theirs_submitted then (case when is_low then pair.outline_high else pair.outline_low end) else null end,
    'myZone', case when is_low then pair.zone_low else pair.zone_high end,
    'partnerZone', case when is_low then pair.zone_high else pair.zone_low end,
    'booking', jsonb_build_object('at', pair.booking_at, 'language', pair.booking_language, 'status', pair.booking_status,
      'mine', coalesce(pair.booking_by = actor, false), 'version', pair.booking_version));
end;
$$;
revoke all on function public.uw_pair_episode(uuid, text, text, timestamptz, text, text, integer) from public, anon;
grant execute on function public.uw_pair_episode(uuid, text, text, timestamptz, text, text, integer) to authenticated;

-- UW-26a: the on-site inbox. Every pair the caller is part of, newest first, with whether she needs to act.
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
  order by p.updated_at desc
$$;
revoke all on function public.uw_my_pairs() from public, anon;
grant execute on function public.uw_my_pairs() to authenticated;
commit;
