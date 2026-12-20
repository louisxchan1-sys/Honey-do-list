// 五子棋 2.0：日式庭園木紋棋盤、立體玉石棋子、3 套免費主題、防誤觸預覽確認、威脅提示、悔棋請求與連珠黑棋禁手。
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FORBIDDEN_LABEL, GOMOKU_CONFIG, analyzeGomokuThreats, getForbiddenMap, gomokuSize, gomokuStarPoints,
  type Difficulty, type ForbiddenKind,
} from '../lib/gomoku'
import { blackMarkOf, moveLimitMs, other, type Match, type Round } from '../lib/games'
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
  onRequestUndo: () => void
  onRespondUndo: (allow: boolean) => void
}

const colLetter = (x: number) => String.fromCharCode(65 + x)

export function GomokuGame({ m, r, me, difficulty, names, onMove, onRequestUndo, onRespondUndo }: Props) {
  const shell = useGameShell('gomoku')
  const size = gomokuSize(difficulty, r.board)
  const cfg = GOMOKU_CONFIG[difficulty]
  const live = m.mode === 'live'
  const opp = other(m, me)
  const now = useNow(250)

  const myTurn = r.turn === me && !r.undoReq
  const myMark: 'a' | 'b' = me === m.players[0] ? 'a' : 'b'
  const blackMark = blackMarkOf(m, r)
  const iAmBlack = myMark === blackMark
  const isExpertBlackTurn = difficulty === 'expert' && r.turn !== null && myTurn && iAmBlack

  const [preview, setPreview] = useState<number | null>(null)
  const [forbiddenToast, setForbiddenToast] = useState<string | null>(null)
  const [introDone, setIntroDone] = useState(() => !live || (r.moves?.length ?? 0) > 0)

  // 棋局變動時清除預覽並播放落子玉石聲
  const prevLast = useRef(r.last)
  useEffect(() => {
    if (r.last !== prevLast.current && r.last >= 0) {
      prevLast.current = r.last
      setPreview(null)
      sfx('woodStone')
    }
  }, [r.last])

  const stars = useMemo(() => new Set(gomokuStarPoints(size)), [size])
  const threats = useMemo(() => {
    const map = new Map<number, 'four' | 'open3'>()
    for (const t of analyzeGomokuThreats(r.board, size, cfg.threats)) map.set(t.idx, t.level)
    return map
  }, [r.board, size, cfg.threats])

  const forbiddenMap = useMemo<Map<number, ForbiddenKind>>(() => {
    if (!isExpertBlackTurn) return new Map()
    return getForbiddenMap(r.board, size, blackMark)
  }, [isExpertBlackTurn, r.board, size, blackMark])

  const winSet = useMemo(() => new Set(r.winLine ?? []), [r.winLine])

  const limitMs = moveLimitMs('gomoku', difficulty)
  const leftMs = Math.max(0, limitMs - (now - r.moveAt))
  const leftSec = Math.ceil(leftMs / 1000)
  const pct = Math.max(0, Math.min(100, (leftMs / limitMs) * 100))

  const moveCount = r.moves?.length ?? [...r.board].filter((c) => c !== '.').length
  const undoUsed = r.undoUsed?.[me] ?? 0
  const canRequestUndo =
    cfg.undoLimit > 0 &&
    undoUsed < cfg.undoLimit &&
    !r.undoReq &&
    !r.winner &&
    (r.moves?.length ?? 0) >= (r.turn === me ? 2 : 1)

  const showToast = (msg: string) => {
    setForbiddenToast(msg)
    setTimeout(() => setForbiddenToast((cur) => (cur === msg ? null : cur)), 2200)
  }

  const handleCellTap = (idx: number) => {
    if (!myTurn || r.board[idx] !== '.') return
    const fKind = forbiddenMap.get(idx)
    if (fKind) {
      sfx('forbidden')
      setPreview(null)
      showToast(`⛔ 黑棋禁手：${FORBIDDEN_LABEL[fKind]}`)
      return
    }
    if (preview === idx) {
      // 重點同一格即確認落子
      setPreview(null)
      onMove(idx)
      return
    }
    sfx('tap')
    setPreview(idx)
  }

  const confirmMove = () => {
    if (preview === null || !myTurn || r.board[preview] !== '.') return
    const idx = preview
    setPreview(null)
    onMove(idx)
  }

  const previewCoord = preview !== null ? `${colLetter(preview % size)}${size - Math.floor(preview / size)}` : null
  const winLineCoords = useMemo(() => {
    if (!r.winLine || r.winLine.length < 2) return null
    const a = r.winLine[0]
    const b = r.winLine[r.winLine.length - 1]
    const toPct = (n: number) => ((n + 0.5) / size) * 100
    return {
      x1: toPct(a % size),
      y1: toPct(Math.floor(a / size)),
      x2: toPct(b % size),
      y2: toPct(Math.floor(b / size)),
    }
  }, [r.winLine, size])

  return (
    <div className={`gomoku-stage theme-${shell.theme}`}>
      <GameToolbar
        game="gomoku"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="gomoku" difficulty={difficulty} onClose={shell.closeTutorial} />}
      {!shell.showTutorial && !introDone && (
        <MatchIntroOverlay
          game="gomoku"
          difficulty={difficulty}
          meName={names[me] ?? '你'}
          oppName={names[opp] ?? '對方'}
          onDone={() => setIntroDone(true)}
        />
      )}

      {/* 回合狀態列與進度條 */}
      <div className="game-hud">
        <div className={`turn-pill ${myTurn ? 'mine' : ''}`}>
          <span className={`jade-mini ${iAmBlack ? 'black' : 'white'}`} aria-hidden="true" />
          <b>{r.undoReq ? '等待悔棋確認' : myTurn ? '輪到你落子' : `等待 ${names[r.turn ?? ''] ?? '對方'}`}</b>
          <span className="hud-sep">·</span>
          <span>第 {moveCount} 手</span>
          {live && r.turn && !r.undoReq && (
            <span className={`hud-timer ${leftSec <= 5 ? 'urgent' : ''}`}>{leftSec}s</span>
          )}
        </div>
        {live && r.turn && !r.undoReq && (
          <div className="timer-track"><i style={{ width: `${pct}%` }} className={leftSec <= 5 ? 'urgent' : ''} /></div>
        )}
      </div>

      {/* 悔棋請求通知（輕鬆模式，支援即時與非同步） */}
      {r.undoReq && (
        <div className="undo-banner" role="alert">
          {r.undoReq.by === me ? (
            <span>已發出悔棋請求，等待 {names[opp] ?? '對方'} 確認…</span>
          ) : (
            <>
              <span>{names[r.undoReq.by] ?? '對方'} 請求悔棋退回上一手</span>
              <div className="undo-actions">
                <button type="button" className="btn-sm primary tap" onClick={() => { sfx('good'); onRespondUndo(true) }}>同意悔棋</button>
                <button type="button" className="btn-sm ghost tap" onClick={() => { sfx('tap'); onRespondUndo(false) }}>拒絕</button>
              </div>
            </>
          )}
        </div>
      )}

      {forbiddenToast && <div className="inline-toast" role="alert">{forbiddenToast}</div>}

      {/* 日式庭園立體木紋棋盤 */}
      <div className="gomoku-frame">
        <div className="gomoku-board" style={{ ['--n' as string]: size }}>
          {/* 精確交點格線層 */}
          <svg className="gomoku-grid-svg" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
            {Array.from({ length: size }, (_, i) => (
              <g key={i}>
                <line x1={0.5} y1={i + 0.5} x2={size - 0.5} y2={i + 0.5} />
                <line x1={i + 0.5} y1={0.5} x2={i + 0.5} y2={size - 0.5} />
              </g>
            ))}
            {[...stars].map((idx) => (
              <circle key={idx} cx={(idx % size) + 0.5} cy={Math.floor(idx / size) + 0.5} r={0.14} className="star-pt" />
            ))}
          </svg>

          {/* 勝利五連發光軌跡 */}
          {winLineCoords && (
            <svg className="gomoku-win-svg" viewBox="0 0 100 100" aria-hidden="true">
              <line
                x1={winLineCoords.x1}
                y1={winLineCoords.y1}
                x2={winLineCoords.x2}
                y2={winLineCoords.y2}
              />
            </svg>
          )}

          {/* 互動交點按鈕層 */}
          <div className="gomoku-cells" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
            {[...r.board].map((c, i) => {
              const isBlackStone = c === blackMark
              const isLast = i === r.last
              const isPreview = i === preview && c === '.'
              const threat = c === '.' ? threats.get(i) : undefined
              const forbidden = c === '.' ? forbiddenMap.get(i) : undefined
              const isWin = winSet.has(i)
              return (
                <button
                  key={i}
                  type="button"
                  className={`g-cell ${isLast ? 'last' : ''} ${isWin ? 'win' : ''} ${isPreview ? 'previewing' : ''}`}
                  disabled={!myTurn || c !== '.'}
                  aria-label={`第 ${Math.floor(i / size) + 1} 列第 ${(i % size) + 1} 欄${forbidden ? `（${FORBIDDEN_LABEL[forbidden]}）` : ''}`}
                  onClick={() => handleCellTap(i)}
                >
                  {c !== '.' && <span className={`jade-stone ${isBlackStone ? 'black' : 'white'}`} />}
                  {isPreview && <span className={`jade-stone preview ${iAmBlack ? 'black' : 'white'}`} />}
                  {!isPreview && forbidden && <span className="forbidden-x" aria-hidden="true">✕</span>}
                  {!isPreview && !forbidden && threat && <span className={`threat-dot ${threat}`} aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* 手機防誤觸確認條與輕鬆悔棋掣 */}
      <div className="gomoku-controls">
        {preview !== null && myTurn ? (
          <div className="confirm-bar">
            <span className="confirm-coord">已選 {previewCoord}</span>
            <button type="button" className="btn-sm ghost tap" onClick={() => setPreview(null)}>取消</button>
            <button type="button" className="btn-sm primary tap" onClick={confirmMove}>確認落子</button>
          </div>
        ) : (
          <div className="gomoku-bar-idle">
            <span className="stone-legend">
              <span className={`jade-mini ${iAmBlack ? 'black' : 'white'}`} />
              你執{iAmBlack ? '黑子' : '白子'}
              {difficulty === 'expert' && iAmBlack ? '（禁手適用）' : ''}
            </span>
            {cfg.undoLimit > 0 && (
              <button
                type="button"
                className="btn-sm ghost tap"
                disabled={!canRequestUndo}
                onClick={() => { sfx('tap'); onRequestUndo() }}
              >
                請求悔棋（餘 {Math.max(0, cfg.undoLimit - undoUsed)}）
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
