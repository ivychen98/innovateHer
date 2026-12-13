-- Recording room for the two-account demo (#live, accounts A and B), after a time is confirmed.
-- Same rules as the member recording room (202612130007): both must agree before recording,
-- consent is asked again when the time changes, audio goes browser to browser and nothing is
-- uploaded. Demo call messages are kept apart from member-pair messages by `scope`, so A and B
-- can also have an ordinary member pair without the two rooms mixing.
begin;

alter table public.uw_hackathon_episode add column if not exists consent_a text not null default 'pending'
  check (consent_a in ('pending','agree','decline'));
alter table public.uw_hackathon_episode add column if not exists consent_b text not null default 'pending'
  check (consent_b in ('pending','agree','decline'));

create or replace function public.uw_demo_consent_reset()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.booking_version is distinct from old.booking_version or new.booking_status <> 'accepted' then
    new.consent_a := 'pending';
    new.consent_b := 'pending';
  end if;
  return new;
end;
$$;
drop trigger if exists uw_demo_consent_reset on public.uw_hackathon_episode;
create trigger uw_demo_consent_reset before update on public.uw_hackathon_episode
  for each row execute function public.uw_demo_consent_reset();

-- Demo messages have no member pair row, so the link to uw_pairs is replaced by a scope.
alter table public.uw_room_signals drop constraint if exists uw_room_signals_member_low_member_high_fkey;
alter table public.uw_room_signals add column if not exists scope text not null default 'pair' check (scope in ('pair','demo'));
drop index if exists public.uw_room_signals_pair;
create index if not exists uw_room_signals_scope_pair on public.uw_room_signals (scope, member_low, member_high, id);

-- Member pairs: same functions as 202612130007, now reading and writing only scope 'pair'.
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
    if mine <> 'agree' then
      insert into public.uw_room_signals (scope, member_low, member_high, sender, kind) values ('pair', pair.member_low, pair.member_high, actor, 'rec-stop');
    end if;
  elsif action <> 'read' then
    raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
  end if;
  theirs := case when is_low then pair.consent_high else pair.consent_low end;
  select coalesce(max(id), 0) into latest from public.uw_room_signals
    where scope = 'pair' and member_low = pair.member_low and member_high = pair.member_high;
  return jsonb_build_object('open', true, 'myConsent', mine, 'partnerConsent', theirs, 'caller', is_low, 'cursor', latest);
end;
$$;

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
  delete from public.uw_room_signals where scope = 'pair' and member_low = pair.member_low and member_high = pair.member_high
    and created_at < now() - interval '6 hours';
  insert into public.uw_room_signals (scope, member_low, member_high, sender, kind, payload)
    values ('pair', pair.member_low, pair.member_high, actor, kind, coalesce(payload, ''))
    returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.uw_room_poll(partner uuid, after bigint default 0)
returns table (id bigint, kind text, payload text)
language plpgsql security definer set search_path = '' as $$
declare
  pair public.uw_pairs%rowtype;
begin
  pair := public.uw_room_pair(partner);
  return query select s.id, s.kind, s.payload from public.uw_room_signals s
    where s.scope = 'pair' and s.member_low = pair.member_low and s.member_high = pair.member_high
      and s.sender = partner and s.id > coalesce(after, 0)
    order by s.id limit 50;
end;
$$;

-- Demo: the caller must be A or B, and the demo episode must have both outlines in and a confirmed time.
create or replace function public.uw_demo_room_episode()
returns public.uw_hackathon_episode language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  member_a uuid;
  member_b uuid;
  ep public.uw_hackathon_episode%rowtype;
begin
  select id into member_a from auth.users where email = 'unburwomen-a@example.com' and email_confirmed_at is not null;
  select id into member_b from auth.users where email = 'unburwomen-b@example.com' and email_confirmed_at is not null;
  if actor is null or member_a is null or member_b is null or (actor <> member_a and actor <> member_b) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  select * into ep from public.uw_hackathon_episode where account_a = member_a and account_b = member_b for update;
  if not found or ep.booking_status <> 'accepted' or not ep.submitted_a or not ep.submitted_b then
    raise exception 'room_closed' using errcode = 'P0001';
  end if;
  return ep;
end;
$$;
revoke all on function public.uw_demo_room_episode() from public, anon, authenticated;

create or replace function public.uw_demo_room(action text default 'read')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  ep public.uw_hackathon_episode%rowtype;
  is_a boolean;
  mine text;
  theirs text;
  latest bigint;
begin
  begin
    ep := public.uw_demo_room_episode();
  exception when sqlstate 'P0001' then
    if action = 'read' then return jsonb_build_object('open', false); end if;
    raise;
  end;
  is_a := actor = ep.account_a;
  mine := case when is_a then ep.consent_a else ep.consent_b end;
  if action in ('agree', 'decline', 'withdraw') then
    mine := case action when 'agree' then 'agree' when 'decline' then 'decline' else 'pending' end;
    if is_a then
      update public.uw_hackathon_episode set consent_a = mine where account_a = ep.account_a and account_b = ep.account_b;
    else
      update public.uw_hackathon_episode set consent_b = mine where account_a = ep.account_a and account_b = ep.account_b;
    end if;
    if mine <> 'agree' then
      insert into public.uw_room_signals (scope, member_low, member_high, sender, kind)
        values ('demo', least(ep.account_a, ep.account_b), greatest(ep.account_a, ep.account_b), actor, 'rec-stop');
    end if;
  elsif action <> 'read' then
    raise exception 'The action is unavailable. Refresh and try again.' using errcode = 'P0001';
  end if;
  theirs := case when is_a then ep.consent_b else ep.consent_a end;
  select coalesce(max(id), 0) into latest from public.uw_room_signals
    where scope = 'demo' and member_low = least(ep.account_a, ep.account_b) and member_high = greatest(ep.account_a, ep.account_b);
  -- A always makes the call offer; B answers.
  return jsonb_build_object('open', true, 'myConsent', mine, 'partnerConsent', theirs, 'caller', is_a, 'cursor', latest);
end;
$$;
revoke all on function public.uw_demo_room(text) from public, anon;
grant execute on function public.uw_demo_room(text) to authenticated;

create or replace function public.uw_demo_room_send(kind text, payload text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  ep public.uw_hackathon_episode%rowtype;
  new_id bigint;
begin
  ep := public.uw_demo_room_episode();
  if kind = 'rec-start' and not (ep.consent_a = 'agree' and ep.consent_b = 'agree') then
    raise exception 'consent_needed' using errcode = 'P0001';
  end if;
  delete from public.uw_room_signals where scope = 'demo' and created_at < now() - interval '6 hours';
  insert into public.uw_room_signals (scope, member_low, member_high, sender, kind, payload)
    values ('demo', least(ep.account_a, ep.account_b), greatest(ep.account_a, ep.account_b), auth.uid(), kind, coalesce(payload, ''))
    returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.uw_demo_room_send(text, text) from public, anon;
grant execute on function public.uw_demo_room_send(text, text) to authenticated;

create or replace function public.uw_demo_room_poll(after bigint default 0)
returns table (id bigint, kind text, payload text)
language plpgsql security definer set search_path = '' as $$
declare
  ep public.uw_hackathon_episode%rowtype;
begin
  ep := public.uw_demo_room_episode();
  return query select s.id, s.kind, s.payload from public.uw_room_signals s
    where s.scope = 'demo' and s.member_low = least(ep.account_a, ep.account_b) and s.member_high = greatest(ep.account_a, ep.account_b)
      and s.sender <> auth.uid() and s.id > coalesce(after, 0)
    order by s.id limit 50;
end;
$$;
revoke all on function public.uw_demo_room_poll(bigint) from public, anon;
grant execute on function public.uw_demo_room_poll(bigint) to authenticated;
commit;
