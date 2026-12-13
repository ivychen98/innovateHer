import { liveClient } from './live-api.js'

export function liveDemo(root, { t, escape, render }) {
  const api = liveClient()
  let state
  let busy = false
  let notice = ''
  const button = (action, label, primary = false) =>
    `<button type="button" data-live-action="${action}" ${primary ? 'class="primary"' : ''} ${busy ? 'disabled' : ''}>${label}</button>`
  const statuses = {
    none: ['No request yet','暂无邀请'], pending: ['Waiting for a reply','等待回应'],
    accepted: ['Accepted','已接受'], declined: ['Declined','已拒绝'], withdrawn: ['Withdrawn','已撤回'],
  }
  const status = key => t(...statuses[key])
  function view() {
    return `<h1>${t('Two-account demo','双账号演示')}</h1>
      ${notice ? `<p role="alert" class="error">${notice === 'login'
        ? t('Could not sign in. Check your test email and password.', '登录失败，请检查测试账号和密码。')
        : t('Could not load or apply the action. Refresh and try again.', '加载或操作失败，请刷新状态后重试。')}</p>` : ''}
      ${api.signedIn ? workspace() : login()}`
  }
  function login() {
    return `<section class="panel"><h2>${t('Sign in with email and password','用邮箱和密码登录')}</h2>
      <form id="live-login">
        <label>${t('Test email','测试邮箱')}<input name="email" type="email" required autocomplete="username"></label>
        <label>${t('Password','密码')}<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="primary" ${busy ? 'disabled' : ''}>${t('Sign in','登录')}</button>
      </form></section>`
  }
  function workspace() {
    return `<section class="panel actions">
      ${state?.ready ? `<strong>${state.isA ? 'A' : 'B'}</strong>` : ''}
      ${button('read',t('Refresh inbox','刷新收件箱'))}${button('logout',t('Sign out','退出登录'))}
      </section>
      ${busy ? `<p role="status">${t('Updating…','更新中…')}</p>` : ''}
      ${state?.ready ? inbox() + episode() : state ? `<p>${t('Both confirmed test accounts are needed.','需要先创建并确认两个测试账号。')}</p>` : ''}`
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
      <p>${t('Card exchange','交换卡片')} · ${status(state.exchange)}</p>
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
      <p>${t('Co-creation invitation','共创邀请')} · ${status(state.invite)}</p>
      ${controls ? `<div class="actions">${controls}</div>` : ''}
      ${state.invite === 'accepted' ? topic() : ''}</section>`
  }
  function topic() {
    return `<h3>${t('Choose an episode topic together','共同选定播客话题')}</h3>
      ${state.topic ? `<p><strong>${escape(state.topic)}</strong> · ${state.confirmed ?
        t('Confirmed by both','双方已确认') : t('Waiting for the other person','等待另一方确认')}</p>` : ''}
      ${state.confirmed ? '' : `<form id="live-topic"><label>${t('Proposed topic','提议的话题')}
        <input name="topic" maxlength="100" required></label>
        <button ${busy ? 'disabled' : ''}>${t('Propose topic','提议话题')}</button>
        </form>`}
      ${state.topic && !state.myProposal && !state.confirmed ? button('confirm-topic',t('Confirm this topic','确认这个话题'),true) : ''}
      ${state.confirmed && !state.started ? button('start',t('Start co-creating','开始共创'),true) : ''}
      ${state.started ? `<p class="badge" role="status">${t('Co-creation started','已开始共创')}</p>` : ''}`
  }
  async function run(job, failure = 'action') {
    if (busy) return
    busy = true
    notice = ''
    render()
    try { await job() } catch { notice = failure }
    finally {
      busy = false
      if (window.location.hash === '#live') render()
    }
  }
  function refresh() {
    if (api.signedIn) return run(async () => { state = await api.act('read') })
  }
  root.addEventListener('click', event => {
    const action = event.target.closest('[data-live-action]')?.dataset.liveAction
    if (!action) return
    run(async () => {
      if (action === 'logout') {
        await api.signOut()
        state = undefined
      } else state = await api.act(action, undefined, state?.topic)
    })
  })
  root.addEventListener('submit', event => {
    if (!['live-login','live-topic'].includes(event.target.id)) return
    event.preventDefault()
    const data = new FormData(event.target)
    if (event.target.id === 'live-login') {
      run(async () => {
        await api.signIn(data.get('email').trim(), data.get('password'))
        state = await api.act('read')
      }, 'login')
    } else if (data.get('topic').trim()) {
      run(async () => { state = await api.act('propose-topic', data.get('topic').trim(), state?.topic) })
    }
  })
  return { view, refresh }
}
