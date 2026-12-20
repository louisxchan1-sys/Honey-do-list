// 數字競速 2.0：未來霓虹科技競技場、3 套科技主題、雷射連擊充能與對手進度條、三檔難度（1–16／1–25 色彩干擾／高手逆序＋雙色奇偶＋心算目標）。
import { useMemo, useRef, useState } from 'react'
import {
  applyNumRaceTap, buildNumRacePlan, comboChargePct, initialNumRaceState,
  type NumRaceState,
} from '../lib/numrace'
import type { Difficulty } from '../lib/games'
import { useNow } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, MatchIntroOverlay, TutorialModal } from './ArcadeShell'

interface Props {
  seed: number
  difficulty: Difficulty
  liveMode: boolean
  meName: string
  oppName: string
  oppProgress: number | null
  onLive?: (progress: number) => void
  onDone: (finalMs: number, meta: Record<string, number>) => void
}

export function NumRaceGame({ seed, difficulty, liveMode, meName, oppName, oppProgress, onLive, onDone }: Props) {
  const shell = useGameShell('numrace')
  const plan = useMemo(() => buildNumRacePlan(seed, difficulty), [seed, difficulty])
  const [introDone, setIntroDone] = useState(() => !liveMode)
  const [state, setState] = useState<NumRaceState>(initialNumRaceState)
  const [startAt, setStartAt] = useState<number | null>(() => (!shell.showTutorial && !liveMode ? Date.now() : null))
  const [wrongVal, setWrongVal] = useState<number | null>(null)
  const [hitVal, setHitVal] = useState<{ val: number; key: number } | null>(null)
  const [shake, setShake] = useState(false)
  const doneSent = useRef(false)
  const now = useNow(50)

  const ready = !shell.showTutorial && introDone

  const handleCloseTutorial = () => {
    shell.closeTutorial()
    if (introDone && startAt === null) setStartAt(Date.now())
  }

  const handleIntroDone = () => {
    setIntroDone(true)
    if (!shell.showTutorial && startAt === null) setStartAt(Date.now())
  }

  const elapsedMs = startAt === null ? 0 : state.finished && state.finalMs !== null ? state.finalMs : Math.max(0, now - startAt) + state.penaltyMs
  const step = plan.steps[Math.min(state.stepIdx, plan.steps.length - 1)]
  const doneSet = useMemo(() => new Set(state.doneValues), [state.doneValues])
  const myPct = Math.round((state.stepIdx / plan.total) * 100)
  const oppPct = oppProgress === null ? 0 : Math.min(100, Math.round((oppProgress / plan.total) * 100))
  const chargePct = comboChargePct(state.combo)

  const handleTap = (value: number) => {
    if (!ready || startAt === null || state.finished || doneSet.has(value)) return
    const rawElapsed = Math.max(0, Date.now() - startAt)
    const res = applyNumRaceTap(state, plan, value, rawElapsed)
    setState(res.state)

    if (res.hit) {
      sfx('laser', { combo: res.state.combo })
      setWrongVal(null)
      setHitVal({ val: value, key: res.state.stepIdx })
      onLive?.(res.state.stepIdx)
      if (res.finished && res.state.finalMs !== null && !doneSent.current) {
        doneSent.current = true
        sfx('good')
        onDone(res.state.finalMs, {
          maxCombo: res.state.maxCombo,
          errors: res.state.errors,
          penaltyMs: res.state.penaltyMs,
        })
      }
    } else {
      sfx('bad')
      setWrongVal(value)
      setShake(true)
      setTimeout(() => setShake(false), 320)
      setTimeout(() => setWrongVal((cur) => (cur === value ? null : cur)), 380)
    }
  }

  return (
    <div className={`nr-stage theme-${shell.theme} ${shake ? 'shake' : ''}`}>
      <GameToolbar
        game="numrace"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="numrace" difficulty={difficulty} onClose={handleCloseTutorial} />}
      {!shell.showTutorial && !introDone && (
        <MatchIntroOverlay
          game="numrace"
          difficulty={difficulty}
          meName={meName}
          oppName={oppName}
          onDone={handleIntroDone}
        />
      )}

      {/* 頂部即時進度與計時 HUD */}
      <div className="nr-hud">
        <div className="nr-hud-top">
          <span className="nr-stat me">{meName} <b>{state.stepIdx}/{plan.total}</b></span>
          <span className="nr-clock">
            {(elapsedMs / 1000).toFixed(1)}s
            {state.penaltyMs > 0 && <em className="nr-pen">+{(state.penaltyMs / 1000).toFixed(1)}s</em>}
          </span>
          {liveMode ? (
            <span className="nr-stat opp">{oppName} <b>{oppProgress ?? 0}/{plan.total}</b></span>
          ) : (
            <span className="nr-stat opp">失誤 <b>{state.errors}</b></span>
          )}
        </div>

        {/* 雙人即時進度條 */}
        <div className="nr-progress-bars">
          <div className="nr-bar-track"><i className="me" style={{ width: `${myPct}%` }} /></div>
          {liveMode && <div className="nr-bar-track opp-track"><i className="opp" style={{ width: `${oppPct}%` }} /></div>}
        </div>

        {/* 雷射連擊充能條 */}
        <div className="nr-charge-row">
          <span className="nr-charge-label">⚡ 連擊 {state.combo}</span>
          <div className={`nr-charge-track ${chargePct >= 50 ? 'hot' : ''} ${chargePct >= 100 ? 'max' : ''}`}>
            <i style={{ width: `${chargePct}%` }} />
          </div>
        </div>
      </div>

      {/* 霓虹競技場主體：目標全息顯示＋電子按鍵矩陣 */}
      <div className="nr-arena">
        <div className={`nr-target-box variant-${step.variant} ${step.parity ? `parity-${step.parity}` : ''}`}>
          <span className="nr-variant-badge">{step.badge}</span>
          <b className="nr-target-prompt" aria-live="polite">{step.prompt}</b>
          <span className="nr-step-idx">#{Math.min(state.stepIdx + 1, plan.total)}</span>
        </div>

        <div
          className={`nr-grid size-${plan.gridSize}`}
          style={{ gridTemplateColumns: `repeat(${plan.gridSize}, 1fr)` }}
        >
          {plan.cells.map((cell) => {
            const isDone = doneSet.has(cell.value)
            const isWrong = wrongVal === cell.value
            const isHit = hitVal?.val === cell.value
            const parityClass = difficulty === 'expert' ? (cell.value % 2 === 1 ? 'odd-cell' : 'even-cell') : ''
            return (
              <button
                key={cell.value}
                type="button"
                className={[
                  'nr-key',
                  plan.colorNoise && difficulty === 'standard' ? `tone-${cell.tone}` : '',
                  plan.breathe && !isDone ? `breathe p-${cell.phase}` : '',
                  parityClass,
                  isDone ? 'done' : '',
                  isWrong ? 'wrong' : '',
                  isHit ? 'just-hit' : '',
                ].filter(Boolean).join(' ')}
                disabled={isDone || !ready}
                onClick={() => handleTap(cell.value)}
                aria-label={`數字 ${cell.value}`}
              >
                <span className="nr-key-num">{cell.value}</span>
                {isHit && <span key={hitVal.key} className="nr-laser-ring" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
