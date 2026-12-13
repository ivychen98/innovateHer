"""Browser acceptance for the two-account demo (UW-29) without touching the real project.

Runs the site with A and B in two separate browser contexts. Supabase is replaced by an
in-memory copy of uw_hackathon_action (same rules as the migration), so this checks the
pages, not the database. Usage: PORT=5199 npm run dev & python3 scripts/acceptance-live.py
Needs: pip install playwright && playwright install chromium
"""
import json, os, re, sys
from playwright.sync_api import sync_playwright, expect

URL = f"http://127.0.0.1:{os.environ.get('PORT', '5199')}/"
USERS = {"unburwomen-a@example.com": "A", "unburwomen-b@example.com": "B", "someone@example.com": "X"}
PASSWORD = "local-fake-password"  # only accepted by this fake backend


def fresh():
    return {"exchange": "none", "invite": "none", "topic": None, "by": None, "confirmed": False, "started": False}


flow = fresh()


def fresh_episode():
    return {"outline": {"A": "", "B": ""}, "submitted": {"A": False, "B": False}, "zone": {"A": None, "B": None},
            "at": None, "language": None, "by": None, "status": "none", "version": 0}


episode = fresh_episode()


def episode_action(who, act, p):
    """In-memory copy of uw_episode_action (migration 202612130003)."""
    global episode
    if who not in ("A", "B"):
        return 403, {"code": "42501", "message": "Access denied"}
    if act == "reset":
        episode = fresh_episode()
        return 200, {"ready": True, "started": False}
    if not flow["started"]:
        if act != "read":
            return 400, {"code": "P0001", "message": "Start co-creating first."}
        return 200, {"ready": True, "started": False}
    e, other = episode, "B" if who == "A" else "A"
    if p.get("zone"): e["zone"][who] = p["zone"]
    body = p.get("body") or ""
    v = e["version"]
    if act == "read": pass
    elif act == "save-outline" and not e["submitted"][who]: e["outline"][who] = body
    elif act == "submit-outline" and not e["submitted"][who] and body.strip(): e["outline"][who], e["submitted"][who] = body, True
    elif act == "reopen-outline" and e["submitted"][who]: e["submitted"][who] = False
    elif act == "propose-time" and p.get("at") and p.get("talk_language"):
        e.update(at=p["at"], language=p["talk_language"], by=who, status="pending", version=v + 1)
    elif act in ("accept-time", "decline-time") and e["status"] == "pending" and e["by"] != who and p.get("expected_version") == v:
        e["status"] = "accepted" if act == "accept-time" else "declined"
    elif act == "cancel-time" and (e["status"] == "accepted" or (e["status"] == "pending" and e["by"] == who)):
        e.update(status="cancelled", version=v + 1)
    else:
        return 400, {"code": "P0001", "message": "The action is unavailable. Refresh and try again."}
    return 200, {"ready": True, "started": True, "isA": who == "A", "myOutline": e["outline"][who],
                 "mySubmitted": e["submitted"][who], "partnerSubmitted": e["submitted"][other],
                 "partnerOutline": e["outline"][other] if e["submitted"][other] else None,
                 "myZone": e["zone"][who], "partnerZone": e["zone"][other],
                 "booking": {"at": e["at"], "language": e["language"], "status": e["status"], "mine": e["by"] == who, "version": e["version"]}}


def action(who, act, proposed, expected):
    if who not in ("A", "B"):
        return 403, {"code": "42501", "message": "Access denied"}
    f, a = flow, who == "A"
    clean = (proposed or "").strip()
    ok = True
    if act == "read": pass
    elif act == "send-exchange" and a and f["exchange"] in ("none", "declined", "withdrawn"): f["exchange"] = "pending"
    elif act == "accept-exchange" and not a and f["exchange"] == "pending": f["exchange"] = "accepted"
    elif act == "decline-exchange" and not a and f["exchange"] == "pending": f["exchange"] = "declined"
    elif act == "withdraw-exchange" and a and f["exchange"] == "pending": f["exchange"] = "withdrawn"
    elif act == "invite" and a and f["exchange"] == "accepted" and f["invite"] in ("none", "declined"): f["invite"] = "pending"
    elif act == "accept-invite" and not a and f["invite"] == "pending": f["invite"] = "accepted"
    elif act == "decline-invite" and not a and f["invite"] == "pending": f["invite"] = "declined"
    elif act == "propose-topic" and f["invite"] == "accepted" and not f["confirmed"] and 1 <= len(clean) <= 100 and expected == f["topic"]:
        f["topic"], f["by"] = clean, who
    elif act == "confirm-topic" and f["invite"] == "accepted" and not f["confirmed"] and f["topic"] == expected and f["by"] != who:
        f["confirmed"] = True
    elif act == "start" and f["confirmed"] and not f["started"]: f["started"] = True
    elif act == "reset": f.update(fresh())
    else: ok = False
    if not ok:
        return 400, {"code": "P0001", "message": "The action is unavailable. Refresh and try again."}
    return 200, {"ready": True, "isA": a, "exchange": f["exchange"], "invite": f["invite"], "topic": f["topic"],
                 "myProposal": f["by"] == who, "confirmed": f["confirmed"], "started": f["started"]}


# Registered members (UW-21) and their cards (UW-23/24), as migration 202612130004 stores them.
accounts, cards = {}, {}


pairs = {}


blocks, reports = set(), []
signals = []


def room_pair(me, partner):
    p = pairs.get(frozenset((me, partner)))
    if not me or not partner or blocked(me, partner):
        return None, (400, {"code": "P0002", "message": "This card isn't available."})
    if not p or not p["started"] or p["ep"]["status"] != "accepted" or not all(p["ep"]["submitted"].values()):
        return None, (400, {"code": "P0001", "message": "room_closed"})
    return p, None


def room_action(me, partner, act):
    p, problem = room_pair(me, partner)
    if problem:
        return (200, {"open": False}) if act == "read" and problem[1]["code"] == "P0001" else problem
    consent = p.setdefault("consent", {})
    if act in ("agree", "decline", "withdraw"):
        consent[me] = {"agree": "agree", "decline": "decline", "withdraw": "pending"}[act]
        if consent[me] != "agree":
            signals.append({"id": len(signals) + 1, "key": frozenset((me, partner)), "sender": me, "kind": "rec-stop", "payload": ""})
    elif act != "read":
        return 400, {"code": "P0001", "message": "The action is unavailable. Refresh and try again."}
    return 200, {"open": True, "myConsent": consent.get(me, "pending"), "partnerConsent": consent.get(partner, "pending"),
                 "caller": me == min(me, partner), "cursor": len(signals)}


def demo_room(who, act):
    e = episode
    if who not in ("A", "B"): return 403, {"code": "42501", "message": "Access denied"}
    if not flow["started"] or e["status"] != "accepted" or not all(e["submitted"].values()):
        return (200, {"open": False}) if act == "read" else (400, {"code": "P0001", "message": "room_closed"})
    consent = e.setdefault("consent", {})
    if act in ("agree", "decline", "withdraw"):
        consent[who] = {"agree": "agree", "decline": "decline", "withdraw": "pending"}[act]
    other = "B" if who == "A" else "A"
    return 200, {"open": True, "myConsent": consent.get(who, "pending"), "partnerConsent": consent.get(other, "pending"),
                 "caller": who == "A", "cursor": 0}


def room_send(me, partner, kind, payload):
    p, problem = room_pair(me, partner)
    if problem: return problem
    consent = p.get("consent", {})
    if kind == "rec-start" and not (consent.get(me) == "agree" and consent.get(partner) == "agree"):
        return 400, {"code": "P0001", "message": "consent_needed"}
    signals.append({"id": len(signals) + 1, "key": frozenset((me, partner)), "sender": me, "kind": kind, "payload": payload or ""})
    return 200, len(signals)


def room_poll(me, partner, after):
    p, problem = room_pair(me, partner)
    if problem: return problem
    key = frozenset((me, partner))
    return 200, [{"id": m["id"], "kind": m["kind"], "payload": m["payload"]} for m in signals
                 if m["key"] == key and m["sender"] == partner and m["id"] > (after or 0)][:50]


def fresh_accounts():
    accounts.clear(); cards.clear(); pairs.clear(); blocks.clear(); reports.clear(); signals.clear()


def blocked(a, b):
    return (a, b) in blocks or (b, a) in blocks


def partner_card(partner, exchange):
    row = cards.get(partner)
    if not row or not row["published"]:
        return None
    if exchange == "accepted":
        return {**row["published"], "availability": row["availability"]}
    return row["published"] if row["show_in_discover"] or exchange == "pending" else None


def pair_action(me, partner, act, topic, expected):
    """In-memory copy of uw_pair_action (migration 202612130005)."""
    key = frozenset((me, partner))
    mine_ready = bool(cards.get(me, {}).get("published"))
    shown = bool(cards.get(partner, {}).get("show_in_discover"))
    p = pairs.get(key)
    if act == "read":
        if not p and not shown:
            return 400, {"code": "P0002", "message": "This card isn't available."}
        p = p or {"exchange": "none", "ex_by": None, "invite": "none", "in_by": None, "topic": None, "by": None, "confirmed": False, "started": False}
    else:
        if not p and not shown:
            return 400, {"code": "P0002", "message": "This card isn't available."}
        p = pairs.setdefault(key, {"exchange": "none", "ex_by": None, "invite": "none", "in_by": None, "topic": None, "by": None,
                                   "confirmed": False, "started": False, "ep": fresh_episode(), "updated": 0})
        clean = (topic or "").strip()
        if act == "send-exchange" and p["exchange"] in ("none", "declined", "withdrawn"):
            if not mine_ready: return 400, {"code": "P0001", "message": "card_required"}
            p.update(exchange="pending", ex_by=me)
        elif act in ("accept-exchange", "decline-exchange") and p["exchange"] == "pending" and p["ex_by"] != me:
            if act == "accept-exchange" and not mine_ready: return 400, {"code": "P0001", "message": "card_required"}
            p["exchange"] = "accepted" if act == "accept-exchange" else "declined"
        elif act == "withdraw-exchange" and p["exchange"] == "pending" and p["ex_by"] == me: p["exchange"] = "withdrawn"
        elif act == "invite" and p["exchange"] == "accepted" and p["invite"] in ("none", "declined"): p.update(invite="pending", in_by=me)
        elif act in ("accept-invite", "decline-invite") and p["invite"] == "pending" and p["in_by"] != me:
            p["invite"] = "accepted" if act == "accept-invite" else "declined"
        elif act == "propose-topic" and p["invite"] == "accepted" and not p["confirmed"] and 1 <= len(clean) <= 100 and expected == p["topic"]:
            p.update(topic=clean, by=me)
        elif act == "confirm-topic" and p["invite"] == "accepted" and not p["confirmed"] and p["topic"] == expected and p["by"] != me:
            p["confirmed"] = True
        elif act == "start" and p["confirmed"] and not p["started"]: p["started"] = True
        else: return 400, {"code": "P0001", "message": "The action is unavailable. Refresh and try again."}
        p["updated"] = len(pairs) + sum(1 for _ in pairs)
    return 200, {"ready": True, "exchange": p["exchange"], "exchangeMine": p["ex_by"] == me, "invite": p["invite"],
                 "inviteMine": p["in_by"] == me, "topic": p["topic"], "myProposal": p["by"] == me, "confirmed": p["confirmed"],
                 "started": p["started"], "myCardReady": mine_ready, "partner": partner_card(partner, p["exchange"])}


def pair_episode(me, partner, act, body):
    global flow, episode
    p = pairs.get(frozenset((me, partner)))
    if not p or not p["started"]:
        if act != "read": return 400, {"code": "P0001", "message": "Start co-creating first."}
        return 200, {"ready": True, "started": False}
    saved_flow, saved_ep = flow, episode
    # Reuse the demo's episode rules with this pair's state, mapping the two members to A and B.
    low = min(me, partner)
    flow, episode = {"started": True}, p["ep"]
    status, data = episode_action("A" if me == low else "B", act, body)
    p["ep"] = episode
    flow, episode = saved_flow, saved_ep
    return status, data


def publish(row):
    return {k: row[k] for k in ("nickname", "places", "place_other", "languages", "language_other", "topics", "topic_other", "bio", "bio_lang")}


def fake_supabase(route):
    req = route.request
    body = json.loads(req.post_data or "null") or {}
    who = (req.headers.get("authorization") or "").replace("Bearer tok-", "")
    if "grant_type=password" in req.url:
        email = body.get("email")
        if email in USERS and body.get("password") == PASSWORD:
            return route.fulfill(status=200, json={"access_token": "tok-" + USERS[email], "refresh_token": "r",
                                                   "expires_in": 3600, "user": {"email": email, "id": USERS[email]}})
        if email in accounts and accounts[email]["password"] == body.get("password"):
            uid = accounts[email]["id"]
            return route.fulfill(status=200, json={"access_token": "tok-" + uid, "refresh_token": "r", "expires_in": 3600, "user": {"email": email, "id": uid}})
        return route.fulfill(status=400, json={"error_code": "invalid_credentials", "msg": "Invalid login credentials"})
    if req.url.endswith("/auth/v1/signup"):
        email, password = body.get("email"), body.get("password") or ""
        if email in accounts or email in USERS:
            return route.fulfill(status=422, json={"error_code": "user_already_exists", "msg": "User already registered"})
        if len(password) < 6:
            return route.fulfill(status=422, json={"error_code": "weak_password", "msg": "Password should be at least 6 characters"})
        uid = "u%d" % (len(accounts) + 1)
        accounts[email] = {"password": password, "id": uid}
        return route.fulfill(status=200, json={"access_token": "tok-" + uid, "refresh_token": "r", "expires_in": 3600, "user": {"email": email, "id": uid}})
    if "/rest/v1/uw_cards" in req.url:
        if not who:
            return route.fulfill(status=401, json={"message": "JWT required"})
        if req.method == "GET":
            row = cards.get(who)
            return route.fulfill(status=200, json=[row] if row else [])
        if req.method == "POST":
            if body.get("owner") != who:
                return route.fulfill(status=403, json={"code": "42501", "message": "new row violates row-level security policy"})
            row = cards.setdefault(who, {"published": None, "show_in_discover": False})
            row.update({k: v for k, v in body.items() if k != "owner"}, owner=who, updated_at="now")
            return route.fulfill(status=201, body="")
        if req.method == "PATCH":
            row = cards.get(who)
            if body.get("show_in_discover") and not (row and row["published"]):
                return route.fulfill(status=400, json={"code": "23514", "message": "check constraint"})
            if row: row.update(body)
            return route.fulfill(status=204, body="")
    if "/rpc/uw_confirm_card" in req.url:
        row = cards.get(who)
        if not row or not (row["nickname"].strip() and row["places"] and row["languages"] and row["gender"]):
            return route.fulfill(status=400, json={"code": "P0001", "message": "Fill in the required fields first."})
        row["published"] = publish(row)
        return route.fulfill(status=200, json={"published": True})
    if "/rpc/uw_block" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        (blocks.add if body.get("block", True) else blocks.discard)((who, body.get("partner")))
        return route.fulfill(status=200, json=body.get("block", True))
    if "/rpc/uw_report" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        if body.get("reason") not in ("uncomfortable", "fake", "private", "other"):
            return route.fulfill(status=400, json={"code": "P0001", "message": "Choose a reason."})
        reports.append((who, body.get("partner"), body.get("reason"), body.get("details")))
        if body.get("also_block"): blocks.add((who, body.get("partner")))
        return route.fulfill(status=200, json=True)
    if "/rpc/uw_demo_room_poll" in req.url:
        return route.fulfill(status=200, json=[])
    if "/rpc/uw_demo_room_send" in req.url:
        return route.fulfill(status=200, json=1)
    if "/rpc/uw_demo_room" in req.url:
        status, data = demo_room(who, body.get("action", "read"))
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_pair_room" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        status, data = room_action(who, body.get("partner"), body.get("action", "read"))
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_room_send" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        status, data = room_send(who, body.get("partner"), body.get("kind"), body.get("payload"))
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_room_poll" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        status, data = room_poll(who, body.get("partner"), body.get("after"))
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_my_blocks" in req.url:
        return route.fulfill(status=200, json=[{"partner": b, "nickname": (cards.get(b, {}).get("published") or {}).get("nickname", "")}
                                              for a, b in blocks if a == who])
    if ("/rpc/uw_pair_action" in req.url or "/rpc/uw_pair_episode" in req.url) and who and blocked(who, body.get("partner")):
        return route.fulfill(status=400, json={"code": "P0002", "message": "This card isn't available."})
    if "/rpc/uw_pair_action" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        status, data = pair_action(who, body.get("partner"), body.get("action"), body.get("proposed_topic"), body.get("expected_topic"))
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_pair_episode" in req.url:
        if not who: return route.fulfill(status=401, json={"message": "JWT required"})
        status, data = pair_episode(who, body.get("partner"), body.get("action"), body)
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_my_pairs" in req.url:
        out = []
        for key, p in pairs.items():
            if who in key and p["exchange"] != "none" and not blocked(*key):
                other = next(iter(key - {who}))
                waiting = (p["exchange"] == "pending" and p["ex_by"] != who) or (p["invite"] == "pending" and p["in_by"] != who) \
                    or (p["invite"] == "accepted" and not p["confirmed"] and p["topic"] and p["by"] != who)
                out.append({"partner": other, "nickname": (cards.get(other, {}).get("published") or {}).get("nickname", ""),
                            "exchange": p["exchange"], "invite": p["invite"], "started": p["started"],
                            "booking": p["ep"]["status"], "waiting_on_me": bool(waiting)})
        return route.fulfill(status=200, json=out)
    if "/rpc/uw_discover" in req.url:
        return route.fulfill(status=200, json=[{"id": uid, "card": row["published"], "mine": uid == who}
                                              for uid, row in cards.items() if row["show_in_discover"] and row["published"] and not (who and blocked(who, uid))])
    if req.url.endswith("/auth/v1/logout?scope=local"):
        return route.fulfill(status=204, body="")
    if "/rpc/uw_episode_action" in req.url:
        who = (req.headers.get("authorization") or "").replace("Bearer tok-", "")
        status, data = episode_action(who, body.get("action"), body)
        return route.fulfill(status=status, json=data)
    if "/rpc/uw_hackathon_action" in req.url:
        who = (req.headers.get("authorization") or "").replace("Bearer tok-", "")
        status, data = action(who, body.get("action"), body.get("proposed_topic"), body.get("expected_topic"))
        return route.fulfill(status=status, json=data)
    route.fulfill(status=404, body="")


def session(browser, lang, viewport, mobile):
    ctx = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
    ctx.add_init_script(f"localStorage.setItem('uw-language','{lang}')")
    ctx.route(re.compile(r"https://esnwaeenjgxweysjnezi\.supabase\.co/.*"), fake_supabase)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return page, errors


def sign_in(page, email, password=PASSWORD):
    page.goto(URL + "#live")
    page.locator("#live-login input[name=email]").fill(email)
    page.locator("#live-login input[name=password]").fill(password)
    page.locator("#live-login button").click()


def run(lang, viewport, mobile):
    global flow, episode
    flow, episode = fresh(), fresh_episode()
    T = (lambda en, zh: zh) if lang == "zh" else (lambda en, zh: en)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        a, ea = session(browser, lang, viewport, mobile)
        b, eb = session(browser, lang, viewport, mobile)
        x, _ = session(browser, lang, viewport, mobile)
        btn = lambda page, en, zh: page.get_by_role("button", name=T(en, zh), exact=True)
        # Discover links to the demo
        a.goto(URL + "#discover")
        a.get_by_role("link", name=T("Try the two-account demo", "体验双账号演示")).click()
        expect(a.get_by_role("heading", name=T("Two-account demo", "双账号演示"))).to_be_visible()
        # Wrong password gives a readable message
        sign_in(a, "unburwomen-a@example.com", "wrong")
        expect(a.get_by_role("alert")).to_contain_text(T("Could not sign in", "登录失败"))
        # A third account is refused by the server
        sign_in(x, "someone@example.com")
        expect(x.get_by_role("alert")).to_contain_text(T("not one of the two test accounts", "不是本演示的两个测试账号"))
        sign_in(a, "unburwomen-a@example.com"); sign_in(b, "unburwomen-b@example.com")
        expect(a.get_by_text(T("Signed in as A", "当前身份 A"))).to_be_visible()
        expect(b.get_by_text(T("Signed in as B", "当前身份 B"))).to_be_visible()
        # 1. A sends; B sees it without pressing Refresh (polling)
        btn(a, "Send card exchange request to B", "向 B 发起交换请求").click()
        expect(a.get_by_text(T("Waiting for B to accept", "等待 B 在站内收件箱接受"))).to_be_visible()
        expect(btn(b, "Accept & share my card", "接受并分享我的卡片")).to_be_visible(timeout=8000)
        # Duplicate send from a stale page: server refuses, page explains and shows the latest state
        flow["exchange"] = "none"; a.reload()
        expect(btn(a, "Send card exchange request to B", "向 B 发起交换请求")).to_be_enabled()
        flow["exchange"] = "pending"
        btn(a, "Send card exchange request to B", "向 B 发起交换请求").click()
        expect(a.get_by_role("alert")).to_contain_text(T("already changed", "刚刚更新"))
        expect(btn(a, "Withdraw request", "撤回请求")).to_be_visible()
        # 2. B accepts
        btn(b, "Accept & share my card", "接受并分享我的卡片").click()
        # 3. A invites, 4. B accepts
        btn(a, "Invite B to co-create", "邀请 B 共创").click(timeout=8000)
        btn(b, "Yes, let’s plan", "好，一起筹备").click(timeout=8000)
        # 5. B proposes; B cannot confirm her own topic; A confirms
        b.locator("#live-topic input").fill(T("Saying no at work", "在工作中学会拒绝"))
        b.locator("#live-topic button").click()
        expect(b.get_by_text(T("Waiting for A to confirm it", "等待 A 确认"))).to_be_visible()
        expect(btn(b, "Confirm this topic", "确认这个话题")).to_have_count(0)
        btn(a, "Confirm this topic", "确认这个话题").click(timeout=8000)
        # 6. Start; both see it after a reload
        btn(b, "Start co-creating", "开始共创").click(timeout=8000)
        for page in (a, b):
            page.reload()
            expect(page.get_by_text(T("Co-creation started", "已开始共创"), exact=True)).to_be_visible(timeout=8000)
            expect(page.get_by_text(T("Saying no at work", "在工作中学会拒绝"))).to_be_visible()
            assert not re.search(r"email sent|已发邮件", page.content(), re.I)
        # UW-30: outlines. A's draft stays on the server and is private until she submits.
        a.locator("#live-outline textarea").fill("Intro, my first job, one thing that helps")
        a.locator('#live-outline button[value="save-outline"]').click()
        a.reload()
        expect(a.locator("#live-outline textarea")).to_have_value("Intro, my first job, one thing that helps", timeout=8000)
        b.reload()
        expect(b.locator("#live-outline textarea")).to_be_visible(timeout=8000)
        assert "my first job" not in b.inner_text("main"), "draft leaked before submit"
        a.locator('#live-outline button[value="submit-outline"]').click()
        expect(b.get_by_text("Intro, my first job, one thing that helps")).to_be_visible(timeout=8000)
        b.locator("#live-outline textarea").fill("Saying no, small wins")
        b.locator('#live-outline button[value="submit-outline"]').click()
        # UW-31a: A proposes, B confirms
        a.locator('#live-booking input[name="at"]').fill("2030-01-15T20:00", timeout=8000)
        a.locator('#live-booking select[name="language"]').select_option("en")
        a.locator("#live-booking button").click()
        btn(b, "Accept time", "接受时段").click(timeout=8000)
        expect(a.get_by_text(T("Time confirmed by both", "双方已确认时间"))).to_be_visible(timeout=8000)
        # After booking: a clear way into the recording room, with consent from both
        btn(a, "Go to the recording room", "前往录制间").click()
        expect(a.locator(".room h2")).to_be_focused(timeout=8000)
        a.locator(".room").get_by_role("button", name=T("Agree to record", "同意录音"), exact=True).click()
        expect(b.locator(".room-consent")).to_contain_text(T("Agreed to record", "已同意录音"), timeout=12000)
        expect(b.locator(".room").get_by_role("button", name=T("Join voice call", "进入语音通话"))).to_be_visible()
        # UW-31c: a new time needs fresh confirmation; B's page shows the new request
        a.locator('#live-booking input[name="at"]').fill("2030-01-16T19:00")
        a.locator("#live-booking button").click()
        expect(btn(b, "Accept time", "接受时段")).to_be_visible(timeout=8000)
        btn(b, "Accept time", "接受时段").click()
        # UW-31b: either can cancel; both see it
        btn(b, "Cancel booking", "取消预约").click(timeout=8000)
        expect(a.get_by_text(T("Cancelled", "已取消"), exact=True)).to_be_visible(timeout=8000)
        # Reset for the next run, from B, after an in-page confirmation
        btn(b, "Reset demo for both", "为双方重置演示").click()
        btn(b, "Yes, reset for both", "确认为双方重置").click()
        expect(btn(a, "Send card exchange request to B", "向 B 发起交换请求")).to_be_visible(timeout=8000)
        expect(b.get_by_text(T("Waiting for A to send", "等待 A 发来交换请求"))).to_be_visible()
        if mobile:
            width = a.evaluate("document.documentElement.scrollWidth")
            assert width <= viewport["width"], f"horizontal scroll on phone: {width}"
        a.screenshot(path=f"/tmp/live-{lang}-{viewport['width']}.png", full_page=True)
        assert not ea and not eb, ea + eb
        browser.close()
    print(f"PASS live {lang} {viewport['width']}x{viewport['height']}")


def run_accounts(lang, viewport, mobile):
    """UW-21, UW-23, UW-24, UW-32a: register, keep the card in the account, show and hide it in Discover."""
    fresh_accounts()
    T = (lambda en, zh: zh) if lang == "zh" else (lambda en, zh: en)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ivy, errs = session(browser, lang, viewport, mobile)
        visitor, _ = session(browser, lang, viewport, mobile)
        btn = lambda page, en, zh: page.get_by_role("button", name=T(en, zh), exact=True)
        visitor.goto(URL + "#discover")
        expect(visitor.locator(".partner .badge").filter(has_text=re.compile(r"^\s*(Member|成员)\s*$"))).to_have_count(0)
        # A visitor starts a card, then creates an account from the card page and comes back to it
        ivy.goto(URL + "#card")
        ivy.locator('#my-card input[name="name"]').fill("Ivy")
        ivy.locator('.account-bar a', has_text=T("Create account", "创建账户")).click()
        ivy.locator('#account-form input[name="email"]').fill("ivy@example.com")
        ivy.locator('#account-form input[name="password"]').fill("short")
        ivy.locator("#account-form button").click()
        expect(ivy.get_by_role("alert")).to_contain_text(T("at least 8", "至少需要 8"))
        ivy.locator('#account-form input[name="password"]').fill("a-long-password")
        ivy.locator("#account-form button").click()
        expect(ivy.locator(".account-bar")).to_contain_text("ivy@example.com", timeout=8000)
        expect(ivy.locator('#my-card input[name="name"]')).to_have_value("Ivy")
        expect(ivy.locator('#my-card input[name="email"]')).to_have_value("ivy@example.com")
        for name, value in (("place", "au"), ("place", "cn"), ("speech", "en"), ("speech", "zh"), ("topics", "work")):
            ivy.locator(f'#my-card input[name="{name}"][value="{value}"]').locator("xpath=..").click()
        ivy.locator('#my-card select[name="gender"]').select_option("woman")
        ivy.locator('#my-card textarea[name="bio"]').fill("New to work, learning to say no.")
        ivy.locator('#my-card input[name="availability"]').fill("Weekends")
        btn(ivy, "Save draft", "保存草稿").click()
        expect(ivy.get_by_text(T("Draft saved to your account.", "草稿已保存到你的账户。"))).to_be_visible(timeout=8000)
        ivy.locator("#my-card button.primary").click()
        btn(ivy, "Confirm my card", "确认卡片").click()
        btn(ivy, "Show my card in Discover", "在发现页展示我的卡片").click(timeout=8000)
        expect(ivy.get_by_text(T("Your card is now shown in Discover.", "你的卡片已展示在发现页。"))).to_be_visible(timeout=8000)
        # A visitor finds Ivy; gender and availability are not shown
        visitor.reload()
        expect(visitor.get_by_role("heading", name="Ivy", exact=True)).to_be_visible(timeout=8000)
        visitor.locator('a[href^="#member/"]').first.click()
        expect(visitor).to_have_url(re.compile(r"#member/"))
        expect(visitor.get_by_role("heading", name="Ivy", level=1)).to_be_visible()
        text = visitor.inner_text("main")
        assert "Weekends" not in text and T("Woman", "女性") not in text, "private fields leaked"
        # UW-32a: hiding removes the card at once
        btn(ivy, "Hide from Discover", "从发现页隐藏").click()
        expect(ivy.get_by_text(T("Your card is hidden from Discover.", "你的卡片已从发现页隐藏。"))).to_be_visible(timeout=8000)
        visitor.reload()
        expect(visitor.get_by_role("heading", name=T("This card isn’t available", "这张卡片目前不可见"))).to_be_visible(timeout=8000)
        # UW-23: the card is in the account, so another device gets it after signing in
        other, _ = session(browser, lang, viewport, mobile)
        other.goto(URL + "#account")
        other.locator('#account-form input[name="email"]').fill("ivy@example.com")
        other.locator('#account-form input[name="password"]').fill("a-long-password")
        other.locator("#account-form button").click()
        expect(other.locator('#my-card input[name="name"]')).to_have_value("Ivy", timeout=8000)
        expect(other.locator('#my-card input[name="availability"]')).to_have_value("Weekends")
        # Signing out clears the card from this device
        other.goto(URL + "#account")
        btn(other, "Sign out", "退出登录").click()
        other.goto(URL + "#card")
        expect(other.locator('#my-card input[name="name"]')).to_have_value("")
        # Registering the same email again is refused with a clear message
        other.goto(URL + "#account")
        btn(other, "Create account", "创建账户").first.click()
        other.locator('#account-form input[name="email"]').fill("ivy@example.com")
        other.locator('#account-form input[name="password"]').fill("another-password")
        other.locator("#account-form button").click()
        expect(other.get_by_role("alert")).to_contain_text(T("already exists", "已注册"), timeout=8000)
        if mobile:
            assert ivy.evaluate("document.documentElement.scrollWidth") <= viewport["width"]
        assert not errs, errs
        browser.close()
    print(f"PASS accounts {lang} {viewport['width']}x{viewport['height']}")


def run_pairs(lang, viewport, mobile):
    """UW-09b to UW-31 between two registered members: Ivy (shown in Discover) and a judge who signs up on the spot."""
    fresh_accounts()
    T = (lambda en, zh: zh) if lang == "zh" else (lambda en, zh: en)
    accounts["ivy@example.com"] = {"password": "a-long-password", "id": "ivy"}
    cards["ivy"] = {"owner": "ivy", "nickname": "Ivy", "places": ["au"], "place_other": "", "languages": ["en", "zh"], "language_other": "",
                    "gender": "woman", "topics": ["work"], "topic_other": "", "bio": "New to work.", "bio_lang": "en",
                    "availability": "Weekends", "published": None, "show_in_discover": True}
    cards["ivy"]["published"] = publish(cards["ivy"])
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        btn = lambda page, en, zh: page.get_by_role("button", name=T(en, zh), exact=True)
        judge, errs = session(browser, lang, viewport, mobile)
        ivy, errs2 = session(browser, lang, viewport, mobile)
        # A judge finds Ivy, signs up from her card and comes back to it
        judge.goto(URL + "#discover")
        judge.locator('a[href="#member/ivy"]').click()
        judge.locator('a[href="#account/member/ivy"]', has_text=T("Create account", "创建账户")).click()
        judge.locator('#account-form input[name="email"]').fill("judge@example.com")
        judge.locator('#account-form input[name="password"]').fill("judge-password")
        judge.locator("#account-form button").click()
        expect(judge).to_have_url(re.compile(r"#member/ivy$"), timeout=8000)
        expect(judge.get_by_text(T("Confirm your own card before sending or accepting a request.", "发送或接受请求前，请先确认你自己的卡片。")).first).to_be_visible(timeout=8000)
        # UW-09a: no card yet; the request is refused with a way to fix it, then she comes back
        btn(judge, "Send card exchange request to Ivy", "向 Ivy 发起交换请求").click()
        expect(judge.get_by_role("alert")).to_contain_text(T("Confirm your own card", "请先确认你自己的卡片"), timeout=8000)
        judge.get_by_role("alert").locator('a[href="#card"]').click()
        judge.locator('#my-card input[name="name"]').fill("Judge")
        for name, value in (("place", "gb"), ("speech", "en")):
            judge.locator(f'#my-card input[name="{name}"][value="{value}"]').locator("xpath=..").click()
        judge.locator('#my-card select[name="gender"]').select_option("woman")
        judge.locator('#my-card input[name="availability"]').fill("Evenings")
        judge.locator("#my-card button.primary").click()
        btn(judge, "Confirm my card", "确认卡片").click()
        expect(judge).to_have_url(re.compile(r"#member/ivy$"), timeout=8000)
        btn(judge, "Send card exchange request to Ivy", "向 Ivy 发起交换请求").click(timeout=8000)
        expect(judge.get_by_text(T("Request sent. Waiting for Ivy to accept it in her inbox.", "请求已发出，等待 Ivy 在站内收件箱接受。"))).to_be_visible(timeout=8000)
        assert "Weekends" not in judge.inner_text("main"), "availability shown before exchange"
        # Ivy signs in and finds the request in her inbox (UW-26a)
        ivy.goto(URL + "#account")
        ivy.locator('#account-form input[name="email"]').fill("ivy@example.com")
        ivy.locator('#account-form input[name="password"]').fill("a-long-password")
        ivy.locator("#account-form button").click()
        ivy.locator('a[href="#inbox"]').first.click()
        expect(ivy.locator('.inbox-link', has_text="Judge")).to_contain_text(T("Needs your reply", "等你回应"), timeout=8000)
        ivy.locator('.inbox-link', has_text="Judge").click()
        btn(ivy, "Accept & share my card", "接受并分享我的卡片").click(timeout=8000)
        expect(ivy.get_by_text("Evenings")).to_be_visible(timeout=8000)
        # Invitation, topic and start
        btn(judge, "Invite Ivy to co-create", "邀请 Ivy 共创").click(timeout=8000)
        expect(judge.get_by_text("Weekends")).to_be_visible()
        btn(ivy, "Yes, let’s plan", "好，一起筹备").click(timeout=8000)
        ivy.locator("#live-topic input").fill(T("First jobs", "第一份工作"))
        ivy.locator("#live-topic button").click()
        expect(btn(ivy, "Confirm this topic", "确认这个话题")).to_have_count(0)
        btn(judge, "Confirm this topic", "确认这个话题").click(timeout=8000)
        btn(judge, "Start co-creating", "开始共创").click(timeout=8000)
        # Outlines and booking
        for page, text in ((ivy, "Ivy outline"), (judge, "Judge outline")):
            page.locator("#live-outline textarea").fill(text, timeout=8000)
            page.locator('#live-outline button[value="submit-outline"]').click()
        expect(ivy.get_by_text("Judge outline")).to_be_visible(timeout=8000)
        judge.locator('#live-booking input[name="at"]').fill("2030-01-15T20:00", timeout=8000)
        judge.locator("#live-booking button").click()
        btn(ivy, "Accept time", "接受时段").click(timeout=8000)
        expect(judge.get_by_text(T("Time confirmed by both", "双方已确认时间"))).to_be_visible(timeout=8000)
        # UW-34: Ivy reports and blocks Judge; Judge only sees that the card is unavailable
        judge_id = accounts["judge@example.com"]["id"]
        ivy.get_by_label(T("More options for Judge", "Judge 的更多选项")).click()
        btn(ivy, "Report…", "举报…").click()
        ivy.get_by_label(T("Made me uncomfortable", "让我感到不适")).check()
        ivy.locator("#report-form textarea").fill("Pushed for my address")
        btn(ivy, "Send report", "提交举报").click()
        expect(ivy).to_have_url(re.compile(r"#discover$"), timeout=8000)
        expect(ivy.get_by_text(T("Judge is blocked.", "已屏蔽 Judge。"))).to_be_visible(timeout=8000)
        assert reports == [("ivy", judge_id, "uncomfortable", "Pushed for my address")], reports
        assert ("ivy", judge_id) in blocks
        judge.goto(URL + "#discover"); judge.reload()
        expect(judge.locator('a[href="#member/ivy"]')).to_have_count(0, timeout=8000)
        judge.goto(URL + "#member/ivy")
        expect(judge.get_by_role("heading", name=T("This card isn’t available", "这张卡片目前不可见"))).to_be_visible(timeout=8000)
        assert "block" not in judge.inner_text("main").lower() and "屏蔽" not in judge.inner_text("main"), "Judge was told she is blocked"
        judge.goto(URL + "#inbox")
        expect(judge.locator(".inbox-link")).to_have_count(0, timeout=8000)
        # Ivy changes her mind and unblocks from the list on Discover
        ivy.locator(".safety-list summary").click()
        btn(ivy, "Unblock", "取消屏蔽").click()
        expect(ivy.locator(".safety-list")).to_have_count(0, timeout=8000)
        assert not blocks
        judge.goto(URL + "#discover"); judge.reload(); judge.goto(URL + "#inbox")
        expect(judge.locator(".inbox-link", has_text="Ivy")).to_be_visible(timeout=8000)
        if mobile:
            assert judge.evaluate("document.documentElement.scrollWidth") <= viewport["width"]
        assert not errs and not errs2, errs + errs2
        browser.close()
    print(f"PASS pairs {lang} {viewport['width']}x{viewport['height']}")


def run_room(lang, viewport, mobile):
    """UW-37 to UW-39b: two members in a booked pair agree, join a real WebRTC call (fake microphones) and record locally."""
    fresh_accounts()
    T = (lambda en, zh: zh) if lang == "zh" else (lambda en, zh: en)
    for uid, nick in (("ivy", "Ivy"), ("mia", "Mia")):
        accounts[uid + "@example.com"] = {"password": "a-long-password", "id": uid}
        cards[uid] = {"owner": uid, "nickname": nick, "places": ["au"], "place_other": "", "languages": ["en"], "language_other": "",
                      "gender": "woman", "topics": ["work"], "topic_other": "", "bio": "Hi", "bio_lang": "en",
                      "availability": "Weekends", "published": None, "show_in_discover": True}
        cards[uid]["published"] = publish(cards[uid])
    ep = fresh_episode()
    ep.update(outline={"A": "Ivy plan", "B": "Mia plan"}, submitted={"A": True, "B": True}, at="2030-01-15T09:00:00Z",
              language="en", by="A", status="accepted", version=1)
    pairs[frozenset(("ivy", "mia"))] = {"exchange": "accepted", "ex_by": "ivy", "invite": "accepted", "in_by": "ivy", "topic": "First jobs",
                                        "by": "mia", "confirmed": True, "started": True, "ep": ep, "updated": 1}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME") or None,
                                    args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"])
        pages, errors = {}, []
        for uid, other in (("ivy", "mia"), ("mia", "ivy")):
            ctx = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile, permissions=["microphone"])
            ctx.add_init_script(f"localStorage.setItem('uw-language','{lang}')")
            ctx.route(re.compile(r"https://esnwaeenjgxweysjnezi\.supabase\.co/.*"), fake_supabase)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(URL + "#account")
            page.locator('#account-form input[name="email"]').fill(uid + "@example.com")
            page.locator('#account-form input[name="password"]').fill("a-long-password")
            page.locator("#account-form button").click()
            page.wait_for_url(re.compile(r"#card$"), timeout=8000)
            page.goto(URL + "#member/" + other)
            pages[uid] = page
        ivy, mia = pages["ivy"], pages["mia"]
        rb = lambda page, en, zh: page.locator(".room").get_by_role("button", name=T(en, zh), exact=True)
        for page in (ivy, mia):
            expect(page.get_by_role("heading", name=re.compile(T("Record your episode with", "录制本期播客")))).to_be_visible(timeout=10000)
        # Consent: one agreement is not enough
        rb(ivy, "Agree to record", "同意录音").click()
        expect(mia.locator(".room-consent")).to_contain_text(T("Agreed to record", "已同意录音"), timeout=12000)
        rb(mia, "Join voice call", "进入语音通话").click()
        rb(ivy, "Join voice call", "进入语音通话").click()
        try:
            for page, other in ((ivy, "Mia"), (mia, "Ivy")):
                expect(page.locator(".room-status")).to_contain_text(T("Connected with " + other, "已与 " + other + " 连线"), timeout=20000)
        except AssertionError:
            print("DEBUG signals", [(m["id"], m["sender"], m["kind"], len(m["payload"])) for m in signals])
            print("DEBUG mia", mia.locator(".room-status").inner_text(), "ivy", ivy.locator(".room-status").inner_text())
            raise
        expect(rb(ivy, "Start recording · needs both", "开始录音 · 需双方同意")).to_be_disabled()
        rb(mia, "Agree to record", "同意录音").click()
        expect(rb(ivy, "Start recording", "开始录音")).to_be_enabled(timeout=12000)
        assert ivy.evaluate("document.querySelector('audio[data-room-audio]').srcObject.getAudioTracks().length") == 1, "no remote audio"
        # Recording on both devices, pause from the other side, end
        rb(ivy, "Start recording", "开始录音").click()
        for page in (ivy, mia):
            expect(page.locator(".rec-badge")).to_contain_text(T("Recording", "录音中"), timeout=8000)
        mia.wait_for_timeout(2500)
        if os.environ.get("SHOTS"):
            ivy.locator(".room").screenshot(path=f"{os.environ['SHOTS']}/room-{lang}-{viewport['width']}.png")
        rb(mia, "Pause", "暂停").click()
        expect(ivy.locator(".rec-badge")).to_contain_text(T("Paused", "已暂停"), timeout=8000)
        rb(ivy, "Resume", "继续").click()
        expect(mia.locator(".rec-badge")).to_contain_text(T("Recording", "录音中"), timeout=8000)
        ivy.wait_for_timeout(1500)
        rb(ivy, "End recording", "结束录音").click()
        for page in (ivy, mia):
            link = page.locator(".room-download a[download]")
            expect(link).to_be_visible(timeout=8000)
            size = page.evaluate("fetch(document.querySelector('.room-download a').href).then(r => r.blob()).then(b => b.size)")
            assert size > 2000, f"recording too small: {size}"
        # Taking back consent stops a running recording on the other device
        rb(ivy, "Start recording", "开始录音").click()
        expect(mia.locator(".rec-badge")).to_be_visible(timeout=8000)
        mia.wait_for_timeout(1200)
        rb(mia, "Take back my agreement", "撤回同意").click()
        expect(ivy.locator(".rec-badge")).to_have_count(0, timeout=12000)
        expect(ivy.locator(".room-download a[download]")).to_be_visible()
        expect(rb(ivy, "Start recording · needs both", "开始录音 · 需双方同意")).to_be_disabled(timeout=8000)
        # Just talk: no recording controls
        rb(ivy, "Just talk, don’t record", "只聊天，不录音").click()
        expect(ivy.locator(".room").get_by_text(T("Just talking: nothing is recorded in this call.", "只聊天：这次通话不录音。"))).to_be_visible()
        rb(ivy, "Just talk, don’t record", "只聊天，不录音").click()
        # The other person leaves: back to waiting
        rb(mia, "Leave call", "离开通话").click()
        expect(ivy.locator(".room-status")).to_contain_text(T("Waiting for Mia to join", "等待 Mia 加入"), timeout=10000)
        if mobile:
            assert ivy.evaluate("document.documentElement.scrollWidth") <= viewport["width"]
        assert not errors, errors
        browser.close()
    print(f"PASS room {lang} {viewport['width']}x{viewport['height']}")


if len(sys.argv) > 1 and sys.argv[1] == "room":
    for lang in ("en", "zh"):
        run_room(lang, {"width": 1280, "height": 900}, False)
        run_room(lang, {"width": 390, "height": 844}, True)
    sys.exit()

for lang in ("en", "zh"):
    run(lang, {"width": 1280, "height": 900}, False)
    run(lang, {"width": 390, "height": 844}, True)
    run_accounts(lang, {"width": 1280, "height": 900}, False)
    run_accounts(lang, {"width": 390, "height": 844}, True)
    run_pairs(lang, {"width": 1280, "height": 900}, False)
    run_pairs(lang, {"width": 390, "height": 844}, True)
    run_room(lang, {"width": 1280, "height": 900}, False)
    run_room(lang, {"width": 390, "height": 844}, True)
