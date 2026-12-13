begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uw-recordings', 'uw-recordings', false, 26214400, array['audio/webm','audio/mp4'])
on conflict (id) do nothing;

create table public.uw_episode_release (
  scope text not null check (scope in ('demo','pair')),
  member_low uuid not null references auth.users(id) on delete cascade,
  member_high uuid not null references auth.users(id) on delete cascade,
  booking_version bigint not null,
  version uuid not null default gen_random_uuid() unique,
  object_name text not null unique,
  low_approval boolean not null default false,
  high_approval boolean not null default false,
  published boolean not null default false,
  primary key (scope, member_low, member_high, booking_version)
);
alter table public.uw_episode_release enable row level security;
revoke all on public.uw_episode_release from public, anon, authenticated;

create function public.uw_recording_access(object_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.uw_episode_release r where r.object_name = object_path
    and (r.published or (auth.uid() in (r.member_low, r.member_high)
      and (r.scope = 'demo' or not public.uw_blocked_between(r.member_low, r.member_high)))));
$$;
revoke all on function public.uw_recording_access(text) from public;
grant execute on function public.uw_recording_access(text) to anon, authenticated;

create policy uw_recording_upload on storage.objects for insert to authenticated
with check (bucket_id = 'uw-recordings' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(webm|m4a)$'));
create policy uw_recording_read on storage.objects for select to anon, authenticated
using (bucket_id = 'uw-recordings' and public.uw_recording_access(name));

create function public.uw_episode_release_action(partner uuid, action text default 'read', expected uuid default null, object_path text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  low_id uuid;
  high_id uuid;
  booking bigint;
  release_scope text;
  recording_agreed boolean;
  demo public.uw_hackathon_episode%rowtype;
  pair public.uw_pairs%rowtype;
  candidate public.uw_episode_release%rowtype;
begin
  if partner is null then
    demo := public.uw_demo_room_episode();
    low_id := least(demo.account_a, demo.account_b);
    high_id := greatest(demo.account_a, demo.account_b);
    booking := demo.booking_version;
    release_scope := 'demo';
    recording_agreed := demo.consent_a = 'agree' and demo.consent_b = 'agree';
  else
    pair := public.uw_room_pair(partner);
    low_id := pair.member_low;
    high_id := pair.member_high;
    booking := pair.booking_version;
    release_scope := 'pair';
    recording_agreed := pair.consent_low = 'agree' and pair.consent_high = 'agree';
  end if;
  select * into candidate from public.uw_episode_release r where r.scope = release_scope
    and r.member_low = low_id and r.member_high = high_id and r.booking_version = booking for update;

  if action <> 'read' then
    if candidate.version is distinct from expected or candidate.published then
      raise exception 'The review version changed or has already been published.' using errcode = 'P0001';
    end if;
    if action = 'propose' and recording_agreed
      and object_path ~ ('^' || actor::text || '/[0-9a-f-]{36}\.(webm|m4a)$')
      and exists (select 1 from storage.objects o where o.bucket_id = 'uw-recordings' and o.name = object_path) then
      insert into public.uw_episode_release (scope, member_low, member_high, booking_version, object_name)
        values (release_scope, low_id, high_id, booking, object_path)
        on conflict (scope, member_low, member_high, booking_version) do update
          set object_name = excluded.object_name, version = gen_random_uuid(), low_approval = false, high_approval = false
        returning * into candidate;
    elsif action in ('approve','private') and candidate.version is not null then
      update public.uw_episode_release r
        set low_approval = case when actor = low_id then action = 'approve' else r.low_approval end,
            high_approval = case when actor = high_id then action = 'approve' else r.high_approval end
        where r.version = expected returning * into candidate;
    elsif action = 'publish' and candidate.low_approval and candidate.high_approval then
      update public.uw_episode_release r set published = true where r.version = expected returning * into candidate;
    else
      raise exception 'This publication action is not available.' using errcode = 'P0001';
    end if;
  end if;
  return jsonb_build_object('version', candidate.version, 'object', candidate.object_name,
    'mine', case when actor = low_id then candidate.low_approval else candidate.high_approval end,
    'theirs', case when actor = low_id then candidate.high_approval else candidate.low_approval end,
    'published', candidate.published);
end;
$$;
revoke all on function public.uw_episode_release_action(uuid,text,uuid,text) from public, anon;
grant execute on function public.uw_episode_release_action(uuid,text,uuid,text) to authenticated;

create function public.uw_public_episode(episode uuid)
returns text language sql stable security definer set search_path = '' as $$
  select object_name from public.uw_episode_release where version = episode and published;
$$;
revoke all on function public.uw_public_episode(uuid) from public;
grant execute on function public.uw_public_episode(uuid) to anon, authenticated;
commit;
