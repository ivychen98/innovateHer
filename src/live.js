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
  const orb = (who, size = 'md') => `<span class="orb ${size}${who === 'A' ? ' pink' : ''}" aria-hidden="true"></span>`
  function steps() {
    const { step } = progress(state)
    return `<ol class="beads" aria-label="${t('Progress','进度')}">${stepNames.map((name, index) =>
      `<li${index === step ? ' aria-current="step"' : ''}${index < step ? ' class="done"' : ''}>
        <span class="bead" aria-hidden="true">${index < step ? '✓' : index + 1}</span>${t(...name)}
        ${index === 4 ? `<span class="both">🔒 ${t('BOTH','双方')}</span>` : ''}</li>`).join('')}</ol>`
  }
  function workspace() {
    const now = progress(state)
    const who = state?.ready ? `<div class="who">${orb(me())}<div><strong>${t('Signed in as','当前身份')} ${me()}</strong>
      ${api.email ? `<small>${escape(api.email)}</small>` : ''}</div></div>` : `<div class="who"><strong>${t('Signed in','已登录')}</strong></div>`
    return `<section class="panel live-bar">${who}
      <div class="actions">${button('read',t('Refresh inbox','刷新收件箱'))}${button('logout',t('Sign out','退出登录'))}</div>
      <small class="live-sync">${t('Updates automatically every few seconds.','页面每隔几秒自动更新。')}</small>
      ${state?.ready ? (confirmingReset ? `<div class="reset" role="group" aria-label="${t('Reset demo','重置演示')}">
        <p>${t('Reset the shared demo for both A and B? Everything goes back to the first step.','要为 A 和 B 重置共享演示吗？所有进度会回到第一步。')}</p>
        <div class="actions">${button('reset',t('Yes, reset for both','确认为双方重置'),true)}${button('cancel-reset',t('Cancel','取消'))}</div></div>`
        : `<div class="actions">${button('ask-reset',t('Reset demo for both','为双方重置演示'))}</div>`) : ''}</section>
      ${busy ? `<p role="status" class="note">${t('Updating…','更新中…')}</p>` : ''}
      ${state?.ready ? `<section class="panel steps-panel"><span class="cap">${t('Progress','进度')}</span>
        <h2>${t(`Your episode with ${partner()}`,`你和 ${partner()} 的播客`)}</h2>${steps()}
        <p class="next"><strong>${t('Next','下一步')}</strong><span>${nextText(now.next)}</span></p></section>
        <div class="two">${inbox()}${episode()}</div>`
        : state ? `<p>${t('Both confirmed test accounts are needed.','需要先创建并确认两个测试账号。')}</p>` : ''}`
  }
  function inbox() {
    const from = state.isA ? 'B' : 'A'
    let line, controls = ''
    if (state.isA) {
      line = state.exchange === 'pending' ? t('Waiting for B','等待 B 回应') : state.exchange === 'accepted' ? t('Cards exchanged with B','已和 B 交换卡片')
        : t('Exchange cards with B','和 B 交换卡片')
      if (['none','declined','withdrawn'].includes(state.exchange)) controls = button('send-exchange', t('Send card exchange request to B','向 B 发起交换请求'), true)
      if (state.exchange === 'pending') controls = button('withdraw-exchange',t('Withdraw request','撤回请求'))
    } else {
      line = state.exchange === 'pending' ? t('A wants to exchange cards','A 想和你交换卡片') : state.exchange === 'accepted' ? t('Cards exchanged with A','已和 A 交换卡片')
        : t('No requests yet','暂时没有请求')
      if (state.exchange === 'pending') controls = button('accept-exchange',t('Accept & share my card','接受并分享我的卡片'),true) + button('decline-exchange',t('Not now','暂时不了'))
    }
    return `<section class="panel"><span class="cap">${t('Notifications','通知')}</span><h2>${t('On-site inbox','站内收件箱')}</h2>
      <div class="item">${orb(from)}<div class="grow"><strong>${line}</strong><small>${t('Card exchange','交换卡片')}</small></div>
      <span class="tag">${status(state.exchange)}</span></div>
      ${controls ? `<div class="actions">${controls}</div>` : ''}
      <p class="note">${t('Exchanging cards is only an introduction. It never books a call, starts a recording or publishes anything.','交换卡片只是认识的开始，不会预约通话、开始录音或发布任何内容。')}</p></section>`
  }
  function episode() {
    if (state.exchange !== 'accepted') return ''
    let body = ''
    if (state.invite !== 'accepted') {
      if (state.isA) {
        body = `<div class="item">${orb('B')}<div class="grow"><strong>${state.invite === 'pending' ? t('Invitation sent to B','已向 B 发出邀请') : t('Invite B to co-create','邀请 B 共创')}</strong>
          <small>${t('You’ve exchanged cards','你们已交换卡片')}</small></div><span class="tag">${status(state.invite)}</span></div>
          ${['none','declined'].includes(state.invite) ? `<div class="actions">${button('invite',t('Invite B to co-create','邀请 B 共创'),true)}</div>` : ''}`
      } else {
        body = `<div class="item">${orb('A')}<div class="grow"><strong>${state.invite === 'pending' ? t('A invited you','A 邀请了你') : t('Waiting for A’s invitation','等待 A 的邀请')}</strong>
          <small>${t('You’ve exchanged cards','你们已交换卡片')}</small></div><span class="tag">${status(state.invite)}</span></div>
          ${state.invite === 'pending' ? `<div class="actions">${button('accept-invite',t('Yes, let’s plan','好，一起筹备'),true)}${button('decline-invite',t('Not now','暂时不了'))}</div>` : ''}`
      }
      body += `<p class="note">${t('Saying yes only starts planning. You’ll still choose the topic together.','同意只是开始筹备，话题仍由你们一起决定。')}</p>`
    } else body = topic()
    return `<section class="panel"><span class="cap">${t('Podcast co-creation','播客共创')}</span>
      <h2>${state.invite === 'accepted' ? t('Pick this episode’s topic together','共同选定本期话题') : t('Co-create an episode?','一起共创一期播客？')}</h2>${body}</section>`
  }
  function topic() {
    const by = state.myProposal ? t('Proposed by you','你提议的') : t(`Proposed by ${partner()}`,`${partner()} 提议的`)
    const proposer = state.myProposal ? me() : partner()
    return `${state.topic ? `<div class="topic-row${state.confirmed ? ' agreed' : ''}"><div><strong>${escape(state.topic)}</strong>
        <small>${state.confirmed ? t('Both agreed','双方已同意') : by + ' · ' + t('Waiting for the other person','等待另一方确认')}</small></div>
        <span class="pair">${state.confirmed ? orb('A','sm') + orb('B','sm') : orb(proposer,'sm')}</span></div>` : ''}
      ${state.topic && !state.myProposal && !state.confirmed ? `<div class="actions">${button('confirm-topic',t('Confirm this topic','确认这个话题'),true)}</div>` : ''}
      ${state.confirmed ? '' : `<form id="live-topic"><label>${state.topic ? t('Suggest a different topic','提议另一个话题') : t('Proposed topic','提议的话题')}
        <input name="topic" maxlength="100" required placeholder="${t('Suggest another topic','提议一个话题')}"></label>
        <button ${busy ? 'disabled' : ''}${state.topic ? '' : ' class="primary"'}>${t('Propose topic','提议话题')}</button></form>`}
      ${state.confirmed && !state.started ? `<div class="actions">${button('start',t('Start co-creating','开始共创'),true)}</div>` : ''}
      ${state.started ? `<p class="started" role="status"><span class="pair">${orb('A','sm')}${orb('B','sm')}</span>${t('Co-creation started','已开始共创')}</p>` : ''}
      <p class="note">${t('Topics you picked while browsing stay separate. This is just for this episode.','浏览时选的话题会单独保留，这里只决定本期话题。')}</p>`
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
    if (busy || !api.signedIn || !onLive()) return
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
    window.addEventListener('focus', poll)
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
