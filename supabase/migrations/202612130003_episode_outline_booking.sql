-- UW-30 and UW-31a-c for the two-account demo, after both accounts have started co-creating.
-- UW-30: each person keeps her own outline draft on the server (any device), submits it, and can
--        reopen it; the partner only ever sees an outline after it has been submitted.
-- UW-31a: one person proposes a time and conversation language; the other confirms it.
-- UW-31b: either person can cancel a confirmed time; the confirmation no longer counts.
-- UW-31c: a new time always needs the other person's confirmation; every proposal or cancellation
--         bumps booking_version, so an answer to an older proposal is refused.
begin;

create table if not exists public.uw_hackathon_episode (
  account_a uuid not null,
  account_b uuid not null,
  outline_a text not null default '' check (char_length(outline_a) <= 2400),
  outline_b text not null default '' check (char_length(outline_b) <= 2400),
  submitted_a boolean not null default false,
  submitted_b boolean not null default false,
  zone_a text check (char_length(zone_a) <= 64),
  zone_b text check (char_length(zone_b) <= 64),
  booking_at timestamptz,
  booking_language text check (char_length(booking_language) <= 16),
  booking_by uuid references auth.users(id),
  booking_status text not null default 'none' check (booking_status in ('none','pending','accepted','declined','cancelled')),
  booking_version integer not null default 0,
  primary key (account_a, account_b),
  foreign key (account_a, account_b) references public.uw_hackathon_flow (account_a, account_b) on delete cascade
);
alter table public.uw_hackathon_episode enable row level security;
revoke all on public.uw_hackathon_episode from public, anon, authenticated;

create or replace function public.uw_episode_action(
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
  member_a uuid;
  member_b uuid;
  is_a boolean;
  flow public.uw_hackathon_flow%rowtype;
  ep public.uw_hackathon_episode%rowtype;
  mine_submitted boolean;
  theirs_submitted boolean;
  clean_body text := coalesce(body, '');
begin
  select id into member_a from auth.users where email = 'unburwomen-a@example.com' and email_confirmed_at is not null;
  select id into member_b from auth.users where email = 'unburwomen-b@example.com' and email_confirmed_at is not null;
  if actor is null or (actor is distinct from member_a and actor is distinct from member_b) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if member_a is null or member_b is null then
    return jsonb_build_object('ready', false);
  end if;
  is_a := actor = member_a;

  if action = 'reset' then
    delete from public.uw_hackathon_episode where account_a = member_a and account_b = member_b;
    return jsonb_build_object('ready', true, 'started', false);
  end if;

  select * into flow from public.uw_hackathon_flow where account_a = member_a and account_b = member_b;
  if not found or not flow.started then
    if action <> 'read' then
      raise exception 'Start co-creating first.' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ready', true, 'started', false);
  end if;

  insert into public.uw_hackathon_episode (account_a, account_b)
  values (member_a, member_b) on conflict do nothing;
  select * into strict ep from public.uw_hackathon_episode
    where account_a = member_a and account_b = member_b for update;

  if zone is not null and char_length(zone) between 1 and 64 then
    if is_a then ep.zone_a := zone; else ep.zone_b := zone; end if;
  end if;
  mine_submitted := case when is_a then ep.submitted_a else ep.submitted_b end;

  if action = 'save-outline' and not mine_submitted and char_length(clean_body) <= 2400 then
    if is_a then ep.outline_a := clean_body; else ep.outline_b := clean_body; end if;
  elsif action = 'submit-outline' and not mine_submitted and char_length(btrim(clean_body)) between 1 and 2400 then
    if is_a then ep.outline_a := clean_body; ep.submitted_a := true;
    else ep.outline_b := clean_body; ep.submitted_b := true; end if;
  elsif action = 'reopen-outline' and mine_submitted then
    if is_a then ep.submitted_a := false; else ep.submitted_b := false; end if;
  elsif action = 'propose-time' and at > now() and char_length(coalesce(talk_language, '')) between 2 and 16 then
    ep.booking_at := at;
    ep.booking_language := talk_language;
    ep.booking_by := actor;
    ep.booking_status := 'pending';
    ep.booking_version := ep.booking_version + 1;
  elsif action in ('accept-time', 'decline-time') and ep.booking_status = 'pending'
        and ep.booking_by <> actor and expected_version = ep.booking_version then
    ep.booking_status := case when action = 'accept-time' then 'accepted' else 'declined' end;
  elsif action = 'cancel-time' and (ep.booking_status = 'accepted'
        or (ep.booking_status = 'pending' and ep.booking_by = actor)) then
    ep.booking_status := 'cancelled';
    ep.booking_version := ep.booking_version + 1;
  elsif action <> 'read' then
    raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
  end if;

  update public.uw_hackathon_episode set
    outline_a = ep.outline_a, outline_b = ep.outline_b, submitted_a = ep.submitted_a, submitted_b = ep.submitted_b,
    zone_a = ep.zone_a, zone_b = ep.zone_b, booking_at = ep.booking_at, booking_language = ep.booking_language,
    booking_by = ep.booking_by, booking_status = ep.booking_status, booking_version = ep.booking_version
    where account_a = member_a and account_b = member_b;

  mine_submitted := case when is_a then ep.submitted_a else ep.submitted_b end;
  theirs_submitted := case when is_a then ep.submitted_b else ep.submitted_a end;
  return jsonb_build_object(
    'ready', true, 'started', true, 'isA', is_a,
    'myOutline', case when is_a then ep.outline_a else ep.outline_b end,
    'mySubmitted', mine_submitted,
    'partnerSubmitted', theirs_submitted,
    -- The partner's text is only returned once she has submitted it.
    'partnerOutline', case when theirs_submitted then (case when is_a then ep.outline_b else ep.outline_a end) else null end,
    'myZone', case when is_a then ep.zone_a else ep.zone_b end,
    'partnerZone', case when is_a then ep.zone_b else ep.zone_a end,
    'booking', jsonb_build_object(
      'at', ep.booking_at, 'language', ep.booking_language, 'status', ep.booking_status,
      'mine', coalesce(ep.booking_by = actor, false), 'version', ep.booking_version)
  );
end;
$$;
revoke all on function public.uw_episode_action(text, text, timestamptz, text, text, integer) from public, anon;
grant execute on function public.uw_episode_action(text, text, timestamptz, text, text, integer) to authenticated;
commit;
