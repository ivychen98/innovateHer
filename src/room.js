// UW-37 to UW-39b Recording room: a live voice call between two members, recorded on each member's own
// device only after both agree. Audio goes directly between the two browsers (WebRTC); only the
// call set-up messages pass through Supabase (uw_room_send / uw_room_poll). Nothing is uploaded.
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }]

export function recordingRoom({ root, t, escape, api, partner, name, redraw, active, env = globalThis }) {
  let info = null
  let busy = false
  let reading = false
  let roomError = ''
  let error = ''
  let call = 'idle' // idle · waiting · connecting · connected · lost
  let talkOnly = false
  let rec = 'off' // off · on · paused · done
  let cursor = 0
  let pc = null
  let local = null
  let remote = null
  let audio = null
  let recorder = null
  let chunks = []
  let startedAt = 0
  let elapsed = 0
  let download = null
  let review = null
  let reviewError = false
  let keepPrivate = false
  let reviewAudio = null
  let stagedPath = null
  function setReview(next) {
    if (review?.version !== next.version && reviewAudio) {
      env.URL.revokeObjectURL(reviewAudio)
      reviewAudio = null
    }
    review = next
  }
  let graph = null
  let loop = null
  let tick = null
  let lastRead = 0
  let polling = false
  let lastHello = 0
  const caller = () => Boolean(info?.caller)
  const both = () => info?.myConsent === 'agree' && info?.partnerConsent === 'agree'
  const say = (en, zh) => t(en, zh).replace(/\{\}/g, escape(name))
  const draw = () => { if (active()) redraw() }

  async function read() {
    if (reading) return
    reading = true
    const before = JSON.stringify([info?.open, info?.myConsent, info?.partnerConsent, roomError, review, reviewError])
    lastRead = Date.now()
    try {
      const next = await api.room(partner)
      const withdrew = info && both() && !(next.myConsent === 'agree' && next.partnerConsent === 'agree')
      info = next
      roomError = ''
      if (withdrew && ['on', 'paused'].includes(rec)) finishRecording()
      if (!info.open && call !== 'idle') leave(false)
      if (info.open && api.release) {
        try { setReview(await api.release(partner)); reviewError = false }
        catch { reviewError = true }
      }
    } catch (failure) {
      roomError = failure?.code === 'PGRST202' ? 'migration' : 'unavailable'
      if (call !== 'idle') await leave(false)
    } finally { reading = false }
    if (before !== JSON.stringify([info?.open, info?.myConsent, info?.partnerConsent, roomError, review, reviewError])) draw()
  }

  async function job(work) {
    if (busy) return
    busy = true
    error = ''
    draw()
    try { await work() } catch (failure) {
      error = failure?.name === 'NotAllowedError' || failure?.name === 'NotFoundError' ? 'mic'
        : /consent_needed/.test(failure?.message || '') ? 'consent' : 'other'
    } finally { busy = false; draw() }
  }

  const send = (kind, payload = '') => api.roomSend(partner, kind, payload)

  function gathered(connection) {
    return new Promise(resolve => {
      if (connection.iceGatheringState === 'complete') return resolve()
      const done = () => { if (connection.iceGatheringState === 'complete') resolve() }
      connection.addEventListener('icegatheringstatechange', done)
      env.setTimeout(resolve, 3000)
    })
  }

  function peer() {
    closePeer()
    const connection = new env.RTCPeerConnection({ iceServers: ICE_SERVERS })
    pc = connection
    for (const track of local.getTracks()) pc.addTrack(track, local)
    connection.addEventListener('track', event => {
      if (connection !== pc) return
      remote = event.streams[0] || new env.MediaStream([event.track])
      if (audio) audio.srcObject = remote
      if (graph) graph.addRemote(remote)
    })
    connection.addEventListener('connectionstatechange', () => {
      if (connection !== pc) return
      if (pc.connectionState === 'connected') { call = 'connected'; draw() }
      if (pc.connectionState === 'failed' || (pc.connectionState === 'disconnected' && call === 'connected')) {
        call = 'lost'
        if (['on', 'paused'].includes(rec)) finishRecording()
        draw()
      }
    })
    return pc
  }

  let offeredAt = 0
  let offerId = ''
  async function offer() {
    // Both sides may say hello at once; one offer is enough unless the last one stalled or failed.
    if (pc && pc.connectionState !== 'failed' && Date.now() - offeredAt < 10000) return
    call = 'connecting'
    draw()
    const connection = peer()
    offeredAt = Date.now()
    const id = offerId = String(offeredAt) + Math.random().toString(36).slice(2, 6)
    await connection.setLocalDescription(await connection.createOffer())
    await gathered(connection)
    if (connection !== pc) return
    await send('offer', JSON.stringify({ id, description: connection.localDescription }))
  }

  async function answer(payload) {
    const { id, description } = JSON.parse(payload)
    call = 'connecting'
    draw()
    const connection = peer()
    await connection.setRemoteDescription(description)
    await connection.setLocalDescription(await connection.createAnswer())
    await gathered(connection)
    if (connection !== pc) return
    await send('answer', JSON.stringify({ id, description: connection.localDescription }))
  }

  async function handle(message) {
    if (message.kind === 'hello' || message.kind === 'hello-ack') {
      if (message.kind === 'hello' && !caller()) await send('hello-ack')
      if (caller()) await offer()
    } else if (message.kind === 'offer' && !caller()) await answer(message.payload)
    else if (message.kind === 'answer' && caller() && pc?.signalingState === 'have-local-offer') {
      // Only the answer to the latest offer fits the current connection.
      const { id, description } = JSON.parse(message.payload)
      if (id === offerId) await pc.setRemoteDescription(description)
    }
    else if (message.kind === 'bye') {
      if (['on', 'paused'].includes(rec)) finishRecording()
      closePeer()
      call = 'waiting'
      draw()
    } else if (message.kind === 'rec-start' && both() && !talkOnly && rec !== 'on') startRecording()
    else if (message.kind === 'rec-pause' && rec === 'on') pauseRecording()
    else if (message.kind === 'rec-resume' && rec === 'paused') resumeRecording()
    else if (message.kind === 'rec-stop' && ['on', 'paused'].includes(rec)) finishRecording()
  }

  async function poll() {
    if (polling || call === 'idle') return
    polling = true
    try {
      const messages = await api.roomPoll(partner, cursor)
      for (const message of messages) {
        cursor = Math.max(cursor, Number(message.id))
        if (message.kind === 'rec-stop' || message.kind === 'rec-start') await read()
        await handle(message)
      }
      if (Date.now() - lastRead > 4000) read()
      // Recover from a lost message or a stalled connection attempt.
      if (call === 'waiting' && Date.now() - lastHello > 10000) { lastHello = Date.now(); await send('hello') }
      if (caller() && call === 'connecting' && Date.now() - offeredAt > 10000) await offer()
    } catch {} finally { polling = false }
  }

  async function join() {
    await job(async () => {
      info = await api.room(partner)
      if (!info.open) throw new Error('room_closed')
      local = await env.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      cursor = Number(info.cursor) || 0
      if (!audio) {
        audio = env.document.createElement('audio')
        audio.autoplay = true
        audio.hidden = true
        audio.dataset.roomAudio = partner
        env.document.body.append(audio)
      }
      call = 'waiting'
      lastHello = Date.now()
      try { await send('hello') } catch (failure) {
        await leave(false)
        throw failure
      }
      env.clearInterval(loop)
      loop = env.setInterval(poll, 1000)
      meter()
    })
  }

  function closePeer() {
    offeredAt = 0
    const connection = pc
    pc = null
    connection?.close()
    remote = null
    if (audio) audio.srcObject = null
  }

  async function leave(tell = true) {
    if (['on', 'paused'].includes(rec)) finishRecording()
    if (tell && call !== 'idle') try { await send('bye') } catch {}
    env.clearInterval(loop)
    env.clearInterval(tick)
    closePeer()
    local?.getTracks().forEach(track => track.stop())
    local = null
    graph?.context.close()
    graph = null
    call = 'idle'
    draw()
  }

  // Mix both voices so each device keeps the whole conversation.
  function mix() {
    if (graph) return graph
    const context = new env.AudioContext()
    const destination = context.createMediaStreamDestination()
    const analyser = context.createAnalyser()
    analyser.fftSize = 256
    const add = stream => { const source = context.createMediaStreamSource(stream); source.connect(destination); source.connect(analyser) }
    add(local)
    let remoteAdded = false
    graph = { context, destination, analyser, addRemote(stream) { if (!remoteAdded && stream.getAudioTracks().length) { remoteAdded = true; add(stream) } } }
    if (remote) graph.addRemote(remote)
    return graph
  }

  function meter() {
    env.clearInterval(tick)
    tick = env.setInterval(() => {
      if (!active() || !local) return
      const { analyser } = mix()
      const data = new Uint8Array(analyser.frequencyBinCount)
      analyser.getByteFrequencyData(data)
      const level = Math.min(100, Math.round(data.reduce((sum, value) => sum + value, 0) / data.length * 1.6))
      const bar = root.querySelector('[data-room-level]')
      if (bar) bar.style.setProperty('--level', level + '%')
      const clock = root.querySelector('[data-room-clock]')
      if (clock) clock.textContent = time()
    }, 150)
  }

  const seconds = () => Math.floor((elapsed + (rec === 'on' ? Date.now() - startedAt : 0)) / 1000)
  const time = () => { const s = seconds(); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') }

  function startRecording() {
    const { destination } = mix()
    if (download) env.URL.revokeObjectURL(download.url)
    download = null
    keepPrivate = false
    stagedPath = null
    chunks = []
    elapsed = 0
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(kind => env.MediaRecorder.isTypeSupported?.(kind)) || ''
    recorder = new env.MediaRecorder(destination.stream, type ? { mimeType: type } : undefined)
    recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data) })
    recorder.addEventListener('stop', () => {
      const blob = new env.Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
      download = { url: env.URL.createObjectURL(blob), name: `unburwomen-${stamp}.${/mp4/.test(blob.type) ? 'm4a' : 'webm'}`, size: blob.size, blob }
      recorder = null
      draw()
    })
    // Small slices, so a dropped connection keeps everything recorded so far.
    recorder.start(1000)
    startedAt = Date.now()
    rec = 'on'
    draw()
  }
  function pauseRecording() { recorder?.pause(); elapsed += Date.now() - startedAt; rec = 'paused'; draw() }
  function resumeRecording() { recorder?.resume(); startedAt = Date.now(); rec = 'on'; draw() }
  function finishRecording() {
    if (rec === 'on') elapsed += Date.now() - startedAt
    rec = 'done'
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    draw()
  }

  // While nobody is in the call, check now and then whether the other person has agreed.
  const idleCheck = env.setInterval(() => { if (active() && call === 'idle' && !busy && Date.now() - lastRead > 4500) read() }, 5000)

  root.addEventListener('click', event => {
    const control = event.target.closest(`[data-room="${partner}"]`)
    if (!control || !active()) return
    const action = control.dataset.roomAction
    if (['agree', 'decline', 'withdraw'].includes(action)) return job(async () => { info = await api.room(partner, action); if (action !== 'agree' && ['on', 'paused'].includes(rec)) finishRecording() })
    if (action === 'private') return job(async () => {
      keepPrivate = true
      if (review?.version && !review.published) setReview(await api.release(partner, 'private', review.version))
    })
    if (action === 'review-upload') return job(async () => {
      if (!download?.size || download.size > 25 * 1024 * 1024) return
      stagedPath ??= await api.uploadRecording(download.blob)
      setReview(await api.release(partner, 'propose', review?.version, stagedPath))
      stagedPath = null
      keepPrivate = false
    })
    if (action === 'review-listen') return job(async () => {
      const blob = await api.reviewAudio(review.object)
      if (reviewAudio) env.URL.revokeObjectURL(reviewAudio)
      reviewAudio = env.URL.createObjectURL(blob)
    })
    if (action === 'approve' || action === 'publish') return job(async () => {
      setReview(await api.release(partner, action, review.version))
      keepPrivate = false
    })
    if (action === 'retry-room') return read()
    if (action === 'join') return join()
    if (action === 'leave') return leave()
    if (action === 'talk') { talkOnly = !talkOnly; return draw() }
    if (action === 'record') return job(async () => { await send('rec-start'); startRecording() })
    if (action === 'pause') return job(async () => { pauseRecording(); await send('rec-pause') })
    if (action === 'resume') return job(async () => { resumeRecording(); await send('rec-resume') })
    if (action === 'stop') return job(async () => { finishRecording(); await send('rec-stop') })
  })

  function publication(button) {
    if (!download && !review?.version) return ''
    return `<section class="room-download"><h3>${t('After recording', '录制结束后')}</h3>
      ${download ? `<p>${t('Download your copy to keep it on this device.', '下载你的一份录音，保存在自己的设备上。')}</p>
        <a class="button" href="${download.url}" download="${download.name}">${t('Download my recording', '下载我的录音')}</a>` : ''}
      ${!review?.published ? button('private', t('Keep my copy private', '仅保留私人副本')) : ''}
      ${keepPrivate ? `<p role="status">${t('Private copy selected. Your copy stays on this device.', '已选择保留私人副本，你的副本将留在此设备上。')}</p>` : ''}
      ${download?.size && !review?.published && !reviewError ? `<p>${t('Submitting shares this version privately with your collaborator for review. Upload limit: 25 MB.', '提交后，仅共创伙伴可以审阅这版录音。上传上限为 25 MB。')}</p>
        ${button('review-upload', review?.version ? t('Replace review version', '更换审阅版本') : t('Submit for joint review', '提交双方审阅'), { disabled: download.size > 25 * 1024 * 1024 })}` : ''}
      ${reviewError ? `<p role="status">${t('Shared review is unavailable. You can still download a private copy.', '共同审阅暂不可用，仍可下载私人副本。')}</p>` : ''}
      ${review?.published ? `<p role="status">${t('Published with both approvals.', '双方同意，已发布。')}</p>
        <a class="button primary" href="#published/${escape(review.version)}">${t('Open public episode', '打开公开播客')}</a>`
      : review?.version ? `<p>${t('Your approval', '你的同意')} · ${review.mine ? t('Approved', '已同意') : t('Pending', '未同意')}
        / ${t('Partner approval', '伙伴的同意')} · ${review.theirs ? t('Approved', '已同意') : t('Pending', '未同意')}</p>
        ${button('review-listen', t('Load the shared recording', '加载共同审阅的录音'))}
        ${reviewAudio ? `<audio controls src="${reviewAudio}"></audio>` : ''}
        ${button('approve', t('Agree to publish this version', '同意发布此版本'), { disabled: !reviewAudio || review.mine })}
        ${button('publish', t('Publish publicly', '公开发布'), { primary: true, disabled: !review.mine || !review.theirs })}` : ''}
      </section>`
  }

  function view() {
    const button = (action, label, { primary = false, disabled = false } = {}) =>
      `<button type="button" data-room="${partner}" data-room-action="${action}"${primary ? ' class="primary"' : ''} ${busy || disabled ? 'disabled' : ''}>${label}</button>`
    if (roomError) {
      const message = roomError === 'migration'
        ? t('The server is missing the recording-room update.', '服务器尚未部署录制间更新。')
        : t('Could not load the recording room. Try again.', '无法加载录制间，请重试。')
      return `<section class="panel room"><h2 tabindex="-1">${t('Recording room', '录制间')}</h2>
        <p role="status">${message}</p>${button('retry-room', t('Retry', '重试'))}</section>`
    }
    if (!info) { if (!busy && !reading) queueMicrotask(read); return '' }
    if (!info.open) return ''
    const consentText = value => value === 'agree' ? t('Agreed to record', '已同意录音') : value === 'decline' ? t('Not recording this time', '这次不录音') : t('Not decided yet', '尚未决定')
    const errors = { mic: ['Microphone not available. Allow microphone access in your browser and try again.', '无法使用麦克风。请在浏览器中允许麦克风权限后重试。'],
      consent: ['Both of you need to agree before recording.', '双方都同意后才能录音。'], other: ['Couldn’t finish that. Try again.', '操作没有完成，请重试。'] }
    const status = {
      idle: t('Not in the call', '尚未进入通话'),
      waiting: say('Waiting for {} to join…', '等待 {} 加入…'),
      connecting: t('Connecting…', '正在连接…'),
      connected: say('Connected with {}', '已与 {} 连线'),
      lost: t('Connection lost. Anything already recorded is kept on this device.', '连接已断开。已录下的内容会保留在此设备上。'),
    }[call]
    const consent = `<div class="room-consent">
      <div class="item"><span class="orb sm" aria-hidden="true"></span><div class="grow"><strong>${t('You', '你')}</strong><small>${consentText(info.myConsent)}</small></div>
        ${info.myConsent === 'agree' ? button('withdraw', t('Take back my agreement', '撤回同意')) : button('agree', t('Agree to record', '同意录音'), { primary: true }) + (info.myConsent === 'decline' ? '' : button('decline', t('Not this time', '这次不录')))}</div>
      <div class="item"><span class="orb sm pink" aria-hidden="true"></span><div class="grow"><strong>${escape(name)}</strong><small>${consentText(info.partnerConsent)}</small></div></div></div>`
    const recording = rec === 'on' || rec === 'paused'
    const recordControls = talkOnly ? `<p class="note">${t('Just talking: nothing is recorded in this call.', '只聊天：这次通话不录音。')}</p>`
      : recording ? `<div class="actions">${rec === 'on' ? button('pause', t('Pause', '暂停')) : button('resume', t('Resume', '继续'), { primary: true })}${button('stop', t('End recording', '结束录音'))}</div>`
      : `<div class="actions">${button('record', both() ? t('Start recording', '开始录音') : t('Start recording · needs both', '开始录音 · 需双方同意'), { primary: true, disabled: !both() || call !== 'connected' })}</div>
        ${both() && call !== 'connected' ? `<p class="note">${t('Join the call together to start recording.', '双方都进入通话后才能开始录音。')}</p>` : ''}`
    return `<section class="panel room" aria-labelledby="room-title-${partner}"><span class="cap">${t('Recording room', '录制间')}</span>
      <h2 id="room-title-${partner}" tabindex="-1">${say('Record your episode with {}', '和 {} 录制本期播客')}</h2>
      ${error ? `<p role="alert" class="error">${t(...errors[error])}</p>` : ''}
      ${consent}
      <div class="room-call"><div class="room-status" role="status"><span class="dot ${call}" aria-hidden="true"></span>${status}
        ${recording ? `<span class="rec-badge">● ${rec === 'on' ? t('Recording', '录音中') : t('Paused', '已暂停')} <span data-room-clock>${time()}</span></span>` : ''}</div>
        ${call !== 'idle' ? `<div class="level" aria-hidden="true"><span data-room-level></span></div>` : ''}
        <div class="actions">${call === 'idle' ? button('join', t('Join voice call', '进入语音通话'), { primary: true }) : button('leave', t('Leave call', '离开通话'))}
        ${recording ? '' : `<button type="button" data-room="${partner}" data-room-action="talk" aria-pressed="${talkOnly}">${t('Just talk, don’t record', '只聊天，不录音')}</button>`}</div>
        ${call === 'connected' || recording ? recordControls : ''}</div>
      ${publication(button)}
      <p class="note">${t('Recording stays on your device unless you submit it for joint review.', '录音先保存在你的设备上，只有主动提交才会进入双方审阅。')}
        ${t('If the connection drops, we keep what’s already recorded.', '如果连接中断，已录下的内容会保留。')}</p>
      <p class="note">${t('Either of you can take back your agreement at any time; recording stops on both devices.', '任何一方都可以随时撤回同意，双方设备上的录音都会停止。')}</p></section>`
  }

  return { view, refresh: read, stop: () => { env.clearInterval(idleCheck); leave() }, get call() { return call }, get recording() { return rec } }
}
