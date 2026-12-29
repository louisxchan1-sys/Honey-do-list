// 貓咪快手 2.0：日式夏日祭典舞台（暖光燈籠、木質攤台、連擊倍率、黃金罐頭、睡貓炸彈、狂熱時間與對手即時對比條）。
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CATTAP_DURATION_MS, applyCatTapHit, buildCatTapPlan, comboMultiplier, initialCatTapState, isFeverTime, targetCellAt,
  type CatTarget,
} from '../lib/cattap'
import type { Difficulty } from '../lib/games'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, MatchIntroOverlay, TutorialModal } from './ArcadeShell'

interface Props {
  seed: number
  difficulty: Difficulty
  meName: string
  oppName: string
  oppScore: number | null
  onLive?: (score: number) => void
  onDone: (score: number, meta: Record<string, number>) => void
}

interface FloatPop {
  id: number
  cell: number
  text: string
  tone: 'cat' | 'golden' | 'bomb'
}

export function CatTapGame({ seed, difficulty, meName, oppName, oppScore, onLive, onDone }: Props) {
  const shell = useGameShell('cattap')
  const plan = useMemo(() => buildCatTapPlan(seed, difficulty), [seed, difficulty])
  const [introDone, setIntroDone] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [state, setState] = useState(initialCatTapState)
  const [hitIds, setHitIds] = useState<Set<number>>(() => new Set())
  const [pops, setPops] = useState<FloatPop[]>([])
  const [shake, setShake] = useState(false)

  const playing = introDone && !shell.showTutorial
  const elapsedRef = useRef(0)
  const startedRef = useRef(false)
  const finishedRef = useRef(false)
  const feverPlayed = useRef(false)
  const popSeq = useRef(1)
  const stateRef = useRef(state)
  useEffect(() => { stateRef.current = state }, [state])

  // 啟動 30 秒計時循環（打開 ? 教學時自動暫停計時，關閉後接著倒數）
  useEffect(() => {
    if (!playing) return
    if (!startedRef.current) {
      startedRef.current = true
      onLive?.(0)
    }
    let lastTs = performance.now()
    let raf = 0
    const tick = (nowTs: number) => {
      const dt = Math.min(100, Math.max(0, nowTs - lastTs))
      lastTs = nowTs
      elapsedRef.current += dt
      const t = elapsedRef.current
      setElapsed(t)
      if (isFeverTime(t) && !feverPlayed.current) {
        feverPlayed.current = true
        sfx('fever')
      }
      if (t >= CATTAP_DURATION_MS) {
        if (!finishedRef.current) {
          finishedRef.current = true
          const s = stateRef.current
          onDone(s.score, { maxCombo: s.maxCombo, goldenHits: s.goldenHits, bombHits: s.bombHits, hits: s.hits })
        }
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing]) // eslint-disable-line react-hooks/exhaustive-deps

  // 計算此刻每個洞口正在出現的目標（支援高手假動作中途閃位）
  const visibleByCell = useMemo(() => {
    const map = new Map<number, { target: CatTarget; feinted: boolean }>()
    if (!playing) return map
    for (const p of plan) {
      if (hitIds.has(p.id)) continue
      if (p.at <= elapsed && elapsed < p.at + p.dur) {
        const cell = targetCellAt(p, elapsed)
        map.set(cell, { target: p, feinted: p.kind === 'feint' && cell !== p.cell })
      }
    }
    return map
  }, [plan, hitIds, elapsed, playing])

  const fever = isFeverTime(elapsed)
  const leftSec = Math.max(0, Math.ceil((CATTAP_DURATION_MS - elapsed) / 1000))
  const mult = comboMultiplier(state.combo)

  const addFloat = (cell: number, text: string, tone: FloatPop['tone']) => {
    const id = popSeq.current++
    setPops((list) => [...list.slice(-8), { id, cell, text, tone }])
    setTimeout(() => setPops((list) => list.filter((x) => x.id !== id)), 650)
  }

  const handleTap = (cell: number) => {
    if (!playing || finishedRef.current) return
    const entry = visibleByCell.get(cell)
    if (!entry) return
    const { target } = entry
    setHitIds((prev) => new Set(prev).add(target.id))
    const res = applyCatTapHit(state, target, elapsed)
    setState(res.state)
    onLive?.(res.state.score)

    if (res.isBomb) {
      sfx('bomb')
      setShake(true)
      setTimeout(() => setShake(false), 320)
      addFloat(cell, `${res.delta} 歸零`, 'bomb')
    } else if (res.isGolden) {
      sfx('golden')
      addFloat(cell, `+${res.delta} 🥫`, 'golden')
    } else {
      sfx('combo', { combo: res.state.combo })
      addFloat(cell, `+${res.delta}${res.mult > 1 ? ` ×${res.mult}` : ''}`, 'cat')
    }
  }

  const oppVal = oppScore ?? 0
  const total = Math.max(1, state.score + oppVal)
  const myPct = state.score === oppVal ? 50 : Math.min(86, Math.max(14, Math.round((state.score / total) * 100)))

  return (
    <div className={`cattap-stage theme-${shell.theme} ${fever ? 'fever' : ''} ${shake ? 'shake' : ''}`}>
      <GameToolbar
        game="cattap"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="cattap" difficulty={difficulty} onClose={shell.closeTutorial} />}
      {!shell.showTutorial && !introDone && (
        <MatchIntroOverlay
          game="cattap"
          difficulty={difficulty}
          meName={meName}
          oppName={oppName}
          onDone={() => setIntroDone(true)}
        />
      )}

      {/* 頂部即時對手分數對比條 */}
      <div className="versus-bar">
        <div className="versus-labels">
          <span className="me">{meName} <b>{state.score}</b></span>
          <span className={`versus-timer ${fever ? 'fever-tag' : ''}`}>
            {fever ? `🔥 狂熱雙倍 · ${leftSec}s` : `剩 ${leftSec}s`}
          </span>
          <span className="partner"><b>{oppScore ?? '–'}</b> {oppName}</span>
        </div>
        <div className="versus-track">
          <i className="bar-me" style={{ width: `${myPct}%` }} />
          <i className="bar-opp" style={{ width: `${100 - myPct}%` }} />
        </div>
      </div>

      {/* 連擊與倍率儀表 */}
      <div className="combo-strip">
        <span className={`combo-pill ${state.combo >= 3 ? 'hot' : ''}`}>
          COMBO <b>{state.combo}</b>
        </span>
        <span className={`mult-pill m${mult}`}>倍率 ×{mult * (fever ? 2 : 1)}</span>
        {state.goldenHits > 0 && <span className="gold-pill">🥫 {state.goldenHits}</span>}
      </div>

      {/* 日式夏日祭典攤位舞台 */}
      <div className="matsuri-booth">
        {/* 懸掛暖光燈籠 */}
        <div className="lantern-row" aria-hidden="true">
          <span className="lantern" /><span className="lantern gold" /><span className="lantern" /><span className="lantern gold" /><span className="lantern" />
        </div>

        <div className="matsuri-grid">
          {Array.from({ length: 9 }, (_, cell) => {
            const entry = visibleByCell.get(cell)
            const cellPops = pops.filter((p) => p.cell === cell)
            return (
              <button
                key={cell}
                type="button"
                className={`matsuri-hole ${entry ? `has-${entry.target.kind}` : ''}`}
                onPointerDown={() => handleTap(cell)}
                aria-label={`祭典洞口 ${cell + 1}`}
              >
                <span className="hole-pit" aria-hidden="true" />
                {entry && <FestivalTarget kind={entry.target.kind} feinted={entry.feinted} />}
                {cellPops.map((fp) => (
                  <span key={fp.id} className={`float-score tone-${fp.tone}`}>{fp.text}</span>
                ))}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function FestivalTarget({ kind, feinted }: { kind: CatTarget['kind']; feinted: boolean }) {
  if (kind === 'golden') {
    return (
      <span className="target-pop golden" aria-label="黃金罐頭">
        <svg viewBox="0 0 64 64" width="58" height="58">
          <circle cx="32" cy="32" r="28" fill="#fef08a" opacity="0.35" />
          <ellipse cx="32" cy="40" rx="18" ry="10" fill="#d97706" />
          <rect x="14" y="24" width="36" height="16" fill="#f59e0b" />
          <ellipse cx="32" cy="24" rx="18" ry="8" fill="#fde68a" stroke="#b45309" strokeWidth="1.8" />
          <text x="32" y="39" fontSize="15" textAnchor="middle">🐟</text>
          <path d="M50 10l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fffbeb" />
        </svg>
      </span>
    )
  }
  if (kind === 'bomb') {
    return (
      <span className="target-pop bomb" aria-label="睡貓炸彈">
        <svg viewBox="0 0 64 64" width="58" height="58">
          <path d="M38 14c4-6 10-6 12-2" stroke="#f97316" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="51" cy="12" r="4" fill="#ef4444" />
          <circle cx="32" cy="37" r="20" fill="#2d2938" stroke="#ef4444" strokeWidth="2.4" />
          <path d="M18 24l2-10 8 6zM46 24l-2-10-8 6z" fill="#2d2938" />
          <path d="M22 36h7M35 36h7" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" />
          <text x="32" y="51" fontSize="10" fontWeight="800" fill="#fca5a5" textAnchor="middle">ZZZ</text>
        </svg>
      </span>
    )
  }
  return (
    <span className={`target-pop ${kind} ${feinted ? 'feinted' : ''}`} aria-label={kind === 'feint' ? '閃避貓咪' : '祭典貓咪'}>
      <svg viewBox="0 0 64 64" width="58" height="58">
        <path d="M14 28l3-16 11 10zM50 28l-3-16-11 10z" fill={kind === 'feint' ? '#5c6b8a' : '#f4a862'} />
        <ellipse cx="32" cy="38" rx="20" ry="18" fill={kind === 'feint' ? '#7082a6' : '#f9c287'} />
        {/* 祭典頭帶（一般紅帶／高手忍者藍帶） */}
        <rect x="13" y="22" width="38" height="6.5" rx="3" fill={kind === 'feint' ? '#2563eb' : '#dc2626'} />
        <circle cx="32" cy="25.2" r="2.2" fill="#fff" />
        <circle cx="24" cy="36" r="2.8" fill="#241c18" />
        <circle cx="40" cy="36" r="2.8" fill="#241c18" />
        <circle cx="25" cy="35" r="1" fill="#fff" />
        <circle cx="41" cy="35" r="1" fill="#fff" />
        <ellipse cx="19" cy="41" rx="3.5" ry="2" fill="#fb7185" opacity="0.55" />
        <ellipse cx="45" cy="41" rx="3.5" ry="2" fill="#fb7185" opacity="0.55" />
        <path d="M29 42q3 3 6 0" stroke="#241c18" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  )
}
