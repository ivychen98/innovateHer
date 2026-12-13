// Checks the database rules of the two-account demo (UW-29 to UW-31) on an in-memory Postgres.
// Needs PGlite once: npm install --no-save @electric-sql/pglite   then: node scripts/db-rules.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const db = new PGlite()
await db.exec(`
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon; create role authenticated;
grant usage on schema public, auth to anon, authenticated;
grant select on auth.users to authenticated;
insert into auth.users (email, email_confirmed_at) values ('unburwomen-a@example.com', now()), ('unburwomen-b@example.com', now()), ('someone@example.com', now()), ('ivy@example.com', now()), ('mia@example.com', now()), ('judge@example.com', now()), ('eve@example.com', now()), ('shy@example.com', now());
`)
const m = 'supabase/migrations/'
for (const f of ['202612130001_exchange_and_cocreation.sql','202612130002_demo_reset.sql','202612130003_episode_outline_booking.sql','202612130004_member_cards.sql','202612130005_member_pairs.sql'])
  await db.exec(readFileSync(new URL('../' + m + f, import.meta.url), 'utf8'))
const ids = Object.fromEntries((await db.query(`select email, id from auth.users`)).rows.map(r => [r.email.startsWith('unburwomen-') ? r.email.split('-')[1][0].toUpperCase() : r.email.startsWith('someone') ? 'X' : r.email.split('@')[0], r.id]))
async function rows(who, sql, params = []) {
  await db.exec(`reset role`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [who ? ids[who] : ''])
  await db.exec(`set role ${who ? 'authenticated' : 'anon'}`)
  try { return (await db.query(sql, params)).rows } catch (e) { return { error: e.message } } finally { await db.exec('reset role') }
}
const as = async (who, sql, params) => { const r = await rows(who, sql, params); return r.error ? r : r[0] }
const flow = (who, a, topic=null, exp=null) => as(who, `select public.uw_hackathon_action($1,$2,$3) r`, [a, topic, exp]).then(r => r.r ?? r)
const ep = (who, a, o = {}) => as(who, `select public.uw_episode_action($1,$2,$3,$4,$5,$6) r`, [a, o.body ?? null, o.at ?? null, o.lang ?? null, o.zone ?? null, o.v ?? null]).then(r => r.r ?? r)
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) }

ok((await ep('A','save-outline',{body:'x'})).error?.includes('Start co-creating'), 'outline refused before co-creation starts')
await flow('A','send-exchange'); await flow('B','accept-exchange'); await flow('A','invite'); await flow('B','accept-invite')
await flow('B','propose-topic','Work',null); await flow('A','confirm-topic',null,'Work'); await flow('A','start')
ok((await ep('X','read')).error?.includes('Access denied'), 'third account refused')
ok((await as('X', `select count(*) from public.uw_hackathon_episode`)).error, 'table not readable directly')
let a = await ep('A','save-outline',{body:'A draft', zone:'Australia/Melbourne'})
ok(a.myOutline === 'A draft' && !a.mySubmitted, 'A saves draft')
let b = await ep('B','read',{zone:'Asia/Seoul'})
ok(b.partnerOutline === null && !b.partnerSubmitted && b.partnerZone === 'Australia/Melbourne', 'B cannot see A draft; sees zone')
ok((await ep('A','submit-outline',{body:'   '})).error, 'empty outline cannot be submitted')
a = await ep('A','submit-outline',{body:'A final'}); ok(a.mySubmitted, 'A submits')
ok((await ep('A','save-outline',{body:'sneaky'})).error, 'submitted outline locked until reopened')
b = await ep('B','read'); ok(b.partnerOutline === 'A final' && b.partnerSubmitted, 'B sees A submitted outline')
b = await ep('B','submit-outline',{body:'B final'}); ok(b.partnerSubmitted && b.mySubmitted, 'both submitted')
a = await ep('A','reopen-outline'); ok(!a.mySubmitted && a.myOutline === 'A final', 'A reopens own outline')
b = await ep('B','read'); ok(b.partnerOutline === null, 'reopened outline hidden again'); await ep('A','submit-outline',{body:'A final 2'})
const soon = new Date(Date.now() + 864e5).toISOString(), later = new Date(Date.now() + 2*864e5).toISOString()
ok((await ep('A','propose-time',{at:new Date(Date.now()-1000).toISOString(), lang:'en'})).error, 'past time refused')
a = await ep('A','propose-time',{at:soon, lang:'en'}); ok(a.booking.status === 'pending' && a.booking.mine && a.booking.version === 1, 'A proposes (31a)')
ok((await ep('A','accept-time',{v:1})).error, 'proposer cannot accept her own time')
ok((await ep('B','accept-time',{v:0})).error, 'stale version refused')
b = await ep('B','accept-time',{v:1}); ok(b.booking.status === 'accepted', 'B confirms (31a)')
a = await ep('A','propose-time',{at:later, lang:'ko'}); ok(a.booking.status === 'pending' && a.booking.version === 2, 'reschedule needs confirmation again (31c)')
ok((await ep('B','accept-time',{v:1})).error, 'old confirmation cannot be reused (31c)')
b = await ep('B','accept-time',{v:2}); ok(b.booking.status === 'accepted' && b.booking.language === 'ko', 'new time confirmed (31c)')
b = await ep('B','cancel-time'); ok(b.booking.status === 'cancelled' && b.booking.version === 3, 'B cancels (31b)')
a = await ep('A','read'); ok(a.booking.status === 'cancelled', 'A sees cancellation (31b)')
ok((await ep('A','accept-time',{v:3})).error, 'cancelled time cannot be accepted')
await flow('A','reset'); a = await ep('A','reset'); a = await ep('A','read'); ok(a.started === false, 'reset clears episode')

// UW-21/23/24/32a: member cards
const disc = who => rows(who, `select * from public.uw_discover()`)

ok(!(await rows('ivy', `insert into public.uw_cards (nickname) values ('Ivy')`)).error, 'Ivy saves a draft')
ok(!(await rows('ivy', `insert into public.uw_cards (owner, nickname) values ($1, 'Ivy') on conflict (owner) do update set owner = excluded.owner, nickname = excluded.nickname`, [ids.ivy])).error, 'Ivy saves again with an upsert, as the site does')
ok((await rows('ivy', `update public.uw_cards set owner = $1`, [ids.mia])).error, 'cannot hand the card to someone else')
ok((await rows('ivy', `insert into public.uw_cards (owner, nickname) values ($1, 'Fake')`, [ids.mia])).error, 'cannot create a card for someone else')
ok((await rows('ivy', `update public.uw_cards set published = '{}'::jsonb`)).error, 'cannot write the published snapshot directly')
ok((await rows('mia', `select * from public.uw_cards`)).length === 0, 'Mia cannot read Ivy’s draft')
ok((await rows(null, `select * from public.uw_cards`)).error, 'visitors cannot read cards table')
ok((await rows('ivy', `select public.uw_confirm_card()`)).error?.includes('required'), 'confirm refused until required fields are filled')
ok((await rows('ivy', `update public.uw_cards set show_in_discover = true`)).error, 'cannot show before confirming')
await rows('ivy', `update public.uw_cards set places = '{au,cn}', languages = '{en,zh}', gender = 'woman', topics = '{work}', bio = 'Hi', availability = 'Weekends'`)
ok(!(await rows('ivy', `select public.uw_confirm_card()`)).error, 'Ivy confirms')
ok((await disc(null)).length === 0, 'confirmed but not shown: not in Discover')
await rows('ivy', `update public.uw_cards set show_in_discover = true`)
let d = await disc(null)
ok(d.length === 1 && d[0].card.nickname === 'Ivy' && !d[0].mine, 'visitor sees Ivy in Discover')
ok(!JSON.stringify(d).includes('Weekends') && !JSON.stringify(d).includes('woman'), 'Discover hides availability and gender')
ok((await disc('ivy'))[0].mine === true, 'Ivy sees her own card marked as hers')
await rows('ivy', `update public.uw_cards set nickname = 'Ivy draft edit'`)
ok((await disc('mia'))[0].card.nickname === 'Ivy', 'draft edits are not public until confirmed again')
await rows('ivy', `select public.uw_confirm_card()`)
ok((await disc('mia'))[0].card.nickname === 'Ivy draft edit', 'reconfirm publishes the edit')
await rows('ivy', `update public.uw_cards set show_in_discover = false`)
ok((await disc('mia')).length === 0, 'hiding removes the card from Discover at once (UW-32a)')
ok((await rows('mia', `update public.uw_cards set show_in_discover = true where owner = $1 returning owner`, [ids.ivy])).length === 0, 'Mia cannot change Ivy’s card')
ok(!(await rows('ivy', `delete from public.uw_cards`)).error && (await rows('ivy', `select * from public.uw_cards`)).length === 0, 'Ivy can delete her card')

// UW-09b to UW-31 between any two members
{
const act = (who, partner, a, topic = null, exp = null) => rows(who, `select public.uw_pair_action($1,$2,$3,$4) r`, [ids[partner], a, topic, exp]).then(r => r.error ? r : r[0].r)
const ep = (who, partner, a, o = {}) => rows(who, `select public.uw_pair_episode($1,$2,$3,$4,$5,$6,$7) r`, [ids[partner], a, o.body ?? null, o.at ?? null, o.lang ?? null, o.zone ?? null, o.v ?? null]).then(r => r.error ? r : r[0].r)
const card = async (who, show) => {
  await rows(who, `insert into public.uw_cards (nickname, places, languages, gender, availability) values ($1, '{au}', '{en}', 'woman', 'Weekends')`, [who])
  await rows(who, `select public.uw_confirm_card()`)
  if (show) await rows(who, `update public.uw_cards set show_in_discover = true`)
}
await rows('ivy', `delete from public.uw_cards`)
await card('ivy', true); await card('shy', false)
await rows('judge', `insert into public.uw_cards (nickname) values ('Judge')`)

ok((await act(null, 'ivy', 'read')).error, 'visitors cannot use pair actions')
ok((await act('judge', 'judge', 'read')).error, 'cannot pair with yourself')
ok((await act('judge', 'shy', 'read')).error?.includes('available'), 'hidden card cannot be opened')
let j = await act('judge', 'ivy', 'read')
ok(j.exchange === 'none' && j.partner.nickname === 'ivy' && !('availability' in j.partner) && !j.myCardReady, 'judge sees Ivy public card, no availability')
ok((await act('judge', 'ivy', 'send-exchange')).error?.includes('card_required'), 'sending needs your own confirmed card (UW-09)')
ok((await act('judge', 'shy', 'send-exchange')).error, 'cannot request a hidden member')
await rows('judge', `update public.uw_cards set places='{cn}', languages='{zh}', gender='woman', availability='Evenings'`); await rows('judge', `select public.uw_confirm_card()`)
j = await act('judge', 'ivy', 'send-exchange'); ok(j.exchange === 'pending' && j.exchangeMine, 'judge sends request (UW-09b)')
ok((await act('judge', 'ivy', 'send-exchange')).error, 'duplicate request refused')
let i = await act('ivy', 'judge', 'read'); ok(i.exchange === 'pending' && !i.exchangeMine && i.partner?.nickname === 'Judge' && !('availability' in i.partner), 'Ivy sees request and judge card although judge is not shown (UW-10)')
ok((await act('judge', 'ivy', 'accept-exchange')).error, 'sender cannot accept her own request')
ok((await act('eve', 'judge', 'read')).error, 'third person cannot open a hidden card')
i = await act('ivy', 'judge', 'accept-exchange'); ok(i.exchange === 'accepted' && i.partner.availability === 'Evenings', 'accepted: availability now visible (UW-22)')
ok((await act('judge', 'ivy', 'decline-exchange')).error, 'late answer after accept is refused (UW-27b)')
let inbox = await rows('ivy', `select * from public.uw_my_pairs()`)
ok(inbox.length === 1 && inbox[0].nickname === 'Judge' && !inbox[0].waiting_on_me, 'Ivy inbox lists Judge')
i = await act('ivy', 'judge', 'invite'); ok(i.invite === 'pending' && i.inviteMine, 'either can invite: Ivy invites (UW-29)')
inbox = await rows('judge', `select * from public.uw_my_pairs()`); ok(inbox[0].waiting_on_me, 'judge inbox shows invite waiting')
ok((await act('ivy', 'judge', 'accept-invite')).error, 'inviter cannot accept')
j = await act('judge', 'ivy', 'accept-invite'); ok(j.invite === 'accepted', 'judge accepts')
j = await act('judge', 'ivy', 'propose-topic', 'First jobs', null); ok(j.topic === 'First jobs' && j.myProposal, 'judge proposes')
ok((await act('judge', 'ivy', 'confirm-topic', null, 'First jobs')).error, 'proposer cannot confirm')
ok((await act('ivy', 'judge', 'confirm-topic', null, 'Old topic')).error, 'confirming a stale topic is refused')
i = await act('ivy', 'judge', 'confirm-topic', null, 'First jobs'); ok(i.confirmed, 'Ivy confirms')
ok((await ep('ivy', 'judge', 'save-outline', { body: 'x' })).error, 'outlines need start')
i = await act('ivy', 'judge', 'start'); ok(i.started, 'started')
let e = await ep('ivy', 'judge', 'save-outline', { body: 'Ivy draft' }); ok(e.myOutline === 'Ivy draft', 'Ivy saves outline')
e = await ep('judge', 'ivy', 'read'); ok(e.partnerOutline === null, 'draft private')
await ep('ivy', 'judge', 'submit-outline', { body: 'Ivy final' }); e = await ep('judge', 'ivy', 'read'); ok(e.partnerOutline === 'Ivy final', 'submitted visible')
ok((await ep('eve', 'ivy', 'read')).started === false, 'outsider gets nothing from episode')
const soon = new Date(Date.now() + 864e5).toISOString()
e = await ep('judge', 'ivy', 'propose-time', { at: soon, lang: 'zh' }); ok(e.booking.version === 1, 'judge proposes time')
ok((await ep('ivy', 'judge', 'accept-time', { v: 0 })).error, 'stale booking answer refused')
e = await ep('ivy', 'judge', 'accept-time', { v: 1 }); ok(e.booking.status === 'accepted', 'Ivy accepts time')
await rows('ivy', `update public.uw_cards set show_in_discover = false`)
ok((await act('judge', 'ivy', 'read')).partner?.nickname === 'ivy', 'exchanged partner still sees card after hiding from Discover')
ok((await act('eve', 'ivy', 'read')).error, 'others cannot open the hidden card')
ok((await rows('judge', `select * from public.uw_pairs`)).error, 'pairs table not readable directly')
}
