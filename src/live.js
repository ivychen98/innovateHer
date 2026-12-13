import { liveClient } from './live-api.js'
import { languages } from './data.js'
import { recordingRoom } from './room.js'

// Which notice to show for a failed request.
export function problem(error, signingIn = false) {
  if (!error?.status) return 'network'
  if (error.code === '42501') return 'denied'
  if (signingIn) return [400, 401, 422].includes(error.status) ? 'login' : 'action'
  if (error.status === 401) return 'session'
  if (error.status === 403) return 'denied'
  if (error.code === 'P0001' && /card_required/.test(error.message || '')) return 'card'
  if (error.code === 'P0002') return 'gone'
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
  const ep = state.ep
  if (!ep?.started) return { step: 6, next: 'done' }
  if (!ep.mySubmitted) return { step: 6, next: 'outline-write' }
  if (!ep.partnerSubmitted) return { step: 6, next: 'outline-wait' }
  const booking = ep.booking || {}
  if (booking.status === 'accepted') return { step: 8, next: 'booked' }
  if (booking.status === 'pending') return { step: 7, next: booking.mine ? 'time-wait' : 'time-answer' }
  return { step: 7, next: 'time-propose' }
}

// Turn a date into "Wed 17 Dec, 8:00 pm" in a given time zone (falls back to the viewer's own).
export function when(at, locale, zone) {
  try { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone || undefined }).format(new Date(at)) }
  catch { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at)) }
}

// The flow between two people. Without `pair` it is the fixed A/B test-account demo (#live);
// with `pair` ({ id, name }) it runs between the signed-in member and another registered member.
export function liveDemo(root, { t, escape, render, api = liveClient(), pair = null }) {
  const flowAct = (action, topic, expected) => pair ? api.pair(pair.id, action, topic, expected) : api.act(action, topic, expected)
  const epAct = (action, params) => pair ? api.pairEpisode(pair.id, action, params) : api.episode(action, params)
  const browser = typeof window !== 'undefined' && typeof document !== 'undefined'
  let state
  let busy = false
  let notice = ''
  let timer
  let confirmingReset = false
  const onLive = () => !browser || window.location.hash === (pair ? '#member/' + pair.id : '#live')
  const button = (action, label, primary = false) =>
    `<button type="button" data-live-action="${action}" ${primary ? 'class="primary"' : ''} ${busy ? 'disabled' : ''}>${label}</button>`
  const statuses = {
    none: ['Not sent yet','尚未发出'], pending: ['Waiting for a reply','等待回应'],
    accepted: ['Accepted','已接受'], declined: ['Declined','已拒绝'], withdrawn: ['Withdrawn','已撤回'],
  }
  const status = key => t(...(statuses[key] || statuses.none))
  const me = () => pair ? t('You','你') : state?.isA ? 'A' : 'B'
  // Escaped: nicknames are typed by members.
  const partner = () => pair ? escape(state?.partner?.nickname || pair.name) : state?.isA ? 'B' : 'A'
  const notices = {
    login: ['Could not sign in. Check the test email and password.', '登录失败，请检查测试邮箱和密码。'],
    network: ['Could not reach the server. Check your connection and try again.', '连不上服务器。请检查网络后重试。'],
    session: ['Your session has ended. Please sign in again.', '登录已过期，请重新登录。'],
    denied: ['This account is not one of the two test accounts for this demo.', '这个账号不是本演示的两个测试账号之一。'],
    stale: ['The other person already changed this step. The latest status is shown below.', '对方刚刚更新了这一步，下面已显示最新状态。'],
    action: ['Something went wrong. Refresh and try again.', '操作没有完成。请刷新状态后重试。'],
    card: ['Confirm your own card before sending or accepting a request.', '发送或接受请求前，请先确认你自己的卡片。'],
    gone: ['This card isn’t available', '这张卡片目前不可见'],
    noreset: ['Reset is not available yet. Apply the latest database migration first.', '暂时无法重置。请先在数据库应用最新迁移。'],
  }
  const stepNames = [
    ['Send exchange request','发起交换'], pair ? ['Cards exchanged','已交换卡片'] : ['B accepts the exchange','B 接受交换'],
    ['Invite to co-create','邀请共创'], pair ? ['Agree to co-create','同意共创'] : ['B accepts co-creation','B 接受共创'],
    ['Agree on a topic','共同确认话题'], ['Start co-creating','开始共创'],
    ['Write outlines','准备提纲'], ['Book a time','预约'], ['Record together','一起录制'],
  ]
  function nextText(next) {
    const other = partner()
    const texts = {
      'send-exchange': [`Send ${other} a card exchange request.`, `向 ${other} 发起交换卡片请求。`],
      'resend-exchange': ['The last request was not accepted. You can send a new one.', '上一次请求未被接受，你可以重新发出。'],
      'wait-request': [`Waiting for ${other} to send a card exchange request. It will appear here.`, `等待 ${other} 发来交换请求，收到后会显示在这里。`],
      'wait-exchange': [`Request sent. Waiting for ${other} to accept it in her inbox.`, `请求已发出，等待 ${other} 在站内收件箱接受。`],
      'answer-exchange': [`${other} sent you a card exchange request.`, `${other} 向你发来了交换卡片请求。`],
      'send-invite': [`Cards exchanged. Invite ${other} to co-create an episode.`, `已交换卡片。现在可以邀请 ${other} 共创一期播客。`],
      'wait-invite-sent': [`Cards exchanged. Waiting for ${other} to invite you to co-create.`, `已交换卡片，等待 ${other} 发来共创邀请。`],
      'wait-invite': [`Invitation sent. Waiting for ${other} to accept.`, `邀请已发出，等待 ${other} 接受。`],
      'answer-invite': [`${other} invited you to co-create an episode.`, `${other} 邀请你共创一期播客。`],
      'propose': ['Suggest a topic for your first episode. Either of you can propose.', '为第一期播客提一个话题，双方都可以提议。'],
      'wait-confirm': [`You proposed this topic. Waiting for ${other} to confirm it.`, `这是你提议的话题，等待 ${other} 确认。`],
      'confirm': [`${other} proposed this topic. Confirm it, or suggest a different one.`, `${other} 提议了这个话题。你可以确认，或提议另一个。`],
      'start': ['Topic agreed by both. Either of you can start co-creating.', '双方已确认话题，任一方都可以开始共创。'],
      'done': ['Co-creation started. Outlines, booking, recording and publishing continue in the local demo for now.', '已开始共创。提纲、预约、录音和发布目前在本地演示中继续体验。'],
      'outline-write': ['Write your outline. Your partner sees it only after you submit.', '写下你的提纲。提交之后对方才能看到。'],
      'outline-wait': [`Outline submitted. Waiting for ${other} to submit hers.`, `提纲已提交，等待 ${other} 提交她的提纲。`],
      'time-propose': ['Both outlines are in. Propose a time to talk.', '双方提纲都已提交，来约一个时间吧。'],
      'time-wait': [`You proposed a time. Waiting for ${other} to confirm it.`, `你提议了一个时间，等待 ${other} 确认。`],
      'time-answer': [`${other} proposed a time. Confirm it or suggest another.`, `${other} 提议了一个时间，你可以确认或提议其他时间。`],
      'booked': ['Time confirmed by both. When it’s time, go to the recording room below, agree to record and join the call together.', '双方已确认时间。到时间后，前往下方录制间，同意录音并一起进入通话。'],
    }
    return t(...texts[next])
  }
  function view() {
    if (pair) return `${notice ? `<p role="alert" class="error">${t(...notices[notice])}${notice === 'card' ? ` <a href="#card" data-return-to="member/${pair.id}">${t('Edit my card','编辑我的卡片')}</a>` : ''}</p>` : ''}
      ${busy && !state ? `<p role="status" class="note">${t('Loading…','加载中…')}</p>` : ''}${state?.ready ? flowPanels() : ''}`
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
        ${[4, 6, 7].includes(index) ? `<span class="both">🔒 ${t('BOTH','双方')}</span>` : ''}</li>`).join('')}</ol>`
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
      ${state?.ready ? flowPanels() : state ? `<p>${t('Both confirmed test accounts are needed.','需要先创建并确认两个测试账号。')}</p>` : ''}`
  }
  function flowPanels() {
    const now = progress(state)
    return `<section class="panel steps-panel"><span class="cap">${t('Progress','进度')}</span>
        <h2>${t(`Your episode with ${partner()}`,`你和 ${partner()} 的播客`)}</h2>${steps()}
        <p class="next"><strong>${t('Next','下一步')}</strong><span>${nextText(now.next)}</span></p>
        ${now.next === 'booked' && browser ? `<div class="actions"><button type="button" class="primary" data-go-room>${t('Go to the recording room','前往录制间')}</button></div>` : ''}</section>
        <div class="two">${inbox()}${episode()}</div>${planning()}`
  }
  function inbox() {
    const from = state.isA ? 'B' : 'A'
    let line, controls = ''
    if (state.isA) {
      line = state.exchange === 'pending' ? t(`Waiting for ${partner()}`,`等待 ${partner()} 回应`) : state.exchange === 'accepted' ? t(`Cards exchanged with ${partner()}`,`已和 ${partner()} 交换卡片`)
        : t(`Exchange cards with ${partner()}`,`和 ${partner()} 交换卡片`)
      if (['none','declined','withdrawn'].includes(state.exchange)) controls = button('send-exchange', t(`Send card exchange request to ${partner()}`,`向 ${partner()} 发起交换请求`), true)
      if (state.exchange === 'pending') controls = button('withdraw-exchange',t('Withdraw request','撤回请求'))
    } else {
      line = state.exchange === 'pending' ? t(`${partner()} wants to exchange cards`,`${partner()} 想和你交换卡片`) : state.exchange === 'accepted' ? t(`Cards exchanged with ${partner()}`,`已和 ${partner()} 交换卡片`)
        : t('No requests yet','暂时没有请求')
      if (state.exchange === 'pending') controls = button('accept-exchange',t('Accept & share my card','接受并分享我的卡片'),true) + button('decline-exchange',t('Not now','暂时不了'))
    }
    const needCard = pair && !state.myCardReady && state.exchange !== 'accepted'
    return `<section class="panel"><span class="cap">${t('Notifications','通知')}</span><h2>${t('On-site inbox','站内收件箱')}</h2>
      ${needCard ? `<p class="note">${t('Confirm your own card before sending or accepting a request.','发送或接受请求前，请先确认你自己的卡片。')}
        <a href="#card" data-return-to="member/${pair.id}">${t('Edit my card','编辑我的卡片')}</a></p>` : ''}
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
        body = `<div class="item">${orb('B')}<div class="grow"><strong>${state.invite === 'pending' ? t(`Invitation sent to ${partner()}`,`已向 ${partner()} 发出邀请`) : t(`Invite ${partner()} to co-create`,`邀请 ${partner()} 共创`)}</strong>
          <small>${t('You’ve exchanged cards','你们已交换卡片')}</small></div><span class="tag">${status(state.invite)}</span></div>
          ${['none','declined'].includes(state.invite) ? `<div class="actions">${button('invite',t(`Invite ${partner()} to co-create`,`邀请 ${partner()} 共创`),true)}</div>` : ''}`
      } else {
        body = `<div class="item">${orb('A')}<div class="grow"><strong>${state.invite === 'pending' ? t(`${partner()} invited you`,`${partner()} 邀请了你`) : t(`Waiting for ${partner()}’s invitation`,`等待 ${partner()} 的邀请`)}</strong>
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
  // UW-30 and UW-31: outlines and booking after both started co-creating.
  function planning() {
    if (!state.started || !state.ep) return ''
    if (state.ep.missing) return `<p class="note">${t('Apply migration 202612130003 to use outlines and booking.','应用迁移 202612130003 后才能使用提纲和预约。')}</p>`
    if (!state.ep.started) return ''
    return `<div class="two plan">${outlinePanel()}${bookingPanel()}</div>${roomPanel()}`
  }
  // UW-37, UW-38: the recording room opens once a time is confirmed and both outlines are in.
  let room = null
  function roomPanel() {
    const ep = state.ep
    if (!browser || ep.booking?.status !== 'accepted' || !ep.mySubmitted || !ep.partnerSubmitted) return ''
    // The demo uses its own room functions; A and B are fixed test accounts.
    const roomApi = pair ? api : { room: (_, action) => api.demoRoom(action), roomSend: (_, kind, payload) => api.demoRoomSend(kind, payload), roomPoll: (_, after) => api.demoRoomPoll(after),
      release: (...args) => api.release(...args), uploadRecording: blob => api.uploadRecording(blob),
      reviewAudio: path => api.reviewAudio(path) }
    room ??= recordingRoom({ root, t, escape, api: roomApi, partner: pair ? pair.id : 'demo', name: pair ? (state?.partner?.nickname || pair.name) : partner(), redraw, active: onLive })
    return room.view()
  }
  function outlinePanel() {
    const ep = state.ep
    const mark = done => done ? t('Submitted','已提交') : t('Editing','编辑中')
    return `<section class="panel"><span class="cap">${t('Write outlines','准备提纲')}</span><h2>${t('Episode outline','本期提纲')}</h2>
      <div class="item">${orb(me(),'sm')}<div class="grow"><strong>${t('You','你')}</strong></div><span class="tag">${mark(ep.mySubmitted)}</span>
        ${orb(partner(),'sm')}<div class="grow"><strong>${partner()}</strong></div><span class="tag">${mark(ep.partnerSubmitted)}</span></div>
      ${ep.mySubmitted ? `<blockquote><small>${t('Your outline','你的提纲')}</small><span>${escape(ep.myOutline)}</span></blockquote>
        <div class="actions">${button('ep:reopen-outline',t('Edit my outline','修改我的提纲'))}</div>`
      : `<form id="live-outline"><label>${t('Your outline','你的提纲')}
        <textarea name="body" maxlength="2400" placeholder="${t('What does a day in your life look like?','你的一天是什么样？')}">${escape(ep.myOutline)}</textarea></label>
        <div class="actions"><button value="submit-outline" class="primary" ${busy ? 'disabled' : ''}>${t('Submit outline','提交提纲')}</button>
        <button value="save-outline" ${busy ? 'disabled' : ''}>${t('Save outline draft','保存提纲草稿')}</button></div></form>`}
      ${ep.partnerSubmitted && ep.partnerOutline != null ? `<blockquote><small>${t(`${partner()}’s outline`,`${partner()} 的提纲`)}</small><span>${escape(ep.partnerOutline)}</span></blockquote>` : ''}
      <p class="note">${t('Both outlines are needed before recording.','录音前需要双方都提交提纲。')} ${t('Drafts are saved to your account, so you can continue on another device.','草稿保存在你的账号里，换设备也能继续写。')}</p></section>`
  }
  function bookingPanel() {
    const ep = state.ep
    const booking = ep.booking || {}
    const locale = t('en-AU','zh-CN')
    const ready = ep.mySubmitted && ep.partnerSubmitted
    const states = { pending: ['Waiting for a reply','等待回应'], accepted: ['Confirmed','已确认'], declined: ['Declined','已拒绝'], cancelled: ['Cancelled','已取消'] }
    const summary = booking.at ? `<div class="item booking"><div class="grow">
        <strong>${escape(when(booking.at, locale, ep.myZone))}</strong>
        <small>${t('You','你')} · ${escape(ep.myZone || '')}</small>
        <small>${partner()} · ${ep.partnerZone ? escape(when(booking.at, locale, ep.partnerZone)) + ' · ' + escape(ep.partnerZone) : t('Time zone not shared yet','时区尚未共享')}</small>
        <small>${t('Conversation language','对话语言')} · ${escape(languages[booking.language] || booking.language || '')}</small></div>
        <span class="tag">${t(...(states[booking.status] || states.pending))}</span></div>` : ''
    let controls = ''
    if (booking.status === 'pending' && !booking.mine) controls = button('ep:accept-time',t('Accept time','接受时段'),true) + button('ep:decline-time',t('Decline time','拒绝时段'))
    if (booking.status === 'pending' && booking.mine) controls = button('ep:cancel-time',t('Withdraw request','撤回请求'))
    if (booking.status === 'accepted') controls = button('ep:cancel-time',t('Cancel booking','取消预约'))
    const rescheduling = booking.status === 'accepted'
    const form = ready && !(booking.status === 'pending' && !booking.mine) ? `<form id="live-booking">
        <p class="label">${rescheduling ? t('Suggest a new time','提议新的时间') : t('Book a time','预约')}</p>
        <label>${t('Date and time','日期和时间')}<input type="datetime-local" name="at" required></label>
        <label>${t('Conversation language','对话语言')}<select name="language">${Object.entries(languages).map(([id, name]) =>
          `<option value="${id}"${id === (booking.language || 'en') ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
        <button class="${rescheduling ? '' : 'primary'}" ${busy ? 'disabled' : ''}>${t('Send booking request','发送预约请求')}</button>
        ${rescheduling ? `<p class="note">${t(`A new time needs ${partner()} to confirm again.`,`新的时间需要 ${partner()} 重新确认。`)}</p>` : ''}</form>` : ''
    return `<section class="panel"><span class="cap">${t('Book a time','预约')}</span><h2>${t('Find a time that works for both','找一个双方都方便的时间')}</h2>
      ${ready ? '' : `<p class="note">${t('Both outlines are needed before recording.','录音前需要双方都提交提纲。')}</p>`}
      ${summary}${controls ? `<div class="actions">${controls}</div>` : ''}${form}
      <p class="note">${t('Booking a time isn’t agreeing to record. You’ll each be asked before recording starts.','预约时间不代表同意录音，开始录音前会分别询问你们。')}</p></section>`
  }
  // Read both the shared flow and, once started, the episode plan.
  async function withEpisode(flow) {
    if (pair && flow?.ready) {
      // Either member may send a request or an invitation; the one who sent it waits, the other answers.
      flow = { ...flow, isA: flow.exchange !== 'accepted'
        ? (['none','declined','withdrawn'].includes(flow.exchange) || flow.exchangeMine)
        : (['none','declined'].includes(flow.invite) || flow.inviteMine) }
    }
    if (!flow?.ready || !flow.started) return { ...flow, ep: null }
    try { return { ...flow, ep: await epAct('read') } }
    catch (error) { return { ...flow, ep: error.status === 404 || error.code === 'PGRST202' ? { missing: true } : state?.ep ?? null } }
  }
  const load = async () => withEpisode(await flowAct('read'))
  // Re-render without losing a half-typed topic or the focused control.
  function redraw() {
    if (!browser) return render()
    const kept = ['#live-topic input', '#live-outline textarea', '#live-booking input']
      .map(selector => [selector, root.querySelector(selector)?.value])
    const focused = document.activeElement
    const focusKey = focused?.dataset?.liveAction ? `[data-live-action="${focused.dataset.liveAction}"]`
      : kept.find(([selector]) => focused && root.querySelector(selector) === focused)?.[0]
    render()
    for (const [selector, value] of kept) {
      const field = root.querySelector(selector)
      if (field && value) field.value = value
    }
    if (focusKey) root.querySelector(focusKey)?.focus()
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
      if (notice === 'stale') { try { state = await load() } catch {} }
      // UW-34: blocked (either way) or hidden: the member page shows the card as unavailable.
      if (notice === 'gone' && pair) { state = { gone: true }; notice = '' }
    } finally {
      busy = false
      if (onLive()) redraw()
    }
  }
  // Quiet background check so B sees A's request without pressing anything.
  async function poll() {
    if (busy || !api.signedIn || !onLive()) return
    try {
      const latest = await load()
      if (busy || JSON.stringify(latest) === JSON.stringify(state)) return
      state = latest
      if (notice === 'network') notice = ''
      if (onLive()) redraw()
    } catch (error) {
      if (pair && problem(error) === 'gone' && !state?.gone) { state = { gone: true }; if (onLive()) redraw() }
    }
  }
  if (browser) {
    timer = setInterval(poll, 4000)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll() })
    window.addEventListener('focus', poll)
  }
  function refresh() {
    if (api.signedIn) return run(async () => { state = await load() })
  }
  root.addEventListener('click', event => {
    if (!onLive()) return
    if (event.target.closest('[data-go-room]')) {
      const heading = root.querySelector('.room h2')
      heading?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      heading?.focus({ preventScroll: true })
      return
    }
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
      } else if (action.startsWith('ep:')) {
        await epAct(action.slice(3), { version: state?.ep?.booking?.version })
        state = await load()
      } else {
        const flow = await flowAct(action, undefined, state?.topic)
        if (action === 'reset') await api.episode('reset').catch(() => {})
        state = await withEpisode(flow)
      }
    }
    job.reset = action === 'reset'
    run(job)
  })
  root.addEventListener('submit', event => {
    if (!['live-login','live-topic','live-outline','live-booking'].includes(event.target.id)) return
    if (!onLive()) return
    event.preventDefault()
    const data = new FormData(event.target)
    if (event.target.id === 'live-outline') {
      const body = data.get('body')
      const action = event.submitter?.value || 'save-outline'
      return run(async () => { await epAct(action, { body }); state = await load() })
    }
    if (event.target.id === 'live-booking') {
      const at = new Date(data.get('at'))
      if (Number.isNaN(at.getTime())) return
      event.target.reset()
      return run(async () => { await epAct('propose-time', { at: at.toISOString(), language: data.get('language') }); state = await load() })
    }
    if (event.target.id === 'live-login') {
      run(async () => {
        await api.signIn(data.get('email').trim(), data.get('password'))
        state = await load()
      }, true)
    } else if (data.get('topic').trim()) {
      event.target.reset()
      run(async () => { state = await withEpisode(await flowAct('propose-topic', data.get('topic').trim(), state?.topic)) })
    }
  })
  return { view, refresh, stop: () => { clearInterval(timer); room?.stop() }, get state() { return state } }
}
