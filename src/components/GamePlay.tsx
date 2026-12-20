// 批次二遊戲畫面（記憶翻牌、數字競速），維持完整可玩功能不破壞。
import { useState } from 'react'
import { memoryDeck, numRace } from '../lib/games'
import { useNow } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'

interface PlayProps {
  seed: number
  onDone: (score: number) => void
  onLive?: (score: number) => void
}

const FACES = ['🐱', '🐟', '🧶', '🐾', '🥛', '🐭', '📦', '🌙']

/** 記憶翻牌：同一副牌，計用時（ms），愈少愈好。 */
export function Memory({ seed, onDone }: PlayProps) {
  const [deck] = useState(() => memoryDeck(seed))
  const [start] = useState(Date.now)
  const [open, setOpen] = useState<number[]>([])
  const [got, setGot] = useState<Set<number>>(new Set())
  const now = useNow()
  const flip = (i: number) => {
    if (open.length === 2 || open.includes(i) || got.has(i)) return
    const next = [...open, i]
    setOpen(next)
    sfx('tap')
    if (next.length < 2) return
    const [a, b] = next
    if (deck[a] === deck[b]) {
      const g = new Set(got).add(a).add(b)
      setGot(g)
      setOpen([])
      sfx('good')
      if (g.size === deck.length) onDone(Date.now() - start)
    } else setTimeout(() => setOpen([]), 650)
  }
  return (
    <div className="arcade">
      <p className="arcade-head"><b>{((now - start) / 1000).toFixed(1)}</b> 秒 · 配對 {got.size / 2}／8</p>
      <div className="mem-grid">
        {deck.map((f, i) => {
          const up = open.includes(i) || got.has(i)
          return (
            <button key={i} className={`mem-card ${up ? 'up' : ''} ${got.has(i) ? 'got' : ''}`} onClick={() => flip(i)} aria-label={up ? FACES[f] : '未翻'}>
              <span>{up ? FACES[f] : '🐾'}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** 數字競速：十題心算，答錯罰 3 秒；交總用時（ms）。 */
export function NumRace({ seed, onDone, onLive }: PlayProps) {
  const [qs] = useState(() => numRace(seed))
  const [start] = useState(Date.now)
  const [i, setI] = useState(0)
  const [penalty, setPenalty] = useState(0)
  const [wrong, setWrong] = useState<number | null>(null)
  const now = useNow(100)
  const pick = (n: number) => {
    if (n !== qs[i].answer) {
      sfx('bad')
      setPenalty((p) => p + 3000)
      setWrong(n)
      return
    }
    sfx('good')
    setWrong(null)
    onLive?.(i + 1)
    if (i + 1 === qs.length) onDone(Date.now() - start + penalty)
    else setI(i + 1)
  }
  const q = qs[Math.min(i, qs.length - 1)]
  return (
    <div className="arcade">
      <p className="arcade-head">第 {i + 1}／{qs.length} 題 · <b>{((now - start + penalty) / 1000).toFixed(1)}</b> 秒</p>
      <p className="num-q">{q.text} = ?</p>
      <div className="num-choices">
        {q.choices.map((c) => (
          <button key={c} className={`btn ghost tap ${wrong === c ? 'wrong' : ''}`} onClick={() => pick(c)}>{c}</button>
        ))}
      </div>
    </div>
  )
}
