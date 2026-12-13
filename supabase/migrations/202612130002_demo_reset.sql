-- UW-29 follow-up: let either of the two test accounts reset the shared demo flow,
-- so the two-account walkthrough can be repeated for judges. Same rules otherwise.
begin;

create or replace function public.uw_hackathon_action(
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
  member_a uuid;
  member_b uuid;
  flow public.uw_hackathon_flow%rowtype;
  clean_topic text := nullif(btrim(proposed_topic), '');
begin
  select id into member_a from auth.users where email = 'unburwomen-a@example.com' and email_confirmed_at is not null;
  select id into member_b from auth.users where email = 'unburwomen-b@example.com' and email_confirmed_at is not null;
  if actor is null or (actor is distinct from member_a and actor is distinct from member_b) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if member_a is null or member_b is null then
    return jsonb_build_object('ready', false);
  end if;

  insert into public.uw_hackathon_flow (account_a, account_b)
  values (member_a, member_b) on conflict do nothing;
  select * into strict flow from public.uw_hackathon_flow
    where account_a = member_a and account_b = member_b for update;

  if action = 'send-exchange' and actor = member_a and flow.exchange_status in ('none','declined','withdrawn') then
    flow.exchange_status := 'pending';
  elsif action = 'accept-exchange' and actor = member_b and flow.exchange_status = 'pending' then
    flow.exchange_status := 'accepted';
  elsif action = 'decline-exchange' and actor = member_b and flow.exchange_status = 'pending' then
    flow.exchange_status := 'declined';
  elsif action = 'withdraw-exchange' and actor = member_a and flow.exchange_status = 'pending' then
    flow.exchange_status := 'withdrawn';
  elsif action = 'invite' and actor = member_a and flow.exchange_status = 'accepted' and flow.invite_status in ('none','declined') then
    flow.invite_status := 'pending';
  elsif action = 'accept-invite' and actor = member_b and flow.invite_status = 'pending' then
    flow.invite_status := 'accepted';
  elsif action = 'decline-invite' and actor = member_b and flow.invite_status = 'pending' then
    flow.invite_status := 'declined';
  elsif action = 'propose-topic' and flow.invite_status = 'accepted' and not flow.topic_confirmed
        and char_length(clean_topic) between 1 and 100 and expected_topic is not distinct from flow.topic then
    flow.topic := clean_topic;
    flow.proposed_by := actor;
  elsif action = 'confirm-topic' and flow.invite_status = 'accepted' and not flow.topic_confirmed
        and flow.topic = expected_topic and flow.proposed_by <> actor then
    flow.topic_confirmed := true;
  elsif action = 'start' and flow.invite_status = 'accepted' and flow.topic_confirmed and not flow.started then
    flow.started := true;
  elsif action = 'reset' then
    -- Either test account can rewind the demo so it can be shown again from the first step.
    flow.exchange_status := 'none';
    flow.invite_status := 'none';
    flow.topic := null;
    flow.proposed_by := null;
    flow.topic_confirmed := false;
    flow.started := false;
  elsif action <> 'read' then
    raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
  end if;

  if action <> 'read' then
    update public.uw_hackathon_flow
      set exchange_status = flow.exchange_status, invite_status = flow.invite_status,
        topic = flow.topic, proposed_by = flow.proposed_by, topic_confirmed = flow.topic_confirmed, started = flow.started
      where account_a = member_a and account_b = member_b;
  end if;
  return jsonb_build_object(
    'ready', true, 'isA', actor = member_a, 'exchange', flow.exchange_status, 'invite', flow.invite_status,
    'topic', flow.topic, 'myProposal', coalesce(flow.proposed_by = actor, false),
    'confirmed', flow.topic_confirmed, 'started', flow.started
  );
end;
$$;
revoke all on function public.uw_hackathon_action(text, text, text) from public, anon;
grant execute on function public.uw_hackathon_action(text, text, text) to authenticated;
commit;
