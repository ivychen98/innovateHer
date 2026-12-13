[**Try Unburwomen**](https://roaring-baklava-47f6ea.netlify.app/#discover)

# Unburwomen

Unburwomen helps women meet potential podcast collaborators through personal cards. The site includes a local walkthrough and a Supabase-backed demo for two test accounts.

## Run locally

Use Node.js 22 or later. No dependency installation is required.

```sh
npm run dev
```

Open <http://127.0.0.1:5173>. If port 5173 is in use, run `PORT=5175 npm run dev` and open <http://127.0.0.1:5175>.

Run `npm run build` to generate `dist/` and `npm run preview` to preview the build at <http://127.0.0.1:4173>. Run `npm test` to check state transitions, page rendering, and the Supabase client flow.

Browser acceptance (optional, needs `pip install playwright` and `playwright install chromium`), with the site running on port 5199:

```sh
PORT=5199 npm run dev &
python3 scripts/acceptance-local.py   # UW-20 local walkthrough: EN/ZH, desktop and phone
python3 scripts/acceptance-live.py        # two-account demo, member pairs, block and report, recording room (`room` runs only the last)
```

`acceptance-live.py` replaces Supabase with an in-memory copy of the database rules, so it never touches the real project. To check the SQL rules themselves on an in-memory Postgres, run `npm install --no-save @electric-sql/pglite` once, then `node scripts/db-rules.mjs`. Verify the real project by hand with the steps below.

See the [issue backlog](docs/mvp-issues.md) and [version control guide](docs/version-control.md).

Use [Sign in](http://127.0.0.1:5175/#account) to try the member experience, or [Two-account demo](http://127.0.0.1:5175/#live) for the guided A/B walkthrough. These local links use port 5175.

## Local walkthrough

1. Choose a language and open any demo member in **Discover**.
2. Select **Exchange cards**, enter fictional details such as `you@example.com`, preview your card, and send the demo invitation.
3. In the inbox, switch to member B and accept the exchange. Switch back to A and invite B to co-create.
4. On the **Episodes** page, switch to B and accept the invitation. One participant proposes a topic and the other confirms it.
5. Both participants submit an outline. A proposes a time and B accepts it. Both consent to recording before starting the simulated recording.
6. Both participants approve the same version, run the demo review, and publish the demo. A revised version requires fresh approval.

Drafts and activity are stored in the current browser. Reset the walkthrough from **Inbox** or **Episodes**. Use fictional details throughout. The Support page lists 42 crisis and women's support services across the 21 card countries, each with the date it was checked and the source used (see [docs/support-sources.md](docs/support-sources.md)). Cards are shown in their author's own words; they are not translated.

## Two-account hackathon demo with Supabase

### Set up a fresh Supabase project

1. In the Supabase SQL Editor, run the migrations in order: [202612130001_exchange_and_cocreation.sql](supabase/migrations/202612130001_exchange_and_cocreation.sql), then [202612130002_demo_reset.sql](supabase/migrations/202612130002_demo_reset.sql) (adds **Reset demo for both**), then [202612130003_episode_outline_booking.sql](supabase/migrations/202612130003_episode_outline_booking.sql) (outlines and booking, UW-30 and UW-31), then [202612130004_member_cards.sql](supabase/migrations/202612130004_member_cards.sql) (accounts' cards and Discover, UW-23 and UW-24), then [202612130005_member_pairs.sql](supabase/migrations/202612130005_member_pairs.sql) (exchange to booking between any two members), then [202612130006_block_report.sql](supabase/migrations/202612130006_block_report.sql) (block and report, UW-34), then [202612130007_recording_room.sql](supabase/migrations/202612130007_recording_room.sql) (recording room, UW-37 through UW-39), then [202612130008_demo_recording_room.sql](supabase/migrations/202612130008_demo_recording_room.sql) (the same room for the A/B demo). If using a different project, update the project URL and public (publishable) key in [the browser client](src/live-api.js). Never put a service-role key in the browser.
2. In **Authentication → Users**, create and auto-confirm `unburwomen-a@example.com` and `unburwomen-b@example.com`. Set a separate password for each test account. The existing Unburwomen project already has both test accounts.

### Accounts and member cards (UW-21, UW-23, UW-24)

- In **Authentication → Sign In / Providers → Email**, turn **Confirm email** off so a new account can sign in straight away (the hackathon build sends no email). If it stays on, the site asks people to confirm their email before signing in.
- Anyone can select **Sign in → Create account** in the header. The card form then saves to the account (any device). **Confirm my card** publishes the card's public fields; **Show my card in Discover** makes it visible to everyone, including visitors; **Hide from Discover** removes it at once.
- Field visibility follows [the confirmed UW-22 rules](docs/m2-decisions.md): Discover shows nickname, places, languages, topics and introduction. Gender, account email and availability are never shown there. Draft edits stay private until the card is confirmed again.
- Any two registered members can now go through the whole journey from a member's page (`#member/<id>`): send a card exchange request (your own card must be confirmed first; the page links to it and returns afterwards), accept or decline, invite to co-create, agree a topic, start, write outlines and book a time. Either person may send a request or invitation; the other answers it.
- **Inbox** in the header lists every member you have a request, invitation or episode with, and marks the ones that need your reply. Pages update every few seconds.
- A member who sent you a request can be opened by you even if she is not shown in Discover. Availability appears only after the exchange is accepted.
- Judges can try it by creating an account, confirming a card and opening Ivy's card in Discover.

### Hide, block and report (UW-34)

Every card other than your own has a **•••** menu:

- **Hide from my list** removes the card from Discover on this device only. Undo it from **Hidden or blocked** at the bottom of Discover.
- **Block** works both ways: neither member sees the other in Discover, the inbox or on a member page, and neither can send requests or change their shared episode. The blocked member is not told; to her the card is simply unavailable. Blocking needs an account; demo members are blocked on this device only.
- **Report…** asks for a reason (made me uncomfortable, fake or misleading card, asked for private details, something else) and optional details, and can block at the same time. Reports are stored in `uw_reports` for review in the Supabase dashboard. Members can write reports but never read them, so the reported member cannot learn who reported her. One report per member per day is kept.

### Recording room

When both outlines are submitted and both members have confirmed a time, the progress card says so and offers **Go to the recording room**, which jumps to the **Recording room** at the bottom of the member page (and of the A/B demo on `#live`). **Episodes** also lists each member episode with a link to its room:

1. Each member chooses **Agree to record** or **Not this time**. Consent is stored per member in Supabase and is asked again whenever the time changes.
2. Both press **Join voice call**. The browser asks for the microphone. Audio goes directly between the two browsers (WebRTC); only the set-up messages pass through Supabase (`uw_room_send` / `uw_room_poll`, readable only by the two members).
3. **Start recording** is enabled only when both have agreed and the call is connected. Recording starts on both devices; either member can pause, resume or end it. Each device records both voices and keeps its own copy (**Download my recording**, WebM/Opus). Nothing is uploaded.
4. Taking back agreement stops the recording on both devices. If the connection drops, what was already recorded stays on each device. **Just talk, don't record** hides the recording controls.

The call uses a public STUN server and no TURN relay, so a few strict networks (some offices and mobile carriers) may not connect. Add a TURN server to `ICE_SERVERS` in [src/room.js](src/room.js) before a wider launch.

### Run the demo

1. Start the site: `PORT=5175 npm run dev`, then open <http://127.0.0.1:5175/#live> (or **Try the two-account demo** on Discover).
2. Use two separate browser sessions, such as a regular window and a private window (each tab keeps its own sign-in). Sign in as A in one and B in the other. Type the passwords yourself; they are not stored in the project.
3. If an earlier run already finished, select **Reset demo for both** and confirm.
4. Follow the progress bar and the **Next** line. Each page updates every few seconds, so there is no need to reload:
   1. A: **Send card exchange request to B**.
   2. B: the request appears in the on-site inbox → **Accept exchange**.
   3. A: **Invite B to co-create**.
   4. B: **Accept co-creation**.
   5. Either person proposes a topic; the other selects **Confirm this topic** (the proposer cannot confirm her own).
   6. Either person selects **Start co-creating**. After reloading, both see **Co-creation started**.
   7. Each person writes an outline. **Save outline draft** keeps it in her account (any device); the partner sees it only after **Submit outline**. **Edit my outline** reopens it.
   8. Once both outlines are submitted, one person picks a date, time and conversation language and selects **Send booking request**. The other selects **Accept time**. Each sees the time in her own time zone.
   9. Either person can **Cancel booking**. Suggesting a new time always needs the other person to accept again; an answer to an older request is refused.

The Supabase walkthrough covers sign-in, exchange, co-creation, outlines and booking. Both the member recording room and the A/B demo's recording room support a live call and local recording as described above. The local walkthrough simulates recording and publishing. Public publishing is deferred.

Exchange and co-creation notifications appear in the on-site inbox. Test accounts sign in with email and password. Returning to an invitation from an email link (UW-26b) is deferred.


### Review or keep a recording private

Apply [the episode publication migration](supabase/migrations/202612130009_episode_publication.sql) after the recording-room migrations. After stopping a recording, download a private copy or submit a version for joint review. Shared review accepts WebM and M4A up to 25 MB. Both collaborators can listen to the same upload. Replacing it clears both approvals.

Select **Agree to publish this version** on both accounts. Either collaborator can then select **Publish publicly** and share the episode link. **Keep my copy private** leaves the local copy on the device and clears the current user's approval if a shared version exists. Download private recordings before closing or reloading the page.
