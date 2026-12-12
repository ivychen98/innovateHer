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
