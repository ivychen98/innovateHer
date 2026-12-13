import { liveClient } from './live-api.js'

// Which notice to show for a failed request.
export function problem(error, signingIn = false) {
  if (!error?.status) return 'network'
  if (error.code === '42501') return 'denied'
  if (signingIn) return [400, 401, 422].includes(error.status) ? 'login' : 'action'
  if (error.status === 401) return 'session'
  if (error.status === 403) return 'denied'
  if (error.code === 'P0001') return 'stale'
  return 'action'
}

// The main line from the first request to "Co-creation started", and what each person does next.
export function progress(state) {
  if (!state?.ready) return { step: 0 }
  const { isA, exchange, invite, topic, myProposal, confirmed, started } = state
  if (exchange !== 'accepted') {
    if (exchange === 'pending') return { step: 1, next: isA ? 'wait-exchange' : 'answer-exchange' }
    return { step: 0, next: isA ? (exchange === 'none' ? 'send-exchange' : 'resend-exchange') : 'wait-request' }
  }
  if (invite !== 'accepted') {
    if (invite === 'pending') return { step: 3, next: isA ? 'wait-invite' : 'answer-invite' }
    return { step: 2, next: isA ? 'send-invite' : 'wait-invite-sent' }
  }
  if (!topic) return { step: 4, next: 'propose' }
  if (!confirmed) return { step: 4, next: myProposal ? 'wait-confirm' : 'confirm' }
  if (!started) return { step: 5, next: 'start' }
  return { step: 6, next: 'done' }
}

export function liveDemo(root, { t, escape, render }) {
  const api = liveClient()
  const browser = typeof window !== 'undefined' && typeof document !== 'undefined'
  let state
  let busy = false
  let notice = ''
  let timer
  let confirmingReset = false
  const onLive = () => !browser || window.location.hash === '#live'
  const button = (action, label, primary = false) =>
    `<button type="button" data-live-action="${action}" ${primary ? 'class="primary"' : ''} ${busy ? 'disabled' : ''}>${label}</button>`
  const statuses = {
    none: ['Not sent yet','尚未发出'], pending: ['Waiting for a reply','等待回应'],
    accepted: ['Accepted','已接受'], declined: ['Declined','已拒绝'], withdrawn: ['Withdrawn','已撤回'],
  }
  const status = key => t(...(statuses[key] || statuses.none))
  const me = () => state?.isA ? 'A' : 'B'
  const partner = () => state?.isA ? 'B' : 'A'
  const notices = {
    login: ['Could not sign in. Check the test email and password.', '登录失败，请检查测试邮箱和密码。'],
    network: ['Could not reach the server. Check your connection and try again.', '连不上服务器。请检查网络后重试。'],
    session: ['Your session has ended. Please sign in again.', '登录已过期，请重新登录。'],
    denied: ['This account is not one of the two test accounts for this demo.', '这个账号不是本演示的两个测试账号之一。'],
    stale: ['The other person already changed this step. The latest status is shown below.', '对方刚刚更新了这一步，下面已显示最新状态。'],
    action: ['Something went wrong. Refresh and try again.', '操作没有完成。请刷新状态后重试。'],
    noreset: ['Reset is not available yet. Apply the latest database migration first.', '暂时无法重置。请先在数据库应用最新迁移。'],
  }
  const stepNames = [
    ['Send exchange request','发起交换'], ['B accepts the exchange','B 接受交换'],
    ['Invite to co-create','邀请共创'], ['B accepts co-creation','B 接受共创'],
    ['Agree on a topic','共同确认话题'], ['Start co-creating','开始共创'],
  ]
  function nextText(next) {
    const other = partner()
    const texts = {
      'send-exchange': ['Send B a card exchange request.', '向 B 发起交换卡片请求。'],
      'resend-exchange': ['The last request was not accepted. You can send a new one.', '上一次请求未被接受，你可以重新发出。'],
      'wait-request': ['Waiting for A to send a card exchange request. It will appear here.', '等待 A 发来交换请求，收到后会显示在这里。'],
      'wait-exchange': ['Request sent. Waiting for B to accept it in her inbox.', '请求已发出，等待 B 在站内收件箱接受。'],
      'answer-exchange': ['A sent you a card exchange request.', 'A 向你发来了交换卡片请求。'],
      'send-invite': ['Cards exchanged. Invite B to co-create an episode.', '已交换卡片。现在可以邀请 B 共创一期播客。'],
      'wait-invite-sent': ['Cards exchanged. Waiting for A to invite you to co-create.', '已交换卡片，等待 A 发来共创邀请。'],
      'wait-invite': ['Invitation sent. Waiting for B to accept.', '邀请已发出，等待 B 接受。'],
      'answer-invite': ['A invited you to co-create an episode.', 'A 邀请你共创一期播客。'],
      'propose': ['Suggest a topic for your first episode. Either of you can propose.', '为第一期播客提一个话题，双方都可以提议。'],
      'wait-confirm': [`You proposed this topic. Waiting for ${other} to confirm it.`, `这是你提议的话题，等待 ${other} 确认。`],
      'confirm': [`${other} proposed this topic. Confirm it, or suggest a different one.`, `${other} 提议了这个话题。你可以确认，或提议另一个。`],
      'start': ['Topic agreed by both. Either of you can start co-creating.', '双方已确认话题，任一方都可以开始共创。'],
      'done': ['Co-creation started. Outlines, booking, recording and publishing continue in the local demo for now.', '已开始共创。提纲、预约、录音和发布目前在本地演示中继续体验。'],
    }
    return t(...texts[next])
  }
  function view() {
    return `<section class="hero live-hero"><span class="badge">${t('Real accounts · Supabase','真实账号 · Supabase')}</span>
      <h1>${t('Two-account demo','双账号演示')}</h1>
      <p>${t('Open this page in two browser sessions, sign in as A in one and B in the other, and follow the steps from an exchange request to starting co-creation. Notifications appear only in this on-site inbox.',
        '在两个浏览器会话中打开本页，一个登录 A，一个登录 B，按步骤从交换请求走到开始共创。通知只显示在站内收件箱。')}</p></section>
      ${notice ? `<p role="alert" class="error">${t(...notices[notice])}</p>` : ''}
      ${api.signedIn ? workspace() : login()}`
  }
  function login() {
    return `<section class="panel"><h2>${t('Sign in with email and password','用邮箱和密码登录')}</h2>
      <p>${t('Use test account A or B created for this demo.','请使用为本演示创建的测试账号 A 或 B。')}</p>
      <form id="live-login">
        <label>${t('Test email','测试邮箱')}<input name="email" type="email" required autocomplete="username" placeholder="unburwomen-a@example.com"></label>
        <label>${t('Password','密码')}<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="primary" ${busy ? 'disabled' : ''}>${t('Sign in','登录')}</button>
      </form></section>`
  }
  function steps() {
    const { step } = progress(state)
    return `<ol class="stepper live-steps" aria-label="${t('Progress','进度')}">${stepNames.map((name, index) =>
      `<li${index === step ? ' aria-current="step"' : ''}${index < step ? ' class="done"' : ''}>${index < step ? '✓ ' : ''}${t(...name)}</li>`).join('')}</ol>`
  }
  function workspace() {
    const who = state?.ready ? `<strong>${t('Signed in as','当前身份')} ${me()}</strong>` : `<strong>${t('Signed in','已登录')}</strong>`
    const now = progress(state)
    return `<section class="panel live-bar"><div>${who}${api.email ? `<small>${escape(api.email)}</small>` : ''}</div>
      <div class="actions">${button('read',t('Refresh inbox','刷新收件箱'))}${button('logout',t('Sign out','退出登录'))}</div>
      <small class="live-sync">${t('Updates automatically every few seconds.','页面每隔几秒自动更新。')}</small>
      ${state?.ready ? (confirmingReset ? `<div class="reset" role="group" aria-label="${t('Reset demo','重置演示')}">
        <p>${t('Reset the shared demo for both A and B? Everything goes back to the first step.','要为 A 和 B 重置共享演示吗？所有进度会回到第一步。')}</p>
        <div class="actions">${button('reset',t('Yes, reset for both','确认为双方重置'),true)}${button('cancel-reset',t('Cancel','取消'))}</div></div>`
        : `<div class="actions">${button('ask-reset',t('Reset demo for both','为双方重置演示'))}</div>`) : ''}</section>
      ${busy ? `<p role="status">${t('Updating…','更新中…')}</p>` : ''}
      ${state?.ready ? steps() + `<p class="next"><strong>${t('Next','下一步')}</strong> · ${nextText(now.next)}</p>` + inbox() + episode()
        : state ? `<p>${t('Both confirmed test accounts are needed.','需要先创建并确认两个测试账号。')}</p>` : ''}`
  }
  function inbox() {
    let controls = ''
    if (state.isA && ['none','declined','withdrawn'].includes(state.exchange)) {
      controls = button('send-exchange', t('Send card exchange request to B','向 B 发起交换请求'), true)
    }
    if (state.exchange === 'pending') {
      controls = state.isA ? button('withdraw-exchange',t('Withdraw request','撤回请求'))
        : button('accept-exchange',t('Accept exchange','接受交换'),true) + button('decline-exchange',t('Decline','拒绝'))
    }
    return `<section class="panel"><h2>${t('On-site inbox','站内收件箱')}</h2>
      <p>${t('Card exchange','交换卡片')} · ${state.isA ? t('To B','发给 B') : t('From A','来自 A')} · <span class="tag">${status(state.exchange)}</span></p>
      ${controls ? `<div class="actions">${controls}</div>` : ''}</section>`
  }
  function episode() {
    if (state.exchange !== 'accepted') return ''
    let controls = ''
    if (state.isA && ['none','declined'].includes(state.invite)) {
      controls = button('invite',t('Invite B to co-create','邀请 B 共创'),true)
    } else if (!state.isA && state.invite === 'pending') {
      controls = button('accept-invite',t('Accept co-creation','接受共创'),true) + button('decline-invite',t('Decline','拒绝'))
    }
    return `<section class="panel"><h2>${t('Podcast co-creation','播客共创')}</h2>
      <p>${t('Co-creation invitation','共创邀请')} · <span class="tag">${status(state.invite)}</span></p>
      ${controls ? `<div class="actions">${controls}</div>` : ''}
      ${state.invite === 'accepted' ? topic() : ''}</section>`
  }
  function topic() {
    const by = state.myProposal ? t('Proposed by you','你提议的') : t(`Proposed by ${partner()}`,`${partner()} 提议的`)
    return `<h3>${t('Choose an episode topic together','共同选定播客话题')}</h3>
      ${state.topic ? `<p class="topic"><strong>${escape(state.topic)}</strong><small>${by} · ${state.confirmed ?
        t('Confirmed by both','双方已确认') : t('Waiting for the other person','等待另一方确认')}</small></p>` : ''}
      ${state.topic && !state.myProposal && !state.confirmed ? `<div class="actions">${button('confirm-topic',t('Confirm this topic','确认这个话题'),true)}</div>` : ''}
      ${state.confirmed ? '' : `<form id="live-topic"><label>${state.topic ? t('Suggest a different topic','提议另一个话题') : t('Proposed topic','提议的话题')}
        <input name="topic" maxlength="100" required></label>
        <button ${busy ? 'disabled' : ''}${state.topic ? '' : ' class="primary"'}>${t('Propose topic','提议话题')}</button>
        </form>`}
      ${state.confirmed && !state.started ? `<div class="actions">${button('start',t('Start co-creating','开始共创'),true)}</div>` : ''}
      ${state.started ? `<p class="badge started" role="status">${t('Co-creation started','已开始共创')}</p>` : ''}`
  }
  // Re-render without losing a half-typed topic or the focused control.
  function redraw() {
    if (!browser) return render()
    const typed = root.querySelector('#live-topic input')?.value
    const focused = document.activeElement
    const focusKey = focused?.dataset?.liveAction || (focused?.name === 'topic' ? 'topic' : '')
    render()
    const input = root.querySelector('#live-topic input')
    if (typed && input) input.value = typed
    if (focusKey) root.querySelector(focusKey === 'topic' ? '#live-topic input' : `[data-live-action="${focusKey}"]`)?.focus()
  }
  async function run(job, signingIn = false) {
    if (busy) return
    busy = true
    notice = ''
    redraw()
    try { await job() } catch (error) {
      notice = problem(error, signingIn)
      if (notice === 'stale' && job.reset) notice = 'noreset'
      if (notice === 'session' && !api.signedIn) state = undefined
      if (notice === 'stale') { try { state = await api.act('read') } catch {} }
    } finally {
      busy = false
      if (onLive()) redraw()
    }
  }
  // Quiet background check so B sees A's request without pressing anything.
  async function poll() {
    if (busy || !api.signedIn || !onLive() || document.visibilityState === 'hidden') return
    try {
      const latest = await api.act('read')
      if (busy || JSON.stringify(latest) === JSON.stringify(state)) return
      state = latest
      if (notice === 'network') notice = ''
      if (onLive()) redraw()
    } catch {}
  }
  if (browser) {
    timer = setInterval(poll, 4000)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll() })
  }
  function refresh() {
    if (api.signedIn) return run(async () => { state = await api.act('read') })
  }
  root.addEventListener('click', event => {
    const action = event.target.closest('[data-live-action]')?.dataset.liveAction
    if (!action) return
    if (action === 'ask-reset' || action === 'cancel-reset') {
      confirmingReset = action === 'ask-reset'
      redraw()
      root.querySelector(`[data-live-action="${confirmingReset ? 'cancel-reset' : 'ask-reset'}"]`)?.focus()
      return
    }
    confirmingReset = false
    const job = async () => {
      if (action === 'logout') {
        await api.signOut()
        state = undefined
      } else state = await api.act(action, undefined, state?.topic)
    }
    job.reset = action === 'reset'
    run(job)
  })
  root.addEventListener('submit', event => {
    if (!['live-login','live-topic'].includes(event.target.id)) return
    event.preventDefault()
    const data = new FormData(event.target)
    if (event.target.id === 'live-login') {
      run(async () => {
        await api.signIn(data.get('email').trim(), data.get('password'))
        state = await api.act('read')
      }, true)
    } else if (data.get('topic').trim()) {
      event.target.reset()
      run(async () => { state = await api.act('propose-topic', data.get('topic').trim(), state?.topic) })
    }
  })
  return { view, refresh, stop: () => clearInterval(timer) }
}
