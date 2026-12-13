-- UW-21, UW-23, UW-24 (and the hide switch of UW-32a): real member cards.
-- Visibility follows UW-22 as confirmed on 2026-12-13 (docs/m2-decisions.md):
--   * the draft is readable and writable only by its owner (row level security);
--   * confirming copies the public fields into a published snapshot; later draft edits do not
--     change what others see until the owner confirms again;
--   * Discover shows nickname, places, languages, topics and the introduction from that snapshot,
--     and only while the owner has separately switched on "Show my card in Discover";
--   * availability is never returned by Discover (shared after an exchange, later issue);
--   * gender and the account email are never shown to anyone else;
--   * switching the display off removes the card from Discover immediately.
begin;

create table if not exists public.uw_cards (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nickname text not null default '' check (char_length(nickname) <= 30),
  places text[] not null default '{}' check (cardinality(places) <= 30),
  place_other text not null default '' check (char_length(place_other) <= 40),
  languages text[] not null default '{}' check (cardinality(languages) <= 20),
  language_other text not null default '' check (char_length(language_other) <= 40),
  gender text not null default '' check (gender in ('', 'woman', 'trans', 'identity')),
  topics text[] not null default '{}' check (cardinality(topics) <= 20),
  topic_other text not null default '' check (char_length(topic_other) <= 40),
  bio text not null default '' check (char_length(bio) <= 200),
  bio_lang text not null default 'en' check (char_length(bio_lang) <= 16),
  availability text not null default '' check (char_length(availability) <= 80),
  published jsonb,
  published_at timestamptz,
  show_in_discover boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not show_in_discover or published is not null)
);
alter table public.uw_cards enable row level security;
revoke all on public.uw_cards from public, anon, authenticated;
-- Owners edit their draft and the display switch; the published snapshot is written only by uw_confirm_card().
grant select, delete on public.uw_cards to authenticated;
grant insert (owner, nickname, places, place_other, languages, language_other, gender, topics, topic_other,
  bio, bio_lang, availability, show_in_discover) on public.uw_cards to authenticated;
-- owner is listed because an upsert sets every sent column; row level security keeps it equal to auth.uid().
grant update (owner, nickname, places, place_other, languages, language_other, gender, topics, topic_other,
  bio, bio_lang, availability, show_in_discover, updated_at) on public.uw_cards to authenticated;

drop policy if exists "Owners read their card" on public.uw_cards;
drop policy if exists "Owners create their card" on public.uw_cards;
drop policy if exists "Owners change their card" on public.uw_cards;
drop policy if exists "Owners delete their card" on public.uw_cards;
create policy "Owners read their card" on public.uw_cards for select to authenticated using (owner = auth.uid());
create policy "Owners create their card" on public.uw_cards for insert to authenticated with check (owner = auth.uid());
create policy "Owners change their card" on public.uw_cards for update to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "Owners delete their card" on public.uw_cards for delete to authenticated using (owner = auth.uid());

create or replace function public.uw_cards_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists uw_cards_touch on public.uw_cards;
create trigger uw_cards_touch before insert or update on public.uw_cards
  for each row execute function public.uw_cards_touch();

-- Confirm: check the required fields of the caller's draft and publish its public fields.
create or replace function public.uw_confirm_card()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  card public.uw_cards%rowtype;
begin
  select * into card from public.uw_cards where owner = auth.uid() for update;
  if not found then
    raise exception 'Save your card first.' using errcode = 'P0001';
  end if;
  if char_length(btrim(card.nickname)) = 0 or cardinality(card.places) = 0
     or cardinality(card.languages) = 0 or card.gender = '' then
    raise exception 'Fill in the required fields first.' using errcode = 'P0001';
  end if;
  update public.uw_cards set
    published = jsonb_build_object(
      'nickname', btrim(card.nickname), 'places', card.places, 'place_other', card.place_other,
      'languages', card.languages, 'language_other', card.language_other,
      'topics', card.topics, 'topic_other', card.topic_other, 'bio', card.bio, 'bio_lang', card.bio_lang),
    published_at = now()
  where owner = card.owner;
  return jsonb_build_object('published', true);
end;
$$;
revoke all on function public.uw_confirm_card() from public, anon;
grant execute on function public.uw_confirm_card() to authenticated;

-- Discover: published fields of shown cards only. Visitors (anon) may browse too.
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
  order by c.published_at desc
  limit 200
$$;
revoke all on function public.uw_discover() from public;
grant execute on function public.uw_discover() to anon, authenticated;
commit;
