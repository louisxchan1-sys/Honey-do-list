// 各款對戰遊戲嘅畫面。規則喺 lib/games.ts；呢度只負責玩同交結果。
import { useEffect, useRef, useState } from 'react'
import { BOARD, CATTAP_MS, MOVE_MS, catTapPlan, memoryDeck, numRace, rng, type Round } from '../lib/games'
import { sfx } from '../lib/sfx'

import { useNow } from '../lib/gamesDb'

interface BoardProps { r: Round; me: string; players: string[]; live: boolean; names: Record<string, string>; onMove: (cell: number) => void }

/** 五子棋（點格）同四連棋（點行）。即時每步 15 秒。 */
export function Board({ r, me, players, live, names, onMove }: BoardProps) {
  const spec = BOARD[r.game]!
  const now = useNow()
  const myTurn = r.turn === me
  const left = Math.max(0, Math.ceil((MOVE_MS - (now - r.moveAt)) / 1000))
  const mark = me === players[0] ? 'a' : 'b'
  const c4 = r.game === 'connect4'
  return (
    <div className="board-wrap">
      <p className={`turn-note ${myTurn ? 'mine' : ''}`}>
        {myTurn ? '輪到你' : `等 ${names[r.turn ?? ''] ?? '對方'} 落子`}{live && r.turn ? ` · ${left} 秒` : ''}
        <span className={`stone ${mark}`} aria-label="你嘅子" />
      </p>
      <div className={`board ${c4 ? 'c4' : 'gomoku'}`} style={{ gridTemplateColumns: `repeat(${spec.w}, 1fr)` }}>
        {[...r.board].map((c, i) => (
          <button key={i} className={`cell ${i === r.last ? 'last' : ''}`} disabled={!myTurn || (!c4 && c !== '.')}
            aria-label={`第 ${Math.floor(i / spec.w) + 1} 行第 ${(i % spec.w) + 1} 格`}
            onClick={() => { sfx('tap'); onMove(c4 ? i % spec.w : i) }}>
            {c !== '.' && <span className={`stone ${c}`} />}
          </button>
        ))}
      </div>
    </div>
  )
}

interface PlayProps { seed: number; onDone: (score: number) => void; onLive?: (score: number) => void }

/** 30 秒拍貓（+1），拍狗（−2）。 */
export function CatTap({ seed, onDone, onLive }: PlayProps) {
  const [start] = useState(Date.now)
  const [score, setScore] = useState(0)
  const [hit, setHit] = useState<Set<number>>(new Set())
  const [plan] = useState(() => catTapPlan(seed))
  const now = useNow(100)
  const t = now - start
  useEffect(() => { if (t >= CATTAP_MS) onDone(score) }, [t >= CATTAP_MS]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onLive?.(score) }, [score]) // eslint-disable-line react-hooks/exhaustive-deps
  const showing = new Map(plan.flatMap((p, i) => (p.at <= t && t < p.at + 900 && !hit.has(i) ? [[p.cell, i] as const] : [])))
  const tap = (cell: number) => {
    const i = showing.get(cell)
    if (i === undefined) return
    setHit(new Set(hit).add(i))
    const dog = plan[i].dog
    sfx(dog ? 'bad' : 'good')
    setScore((s) => s + (dog ? -2 : 1))
  }
  return (
    <div className="arcade">
      <p className="arcade-head"><b>{score}</b> 分 · 剩 {Math.max(0, Math.ceil((CATTAP_MS - t) / 1000))} 秒</p>
      <div className="tap-grid">
        {Array.from({ length: 9 }, (_, c) => {
          const i = showing.get(c)
          return (
            <button key={c} className="hole" onPointerDown={() => tap(c)} aria-label={`洞 ${c + 1}`}>
              {i !== undefined && <span className="popper">{plan[i].dog ? '🐶' : '🐱'}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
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
      <p className="arcade-head"><b>{((now - start) / 1000).toFixed(1)}</b> 秒 · 配咗 {got.size / 2}／8</p>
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

/** 數字競速：十條數，答錯罰 3 秒；交總用時（ms）。 */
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

const PIN_MS = 60_000

/** 貓咪彈球：拖動貓爪接毛球，撞魚得分；三條命或 60 秒完。各自玩，同一種子 = 同樣嘅魚。 */
export function Pinball({ seed, onDone, onLive }: PlayProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const paddle = useRef(0.5)
  const [hud, setHud] = useState({ score: 0, lives: 3, left: 60 })
  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    const W = el.width, H = el.height
    let s = seed >>> 0
    const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
    const direction = rng(seed)
    const fish = () => ({ x: 30 + rand() * (W - 60), y: 40 + rand() * (H * 0.4) })
    let target = fish()
    let ball = { x: W / 2, y: H * 0.6, vx: 2.4, vy: -3.2 }
    let score = 0, lives = 3, raf = 0, ended = false
    const start = performance.now()
    const finish = () => { if (!ended) { ended = true; onDone(score) } }
    function tick() {
      const px = paddle.current * W
      ball.x += ball.vx; ball.y += ball.vy
      if (ball.x < 8 || ball.x > W - 8) ball.vx *= -1
      if (ball.y < 8) ball.vy = Math.abs(ball.vy)
      if (ball.vy > 0 && ball.y > H - 30 && ball.y < H - 18 && Math.abs(ball.x - px) < 42) {
        ball.vy = -Math.min(6, Math.abs(ball.vy) * 1.02)
        ball.vx = Math.max(-6, Math.min(6, ball.vx + (ball.x - px) / 18))
        sfx('tap')
      }
      if (Math.hypot(ball.x - target.x, ball.y - target.y) < 22) {
        score++; target = fish(); sfx('good'); onLive?.(score)
      }
      if (ball.y > H + 10) {
        lives--; sfx('bad')
        ball = { x: W / 2, y: H * 0.5, vx: direction() > 0.5 ? 2.4 : -2.4, vy: -3.2 }
      }
    }
    // 固定物理步長，60 Hz 和 120 Hz 裝置速度一致。
    let last = start
    const step = (t: number) => {
      while (last + 1000 / 60 <= Math.min(t, start + PIN_MS) && lives > 0) {
        tick()
        last += 1000 / 60
      }
      const px = paddle.current * W
      const left = Math.max(0, Math.ceil((PIN_MS - (t - start)) / 1000))
      g.clearRect(0, 0, W, H)
      g.font = '28px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText('🐟', target.x, target.y)
      g.fillText('🧶', ball.x, ball.y)
      g.fillStyle = '#8a6bb8'; g.beginPath(); g.roundRect(px - 40, H - 22, 80, 12, 6); g.fill()
      setHud({ score, lives, left })
      if (lives <= 0 || left <= 0) return finish()
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    paddle.current = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
  }
  return (
    <div className="arcade">
      <p className="arcade-head"><b>{hud.score}</b> 分 · {'❤️'.repeat(hud.lives)} · 剩 {hud.left} 秒</p>
      <canvas ref={canvas} className="pin" width={320} height={420} onPointerMove={move} onPointerDown={move} aria-label="彈球場，左右拖動接球" />
    </div>
  )
}
