// 小遊戲 2.0 共用殼層：外觀主題切換列、首次可跳過互動教學、俐落對戰倒數演出與結算亮點卡片。
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { GAME_THEMES, GAME_TUTORIALS, type RefinedGameId } from '../lib/arcadePrefs'
import { DIFFICULTY_LABEL, GAMES, formatLabel, matchDifficulty, type Difficulty, type Match } from '../lib/games'
import { formatKlondikeTime } from '../lib/klondike'
import { sfx } from '../lib/sfx'
import { useEscape } from '../lib/useEscape'
import { GameArt } from './GameArt'

/** 局內精簡工具列：全開放免費外觀主題切換（compactTheme 可收合為單一調色盤按鈕）+ 教學（?）+ 靜音。 */
export function GameToolbar({
  game,
  theme,
  onTheme,
  onHelp,
  muted,
  onToggleMute,
  compactTheme = false,
}: {
  game: RefinedGameId
  theme: string
  onTheme: (id: string) => void
  onHelp: () => void
  muted: boolean
  onToggleMute: () => void
  difficulty: Difficulty
  compactTheme?: boolean
}) {
  const themes = GAME_THEMES[game]
  const [paletteOpen, setPaletteOpen] = useState(false)
  const active = themes.find((t) => t.id === theme) ?? themes[0]

  useEscape(() => setPaletteOpen(false), paletteOpen)

  if (compactTheme) {
    return (
      <div className="arcade-toolbar compact">
        <div className="theme-compact-wrap">
          <button
            type="button"
            className="theme-pill on tap"
            aria-expanded={paletteOpen}
            aria-label="切換外觀主題"
            onClick={() => { sfx('tap'); setPaletteOpen((v) => !v) }}
          >
            <span className="theme-dot" style={{ background: `linear-gradient(135deg, ${active.swatch[0]}, ${active.swatch[1]})` }} />
            <span>{active.name} ▾</span>
          </button>
          {paletteOpen && (
            <div className="theme-popover" role="radiogroup" aria-label="外觀主題清單">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={theme === t.id}
                  className={`theme-pill tap ${theme === t.id ? 'on' : ''}`}
                  onClick={() => { onTheme(t.id); setPaletteOpen(false) }}
                >
                  <span className="theme-dot" style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]})` }} />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="toolbar-actions">
          <button type="button" className="tool-circle tap" onClick={onHelp} aria-label="玩法教學">?</button>
          <button type="button" className="tool-circle tap" onClick={onToggleMute} aria-label={muted ? '開啟音效' : '靜音'}>
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="arcade-toolbar">
      <div className="theme-pills" role="radiogroup" aria-label="切換外觀主題">
        {themes.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            className={`theme-pill tap ${theme === t.id ? 'on' : ''}`}
            onClick={() => onTheme(t.id)}
          >
            <span className="theme-dot" style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]})` }} />
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      <div className="toolbar-actions">
        <button type="button" className="tool-circle tap" onClick={onHelp} aria-label="玩法教學">?</button>
        <button type="button" className="tool-circle tap" onClick={onToggleMute} aria-label={muted ? '開啟音效' : '靜音'}>
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
    </div>
  )
}

/** 首次自動顯示的圖解短教學（按 Escape 或主按鈕關閉）。 */
export function TutorialModal({
  game,
  difficulty,
  onClose,
}: {
  game: RefinedGameId
  difficulty: Difficulty
  onClose: () => void
}) {
  const steps = GAME_TUTORIALS[game]
  useEscape(onClose)
  return createPortal(
    <div className="sheet-backdrop tut-backdrop" onClick={onClose}>
      <div className="sheet tut-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${GAMES[game].name}教學`}>
        <div className="sheet-sticky-head">
          <div className="sheet-handle" />
          <div className="tut-head">
            <GameArt game={game} size={52} />
            <div>
              <h2>{GAMES[game].name}</h2>
              <span className={`diff-badge diff-${difficulty}`}>{DIFFICULTY_LABEL[difficulty]}難度</span>
            </div>
          </div>
        </div>
        <div className="sheet-scroll-body">
          <ol className="tut-steps">
            {steps.map((s, i) => (
              <li key={i} className="tut-step">
                <span className="tut-icon" aria-hidden="true">{s.icon}</span>
                <div>
                  <b>{s.title}</b>
                  <p>{s.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="sheet-sticky-foot">
          <button type="button" className="btn primary tut-confirm" onClick={onClose}>知道了，開玩！</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** 共用進場對戰倒數演出（雙方名稱＋難度標籤，節奏俐落約 1.4 秒，亦可點選跳過）。 */
export function MatchIntroOverlay({
  game,
  difficulty,
  meName,
  oppName,
  onDone,
}: {
  game: RefinedGameId
  difficulty: Difficulty
  meName: string
  oppName: string
  onDone: () => void
}) {
  const [step, setStep] = useState<3 | 2 | 1 | 0>(3)

  useEffect(() => {
    sfx('countdown')
    const t1 = setTimeout(() => { setStep(2); sfx('countdown') }, 400)
    const t2 = setTimeout(() => { setStep(1); sfx('countdown') }, 800)
    const t3 = setTimeout(() => { setStep(0); sfx('go') }, 1180)
    const t4 = setTimeout(onDone, 1480)
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4) }
  }, [onDone])

  return createPortal(
    <div className="intro-overlay" onClick={onDone} role="status" aria-live="polite">
      <div className="intro-card">
        <div className="intro-vs">
          <span className="intro-name me">{meName}</span>
          <span className="intro-badge">VS</span>
          <span className="intro-name partner">{oppName}</span>
        </div>
        <div className="intro-meta">
          <b>{GAMES[game].name}</b>
          <span className={`diff-badge diff-${difficulty}`}>{DIFFICULTY_LABEL[difficulty]}</span>
        </div>
        <div className={`intro-num ${step === 0 ? 'go' : ''}`}>{step === 0 ? '開始！' : step}</div>
      </div>
    </div>,
    document.body,
  )
}

/** 結算亮點數據摘要（依實際場次資料動態顯示，無資料則不渲染空殼）。 */
export function MatchHighlights({ m, me, names }: { m: Match; me: string; names: Record<string, string> }) {
  const diff = matchDifficulty(m)
  const rounds = Object.values(m.rounds ?? {})
  const lastRound = rounds[rounds.length - 1]
  const chips: string[] = [formatLabel(m), DIFFICULTY_LABEL[diff]]

  if (lastRound) {
    if ((lastRound.game === 'gomoku' || lastRound.game === 'connect4') && lastRound.moves?.length) {
      chips.push(`總手數 ${lastRound.moves.length} 手`)
      if (lastRound.lastAction?.type === 'pop') chips.push('底部彈出決勝')
    }
    if (lastRound.game === 'cattap') {
      const myMeta = lastRound.meta?.[me]
      if (myMeta?.maxCombo) chips.push(`最高連擊 ${myMeta.maxCombo}`)
      if (myMeta?.goldenHits) chips.push(`黃金罐頭 ${myMeta.goldenHits}`)
      const opp = m.players.find((p) => p !== me)
      if (opp && typeof lastRound.scores[me] === 'number' && typeof lastRound.scores[opp] === 'number') {
        chips.push(`${names[me] ?? '你'} ${lastRound.scores[me]} : ${lastRound.scores[opp]} ${names[opp] ?? '對方'}`)
      }
    }
    if (lastRound.game === 'pinball') {
      const opp = m.players.find((p) => p !== me)
      if (opp && typeof lastRound.scores[me] === 'number' && typeof lastRound.scores[opp] === 'number') {
        chips.push(`入球 ${lastRound.scores[me]} : ${lastRound.scores[opp]}`)
      }
    }
    if (lastRound.game === 'memory') {
      const opp = m.players.find((p) => p !== me)
      if (opp && typeof lastRound.scores[me] === 'number' && typeof lastRound.scores[opp] === 'number') {
        chips.push(`${names[me] ?? '你'} ${lastRound.scores[me]} : ${lastRound.scores[opp]} ${names[opp] ?? '對方'}`)
      }
      const myMeta = lastRound.meta?.[me]
      if (myMeta?.maxCombo && myMeta.maxCombo >= 2) chips.push(`最高連對 ×${Math.min(4, myMeta.maxCombo)}`)
      if (myMeta?.specials) chips.push(`功能卡 ${myMeta.specials} 次`)
    }
    if (lastRound.game === 'numrace') {
      const opp = m.players.find((p) => p !== me)
      if (typeof lastRound.scores[me] === 'number') chips.push(`你的用時 ${(lastRound.scores[me] / 1000).toFixed(1)} 秒`)
      if (opp && typeof lastRound.scores[opp] === 'number') chips.push(`${names[opp] ?? '對方'} ${(lastRound.scores[opp] / 1000).toFixed(1)} 秒`)
      const myMeta = lastRound.meta?.[me]
      if (myMeta?.maxCombo && myMeta.maxCombo >= 3) chips.push(`最高連擊 ${myMeta.maxCombo}`)
    }
    if (lastRound.game === 'klondike' && lastRound.klondike) {
      if (lastRound.klondike.kind === 'coop' && lastRound.klondike.coop) {
        const c = lastRound.klondike.coop
        chips.push(`收牌 ${c.foundations}/52`)
        chips.push(`步數 ${c.moves}`)
        chips.push(`用時 ${formatKlondikeTime(c.elapsedMs)}`)
        if (c.score > 0) chips.push(`${c.score} 分`)
      } else if (lastRound.klondike.boards) {
        const opp = m.players.find((p) => p !== me)
        const myB = lastRound.klondike.boards[me]
        const oppB = opp ? lastRound.klondike.boards[opp] : undefined
        if (myB) chips.push(`${names[me] ?? '你'} ${myB.foundations}/52（${myB.score}分 · ${formatKlondikeTime(myB.elapsedMs)}）`)
        if (opp && oppB) chips.push(`${names[opp] ?? '對方'} ${oppB.foundations}/52（${oppB.score}分 · ${formatKlondikeTime(oppB.elapsedMs)}）`)
      }
    }
  }

  return (
    <div className="result-highlights">
      {chips.map((c, i) => <span key={i} className="hl-chip">{c}</span>)}
    </div>
  )
}
