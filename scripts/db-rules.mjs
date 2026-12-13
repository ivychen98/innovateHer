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
insert into auth.users (email, email_confirmed_at) values ('unburwomen-a@example.com', now()), ('unburwomen-b@example.com', now()), ('someone@example.com', now()), ('ivy@example.com', now()), ('mia@example.com', now());
`)
const m = 'supabase/migrations/'
for (const f of ['202612130001_exchange_and_cocreation.sql','202612130002_demo_reset.sql','202612130003_episode_outline_booking.sql','202612130004_member_cards.sql'])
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
