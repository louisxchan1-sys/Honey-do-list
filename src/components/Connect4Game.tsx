// 四連棋 2.0：復古立體透明棋架（前板開孔遮罩）、真實重力下墜回彈、3 套配色、輕鬆三連警示與高手 8×7 底部彈出（Pop Out）。
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  canPopOut, connect4Spec, dropRow, encodePopCell, findConnect4Threats,
} from '../lib/connect4'
import { moveLimitMs, other, type Difficulty, type Match, type Round } from '../lib/games'
import { useNow } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, MatchIntroOverlay, TutorialModal } from './ArcadeShell'

interface Props {
  m: Match
  r: Round
  me: string
  difficulty: Difficulty
  names: Record<string, string>
  onMove: (cell: number) => void
}

export function Connect4Game({ m, r, me, difficulty, names, onMove }: Props) {
  const shell = useGameShell('connect4')
  const spec = connect4Spec(difficulty, r.board)
  const live = m.mode === 'live'
  const opp = other(m, me)
  const now = useNow(250)

  const myTurn = r.turn === me
  const myMark: 'a' | 'b' = me === m.players[0] ? 'a' : 'b'
  const [hoverCol, setHoverCol] = useState<number>(Math.floor(spec.w / 2))
  const [popMode, setPopMode] = useState(false)
  const [animKey, setAnimKey] = useState(0)
  const [introDone, setIntroDone] = useState(() => !live || (r.moves?.length ?? 0) > 0)

  const prevMovesLen = useRef(r.moves?.length ?? 0)
  useEffect(() => {
    const curLen = r.moves?.length ?? 0
    if (curLen > prevMovesLen.current) {
      prevMovesLen.current = curLen
      setAnimKey((k) => k + 1)
      if (r.lastAction?.type === 'pop') sfx('popOut')
      else sfx('gravityDrop', { rows: r.lastAction?.row ?? 3 })
      setPopMode(false)
    }
  }, [r.moves?.length, r.lastAction])

  const threatCols = useMemo(() => {
    if (!spec.hint) return new Map<number, { row: number; sides: ('a' | 'b')[] }>()
    const map = new Map<number, { row: number; sides: ('a' | 'b')[] }>()
    for (const t of findConnect4Threats(r.board, spec.w, spec.h)) map.set(t.col, { row: t.row, sides: t.sides })
    return map
  }, [spec.hint, r.board, spec.w, spec.h])

  const winSet = useMemo(() => new Set(r.winLine ?? []), [r.winLine])

  const limitMs = moveLimitMs('connect4', difficulty)
  const leftMs = Math.max(0, limitMs - (now - r.moveAt))
  const leftSec = Math.ceil(leftMs / 1000)
  const pct = Math.max(0, Math.min(100, (leftMs / limitMs) * 100))

  const hasPoppable = useMemo(
    () => spec.popOut && Array.from({ length: spec.w }, (_, col) => canPopOut(r.board, spec.w, spec.h, col, myMark)).some(Boolean),
    [spec.popOut, spec.w, spec.h, r.board, myMark],
  )

  const triggerDrop = (col: number) => {
    if (!myTurn) return
    if (popMode && spec.popOut) {
      if (canPopOut(r.board, spec.w, spec.h, col, myMark)) onMove(encodePopCell(col))
      return
    }
    if (dropRow(r.board, spec.w, spec.h, col) < 0) return
    setHoverCol(col)
    onMove(col)
  }

  const triggerPop = (col: number) => {
    if (!myTurn || !spec.popOut || !canPopOut(r.board, spec.w, spec.h, col, myMark)) return
    onMove(encodePopCell(col))
  }

  // SVG 遮罩幾何：令棋盤前板開出圓孔，棋子下墜時真正從前板後方貫穿槽道落下！
  const maskId = `c4-mask-${m.id}-${r.game}`
  const vbW = spec.w * 100
  const vbH = spec.h * 100

  return (
    <div className={`c4-stage theme-${shell.theme}`}>
      <GameToolbar
        game="connect4"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="connect4" difficulty={difficulty} onClose={shell.closeTutorial} />}
      {!shell.showTutorial && !introDone && (
        <MatchIntroOverlay
          game="connect4"
          difficulty={difficulty}
          meName={names[me] ?? '你'}
          oppName={names[opp] ?? '對方'}
          onDone={() => setIntroDone(true)}
        />
      )}

      {/* 回合狀態與進度條 */}
      <div className="game-hud">
        <div className={`turn-pill ${myTurn ? 'mine' : ''}`}>
          <span className={`c4-dot ${myMark}`} aria-hidden="true" />
          <b>{myTurn ? (popMode ? '選擇底部己方棋子彈出' : '輪到你投子') : `等待 ${names[r.turn ?? ''] ?? '對方'}`}</b>
          {live && r.turn && <span className={`hud-timer ${leftSec <= 5 ? 'urgent' : ''}`}>{leftSec}s</span>}
        </div>
        {live && r.turn && (
          <div className="timer-track"><i style={{ width: `${pct}%` }} className={leftSec <= 5 ? 'urgent' : ''} /></div>
        )}
      </div>

      {/* 高手 Pop Out 切換鈕 */}
      {spec.popOut && (
        <div className="c4-mode-bar">
          <div className="segmented compact">
            <button type="button" className={!popMode ? 'on' : ''} onClick={() => { sfx('tap'); setPopMode(false) }}>
              頂部投子
            </button>
            <button type="button" className={popMode ? 'on' : ''} disabled={!hasPoppable || !myTurn} onClick={() => { sfx('tap'); setPopMode(true) }}>
              底部彈出（Pop Out）
            </button>
          </div>
        </div>
      )}

      {/* 列頂懸浮預覽棋子 */}
      <div className="c4-preview-rail" style={{ gridTemplateColumns: `repeat(${spec.w}, 1fr)` }}>
        {Array.from({ length: spec.w }, (_, col) => {
          const canDrop = dropRow(r.board, spec.w, spec.h, col) >= 0
          const isThreat = threatCols.has(col)
          return (
            <button
              key={col}
              type="button"
              className={`c4-col-btn ${hoverCol === col && myTurn && !popMode ? 'active' : ''}`}
              disabled={!myTurn || (!popMode && !canDrop)}
              onPointerEnter={() => setHoverCol(col)}
              onClick={() => triggerDrop(col)}
              aria-label={`第 ${col + 1} 欄投子`}
            >
              {myTurn && !popMode && canDrop && hoverCol === col && <span className={`c4-disc preview ${myMark}`} />}
              {isThreat && <span className="c4-threat-badge" aria-label="三連危急落點">!</span>}
            </button>
          )
        })}
      </div>

      {/* 立體分層棋架：底槽 → 物理下墜棋子層 → SVG 開孔透明前板 → 互動欄觸控層 */}
      <div className="c4-cabinet">
        <div className="c4-viewport" style={{ aspectRatio: `${spec.w} / ${spec.h}` }}>
          {/* 1. 棋子層（位於透明前板之後，下墜時貫穿槽道） */}
          <div className="c4-discs-layer" style={{ gridTemplateColumns: `repeat(${spec.w}, 1fr)`, gridTemplateRows: `repeat(${spec.h}, 1fr)` }}>
            {[...r.board].map((c, idx) => {
              const col = idx % spec.w
              const row = Math.floor(idx / spec.w)
              const isDropNew = r.lastAction?.type === 'drop' && idx === r.last
              const isPopCol = r.lastAction?.type === 'pop' && col === r.lastAction.col && c !== '.'
              const isWin = winSet.has(idx)
              const threat = threatCols.get(col)
              const isThreatCell = c === '.' && threat?.row === row
              return (
                <div key={idx} className="c4-slot">
                  {c !== '.' && (
                    <span
                      key={isDropNew || isPopCol ? `${idx}-${animKey}` : idx}
                      className={`c4-disc ${c} ${isDropNew ? 'dropping' : ''} ${isPopCol ? 'collapsing' : ''} ${isWin ? 'win' : ''}`}
                      style={isDropNew ? ({ ['--drop-rows' as string]: row + 1.35 } as React.CSSProperties) : undefined}
                    />
                  )}
                  {isThreatCell && <span className="c4-threat-ring" aria-hidden="true" />}
                </div>
              )
            })}
          </div>

          {/* 2. 立體透明前板開孔遮罩 SVG */}
          <svg className="c4-front-mask" viewBox={`0 0 ${vbW} ${vbH}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <mask id={maskId}>
                <rect width={vbW} height={vbH} fill="white" />
                {Array.from({ length: spec.h }, (_, row) =>
                  Array.from({ length: spec.w }, (_, col) => (
                    <circle key={`${row}-${col}`} cx={col * 100 + 50} cy={row * 100 + 50} r={37} fill="black" />
                  )),
                )}
              </mask>
            </defs>
            <rect width={vbW} height={vbH} rx="22" className="c4-plate-fill" mask={`url(#${maskId})`} />
            {Array.from({ length: spec.h }, (_, row) =>
              Array.from({ length: spec.w }, (_, col) => (
                <circle key={`rim-${row}-${col}`} cx={col * 100 + 50} cy={row * 100 + 50} r={38} className="c4-hole-rim" />
              )),
            )}
          </svg>

          {/* 3. 全欄觸控區 */}
          <div className="c4-hit-cols" style={{ gridTemplateColumns: `repeat(${spec.w}, 1fr)` }}>
            {Array.from({ length: spec.w }, (_, col) => {
              const playable = popMode ? canPopOut(r.board, spec.w, spec.h, col, myMark) : dropRow(r.board, spec.w, spec.h, col) >= 0
              return (
                <button
                  key={col}
                  type="button"
                  className={`c4-hit-col ${hoverCol === col && myTurn ? 'hover' : ''}`}
                  disabled={!myTurn || !playable}
                  onPointerEnter={() => setHoverCol(col)}
                  onClick={() => triggerDrop(col)}
                  aria-label={popMode ? `彈出第 ${col + 1} 欄底子` : `投入第 ${col + 1} 欄`}
                />
              )
            })}
          </div>
        </div>

        {/* 高手底部彈出快捷列（可直接點按己方底子彈出） */}
        {spec.popOut && (
          <div className="c4-pop-tray" style={{ gridTemplateColumns: `repeat(${spec.w}, 1fr)` }}>
            {Array.from({ length: spec.w }, (_, col) => {
              const ok = myTurn && canPopOut(r.board, spec.w, spec.h, col, myMark)
              return (
                <button
                  key={col}
                  type="button"
                  className={`c4-pop-btn tap ${ok ? 'ready' : ''}`}
                  disabled={!ok}
                  onClick={() => triggerPop(col)}
                  aria-label={`底部彈出第 ${col + 1} 欄`}
                >
                  {ok ? '▼' : '·'}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
