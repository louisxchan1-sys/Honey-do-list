// 你畫我猜 2.0：溫馨繪本畫室（3 套主題）、5 種畫具（鉛筆／圓頭麥克筆／噴霧／橡皮擦／油漆桶）、12 色盤、4 檔粗細、Undo/Redo、即時串流、高速筆觸回放與雙人畫廊收藏。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CANVAS_SIZE, DRAW_DIFFICULTY_CONFIG, DRAW_PALETTE, DRAW_PALETTE_NAMES, DRAW_WIDTHS,
  buildDrawHint, buildGuessTiles, canRedoDraw, canUndoDraw, createDrawHistory, encodeStrokePoints,
  galleryDocId, parseDrawPayload, pickDrawChoices, pushDrawOp, redoDrawOp, serializeDrawOps,
  toolToCode, undoDrawOp,
  type DrawHistory, type DrawOp, type DrawTool, type GalleryItem,
} from '../lib/draw'
import { createArtworkThumbnail, paperBgFor, renderDrawOps } from '../lib/drawCanvas'
import { matchDifficulty, other, rk, type Difficulty, type Match, type Round } from '../lib/games'
import { addToGallery, pushDrawLiveCanvas, useDrawLiveCanvas, useGameWords, useNow } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, TutorialModal } from './ArcadeShell'
import { CoupleGalleryModal, DrawReplayCanvas } from './CoupleGallery'

const TOOLS: { id: DrawTool; icon: string; label: string }[] = [
  { id: 'pencil', icon: '✏️', label: '鉛筆' },
  { id: 'marker', icon: '🖍️', label: '麥克筆' },
  { id: 'spray', icon: '💨', label: '噴霧' },
  { id: 'fill', icon: '🪣', label: '油漆桶' },
  { id: 'eraser', icon: '🧽', label: '橡皮' },
]

function DrawerStudio({
  hid,
  mid,
  roundIdx,
  me,
  seed,
  difficulty,
  liveMode,
  theme,
  custom,
  onSubmit,
}: {
  hid: string
  mid: string
  roundIdx: number
  me: string
  seed: number
  difficulty: Difficulty
  liveMode: boolean
  theme: string
  custom: string[]
  onSubmit: (word: string, opsJson: string) => void
}) {
  const cfg = DRAW_DIFFICULTY_CONFIG[difficulty]
  const paperBg = paperBgFor(theme)
  const choices = useMemo(() => pickDrawChoices(seed, difficulty, custom, 3), [seed, difficulty, custom])
  const [word, setWord] = useState<string | null>(null)
  const [tool, setTool] = useState<DrawTool>('pencil')
  const [colorIdx, setColorIdx] = useState(0)
  const [widthIdx, setWidthIdx] = useState(1)
  const [history, setHistory] = useState<DrawHistory>(() => createDrawHistory())
  const [startedAt, setStartedAt] = useState<number | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const activePts = useRef<[number, number, number][]>([])
  const drawingRef = useRef(false)
  const t0Ref = useRef(0)
  const lastSyncRef = useRef(0)
  const submittedRef = useRef(false)
  const now = useNow(500)

  const renderAll = useCallback((ops: readonly DrawOp[], previewOp?: DrawOp) => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    renderDrawOps(ctx, previewOp ? [...ops, previewOp] : ops, Infinity, paperBg)
  }, [paperBg])

  useEffect(() => {
    if (!word) return
    renderAll(history.present)
  }, [word, history.present, renderAll])

  // 即時模式節流同步畫布到猜題者
  const syncLive = useCallback((ops: readonly DrawOp[], force = false) => {
    if (!liveMode) return
    const ts = Date.now()
    if (!force && ts - lastSyncRef.current < 420) return
    lastSyncRef.current = ts
    const opsJson = serializeDrawOps(ops)
    pushDrawLiveCanvas(hid, mid, { r: roundIdx, opsJson, by: me, ts }).catch(() => {})
  }, [liveMode, hid, mid, roundIdx, me])

  const commitSubmit = useCallback((w: string, ops: readonly DrawOp[]) => {
    if (submittedRef.current) return
    submittedRef.current = true
    const finalOps: DrawOp[] = ops.length ? [...ops] : [{ t: 'x', ms: 0 }]
    const opsJson = serializeDrawOps(finalOps)
    sfx('good')
    onSubmit(w, opsJson)
  }, [onSubmit])

  // 作畫倒數（即時模式到時自動送出目前畫作）
  const leftSec = startedAt ? Math.max(0, cfg.timeSec - Math.floor((now - startedAt) / 1000)) : cfg.timeSec
  useEffect(() => {
    if (liveMode && word && startedAt && leftSec <= 0 && !submittedRef.current) {
      commitSubmit(word, history.present)
    }
  }, [liveMode, word, startedAt, leftSec, history.present, commitSubmit])

  const toCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>): [number, number, number] => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(CANVAS_SIZE - 1, Math.round(((e.clientX - rect.left) / rect.width) * CANVAS_SIZE)))
    const y = Math.max(0, Math.min(CANVAS_SIZE - 1, Math.round(((e.clientY - rect.top) / rect.height) * CANVAS_SIZE)))
    if (t0Ref.current === 0) t0Ref.current = performance.now()
    return [x, y, Math.max(0, Math.round(performance.now() - t0Ref.current))]
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toCanvasPt(e)
    if (tool === 'fill') {
      const fillOp: DrawOp = { t: 'f', c: colorIdx, x: p[0], y: p[1], ms: p[2] }
      const next = pushDrawOp(history, fillOp)
      setHistory(next)
      sfx('paintFill')
      syncLive(next.present, true)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = true
    activePts.current = [p]
    sfx('brush')
    const preview: DrawOp = { t: toolToCode(tool), c: colorIdx, w: widthIdx, d: encodeStrokePoints(activePts.current) }
    renderAll(history.present, preview)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || tool === 'fill') return
    const p = toCanvasPt(e)
    const prev = activePts.current[activePts.current.length - 1]
    const minDist = tool === 'spray' ? 7 : 4
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= minDist) {
      activePts.current.push(p)
      const preview: DrawOp = { t: toolToCode(tool), c: colorIdx, w: widthIdx, d: encodeStrokePoints(activePts.current) }
      renderAll(history.present, preview)
      syncLive([...history.present, preview], false)
    }
  }

  const finishStroke = () => {
    if (!drawingRef.current || tool === 'fill') return
    drawingRef.current = false
    if (!activePts.current.length) return
    const op: DrawOp = { t: toolToCode(tool), c: colorIdx, w: widthIdx, d: encodeStrokePoints(activePts.current) }
    activePts.current = []
    const next = pushDrawOp(history, op)
    setHistory(next)
    syncLive(next.present, true)
  }

  const handleUndo = () => {
    if (!canUndoDraw(history)) return
    sfx('tap')
    const next = undoDrawOp(history)
    setHistory(next)
    syncLive(next.present, true)
  }

  const handleRedo = () => {
    if (!canRedoDraw(history)) return
    sfx('tap')
    const next = redoDrawOp(history)
    setHistory(next)
    syncLive(next.present, true)
  }

  const handleClear = () => {
    if (!history.present.length) return
    sfx('tap')
    const ms = t0Ref.current ? Math.max(0, Math.round(performance.now() - t0Ref.current)) : 0
    const next = pushDrawOp(history, { t: 'x', ms })
    setHistory(next)
    syncLive(next.present, true)
  }

  if (!word) {
    return (
      <div className="draw-pick-v2">
        <p className="draw-pick-title">選一個詞開始作畫</p>
        <div className="draw-choice-list">
          {choices.map((entry) => (
            <button
              key={entry.word}
              type="button"
              className="draw-choice-btn tap"
              onClick={() => { sfx('tap'); setWord(entry.word); setStartedAt(Date.now()) }}
            >
              <b>{entry.word}</b>
              <span className="hl-chip">{entry.category}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="draw-studio">
      <div className="draw-word-bar">
        <span className="draw-word-pill">題目：<b>{word}</b></span>
        {liveMode && <span className={`hud-timer ${leftSec <= 12 ? 'urgent' : ''}`}>{leftSec}s</span>}
      </div>

      {/* 繪本木框畫布 */}
      <div className="draw-frame">
        <canvas
          ref={canvasRef}
          className="draw-canvas"
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          aria-label="繪本畫布"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>

      {/* 畫具列（5 畫具 + Undo / Redo / Clear） */}
      <div className="draw-tool-row">
        <div className="draw-tools" role="radiogroup" aria-label="畫具">
          {TOOLS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={tool === item.id}
              className={`draw-tool-btn tap ${tool === item.id ? 'on' : ''}`}
              onClick={() => { sfx('tap'); setTool(item.id) }}
            >
              <span aria-hidden="true">{item.icon}</span>
              <small>{item.label}</small>
            </button>
          ))}
        </div>
        <div className="draw-history-btns">
          <button type="button" className="tool-circle tap" disabled={!canUndoDraw(history)} onClick={handleUndo} aria-label="復原">↶</button>
          <button type="button" className="tool-circle tap" disabled={!canRedoDraw(history)} onClick={handleRedo} aria-label="重做">↷</button>
          <button type="button" className="tool-circle tap" disabled={!history.present.length} onClick={handleClear} aria-label="清空畫布">🗑</button>
        </div>
      </div>

      {/* 12 色盤 + 4 檔粗細 */}
      <div className="draw-palette-panel">
        <div className="draw-colors" role="radiogroup" aria-label="12 色色盤">
          {DRAW_PALETTE.map((hex, i) => (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={colorIdx === i}
              aria-label={DRAW_PALETTE_NAMES[i]}
              className={`color-swatch tap ${colorIdx === i ? 'on' : ''} ${hex === '#ffffff' ? 'light' : ''}`}
              style={{ background: hex }}
              onClick={() => { sfx('tap'); setColorIdx(i); if (tool === 'eraser') setTool('pencil') }}
            />
          ))}
        </div>
        <div className="draw-widths" role="radiogroup" aria-label="筆觸粗細">
          {DRAW_WIDTHS.map((w, i) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={widthIdx === i}
              aria-label={`粗細 ${i + 1}`}
              className={`width-btn tap ${widthIdx === i ? 'on' : ''}`}
              onClick={() => { sfx('tap'); setWidthIdx(i) }}
            >
              <i style={{ width: `${Math.min(20, w + 4)}px`, height: `${Math.min(20, w + 4)}px` }} />
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="btn primary draw-submit-btn"
        disabled={!history.present.length}
        onClick={() => commitSubmit(word, history.present)}
      >
        畫好，交給對方
      </button>
    </div>
  )
}

function LiveCanvasPreview({ opsJson, theme, drawerName }: { opsJson: string; theme: string; drawerName: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ops = useMemo(() => parseDrawPayload(opsJson), [opsJson])
  const paperBg = paperBgFor(theme)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    renderDrawOps(ctx, ops, Infinity, paperBg)
  }, [ops, paperBg])

  return (
    <div className="draw-studio">
      <div className="draw-live-status">
        <span className="live-dot" />
        <b>{drawerName} 正在即時作畫中…</b>
      </div>
      <div className="draw-frame">
        <canvas ref={canvasRef} className="draw-canvas" width={CANVAS_SIZE} height={CANVAS_SIZE} aria-label="對方即時畫布" />
      </div>
    </div>
  )
}

function GuesserStudio({
  r,
  seed,
  difficulty,
  liveMode,
  theme,
  onSubmit,
}: {
  r: Round
  seed: number
  difficulty: Difficulty
  liveMode: boolean
  theme: string
  onSubmit: (guess: string, ms: number) => void
}) {
  const cfg = DRAW_DIFFICULTY_CONFIG[difficulty]
  const tiles = useMemo(() => buildGuessTiles(r.word ?? '', seed), [r.word, seed])
  const [picked, setPicked] = useState<number[]>([])
  const [hintsUsed, setHintsUsed] = useState(0)
  const [startAt] = useState(Date.now)
  const submittedRef = useRef(false)
  const now = useNow(500)

  const len = [...(r.word ?? '')].length
  const hintText = buildDrawHint(r.word ?? '', difficulty, hintsUsed)
  const leftSec = Math.max(0, cfg.timeSec - Math.floor((now - startAt) / 1000))

  const submitAnswer = useCallback((indices: number[]) => {
    if (submittedRef.current) return
    submittedRef.current = true
    const guess = indices.map((n) => tiles[n]).join('')
    sfx(guess === r.word ? 'good' : 'bad')
    onSubmit(guess, Date.now() - startAt)
  }, [tiles, r.word, onSubmit, startAt])

  // 僅即時模式執行猜題倒數逾時自動送出；非同步模式不顯示誤導性倒數。
  useEffect(() => {
    if (liveMode && leftSec <= 0 && !submittedRef.current) {
      submitAnswer(picked)
    }
  }, [liveMode, leftSec, picked, submitAnswer])

  const tapTile = (i: number) => {
    if (picked.includes(i) || picked.length >= len) return
    sfx('tap')
    setPicked((prev) => [...prev, i])
  }

  return (
    <div className="draw-studio draw-guess-studio">
      <div className="draw-word-bar">
        <span className="draw-word-pill">請猜 <b>{len} 字</b></span>
        {cfg.maxHints > 0 && (
          <button
            type="button"
            className="btn-sm ghost tap"
            disabled={hintsUsed >= cfg.maxHints}
            onClick={() => { sfx('tap'); setHintsUsed((h) => Math.min(cfg.maxHints, h + 1)) }}
          >
            💡 提示（{cfg.maxHints - hintsUsed}）
          </button>
        )}
        {liveMode && <span className={`hud-timer ${leftSec <= 12 ? 'urgent' : ''}`}>{leftSec}s</span>}
      </div>

      {hintText && <div className="draw-hint-banner">{hintText}</div>}

      <DrawReplayCanvas opsJson={r.strokes ?? '[]'} paperBg={paperBgFor(theme)} defaultSpeed={2} autoPlay label="對方畫作筆觸回放" />

      <div className="guess-slots" aria-live="polite">
        {Array.from({ length: len }, (_, i) => (
          <button
            key={i}
            type="button"
            className={`guess-slot-btn ${picked[i] !== undefined ? 'filled' : ''}`}
            disabled={picked[i] === undefined}
            onClick={() => setPicked((p) => p.filter((_, idx) => idx !== i))}
          >
            {picked[i] !== undefined ? tiles[picked[i]] : ''}
          </button>
        ))}
      </div>

      <div className="guess-tiles">
        {tiles.map((c, i) => (
          <button key={i} type="button" className="chip tap" disabled={picked.includes(i) || picked.length >= len} onClick={() => tapTile(i)}>
            {c}
          </button>
        ))}
      </div>

      <div className="sheet-actions draw-guess-actions">
        {picked.length > 0 && (
          <button type="button" className="btn ghost tap" onClick={() => setPicked([])}>清除重砌</button>
        )}
        <button
          type="button"
          className="btn primary tap"
          disabled={picked.length < len}
          onClick={() => submitAnswer(picked)}
        >
          送出答案
        </button>
      </div>
    </div>
  )
}

/** 你畫我猜 2.0 主元件：包含畫室工具列、上一題高速回放與一鍵收藏至雙人畫廊。 */
export function DrawGuess({
  m,
  r,
  me,
  seed,
  hid,
  names,
  gallery,
  onDraw,
  onGuess,
}: {
  m: Match
  r: Round
  me: string
  seed: number
  hid: string
  names: Record<string, string>
  gallery: GalleryItem[]
  onDraw: (word: string, strokes: string) => void
  onGuess: (guess: string, ms: number) => void
}) {
  const shell = useGameShell('draw')
  const difficulty = matchDifficulty(m)
  const words = useGameWords(hid)
  const custom = useMemo(() => words.map((w) => w.word), [words])
  const drawer = r.drawer!
  const who = names[drawer] ?? '對方'
  const prevIdx = m.round - 1
  const prev = prevIdx >= 0 ? m.rounds[rk(prevIdx)] : undefined

  const [galleryOpen, setGalleryOpen] = useState(false)
  const [replayPrev, setReplayPrev] = useState(false)
  const [savingPrev, setSavingPrev] = useState(false)

  const liveCanvas = useDrawLiveCanvas(hid, m.id, m.mode === 'live' && drawer !== me && !r.strokes)
  const showLiveStream = Boolean(liveCanvas && liveCanvas.r === m.round && liveCanvas.opsJson)

  const prevDocId = prev ? galleryDocId(m.id, prevIdx) : ''
  const prevSaved = Boolean(prev && gallery.some((g) => g.id === prevDocId))

  const savePrevToGallery = async () => {
    if (!prev || !prev.word || !prev.strokes || savingPrev || prevSaved) return
    setSavingPrev(true)
    try {
      const ops = parseDrawPayload(prev.strokes)
      const thumb = createArtworkThumbnail(ops, paperBgFor(shell.theme))
      await addToGallery(hid, me, {
        word: prev.word,
        difficulty,
        drawer: prev.drawer ?? me,
        guesser: other(m, prev.drawer ?? me),
        guessedCorrect: Boolean(prev.points && prev.points > 0),
        opsJson: prev.strokes,
        thumb,
        matchId: m.id,
        roundIdx: prevIdx,
      })
      sfx('good')
    } catch (e) {
      console.error(e)
    } finally {
      setSavingPrev(false)
    }
  }

  return (
    <div className={`draw-stage theme-${shell.theme}`}>
      <GameToolbar
        game="draw"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="draw" difficulty={difficulty} onClose={shell.closeTutorial} />}
      {galleryOpen && <CoupleGalleryModal hid={hid} items={gallery} names={names} onClose={() => setGalleryOpen(false)} />}

      {/* 回合角色＋雙人畫廊快捷鍵 */}
      <div className="draw-topbar-row">
        <span className="hl-chip">{drawer === me ? '🎨 輪到你畫' : `👀 ${who} 畫，你猜`}</span>
        <button type="button" className="btn-sm ghost tap" onClick={() => { sfx('tap'); setGalleryOpen(true) }}>
          🖼️ 畫廊（{gallery.length}）
        </button>
      </div>

      {/* 上一題成果＋筆觸回放＋一鍵收藏 */}
      {prev && prev.word && prev.strokes && (
        <div className="prev-art-bar">
          <div className="prev-art-info">
            <b>上一題「{prev.word}」</b>
            <small>{prev.points ? `猜中 +${prev.points} 分` : `猜「${prev.guess ?? ''}」`}</small>
          </div>
          <div className="prev-art-actions">
            <button type="button" className="btn-sm ghost tap" onClick={() => setReplayPrev((v) => !v)}>
              {replayPrev ? '收起' : '▶ 回放'}
            </button>
            <button
              type="button"
              className={`btn-sm tap ${prevSaved ? 'ghost' : 'primary'}`}
              disabled={prevSaved || savingPrev}
              onClick={savePrevToGallery}
            >
              {prevSaved ? '✓ 已收藏' : '收藏'}
            </button>
          </div>
        </div>
      )}

      {replayPrev && prev?.strokes && (
        <div className="prev-replay-wrap">
          <DrawReplayCanvas opsJson={prev.strokes} paperBg={paperBgFor(shell.theme)} defaultSpeed={4} autoPlay />
        </div>
      )}

      {drawer === me ? (
        r.strokes ? (
          <div className="draw-wait-card">
            <p className="draw-wait-title">畫好並已交給對方，等待猜題…</p>
            <DrawReplayCanvas opsJson={r.strokes} paperBg={paperBgFor(shell.theme)} defaultSpeed={2} autoPlay={false} />
          </div>
        ) : (
          <DrawerStudio
            key={m.round}
            hid={hid}
            mid={m.id}
            roundIdx={m.round}
            me={me}
            seed={seed}
            difficulty={difficulty}
            liveMode={m.mode === 'live'}
            theme={shell.theme}
            custom={custom}
            onSubmit={onDraw}
          />
        )
      ) : r.strokes ? (
        <GuesserStudio key={m.round} r={r} seed={seed} difficulty={difficulty} liveMode={m.mode === 'live'} theme={shell.theme} onSubmit={onGuess} />
      ) : showLiveStream && liveCanvas ? (
        <LiveCanvasPreview opsJson={liveCanvas.opsJson} theme={shell.theme} drawerName={who} />
      ) : (
        <div className="draw-wait-card">
          <p className="muted center">等待 {who} 揀詞作畫…</p>
        </div>
      )}
    </div>
  )
}
