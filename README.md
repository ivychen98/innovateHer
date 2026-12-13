# Unburwomen

Unburwomen helps women meet potential podcast collaborators through personal cards. The site includes a local walkthrough and a Supabase-backed demo for two test accounts.

## Run locally

Use Node.js 22 or later. No dependency installation is required.

```sh
npm run dev
```

Open <http://127.0.0.1:5173>. If port 5173 is in use, run `PORT=5175 npm run dev` and open <http://127.0.0.1:5175>.

Run `npm run build` to generate `dist/` and `npm run preview` to preview the build at <http://127.0.0.1:4173>. Run `npm test` to check state transitions, page rendering, and the Supabase client flow. UW-20 desktop and mobile browser acceptance testing is still pending.

See the [issue backlog](docs/mvp-issues.md) and [version control guide](docs/version-control.md).

## Local walkthrough

1. Choose a language and open any demo member in **Discover**.
2. Select **Exchange cards**, enter fictional details such as `you@example.com`, preview your card, and send the demo invitation.
3. In the inbox, switch to member B and accept the exchange. Switch back to A and invite B to co-create.
4. On the **Episodes** page, switch to B and accept the invitation. One participant proposes a topic and the other confirms it.
5. Both participants submit an outline. A proposes a time and B accepts it. Both consent to recording before starting the simulated recording.
6. Both participants approve the same version, run the demo review, and publish the demo. A revised version requires fresh approval.

Drafts and activity are stored in the current browser. Reset the walkthrough from **Inbox** or **Episodes**. Use fictional details throughout. The support directory displays an empty state until resources are verified.

## Two-account hackathon demo with Supabase

### Set up a fresh Supabase project

1. Apply [the Supabase migration](supabase/migrations/202612130001_exchange_and_cocreation.sql). If using a different project, update the project URL and public key in [the browser client](src/live-api.js).
2. In **Authentication → Users**, create and auto-confirm `unburwomen-a@example.com` and `unburwomen-b@example.com`. Set a separate password for each test account. The existing Unburwomen project already has the migration and both test accounts.

### Run the demo

1. Open **Two-account demo** (`/#live`) in two separate browser sessions, such as a regular window and a private window. Sign in as A in one session and B in the other.
2. A sends a card exchange request. B selects **Refresh inbox** and accepts it.
3. A selects **Invite B to co-create**. B refreshes the inbox and accepts the invitation.
4. One participant proposes a topic. The other refreshes and selects **Confirm this topic**.
5. Either participant selects **Start co-creating**. After refreshing, both see **Co-creation started**.

Exchange and co-creation notifications appear in the on-site inbox. Test accounts sign in with email and password. Returning to an invitation from an email link (UW-26b) is deferred.
