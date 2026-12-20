// 記憶翻牌 2.0：3D 立體翻牌動畫、手繪貓咪收藏卡組、3 套卡背主題、連對 Combo 倍率、貓眼透視與搗蛋換位功能卡。
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  MEMORY_CONFIG, MEMORY_FACES, MEMORY_PEEK_MS, createMemoryState, isMemoryMatched, memoryComboMultiplier,
  type MemoryState,
} from '../lib/memory'
import { other, type Difficulty, type Match, type Round } from '../lib/games'
import { useNow } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, MatchIntroOverlay, TutorialModal } from './ArcadeShell'
import { MemoryCardBack, MemoryCardFace } from './MemoryCardArt'

interface Props {
  m: Match
  r: Round
  me: string
  seed: number
  difficulty: Difficulty
  names: Record<string, string>
  onFlip: (idx: number) => void
  onPeekPick: (idx: number) => void
  onClearPeek: () => void
  onStepTimeout: () => void
}

export function MemoryGame({ m, r, me, seed, difficulty, names, onFlip, onPeekPick, onClearPeek, onStepTimeout }: Props) {
  const shell = useGameShell('memory')
  const cfg = MEMORY_CONFIG[difficulty]
  const live = m.mode === 'live'
  const opp = other(m, me)
  const now = useNow(120)

  const mem: MemoryState = useMemo(
    () => r.mem ?? createMemoryState(seed, difficulty, m.players, r.first ?? m.players[m.round % 2], r.moveAt),
    [r.mem, r.first, r.moveAt, seed, difficulty, m.players, m.round],
  )

  const [introDone, setIntroDone] = useState(() => !live || Boolean(r.mem && r.mem.seq > 0))
  const [mismatchPair, setMismatchPair] = useState<number[]>([])
  const [matchBurst, setMatchBurst] = useState<{ pair: number[]; label: string; key: number } | null>(null)
  const [swapHighlight, setSwapHighlight] = useState<{ a: number; b: number; key: number } | null>(null)

  const lastMismatchSeq = useRef(mem.lastMismatch?.seq ?? 0)
  const lastMatchSeq = useRef(mem.lastMatch?.seq ?? 0)
  const lastSwapSeq = useRef(mem.lastSwap?.seq ?? 0)

  // 偵測配對失敗：短暫維持雙張翻面並輕晃後流暢回翻
  useEffect(() => {
    const mm = mem.lastMismatch
    if (!mm || mm.seq <= lastMismatchSeq.current) return
    lastMismatchSeq.current = mm.seq
    setMismatchPair([...mm.pair])
    sfx('bad')
    const t = setTimeout(() => setMismatchPair([]), cfg.mismatchHideMs)
    return () => clearTimeout(t)
  }, [mem.lastMismatch, cfg.mismatchHideMs])

  // 偵測配對成功：金光微彈＋粒子＋連對遞增音效
  useEffect(() => {
    const lm = mem.lastMatch
    if (!lm || lm.seq <= lastMatchSeq.current) return
    lastMatchSeq.current = lm.seq
    sfx(lm.special === 'peek' ? 'peek' : lm.special === 'swap' ? 'cardSwap' : 'combo', { combo: lm.combo })
    const multTag = lm.mult > 1 ? ` ×${lm.mult}` : ''
    const spTag = lm.special === 'peek' ? ' 👁️透視' : lm.special === 'swap' ? ' 🔀換位' : ''
    setMatchBurst({ pair: [...lm.pair], label: `+${lm.points}${multTag}${spTag}`, key: lm.seq })
    const t = setTimeout(() => setMatchBurst(null), 1300)
    return () => clearTimeout(t)
  }, [mem.lastMatch])

  // 偵測搗蛋換位動畫提示
  useEffect(() => {
    const sw = mem.lastSwap
    if (!sw || sw.seq <= lastSwapSeq.current) return
    lastSwapSeq.current = sw.seq
    setSwapHighlight({ a: sw.a, b: sw.b, key: sw.seq })
    const t = setTimeout(() => setSwapHighlight(null), 2200)
    return () => clearTimeout(t)
  }, [mem.lastSwap])

  const peek = mem.pendingPeek
  const peekActive = Boolean(peek && (peek.until === 0 || now < peek.until))
  const isMyPeekChoosing = Boolean(peek && peek.by === me && peek.until === 0)
  const isMyPeekViewing = Boolean(peek && peek.by === me && peek.until > 0 && now < peek.until)
  const isOppPeeking = Boolean(peek && peek.by !== me && (peek.until === 0 || now < peek.until))
  const peekLeftMs = isMyPeekViewing && peek ? Math.max(0, peek.until - now) : 0

  // 透視倒數自然結束時清掉 pendingPeek
  const peekClearSent = useRef(0)
  useEffect(() => {
    if (peek && peek.by === me && peek.until > 0 && now >= peek.until && peekClearSent.current !== peek.until) {
      peekClearSent.current = peek.until
      onClearPeek()
    }
  }, [peek, me, now, onClearPeek])

  // 高手即時局：每步翻牌倒數超時自動交棒
  const timeoutSentRef = useRef(-1)
  const hasTimer = live && cfg.turnLimitMs > 0 && !shell.showTutorial && introDone
  const stepLeftMs = hasTimer ? Math.max(0, cfg.turnLimitMs - Math.max(0, now - mem.stepAt)) : cfg.turnLimitMs
  const stepLeftSec = Math.ceil(stepLeftMs / 1000)
  const stepPct = hasTimer ? Math.max(0, Math.min(100, (stepLeftMs / cfg.turnLimitMs) * 100)) : 100

  useEffect(() => {
    if (!hasTimer || mem.turn !== me || stepLeftMs > 0) return
    if (timeoutSentRef.current === mem.seq) return
    timeoutSentRef.current = mem.seq
    onStepTimeout()
  }, [hasTimer, mem.turn, me, stepLeftMs, mem.seq, onStepTimeout])

  const myTurn = mem.turn === me
  const lockedForMismatch = mismatchPair.length > 0 && myTurn
  const matchedPairs = Object.keys(mem.matched).length / 2
  const mult = memoryComboMultiplier(mem.combo)

  const handleCardClick = (idx: number) => {
    if (isMyPeekChoosing) {
      if (isMemoryMatched(mem, idx) || mem.open.includes(idx) || peek?.picks.includes(idx)) return
      sfx('peek')
      onPeekPick(idx)
      return
    }
    if (!myTurn || lockedForMismatch || isMyPeekViewing) return
    if (isMemoryMatched(mem, idx) || mem.open.includes(idx)) return
    sfx('cardFlip')
    onFlip(idx)
  }

  return (
    <div className={`mem2-stage theme-${shell.theme}`}>
      <GameToolbar
        game="memory"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="memory" difficulty={difficulty} onClose={shell.closeTutorial} />}
      {!shell.showTutorial && !introDone && (
        <MatchIntroOverlay
          game="memory"
          difficulty={difficulty}
          meName={names[me] ?? '你'}
          oppName={names[opp] ?? '對方'}
          onDone={() => setIntroDone(true)}
        />
      )}

      {/* 雙人搶分與回合 HUD */}
      <div className="mem2-hud">
        <div className={`mem2-score-pill me ${myTurn ? 'active' : ''}`}>
          <span className="mem2-who">{names[me] ?? '你'}</span>
          <b>{mem.scores[me] ?? 0}</b>
        </div>
        <div className="mem2-mid">
          <span className="mem2-progress">{matchedPairs}／{cfg.pairs} 對</span>
          {mem.combo >= 2 && (
            <span className={`mem2-combo c${Math.min(4, mult)}`}>連對 ×{mult}</span>
          )}
        </div>
        <div className={`mem2-score-pill opp ${!myTurn ? 'active' : ''}`}>
          <b>{mem.scores[opp] ?? 0}</b>
          <span className="mem2-who">{names[opp] ?? '對方'}</span>
        </div>
      </div>

      {/* 回合與高手限時條 */}
      <div className="game-hud">
        <div className={`turn-pill ${myTurn ? 'mine' : ''}`}>
          <b>
            {isMyPeekChoosing
              ? `👁️ 貓眼透視：點選 ${2 - (peek?.picks.length ?? 0)} 張未翻牌`
              : isMyPeekViewing
                ? `👁️ 透視中 ${(peekLeftMs / 1000).toFixed(1)}s`
                : isOppPeeking
                  ? `👁️ ${names[opp] ?? '對方'}正在透視卡片…`
                  : myTurn
                    ? (mem.combo > 0 ? '配對成功！繼續翻牌' : '輪到你翻牌')
                    : `等待 ${names[opp] ?? '對方'} 翻牌`}
          </b>
          {hasTimer && <span className={`hud-timer ${stepLeftSec <= 4 ? 'urgent' : ''}`}>{stepLeftSec}s</span>}
          {isMyPeekChoosing && (
            <button type="button" className="link tap mem2-skip-peek" onClick={onClearPeek}>跳過</button>
          )}
        </div>
        {hasTimer && (
          <div className="timer-track"><i style={{ width: `${stepPct}%` }} className={stepLeftSec <= 4 ? 'urgent' : ''} /></div>
        )}
        {isMyPeekViewing && (
          <div className="timer-track peek-track">
            <i style={{ width: `${Math.max(0, (peekLeftMs / MEMORY_PEEK_MS) * 100)}%` }} />
          </div>
        )}
      </div>

      {/* 特殊功能／加分動態提示條 */}
      {swapHighlight && (
        <div className="mem2-banner swap" role="status">
          🔀 搗蛋換位！第 {swapHighlight.a + 1} 與第 {swapHighlight.b + 1} 張未翻卡已互換位置
        </div>
      )}
      {matchBurst && !swapHighlight && (
        <div className="mem2-banner match" role="status">
          ✨ {matchBurst.label}
        </div>
      )}

      {/* 3D 翻牌盤面 */}
      <div className={`mem2-board cols-${cfg.cols}`} style={{ gridTemplateColumns: `repeat(${cfg.cols}, 1fr)` }}>
        {mem.cards.map((faceId, idx) => {
          const matchedOwner = mem.matched[String(idx)]
          const isMatched = Boolean(matchedOwner)
          const isOpen = mem.open.includes(idx)
          const isMismatch = mismatchPair.includes(idx)
          const isPickedForPeek = Boolean(peekActive && peek?.picks.includes(idx))
          const isPeekingFace = Boolean(isMyPeekViewing && isPickedForPeek)
          const isJustMatched = Boolean(matchBurst?.pair.includes(idx))
          const isSwapping = Boolean(swapHighlight && (swapHighlight.a === idx || swapHighlight.b === idx))
          const flipped = isMatched || isOpen || isMismatch || isPeekingFace
          const faceInfo = MEMORY_FACES[faceId] ?? MEMORY_FACES[0]
          const canTap = isMyPeekChoosing
            ? !isMatched && !isOpen && !isPickedForPeek
            : myTurn && !lockedForMismatch && !isMyPeekViewing && !isMatched && !isOpen

          return (
            <button
              key={idx}
              type="button"
              className={[
                'mem3d-card',
                flipped ? 'flipped' : '',
                isMatched ? (matchedOwner === me ? 'matched-me' : 'matched-opp') : '',
                isMismatch ? 'mismatch' : '',
                isJustMatched ? 'just-matched' : '',
                isPickedForPeek ? 'peeking' : '',
                isSwapping ? 'swapping' : '',
                isMyPeekChoosing && canTap ? 'peek-selectable' : '',
              ].filter(Boolean).join(' ')}
              disabled={!canTap && !flipped}
              onClick={() => handleCardClick(idx)}
              aria-label={flipped ? `${faceInfo.name}（第 ${idx + 1} 張）` : `未翻第 ${idx + 1} 張`}
            >
              <span className="mem3d-inner">
                <span className="mem3d-face mem3d-back">
                  <MemoryCardBack theme={shell.theme} />
                  {isPickedForPeek && !isPeekingFace && <span className="mem3d-eye-badge" aria-hidden="true">👁️</span>}
                  {isSwapping && <span className="mem3d-swap-badge" aria-hidden="true">⇄</span>}
                </span>
                <span className="mem3d-face mem3d-front">
                  <MemoryCardFace faceId={faceId} />
                </span>
              </span>
              {isJustMatched && (
                <span className="mem3d-sparks" aria-hidden="true">
                  <i /><i /><i /><i /><i /><i />
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
