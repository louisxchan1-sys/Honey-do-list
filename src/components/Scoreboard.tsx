import { useEffect, useState } from 'react'
import { levelInfo, titleFor, type Scores } from '../lib/points'
import type { Household } from '../lib/types'

interface Props {
  household: Household
  myUid: string
  scores: Scores
}

/** Both people's LV, progress and this week's points, plus the shared 家 level. */
export function Scoreboard({ household, myUid, scores }: Props) {
  const partner = household.members.find((m) => m !== myUid)
  const people = [myUid, ...(partner ? [partner] : [])]
  const home = levelInfo(scores.household, 2)

  return (
    <section className="scoreboard" aria-label="等級">
      <div className="score-people">
        {people.map((uid) => {
          const info = levelInfo(scores.total[uid] ?? 0)
          return (
            <div key={uid} className={`score-card ${uid === myUid ? 'me' : 'partner'}`}>
              <div className="score-head">
                <span className="score-name">{household.memberNames[uid] ?? '伴侶'}</span>
                <span className="lv">LV {info.level}</span>
              </div>
              <div className="score-title">{titleFor(info.level, household)}</div>
              <div className="bar"><span style={{ width: `${info.progress * 100}%` }} /></div>
              <div className="score-foot">
                <span>本週 <b>{fmt(scores.week[uid] ?? 0)}</b> 分</span>
                <span>差 {fmt(info.toNext)} 升級</span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="score-home">
        <span>🏠 家 LV {home.level}</span>
        <div className="bar home"><span style={{ width: `${home.progress * 100}%` }} /></div>
        <span className="muted">{fmt(scores.household)} 分</span>
      </div>
    </section>
  )
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/**
 * Celebrate when someone's level (or the household's) goes up since this phone last looked.
 * The first visit only records the current levels.
 */
export function useLevelUps(household: Household, scores: Scores | null) {
  const [shown, setShown] = useState<{ who: string; level: number; title: string } | null>(null)
  useEffect(() => {
    if (!scores) return
    const checks = [
      ...household.members.map((uid) => ({
        key: uid,
        level: levelInfo(scores.total[uid] ?? 0).level,
        who: household.memberNames[uid] ?? '伴侶',
        title: (l: number) => titleFor(l, household),
      })),
      { key: 'home', level: levelInfo(scores.household, 2).level, who: '我哋個家', title: () => '一齊加油！' },
    ]
    for (const c of checks) {
      const storeKey = `hd-lv-${household.id}-${c.key}`
      const seen = Number(localStorage.getItem(storeKey) || 0)
      if (c.level !== seen) localStorage.setItem(storeKey, String(c.level))
      if (seen && c.level > seen) setShown({ who: c.who, level: c.level, title: c.title(c.level) })
    }
  }, [household, scores])
  return { levelUp: shown, dismiss: () => setShown(null) }
}

export function LevelUp({ who, level, title, onClose }: { who: string; level: number; title: string; onClose: () => void }) {
  return (
    <div className="levelup-backdrop" onClick={onClose} role="dialog" aria-label="升級">
      <div className="levelup">
        <div className="confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} />)}</div>
        <p className="levelup-kicker">升級！</p>
        <p className="levelup-lv">LV {level}</p>
        <p className="levelup-who">{who}</p>
        <p className="levelup-title">{title}</p>
        <button className="btn primary" onClick={onClose}>好嘢</button>
      </div>
    </div>
  )
}
