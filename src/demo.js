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
