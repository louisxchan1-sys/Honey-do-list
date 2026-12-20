// 你畫我猜（合作）：畫嘅人錄低筆跡，猜嘅人重播再用打亂字格砌答案。
import { useEffect, useMemo, useRef, useState } from 'react'
import { BUILTIN_WORDS, COOP_ROUNDS, rk, rng, shuffle, wordTiles, type Match, type Round } from '../lib/games'
import { useGameWords } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'

/** 筆跡：每筆一串 [x, y, ms]，座標 0–1000，ms 由開始畫計。 */
type Stroke = [number, number, number][]
const SIZE = 320

function paint(g: CanvasRenderingContext2D, strokes: Stroke[], until = Infinity) {
  g.clearRect(0, 0, SIZE, SIZE)
  g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#2b2a28'
  for (const s of strokes) {
    const pts = s.filter((p) => p[2] <= until)
    if (!pts.length) continue
    g.beginPath()
    pts.forEach(([x, y], i) => (i ? g.lineTo((x * SIZE) / 1000, (y * SIZE) / 1000) : g.moveTo((x * SIZE) / 1000, (y * SIZE) / 1000)))
    if (pts.length === 1) g.lineTo((pts[0][0] * SIZE) / 1000 + 0.1, (pts[0][1] * SIZE) / 1000)
    g.stroke()
  }
}

export function Drawer({ seed, custom, onSubmit }: { seed: number; custom: string[]; onSubmit: (word: string, strokes: string) => void }) {
  const choices = useMemo(() => shuffle([...new Set([...custom, ...BUILTIN_WORDS])], rng(seed)).slice(0, 3), [seed, custom])
  const [word, setWord] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const t0 = useRef(0)
  const [count, setCount] = useState(0)
  const pt = (e: React.PointerEvent): [number, number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * 1000), Math.round(performance.now() - t0.current)]
  }
  const redraw = () => paint(canvas.current!.getContext('2d')!, strokes.current)
  if (!word) {
    return (
      <div className="draw-pick">
        <p className="muted">揀一個詞嚟畫（對方睇唔到）</p>
        {choices.map((w) => <button key={w} className="btn ghost tap" onClick={() => { sfx('tap'); setWord(w) }}>{w}</button>)}
      </div>
    )
  }
  return (
    <div className="arcade">
      <p className="arcade-head">畫：<b>{word}</b></p>
      <canvas ref={canvas} className="draw-pad" width={SIZE} height={SIZE} aria-label="畫板"
        onPointerDown={(e) => {
          if (!strokes.current.length) t0.current = performance.now()
          e.currentTarget.setPointerCapture(e.pointerId)
          strokes.current.push([pt(e)]); redraw()
        }}
        onPointerMove={(e) => {
          const s = strokes.current.at(-1)
          const p = pt(e)
          // 每 8 單位先記一點，免得筆跡太大
          if (e.buttons && s && Math.hypot(p[0] - s.at(-1)![0], p[1] - s.at(-1)![1]) >= 8) { s.push(p); redraw() }
        }}
        onPointerUp={() => setCount(strokes.current.length)} />
      <div className="sheet-actions">
        <button className="btn ghost" disabled={!count} onClick={() => { strokes.current.pop(); setCount(strokes.current.length); redraw() }}>還原一筆</button>
        <button className="btn primary" disabled={!count} onClick={() => { sfx('good'); onSubmit(word, JSON.stringify(strokes.current)) }}>畫好，交俾對方</button>
      </div>
    </div>
  )
}

export function Guesser({ r, seed, onSubmit }: { r: Round; seed: number; onSubmit: (guess: string, ms: number) => void }) {
  const strokes = useMemo(() => JSON.parse(r.strokes ?? '[]') as Stroke[], [r.strokes])
  const tiles = useMemo(() => wordTiles(r.word ?? '', seed), [r.word, seed])
  const canvas = useRef<HTMLCanvasElement>(null)
  const [picked, setPicked] = useState<number[]>([])
  const [start] = useState(Date.now)
  const [replay, setReplay] = useState(0)
  const len = [...(r.word ?? '')].length
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!
    const t = performance.now()
    let raf = 0
    const end = strokes.at(-1)?.at(-1)?.[2] ?? 0
    const tick = () => {
      const elapsed = (performance.now() - t) * Math.max(1, end / 15000)
      paint(g, strokes, elapsed)
      if (elapsed < end) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [strokes, replay])
  const tap = (i: number) => {
    if (picked.includes(i) || picked.length >= len) return
    sfx('tap')
    const next = [...picked, i]
    setPicked(next)
    if (next.length === len) {
      const guess = next.map((n) => tiles[n]).join('')
      sfx(guess === r.word ? 'good' : 'bad')
      onSubmit(guess, Date.now() - start)
    }
  }
  return (
    <div className="arcade">
      <canvas ref={canvas} className="draw-pad" width={SIZE} height={SIZE} aria-label="對方畫嘅嘢（重播中）" />
      <button className="link" onClick={() => setReplay(replay + 1)}>重播筆跡</button>
      <div className="guess-slots" aria-live="polite">
        {Array.from({ length: len }, (_, i) => <span key={i}>{picked[i] !== undefined ? tiles[picked[i]] : ''}</span>)}
      </div>
      <div className="guess-tiles">
        {tiles.map((c, i) => <button key={i} className="chip tap" disabled={picked.includes(i)} onClick={() => tap(i)}>{c}</button>)}
      </div>
      {picked.length > 0 && <button className="link" onClick={() => setPicked([])}>清除重砌</button>}
    </div>
  )
}

/** 一題：輪流做畫嘅人。上一題答案同得分顯示喺頂。 */
export function DrawGuess({ m, r, me, seed, hid, names, onDraw, onGuess }: {
  m: Match; r: Round; me: string; seed: number; hid: string; names: Record<string, string>
  onDraw: (word: string, strokes: string) => void; onGuess: (guess: string, ms: number) => void
}) {
  const words = useGameWords(hid)
  const custom = useMemo(() => words.map((w) => w.word), [words])
  const prev = m.rounds[rk(m.round - 1)]
  const drawer = r.drawer!
  const who = names[drawer] ?? '對方'
  return (
    <>
      {prev && <p className="muted small center">上一題「{prev.word}」{prev.points ? `答啱 +${prev.points}` : `答錯（猜咗「${prev.guess}」）`}</p>}
      <p className="center small">第 {m.round + 1}／{COOP_ROUNDS} 題 · {drawer === me ? '你畫' : `${who} 畫，你猜`}</p>
      {drawer === me
        ? r.strokes ? <p className="muted center">畫好咗，等對方猜…</p> : <Drawer key={m.round} seed={seed} custom={custom} onSubmit={onDraw} />
        : r.strokes ? <Guesser key={m.round} r={r} seed={seed} onSubmit={onGuess} /> : <p className="muted center">等 {who} 畫…</p>}
    </>
  )
}
