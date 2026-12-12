export const freshDemo = () => ({ exchanges: {}, gifts: {}, episodes: {} })
export function loadDemo(storage) {
  try {
    return JSON.parse(storage.getItem('uw-demo')) || freshDemo()
  } catch {
    return freshDemo()
  }
}
export function sendExchange(demo, member, profile) {
  if (['pending', 'accepted'].includes(demo.exchanges[member]?.status)) return
  demo.exchanges[member] = { status: 'pending', profile }
}

export function replyExchange(demo, member, actor, status) {
  const exchange = demo.exchanges[member]
  if (exchange?.status !== 'pending') return
  if ((actor === member && ['accepted','declined'].includes(status)) ||
      (actor === 'self' && status === 'withdrawn')) exchange.status = status
}

export function inviteEpisode(demo, member, actor) {
  if (actor !== 'self' || demo.exchanges[member]?.status !== 'accepted') return
  if (!demo.episodes[member] || demo.episodes[member].status === 'declined') {
    demo.episodes[member] = { status: 'pending' }
  }
}

export function episodeAction(demo, member, actor, action, value) {
  const episode = demo.episodes[member]
  if (!episode || !['self', member].includes(actor)) return
  if (episode.status === 'pending' && actor === member && ['accept', 'decline'].includes(action)) {
    episode.status = action === 'accept' ? 'planning' : 'declined'
  }
  if (episode.status !== 'planning') return
  if (action === 'propose-topic' && !episode.topic?.confirmed && value?.trim()) {
    episode.topic = { text: value.trim(), proposer: actor, confirmed: false }
  }
  if (action === 'confirm-topic' && episode.topic && episode.topic.proposer !== actor) {
    episode.topic.confirmed = true
  }
  if (!episode.topic?.confirmed) return
  if (['save-outline', 'submit-outline'].includes(action) && (action === 'save-outline' || value?.trim())) {
    episode.outlines ??= {}
    episode.outlines[actor] = { text: value, submitted: action === 'submit-outline' }
    delete episode.recordingConsent
  }
  if (action === 'book' && actor === 'self' &&
      !['pending','accepted'].includes(episode.booking?.status) &&
      Number.isFinite(Date.parse(value.at)) && Date.parse(value.at) > Date.now() && value.language) {
    episode.booking = { at: value.at, language: value.language, status: 'pending' }
  }
  if (episode.booking?.status === 'pending' && actor === member) {
    if (action === 'accept-booking') episode.booking.status = 'accepted'
    if (action === 'decline-booking') episode.booking.status = 'declined'
  }
  if (action === 'cancel-booking' && episode.booking?.status === 'accepted') {
    episode.booking.status = 'cancelled'
    delete episode.recordingConsent
  }
  if (readyToRecord(episode, member) && !episode.recorded) {
    episode.recordingConsent ??= {}
    if (action === 'accept-recording') episode.recordingConsent[actor] = true
    if (action === 'decline-recording') episode.recordingConsent[actor] = false
    if (action === 'record' && ['self',member].every(id => episode.recordingConsent[id] === true)) {
      episode.recorded = true
      episode.review = { version: 1, approvals: {} }
    }
  }
  if (episode.review && !episode.review.published) {
    const both = ['self', member].every(id => episode.review.approvals[id] === true)
    if (action === 'review' && both) episode.review.checked = true
    if (action === 'publish' && both && episode.review.checked) episode.review.published = true
    if (action === 'revise') {
      episode.review = { version: episode.review.version + 1, approvals: {} }
    }
    if (action === 'approve' || action === 'reject') {
      episode.review.approvals[actor] = action === 'approve'
      if (action === 'reject') delete episode.review.checked
    }
  }
}

export function readyToRecord(episode, member) {
  return episode.booking?.status === 'accepted' &&
    ['self', member].every(id => episode.outlines?.[id]?.submitted)
}
