"""UW-20 browser acceptance for the local walkthrough (desktop and phone, English and Chinese).

Usage: PORT=5199 npm run dev & python3 scripts/acceptance-local.py
Needs: pip install playwright && playwright install chromium
"""
import os, re
from playwright.sync_api import sync_playwright, expect

URL = f"http://127.0.0.1:{os.environ.get('PORT', '5199')}/"


def run(lang, viewport, mobile):
    T = (lambda en, zh: zh) if lang == "zh" else (lambda en, zh: en)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ctx = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        b = lambda en, zh: page.get_by_role("button", name=T(en, zh), exact=True)
        act = lambda who: page.locator("[data-actor]").select_option(who)

        # UW-02a/b language choice persists
        page.goto(URL)
        page.locator("dialog").get_by_role("button", name="简体中文" if lang == "zh" else "English").click()
        page.reload()
        expect(page.get_by_role("heading", name=T("Find someone to talk with.", "找一个可以聊聊的人。"))).to_be_visible()
        # All 15 languages are listed; eight have menus, the rest are marked coming soon
        page.locator("[data-open-language]").click()
        expect(page.locator("dialog [data-language]")).to_have_count(15)
        expect(page.locator("dialog [data-language]:disabled")).to_have_count(7)
        page.locator('dialog [data-language="ko"]').click()
        expect(page.get_by_role("heading", name="함께 이야기할 사람을 찾아보세요.")).to_be_visible()
        expect(page.locator("[data-open-language]")).to_contain_text("한국어")
        page.reload()
        expect(page.locator("dialog")).not_to_be_visible()
        page.locator("[data-open-language]").click()
        page.locator(f'dialog [data-language="{lang}"]').click()
        expect(page.get_by_role("heading", name=T("Find someone to talk with.", "找一个可以聊聊的人。"))).to_be_visible()
        # UW-03/04 browse and filter, recover from no results
        page.locator('[data-filter="topic"][data-value="motherhood"]').click()
        page.locator('[data-filter="region"][data-value="asia"]').click()
        expect(page.get_by_text(T("No partners match yet", "暂时没有符合偏好的伙伴"))).to_be_visible()
        page.get_by_role("button", name=T("Clear filters", "清除筛选")).click()
        expect(page.get_by_role("heading", name="Mina", exact=True)).to_be_visible()
        # UW-25 cards keep the author's own words, no automatic translation
        page.goto(URL + "#discover/aiko")
        expect(page.get_by_text(T("Cards are not translated", "卡片不做翻译"))).to_be_visible()
        expect(page.get_by_text("英文回退 · 样例")).to_have_count(0)
        # UW-33 verified support directory
        page.goto(URL + "#support")
        expect(page.get_by_text(T("42 verified services", "42 个已核验服务"))).to_be_visible()
        page.locator('[data-resource="region"]').select_option("jp")
        expect(page.locator(".resource")).to_have_count(2)
        expect(page.locator('.urgent')).not_to_contain_text("000")
        page.locator('[data-resource="region"]').select_option("au")
        expect(page.locator('.urgent a[href="tel:000"]')).to_be_visible()
        expect(page.locator('.resource a[href="tel:131114"]')).to_be_visible()
        expect(page.locator('.resource').first.get_by_role("link", name=re.compile(T("Source we checked", "核验来源")))).to_have_attribute("target", "_blank")
        page.locator('[data-resource="type"]').select_option("selfHelp")
        expect(page.get_by_text(T("Nothing verified here yet", "此筛选范围内暂无已核验资源"))).to_be_visible()
        page.locator('[data-resource="type"]').select_option("")
        page.locator('[data-resource="region"]').select_option("")
        # UW-34 hide, block and report a demo member (saved on this device)
        page.goto(URL + "#discover/aiko")
        page.get_by_label(T("More options for Aiko", "Aiko 的更多选项")).click()
        b("Hide from my list", "从我的列表中隐藏").click()
        expect(page).to_have_url(re.compile("#discover$"))
        expect(page.get_by_text(T("Aiko is hidden from your list.", "已从你的列表中隐藏 Aiko。"))).to_be_visible()
        expect(page.get_by_role("heading", name="Aiko", exact=True)).to_have_count(0)
        b("Undo", "撤销").click()
        expect(page.get_by_role("heading", name="Aiko", exact=True)).to_be_visible()
        page.goto(URL + "#discover/grace")
        page.get_by_label(T("More options for Grace", "Grace 的更多选项")).click()
        b("Report…", "举报…").click()
        expect(page.get_by_text(T("Grace won’t know who reported her.", "Grace 不会知道是谁举报了她。"))).to_be_visible()
        b("Send report", "提交举报").click()
        expect(page.get_by_role("alert")).to_contain_text(T("Choose a reason.", "请选择一个原因。"))
        page.get_by_label(T("Fake or misleading card", "虚假或误导的卡片")).check()
        page.get_by_label(T("Also block Grace", "同时屏蔽 Grace")).uncheck()
        b("Send report", "提交举报").click()
        expect(page.get_by_text(T("Your report was saved for review", "举报已保存待审核"))).to_be_visible()
        page.get_by_label(T("More options for Grace", "Grace 的更多选项")).click()
        b("Block Grace", "屏蔽 Grace").click()
        expect(page.get_by_role("heading", name=T("Block Grace?", "屏蔽 Grace？"))).to_be_visible()
        b("Cancel", "取消").click()
        expect(page.get_by_role("heading", name=T("Block Grace?", "屏蔽 Grace？"))).to_have_count(0)
        page.get_by_label(T("More options for Grace", "Grace 的更多选项")).click()
        b("Block Grace", "屏蔽 Grace").click()
        page.get_by_role("button", name=T("Block", "屏蔽"), exact=True).click()
        expect(page.get_by_text(T("Grace is blocked.", "已屏蔽 Grace。"))).to_be_visible()
        expect(page.get_by_role("heading", name="Grace", exact=True)).to_have_count(0)
        page.goto(URL + "#discover/grace")
        expect(page.get_by_role("heading", name=T("You blocked Grace", "你已屏蔽 Grace"))).to_be_visible()
        page.goto(URL + "#discover")
        page.locator(".safety-list summary").click()
        b("Unblock", "取消屏蔽").click()
        expect(page.get_by_role("heading", name="Grace", exact=True)).to_be_visible()
        # UW-06 / UW-07 / UW-09a fill a card from a partner's page and return
        page.goto(URL + "#discover/mina")
        b("Exchange cards", "交换卡片").click()
        expect(page).to_have_url(re.compile("#card$"))
        page.locator("#my-card button.primary").click()
        expect(page.get_by_role("alert")).to_be_visible()  # required fields
        page.locator('#my-card input[name="name"]').fill("Ivy")
        expect(page.locator("#card-preview")).to_contain_text("Ivy")  # live preview
        expect(page.locator('[data-count="name"]')).to_have_text("3 / 30")
        for name, value in {"name": "Ivy", "email": "ivy@example.com"}.items():
            page.locator(f'#my-card input[name="{name}"]').fill(value)
        for name, value in (("place", "au"), ("place", "cn"), ("speech", "zh"), ("speech", "en")):
            page.locator(f'#my-card input[name="{name}"][value="{value}"]').locator("xpath=..").click()
        expect(page.locator("#card-preview")).to_contain_text(T("Australia, China", "澳大利亚、中国"))
        expect(page.locator("#other-topic")).to_be_hidden()
        for key, text in (("place", T("Hong Kong", "香港")), ("speech", T("Cantonese", "粤语"))):
            expect(page.locator(f"#{key}-other")).to_be_hidden()
            page.locator(f'#my-card input[name="{key}"][value="other"]').locator("xpath=..").click()
            page.locator(f'#my-card input[name="{key}Other"]').fill(text)
            expect(page.locator("#card-preview")).to_contain_text(text)
        page.locator('#my-card input[name="topics"][value="other"]').locator("xpath=..").click()
        page.locator('#my-card input[name="otherTopic"]').fill(T("Returning to study", "重返校园"))
        expect(page.locator("#card-preview")).to_contain_text(T("Returning to study", "重返校园"))
        page.locator('#my-card select[name="gender"]').select_option("woman")
        page.locator('#my-card textarea[name="bio"]').fill(T("New to work and learning to say no.", "刚工作，正在学习拒绝。"))
        page.locator("#my-card button.primary").click()
        expect(page.get_by_role("heading", name=T("How partners see you", "伙伴看到的卡片"))).to_be_visible()
        assert "ivy@example.com" not in page.inner_text("main"), "email shown in preview"
        expect(page.get_by_role("heading", name="Ivy")).to_be_visible()
        b("Confirm my card", "确认卡片").click()
        expect(page).to_have_url(re.compile("#discover/mina/exchange$"))
        # UW-09b / UW-10 exchange and accept as B
        b("Send demo invitation", "发出演示邀请").click()
        act("mina")
        b("Accept & share my card", "接受并分享我的卡片").click()
        act("self")
        expect(page.get_by_text(T("Cards exchanged", "已交换卡片")).first).to_be_visible()
        # UW-11b withdraw on a second member, UW-12 gift on a third
        page.goto(URL + "#discover/grace"); b("Exchange cards", "交换卡片").click(); b("Send demo invitation", "发出演示邀请").click()
        page.locator('[data-exchange-response="withdrawn"]').click()
        expect(page.get_by_text(T("Withdrawn", "已撤回"))).to_be_visible()
        page.goto(URL + "#discover/lucia"); b("Send a card", "送卡片").click(); b("Confirm demo gift", "确认演示赠卡").click()
        expect(page.get_by_text(T("Demo gift sent", "演示赠卡已送出"))).to_be_visible()
        # UW-11a decline: Aiko declines
        page.goto(URL + "#discover/aiko"); b("Exchange cards", "交换卡片").click(); b("Send demo invitation", "发出演示邀请").click()
        act("aiko"); page.locator('[data-exchange-response="declined"]').click(); act("self")
        expect(page.get_by_text(T("Declined", "已拒绝"))).to_be_visible()
        # UW-13 invite and accept co-creation
        page.locator('[data-invite-episode="mina"]').click()
        act("mina"); b("Yes, let’s plan", "好，一起筹备").click()
        # UW-14 topic: Mina proposes, A confirms
        page.locator('[data-episode-form="propose-topic"] input').fill(T("Saying no at work", "在工作中学会拒绝"))
        page.locator('[data-episode-form="propose-topic"] button').click()
        expect(b("Confirm topic", "确认话题")).to_have_count(0)
        act("self"); b("Confirm topic", "确认话题").click()
        # UW-15 outlines, UW-16 booking, UW-17 consent and record
        for who in ("self", "mina"):
            act(who)
            page.locator('[data-episode-form="save-outline"] textarea').fill("Intro, story, question")
            b("Submit outline", "提交提纲").click()
        act("self"); b("Send demo booking request", "发出演示预约请求").click()
        act("mina"); b("Accept time", "接受时段").click()
        for who in ("mina", "self"):
            act(who); b("Agree to demo recording", "同意演示录音").click()
        b("Start demo recording", "开始演示录音").click()
        expect(page.get_by_text(T("Demo recording complete.", "演示录音已完成"))).to_be_visible()
        # UW-18 approvals, revision resets them, review and publish
        b("Approve this version", "批准此版本").click()
        b("Create revised sample", "更新示例版本").click()
        expect(b("Publish demo", "演示发布")).to_be_disabled()
        for who in ("self", "mina"):
            act(who); b("Approve this version", "批准此版本").click()
        b("Run demo review", "执行演示审核").click()
        b("Publish demo", "演示发布").click()
        expect(page.get_by_text(T("Demo published", "演示发布完成"))).to_be_visible()
        # UW-19/33 support directory, progress kept
        page.goto(URL + "#support")
        expect(page.locator(".resource").first).to_be_visible()
        page.goto(URL + "#episodes")
        expect(page.get_by_text(T("Demo published", "演示发布完成"))).to_be_visible()
        if mobile:
            width = page.evaluate("document.documentElement.scrollWidth")
            assert width <= viewport["width"], f"horizontal scroll on phone: {width}"
        assert not errors, errors
        browser.close()
    print(f"PASS local {lang} {viewport['width']}x{viewport['height']}")


for lang in ("en", "zh"):
    run(lang, {"width": 1280, "height": 900}, False)
    run(lang, {"width": 390, "height": 844}, True)
