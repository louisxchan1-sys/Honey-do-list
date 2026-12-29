import { waitingOn, type Match } from './games'
import { formatKlondikeTime } from './klondike'

export function matchStatusLabel(m: Match, me: string, names: Record<string, string>) {
  if (m.status === 'pending') return m.accepted.includes(me) ? '等待同意' : '待接受'
  if (m.status === 'active') return waitingOn(m).includes(me) ? '輪到你' : '等待對方'
  if (m.status === 'void') return '逾期作廢'
  if (m.status === 'cancelled') return '已取消'
  if (m.kind === 'coop') {
    if (m.games[0] === 'klondike') {
      const coop = m.rounds?.r0?.klondike?.coop
      if (coop?.status === 'cleared') return `合作通關 · ${formatKlondikeTime(coop.elapsedMs)}`
      return `合作收牌 ${coop ? coop.foundations : 0}/52`
    }
    return `合作 ${m.score} 分`
  }
  if (m.winner === 'draw') return '和局'
  return `${m.winner === me ? '你' : names[m.winner!] ?? '對方'}勝${m.endReason === 'forfeit' ? '（斷線判負）' : ''}`
}
