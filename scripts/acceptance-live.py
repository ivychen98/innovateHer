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


def fresh_accounts():
    accounts.clear(); cards.clear()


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
    if "/rpc/uw_discover" in req.url:
        return route.fulfill(status=200, json=[{"id": uid, "card": row["published"], "mine": uid == who}
                                              for uid, row in cards.items() if row["show_in_discover"] and row["published"]])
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


for lang in ("en", "zh"):
    run(lang, {"width": 1280, "height": 900}, False)
    run(lang, {"width": 390, "height": 844}, True)
    run_accounts(lang, {"width": 1280, "height": 900}, False)
    run_accounts(lang, {"width": 390, "height": 844}, True)
