// 輕量對局卡片（供首頁「未完成挑戰」與聊天室引用卡使用，避免把整個小遊戲大廳打包進首屏）。
import { DIFFICULTY_LABEL, formatLabel, matchDifficulty, matchTitle, waitingOn, type Match } from '../lib/games'
import { useMatch } from '../lib/gamesDb'
import { matchStatusLabel } from '../lib/matchLabel'
import type { Household } from '../lib/types'
import { GameArt } from './GameArt'

export function MatchRow({ m, me, household, onOpen }: { m: Match; me: string; household: Household; onOpen: () => void }) {
  const mine = waitingOn(m).includes(me)
  const diff = matchDifficulty(m)
  return (
    <button className={`match-row tap ${mine ? 'mine' : ''}`} onClick={onOpen}>
      <GameArt game={m.games[0]} size={44} />
      <span className="match-row-text">
        <span className="match-row-head">
          <b>{matchTitle(m)}</b>
          <span className={`diff-badge diff-${diff}`}>{DIFFICULTY_LABEL[diff]}</span>
        </span>
        <small>
          {m.mode === 'live' ? '即時' : '非同步'} · {formatLabel(m)}
          {m.stakeResult ? ` · 彩頭：${m.stakeResult}` : ''}
        </small>
      </span>
      <span className={`pill ${mine ? 'me' : 'partner'}`}>{matchStatusLabel(m, me, household.memberNames)}</span>
    </button>
  )
}

/** 聊天室邀請卡／結果卡：若進行中清單找不到，則按需訂閱該單一對局文件。 */
export function MatchCard({ id, matches, me, household, onOpen }: { id: string; matches: Match[] | null; me: string; household: Household; onOpen: () => void }) {
  const cached = matches?.find((x) => x.id === id)
  const fetched = useMatch(household.id, cached ? null : id)
  const m = cached ?? (fetched === undefined ? undefined : fetched)
  if (m === undefined) return <div className="mention gone">載入中…</div>
  if (!m) return <div className="mention gone">對局已刪除</div>
  const ended = m.status !== 'pending' && m.status !== 'active'
  const diff = matchDifficulty(m)
  return (
    <button className="mention match-card" onClick={(e) => { e.stopPropagation(); onOpen() }}>
      <GameArt game={m.games[0]} size={46} />
      <span>
        <b>{ended ? '🎮 對局結果' : '🎮 挑戰邀請'}：{matchTitle(m)}</b>
        <small>
          {`${formatLabel(m)} · ${DIFFICULTY_LABEL[diff]} · `}
          {matchStatusLabel(m, me, household.memberNames)}
          {m.stakeResult ? ` · 彩頭：${m.stakeResult}` : m.status === 'pending' && m.stake.kind !== 'none' ? ' · 有彩頭' : ''}
        </small>
      </span>
    </button>
  )
}
