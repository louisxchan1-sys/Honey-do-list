// 貓咪大廳 2.0：精品立體卡片、開局難度／單局預設設定、邀請卡、對局容器、戰績與詞庫。
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { User } from 'firebase/auth'
import { isRefinedGame } from '../lib/arcadePrefs'
import { galleryDocId, parseDrawPayload, type GalleryItem } from '../lib/draw'
import { createArtworkThumbnail } from '../lib/drawCanvas'
import {
  BUILTIN_WORDS, DIFFICULTIES, DIFFICULTY_LABEL, GAMES, VERSUS, accept, achievements, blackMarkOf, canPlay, coopBest, current,
  defaultBestOf, difficultyRuleSummary, editStake, expire, forfeit, formatLabel, klondikeCoopMove, klondikeCoopPropose,
  klondikeCoopRespond, klondikeCoopStats, klondikeVersusEnd, klondikeVersusMove, matchDifficulty, matchTitle, memoryClearPeek,
  memoryFlip, memoryPeekPick, memoryStepTimeout, monthlyChampion, move, moveLimitMs, other, perGame, pickFirst, playerStats,
  randomMove, requestUndo, respondUndo, rk, roundWinners, submitDrawing, submitGuess, submitHeadToHeadResult, submitScore,
  validStake, voteCancel, waitingOn,
  type BestOf, type Difficulty, type GameChoice, type GameId, type Match, type Mode, type Stake,
} from '../lib/games'
import { formatKlondikeTime } from '../lib/klondike'
import { act, addToGallery, addWord, beat, deleteWord, newMatch, pushScore, useGallery, useGameWords, useNow, type LiveMatch } from '../lib/gamesDb'
import { isMuted, setMuted, sfx } from '../lib/sfx'
import type { Household } from '../lib/types'
import { MatchHighlights } from './ArcadeShell'
import { CatTapGame } from './CatTapGame'
import { Connect4Game } from './Connect4Game'
import { CoupleGalleryModal, DrawReplayCanvas } from './CoupleGallery'
import { DrawGuess } from './DrawGuess'
import { Confetti, GameArt } from './GameArt'
import { GomokuGame } from './GomokuGame'
import { KlondikeGame } from './KlondikeGame'
import { MemoryGame } from './MemoryGame'
import { NumRaceGame } from './NumRaceGame'
import { PinballGame } from './PinballGame'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))
const WHEEL_DEFAULT = ['洗碗', '倒垃圾', '按摩十分鐘', '請飲珍奶']
const ALL: GameId[] = [...VERSUS, 'draw']

interface RematchPreset {
  choice: GameChoice | 'draw'
  klondikeKind?: 'versus' | 'coop'
  mode?: Mode
  bestOf?: BestOf
  difficulty?: Difficulty
}

interface Props {
  user: User
  household: Household
  matches: LiveMatch[] | null
  openMatch: string | null
  setOpenMatch: (id: string | null) => void
}

export function Games({ user, household, matches, openMatch, setOpenMatch }: Props) {
  const me = user.uid
  const partner = household.members.find((m) => m !== me)
  const [creating, setCreating] = useState<RematchPreset | null>(null)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [muted, setMute] = useState(isMuted)
  const gallery = useGallery(household.id)
  const m = matches?.find((x) => x.id === openMatch)

  if (m) {
    return (
      <>
        <MatchView
          key={m.id}
          m={m}
          me={me}
          household={household}
          gallery={gallery}
          galleryOpen={galleryOpen}
          onOpenGallery={() => setGalleryOpen(true)}
          onClose={() => setOpenMatch(null)}
          onRematch={() =>
            setCreating({
              choice: m.kind === 'coop' ? (m.games[0] === 'klondike' ? 'klondike' : 'draw') : m.games.length > 1 ? 'mixed' : m.games[0],
              klondikeKind: m.games[0] === 'klondike' ? m.kind : undefined,
              mode: m.mode,
              bestOf: (m.bestOf === 1 || m.bestOf === 3 || m.bestOf === 5 ? m.bestOf : 1),
              difficulty: matchDifficulty(m),
            })
          }
          creating={creating}
          setCreating={setCreating}
          setOpenMatch={setOpenMatch}
        />
        {galleryOpen && (
          <CoupleGalleryModal hid={household.id} items={gallery} names={household.memberNames} onClose={() => setGalleryOpen(false)} />
        )}
      </>
    )
  }

  const open = (matches ?? [])
    .filter((x) => x.status === 'pending' || x.status === 'active')
    .sort((a, b) => Number(waitingOn(b).includes(me)) - Number(waitingOn(a).includes(me)))

  return (
    <div className="app games">
      <header className="topbar">
        <h1>小遊戲</h1>
        <button
          className="link tap"
          onClick={() => { setMuted(!muted); setMute(!muted) }}
          aria-label={muted ? '開啟音效' : '靜音'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </header>
      {!partner ? (
        <p className="banner">伴侶加入後即可一起對戰。</p>
      ) : (
        <>
          {open.length > 0 && (
            <section className="game-section">
              <h3>未完成挑戰</h3>
              {open.map((x) => <MatchRow key={x.id} m={x} me={me} household={household} onOpen={() => setOpenMatch(x.id)} />)}
            </section>
          )}
          <div className="lobby lobby-v2">
            {ALL.map((g) => (
              <button
                key={g}
                className={`lobby-card lobby-card-v2 tap ${isRefinedGame(g) ? 'featured' : ''}`}
                onClick={() => { sfx('tap'); setCreating({ choice: g }) }}
              >
                <div className="lobby-thumb">
                  <GameArt game={g} size={82} />
                </div>
                <b className="lobby-name">{GAMES[g].name}</b>
                {GAMES[g].coop ? (
                  <span className="pill both">合作</span>
                ) : !GAMES[g].async ? (
                  <span className="pill live-tag">即時</span>
                ) : null}
              </button>
            ))}
            <button className="lobby-card lobby-card-v2 tap alt" onClick={() => { sfx('tap'); setCreating({ choice: 'random' }) }}>
              <span className="lobby-emoji" aria-hidden="true">🎲</span>
              <b className="lobby-name">隨機一款</b>
            </button>
            <button className="lobby-card lobby-card-v2 tap alt" onClick={() => { sfx('tap'); setCreating({ choice: 'mixed' }) }}>
              <span className="lobby-emoji" aria-hidden="true">🏆</span>
              <b className="lobby-name">綜合賽三款</b>
            </button>
          </div>
          <button type="button" className="gallery-entry-card tap" onClick={() => { sfx('tap'); setGalleryOpen(true) }}>
            <div className="gallery-entry-left">
              <span className="gallery-entry-icon" aria-hidden="true">🖼️</span>
              <div>
                <b>雙人畫廊</b>
                <small>{gallery.length > 0 ? `${gallery.length} 幅收藏作品` : '收藏你畫我猜作品'}</small>
              </div>
            </div>
            <div className="gallery-entry-thumbs">
              {gallery.slice(0, 3).map((item) => (
                item.thumb ? <img key={item.id} src={item.thumb} alt={item.word} /> : null
              ))}
              <span className="gallery-entry-arrow">›</span>
            </div>
          </button>
          <Stats matches={matches ?? []} me={me} household={household} onOpen={setOpenMatch} />
          <WordBank hid={household.id} me={me} />
        </>
      )}
      {galleryOpen && (
        <CoupleGalleryModal hid={household.id} items={gallery} names={household.memberNames} onClose={() => setGalleryOpen(false)} />
      )}
      {creating && partner && (
        <NewMatchSheet
          preset={creating}
          hid={household.id}
          me={me}
          partner={partner}
          onClose={() => setCreating(null)}
          onCreated={(id) => { setCreating(null); setOpenMatch(id) }}
        />
      )}
    </div>
  )
}

const statusLabel = (m: Match, me: string, names: Record<string, string>) => {
  if (m.status === 'pending') return m.accepted.includes(me) ? '等待同意' : '待接受'
  if (m.status === 'active') return waitingOn(m).includes(me) ? '輪到你' : '等待對方'
  if (m.status === 'void') return '逾期作廢'
  if (m.status === 'cancelled') return '已取消'
  if (m.kind === 'coop') {
    if (m.games[0] === 'klondike') {
      const coop = m.rounds?.r0?.klondike?.coop
      if (coop?.status === 'cleared') return `合作通關 · ${formatKlondikeTime(coop.elapsedMs)}`
      return `合作收牌 ${coop ? coop.foundations : 0}/52`
    }
    return `合作 ${m.score} 分`
  }
  if (m.winner === 'draw') return '和局'
  return `${m.winner === me ? '你' : names[m.winner!] ?? '對方'}勝${m.endReason === 'forfeit' ? '（斷線判負）' : ''}`
}

export function MatchRow({ m, me, household, onOpen }: { m: Match; me: string; household: Household; onOpen: () => void }) {
  const mine = waitingOn(m).includes(me)
  const diff = matchDifficulty(m)
  return (
    <button className={`match-row tap ${mine ? 'mine' : ''}`} onClick={onOpen}>
      <GameArt game={m.games[0]} size={44} />
      <span className="match-row-text">
        <span className="match-row-head">
          <b>{matchTitle(m)}</b>
          <span className={`diff-badge diff-${diff}`}>{DIFFICULTY_LABEL[diff]}</span>
        </span>
        <small>
          {m.mode === 'live' ? '即時' : '非同步'} · {formatLabel(m)}
          {m.stakeResult ? ` · 彩頭：${m.stakeResult}` : ''}
        </small>
      </span>
      <span className={`pill ${mine ? 'me' : 'partner'}`}>{statusLabel(m, me, household.memberNames)}</span>
    </button>
  )
}

/** 聊天室邀請卡／結果卡：清楚標示賽制與共用難度。 */
export function MatchCard({ id, matches, me, household, onOpen }: { id: string; matches: Match[] | null; me: string; household: Household; onOpen: () => void }) {
  const m = matches?.find((x) => x.id === id)
  if (!m) return <div className="mention gone">{matches === null ? '載入中…' : '對局已刪除'}</div>
  const ended = m.status !== 'pending' && m.status !== 'active'
  const diff = matchDifficulty(m)
  return (
    <button className="mention match-card" onClick={(e) => { e.stopPropagation(); onOpen() }}>
      <GameArt game={m.games[0]} size={46} />
      <span>
        <b>{ended ? '🎮 對局結果' : '🎮 挑戰邀請'}：{matchTitle(m)}</b>
        <small>
          {`${formatLabel(m)} · ${DIFFICULTY_LABEL[diff]} · `}
          {statusLabel(m, me, household.memberNames)}
          {m.stakeResult ? ` · 彩頭：${m.stakeResult}` : m.status === 'pending' && m.stake.kind !== 'none' ? ' · 有彩頭' : ''}
        </small>
      </span>
    </button>
  )
}

function NewMatchSheet({ preset, hid, me, partner, onClose, onCreated }: {
  preset: RematchPreset; hid: string; me: string; partner: string; onClose: () => void; onCreated: (id: string) => void
}) {
  const [choice, setChoice] = useState<GameChoice | 'draw'>(preset.choice)
  const [klondikeKind, setKlondikeKind] = useState<'versus' | 'coop'>(preset.klondikeKind ?? 'versus')
  const isKlondike = choice === 'klondike'
  const coop = choice === 'draw' || (isKlondike && klondikeKind === 'coop')
  const mixed = choice === 'mixed'
  const liveOnly = choice !== 'random' && choice !== 'mixed' && !canPlay(choice, 'async')
  const [mode, setMode] = useState<Mode>(preset.mode ?? 'live')
  const [bestOf, setBestOf] = useState<BestOf>(preset.bestOf ?? defaultBestOf(preset.choice))
  const [difficulty, setDifficulty] = useState<Difficulty>(preset.difficulty ?? 'standard')
  const [stake, setStake] = useState<Stake>({ kind: 'none' })
  const [busy, setBusy] = useState(false)
  const m = liveOnly ? 'live' : mode
  const effectiveBestOf: BestOf = mixed && bestOf === 1 ? 3 : bestOf
  const ruleSummary = difficultyRuleSummary(choice, difficulty)

  const selectChoice = (next: GameChoice | 'draw') => {
    sfx('tap')
    setChoice(next)
    setBestOf(defaultBestOf(next))
  }

  const submit = () => {
    setBusy(true)
    fire(
      newMatch(hid, me, partner, {
        choice,
        kind: isKlondike ? klondikeKind : undefined,
        mode: m,
        bestOf: choice === 'draw' ? 5 : coop ? 1 : effectiveBestOf,
        difficulty,
        stake: coop ? { kind: 'none' } : stake,
      })
        .then((id) => { sfx('good'); onCreated(id) })
        .finally(() => setBusy(false)),
    )
  }

  return createPortal(
    <div className="sheet-backdrop new-match-backdrop" onClick={onClose}>
      <div
        className="sheet new-match-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="開局設定"
      >
        <div className="sheet-sticky-head">
          <div className="sheet-handle" />
          <h2>開局設定</h2>
        </div>

        <div className="sheet-scroll-body">
          <div className="chips">
            {[...ALL, 'random', 'mixed'].map((g) => (
              <button type="button" key={g} className={`chip ${choice === g ? 'on' : ''}`} onClick={() => selectChoice(g as GameChoice | 'draw')}>
                {g === 'random' ? '🎲 隨機' : g === 'mixed' ? '🏆 綜合賽' : GAMES[g as GameId].name}
              </button>
            ))}
          </div>

          {isKlondike && (
            <>
              <span className="label">玩法模式</span>
              <div className="segmented">
                <button type="button" className={klondikeKind === 'versus' ? 'on' : ''} onClick={() => { sfx('tap'); setKlondikeKind('versus') }}>
                  同牌序對戰
                </button>
                <button type="button" className={klondikeKind === 'coop' ? 'on' : ''} onClick={() => { sfx('tap'); setKlondikeKind('coop') }}>
                  共用一局合作
                </button>
              </div>
            </>
          )}

          <span className="label">{coop ? '同步方式' : '對戰方式'}</span>
          <div className="segmented">
            <button type="button" className={m === 'live' ? 'on' : ''} onClick={() => { sfx('tap'); setMode('live') }}>即時{coop ? '同步' : '對戰'}</button>
            <button type="button" className={m === 'async' ? 'on' : ''} disabled={liveOnly} onClick={() => { sfx('tap'); setMode('async') }}>非同步</button>
          </div>
          {m === 'async' && <p className="muted small">48 小時內未行動將作廢。</p>}

          {!coop && (
            <>
              <span className="label">賽制</span>
              <div className="segmented">
                {!mixed && (
                  <button type="button" className={effectiveBestOf === 1 ? 'on' : ''} onClick={() => { sfx('tap'); setBestOf(1) }}>單局快玩</button>
                )}
                <button type="button" className={effectiveBestOf === 3 ? 'on' : ''} onClick={() => { sfx('tap'); setBestOf(3) }}>三局兩勝</button>
                <button type="button" className={effectiveBestOf === 5 ? 'on' : ''} onClick={() => { sfx('tap'); setBestOf(5) }}>五局三勝</button>
              </div>
            </>
          )}

          <span className="label">{choice === 'draw' ? '詞庫難度' : '共用難度'}</span>
          <div className="segmented diff-seg">
            {DIFFICULTIES.map((d) => (
              <button type="button" key={d} className={difficulty === d ? `on diff-${d}` : ''} onClick={() => { sfx('tap'); setDifficulty(d) }}>
                {DIFFICULTY_LABEL[d]}
              </button>
            ))}
          </div>
          {ruleSummary && <p className="rule-note">{ruleSummary}</p>}

          {!coop && (
            <>
              <span className="label">彩頭</span>
              <StakeEditor stake={stake} onChange={setStake} />
            </>
          )}
        </div>

        <div className="sheet-sticky-foot">
          <div className="sheet-actions">
            <button type="button" className="btn ghost" onClick={onClose}>取消</button>
            <button type="button" className="btn primary" disabled={busy || (!coop && !validStake(stake))} onClick={submit}>發出邀請</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Wheel({ options, result }: { options: string[]; result?: string | null }) {
  const step = 360 / options.length
  const colors = ['#ffcf9d', '#c0e1d3', '#ffbabb', '#cdc0ed']
  const segments = options.map((_, i) => `${colors[i % colors.length]} ${i * step}deg ${(i + 1) * step}deg`)
  const angle = result ? -(options.indexOf(result) + 0.5) * step : 0
  return (
    <div className="game-wheel" aria-hidden="true">
      <div className={result ? 'spin' : ''} style={{ background: `conic-gradient(${segments})`, rotate: `${angle}deg` }}>
        {options.map((_, i) => <b key={i} style={{ transform: `rotate(${(i + 0.5) * step}deg) translateY(-40px)` }}>{i + 1}</b>)}
      </div>
    </div>
  )
}

function StakeEditor({ stake, onChange }: { stake: Stake; onChange: (s: Stake) => void }) {
  return (
    <div className="stake-edit">
      <div className="segmented">
        <button className={stake.kind === 'none' ? 'on' : ''} onClick={() => onChange({ kind: 'none' })}>無彩頭</button>
        <button className={stake.kind === 'text' ? 'on' : ''} onClick={() => onChange({ kind: 'text', text: '' })}>自訂</button>
        <button className={stake.kind === 'wheel' ? 'on' : ''} onClick={() => onChange({ kind: 'wheel', options: WHEEL_DEFAULT })}>轉盤</button>
      </div>
      {stake.kind === 'text' && (
        <input className="field" placeholder="輸家待辦內容，例如：洗碗" maxLength={60} value={stake.text}
          onChange={(e) => onChange({ kind: 'text', text: e.target.value })} />
      )}
      {stake.kind === 'wheel' && (
        <div className="wheel-edit">
          <Wheel options={stake.options} />
          {stake.options.map((o, i) => (
            <div key={i} className="row">
              <span>{i + 1}</span>
              <input className="field" maxLength={30} value={o} aria-label={`轉盤第 ${i + 1} 項`}
                onChange={(e) => onChange({ kind: 'wheel', options: stake.options.map((x, j) => (j === i ? e.target.value : x)) })} />
              <button className="link" disabled={stake.options.length <= 2} aria-label="刪除此項"
                onClick={() => onChange({ kind: 'wheel', options: stake.options.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          {stake.options.length < 8 && <button className="link" onClick={() => onChange({ kind: 'wheel', options: [...stake.options, ''] })}>＋ 新增選項</button>}
          <p className="muted small">完場時抽出結果並自動派發至輸家待辦。</p>
        </div>
      )}
    </div>
  )
}

const stakeLabel = (s: Stake) => (s.kind === 'none' ? '無彩頭' : s.kind === 'text' ? s.text : `轉盤：${s.options.join('／')}`)

interface ViewProps {
  m: LiveMatch
  me: string
  household: Household
  gallery: GalleryItem[]
  galleryOpen: boolean
  onOpenGallery: () => void
  onClose: () => void
  onRematch: () => void
  creating: RematchPreset | null
  setCreating: (c: RematchPreset | null) => void
  setOpenMatch: (id: string | null) => void
}

function MatchView({ m, me, household, gallery, galleryOpen, onOpenGallery, onClose, onRematch, creating, setCreating, setOpenMatch }: ViewProps) {
  const hid = household.id
  const names = household.memberNames
  const opp = other(m, me)
  const r = current(m)
  const diff = matchDifficulty(m)
  const run = (change: (x: Match) => ReturnType<typeof accept>, onError?: () => void) =>
    act(hid, m.id, me, (x) => expire(x, Date.now()) ?? (x.round === m.round ? change(x) : null))
      .catch((e) => { console.error(e); onError?.(); return null })
  const [editing, setEditing] = useState<Stake | null>(null)
  const [party, setParty] = useState(false)
  const ended = m.status !== 'pending' && m.status !== 'active'
  const now = useNow(1000)

  // 完場慶祝音效與灑花
  const wasActive = useRef(m.status === 'active')
  useEffect(() => {
    if (!wasActive.current || !ended) { wasActive.current = m.status === 'active'; return }
    wasActive.current = false
    if (m.status !== 'done') return
    const won = m.kind === 'coop' || m.winner === me
    sfx(won ? 'win' : m.winner === 'draw' ? 'tap' : 'lose')
    if (won) {
      const frame = requestAnimationFrame(() => setParty(true))
      const timer = setTimeout(() => setParty(false), 3200)
      return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
    }
  }, [ended, m.status, m.winner, m.kind, me])

  const live = m.status === 'active' && m.mode === 'live'
  useEffect(() => {
    if (!live) return
    fire(beat(hid, m.id, me))
    const t = setInterval(() => fire(beat(hid, m.id, me)), 10_000)
    return () => clearInterval(t)
  }, [live, hid, m.id, me])

  const myBeat = m.hb?.[me]?.toMillis?.() ?? 0
  const oppBeat = m.hb?.[opp]?.toMillis?.() ?? (m.rounds.r0?.moveAt ?? 0)
  useEffect(() => {
    if (live && myBeat && myBeat - oppBeat > 60_000) {
      run((x) => {
        const hb = (x as LiveMatch).hb
        return forfeit(x, me, hb?.[me]?.toMillis() ?? 0, hb?.[opp]?.toMillis() ?? oppBeat, Date.now())
      })
    }
  }, [live, myBeat, oppBeat]) // eslint-disable-line react-hooks/exhaustive-deps

  // 即時五子棋／四連棋超時代落（依難度時限，高手黑棋自動避開禁手格；悔棋請求中暫停超時）
  useEffect(() => {
    if (!live || !r || r.turn !== me || r.undoReq || r.game === 'memory') return
    const limit = moveLimitMs(r.game, diff)
    if (now - r.moveAt < limit) return
    run((x) => {
      const c = current(x)
      if (!c || c.undoReq || c.game === 'memory') return null
      const xd = matchDifficulty(x)
      const blackChar = c.game === 'gomoku' ? blackMarkOf(x, c) : undefined
      const meMark = me === x.players[0] ? 'a' : 'b'
      const chosen = randomMove(c.game, c.board, Math.random, xd, meMark === blackChar ? blackChar : undefined)
      return chosen === undefined ? null : move(x, me, chosen, Date.now())
    })
  }, [live, r?.turn, r?.moveAt, r?.undoReq, diff, Math.floor(now / 1000)]) // eslint-disable-line react-hooks/exhaustive-deps

  const wins = roundWinners(m)
  const tally = (p: string) => wins.filter((w) => w === p).length

  return (
    <div className="app games">
      {party && !galleryOpen && !creating && <Confetti />}
      <header className="topbar">
        <button className="link tap" onClick={onClose}>‹ 大廳</button>
        <h1 className="match-title">{matchTitle(m)}</h1>
        <span className="match-meta-pills">
          <span className={`diff-badge diff-${diff}`}>{DIFFICULTY_LABEL[diff]}</span>
          <span className="muted small">{m.mode === 'live' ? '即時' : '非同步'}</span>
        </span>
      </header>

      {m.kind === 'versus' && m.status !== 'pending' && (m.bestOf > 1 || ended) && (
        <div className="scoreline">
          <span className="me">{names[me] ?? '我'} <b>{tally(me)}</b></span>
          <small>{formatLabel(m)}{r && !ended && m.bestOf > 1 ? ` · 第 ${m.round + 1} 局 ${GAMES[r.game].name}` : ''}</small>
          <span className="partner"><b>{tally(opp)}</b> {names[opp] ?? '對方'}</span>
        </div>
      )}
      {m.kind === 'coop' && m.games[0] === 'draw' && m.status !== 'pending' && (
        <div className="scoreline"><small>合作得分</small><b>{m.score}</b><small>{ended ? '完結' : `第 ${m.round + 1}／5 題`}</small></div>
      )}

      {m.status === 'pending' && (
        <section className="game-section invite-confirm">
          <div className="invite-header">
            <GameArt game={m.games[0]} size={64} />
            <div>
              <b>{m.createdBy === me ? '你' : names[m.createdBy]}邀請對戰：{m.games.map((g) => GAMES[g].name).join('、')}</b>
              <div className="invite-tags">
                <span className="hl-chip">{formatLabel(m)}</span>
                <span className={`diff-badge diff-${diff}`}>{DIFFICULTY_LABEL[diff]}難度</span>
                <span className="hl-chip">{m.mode === 'live' ? '即時' : '非同步'}</span>
              </div>
            </div>
          </div>
          <p className="rule-note">{difficultyRuleSummary(m.games.length > 1 ? 'mixed' : m.games[0], diff)}</p>
          {m.kind === 'versus' && <p>彩頭：<b>{stakeLabel(m.stake)}</b></p>}
          {editing ? (
            <>
              <StakeEditor stake={editing} onChange={setEditing} />
              <div className="sheet-actions">
                <button className="btn ghost" onClick={() => setEditing(null)}>取消</button>
                <button className="btn primary" disabled={!validStake(editing)} onClick={() => { run((x) => editStake(x, me, editing)); setEditing(null) }}>更新彩頭</button>
              </div>
            </>
          ) : (
            <div className="sheet-actions">
              {m.accepted.includes(me) ? <p className="muted">等待 {names[opp] ?? '對方'} 確認…</p> : (
                <button className="btn primary" onClick={() => { sfx('go'); run((x) => accept(x, me, Date.now(), m.stake)) }}>同意開局</button>
              )}
              {m.kind === 'versus' && <button className="btn ghost" onClick={() => setEditing(m.stake)}>改彩頭</button>}
              <button className="btn danger" onClick={() => run((x) => voteCancel(x, me, Date.now()))}>{m.createdBy === me ? '收回' : '拒絕'}</button>
            </div>
          )}
          {m.kind === 'versus' && <p className="muted small">雙方確認後即以相同難度開局，彩頭同時鎖定。</p>}
        </section>
      )}

      {m.status === 'active' && r && <RoundView key={m.round} m={m} r={r} me={me} names={names} hid={hid} gallery={gallery} run={run} />}

      {m.status === 'active' && (
        <button className="link cancel-vote" disabled={m.cancelVotes.includes(me)} onClick={() => run((x) => voteCancel(x, me, Date.now()))}>
          {m.cancelVotes.includes(me) ? '已提議取消，等待對方確認' : m.cancelVotes.length ? '對方提議取消，是否同意？' : '提議取消本場'}
        </button>
      )}

      {ended && (
        <section className="game-section result result-v2">
          <div className="result-crown" aria-hidden="true">
            {m.status === 'done' && (m.kind === 'coop' || m.winner === me) ? '🏆' : m.winner === 'draw' ? '🤝' : '🐾'}
          </div>
          <p className="result-big">{statusLabel(m, me, names)}</p>
          <MatchHighlights m={m} me={me} names={names} />
          {m.kind === 'coop' && m.games[0] === 'draw' && m.status === 'done' && (
            <DrawMatchSummary m={m} me={me} hid={hid} names={names} gallery={gallery} onOpenGallery={onOpenGallery} />
          )}
          {m.stakeResult && m.stake.kind === 'wheel' && <Wheel options={m.stake.options} result={m.stakeResult} />}
          {m.stakeResult && <p className="result-stake">彩頭：<b>{m.stakeResult}</b> → 已加入 {names[other(m, m.winner!)] ?? '輸家'} 待辦</p>}
          {m.endReason === 'forfeit' && <p className="muted small">斷線判負：計入戰績，不派彩頭。</p>}
          {(m.status === 'void' || m.winner === 'draw') && <p className="muted small">平手或作廢，不派彩頭。</p>}
          <div className="sheet-actions">
            <button className="btn ghost" onClick={onClose}>返回大廳</button>
            <button className="btn primary" onClick={onRematch}>一鍵再戰</button>
          </div>
        </section>
      )}

      {creating && (
        <NewMatchSheet
          preset={creating}
          hid={hid}
          me={me}
          partner={opp}
          onClose={() => setCreating(null)}
          onCreated={(id) => { setCreating(null); setOpenMatch(id) }}
        />
      )}
    </div>
  )
}

function DrawMatchSummary({
  m,
  me,
  hid,
  names,
  gallery,
  onOpenGallery,
}: {
  m: Match
  me: string
  hid: string
  names: Record<string, string>
  gallery: GalleryItem[]
  onOpenGallery: () => void
}) {
  const diff = matchDifficulty(m)
  const [replayIdx, setReplayIdx] = useState<number | null>(null)
  const [savingIdx, setSavingIdx] = useState<number | null>(null)
  const rounds = Array.from({ length: 5 }, (_, i) => ({ idx: i, r: m.rounds[rk(i)] })).filter((x) => x.r?.word && x.r?.strokes)
  if (!rounds.length) return null

  const saveOne = async (idx: number, word: string, strokes: string, drawer: string, points?: number) => {
    setSavingIdx(idx)
    try {
      const ops = parseDrawPayload(strokes)
      const thumb = createArtworkThumbnail(ops)
      await addToGallery(hid, me, {
        word,
        difficulty: diff,
        drawer,
        guesser: other(m, drawer),
        guessedCorrect: Boolean(points && points > 0),
        opsJson: strokes,
        thumb,
        matchId: m.id,
        roundIdx: idx,
      })
      sfx('good')
    } catch (e) {
      console.error(e)
    } finally {
      setSavingIdx(null)
    }
  }

  const activeReplay = replayIdx !== null ? rounds.find((x) => x.idx === replayIdx) : null

  return (
    <div className="coop-summary">
      {activeReplay?.r?.strokes && (
        <div className="coop-summary-replay">
          <div className="coop-replay-head">
            <b>「{activeReplay.r.word}」筆觸回放</b>
            <button type="button" className="link tap" onClick={() => setReplayIdx(null)}>收起</button>
          </div>
          <DrawReplayCanvas key={activeReplay.idx} opsJson={activeReplay.r.strokes} defaultSpeed={4} autoPlay />
        </div>
      )}
      <div className="coop-round-list">
        {rounds.map(({ idx, r }) => {
          const id = galleryDocId(m.id, idx)
          const saved = gallery.some((g) => g.id === id)
          return (
            <div key={idx} className="coop-round-row">
              <div className="coop-round-info">
                <b>#{idx + 1} {r!.word}</b>
                <small>{names[r!.drawer ?? ''] ?? '畫家'} · {r!.points ? `+${r!.points} 分` : '未猜中'}</small>
              </div>
              <div className="coop-round-btns">
                <button type="button" className="btn-sm ghost tap" onClick={() => setReplayIdx(replayIdx === idx ? null : idx)}>
                  ▶ 回放
                </button>
                <button
                  type="button"
                  className={`btn-sm tap ${saved ? 'ghost' : 'primary'}`}
                  disabled={saved || savingIdx === idx}
                  onClick={() => saveOne(idx, r!.word!, r!.strokes!, r!.drawer ?? me, r!.points)}
                >
                  {saved ? '✓ 已收藏' : '收藏'}
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <button type="button" className="btn ghost" onClick={onOpenGallery}>🖼️ 打開雙人畫廊（{gallery.length}）</button>
    </div>
  )
}

function RoundView({ m, r, me, names, hid, gallery, run }: {
  m: LiveMatch
  r: NonNullable<ReturnType<typeof current>>
  me: string
  names: Record<string, string>
  hid: string
  gallery: GalleryItem[]
  run: (change: (x: Match) => ReturnType<typeof accept>, onError?: () => void) => Promise<unknown>
}) {
  const opp = other(m, me)
  const diff = matchDifficulty(m)
  const seed = m.seed + m.round
  const [phase, setPhase] = useState<'playing' | 'sending' | { score: number; meta?: Record<string, number> }>('playing')

  const done = (score: number, meta?: Record<string, number>) => {
    setPhase('sending')
    run((x) => submitScore(x, me, score, Date.now(), meta), () => setPhase({ score, meta }))
  }
  const onLive = m.mode === 'live' ? (s: number) => fire(pushScore(hid, m.id, me, m.round, s)) : undefined

  // 雙人紙牌接龍（同時支援同牌序對戰與共用一局合作清牌）
  if (r.game === 'klondike') {
    return (
      <KlondikeGame
        m={m}
        r={r}
        me={me}
        difficulty={diff}
        names={names}
        onVersusMove={(mv) => run((x) => klondikeVersusMove(x, me, mv, Date.now()))}
        onVersusEnd={() => run((x) => klondikeVersusEnd(x, me, Date.now()))}
        onCoopMove={(mv, expectedSeq) => run((x) => klondikeCoopMove(x, me, mv, expectedSeq, Date.now()))}
        onCoopPropose={(type) => run((x) => klondikeCoopPropose(x, me, type, Date.now()))}
        onCoopRespond={(agree) => run((x) => klondikeCoopRespond(x, me, agree, Date.now()))}
      />
    )
  }

  if (m.kind === 'coop') {
    return (
      <DrawGuess
        m={m}
        r={r}
        me={me}
        seed={seed}
        hid={hid}
        names={names}
        gallery={gallery}
        onDraw={(word, strokes) => run((x) => submitDrawing(x, me, word, strokes, Date.now()))}
        onGuess={(guess, ms) => run((x) => submitGuess(x, me, guess, ms, Date.now()))}
      />
    )
  }

  if (r.pickBy) {
    return r.pickBy === me ? (
      <section className="game-section">
        <p>決勝局由上局落敗方選擇先手：</p>
        <div className="sheet-actions">
          <button className="btn primary" onClick={() => run((x) => pickFirst(x, me, me, Date.now()))}>我先手</button>
          <button className="btn ghost" onClick={() => run((x) => pickFirst(x, me, opp, Date.now()))}>{names[opp] ?? '對方'}先手</button>
        </div>
      </section>
    ) : <p className="muted center">等待 {names[opp] ?? '對方'} 選擇決勝局先手…</p>
  }

  // 批次一精修遊戲：五子棋 2.0
  if (r.game === 'gomoku' && r.board) {
    return (
      <GomokuGame
        m={m}
        r={r}
        me={me}
        difficulty={diff}
        names={names}
        onMove={(cell) => run((x) => move(x, me, cell, Date.now()))}
        onRequestUndo={() => run((x) => requestUndo(x, me, Date.now()))}
        onRespondUndo={(allow) => run((x) => respondUndo(x, me, allow, Date.now()))}
      />
    )
  }

  // 批次一精修遊戲：四連棋 2.0
  if (r.game === 'connect4' && r.board) {
    return (
      <Connect4Game
        m={m}
        r={r}
        me={me}
        difficulty={diff}
        names={names}
        onMove={(cell) => run((x) => move(x, me, cell, Date.now()))}
      />
    )
  }

  // 批次一精修遊戲：貓咪彈球 2.0（同台上下對打即時物理）
  if (r.game === 'pinball') {
    return (
      <PinballGame
        hid={hid}
        m={m}
        r={r}
        me={me}
        difficulty={diff}
        names={names}
        onFinish={(scores) => run((x) => submitHeadToHeadResult(x, me, scores, Date.now()))}
      />
    )
  }

  // 批次二精修遊戲：記憶翻牌 2.0（即時輪流搶分［對了續翻］＋非同步回合制）
  if (r.game === 'memory') {
    return (
      <MemoryGame
        m={m}
        r={r}
        me={me}
        seed={seed}
        difficulty={diff}
        names={names}
        onFlip={(idx) => run((x) => memoryFlip(x, me, idx, Date.now()))}
        onPeekPick={(idx) => run((x) => memoryPeekPick(x, me, idx, Date.now()))}
        onClearPeek={() => run((x) => memoryClearPeek(x, me, Date.now()))}
        onStepTimeout={() => run((x) => memoryStepTimeout(x, me, Date.now()))}
      />
    )
  }

  const oppLive = m.live?.[opp]
  const oppScore = r.scores[opp] ?? (oppLive?.r === m.round ? oppLive.s : null)
  if (me in r.scores) {
    return (
      <section className="game-section center">
        <p>已提交成績：<b>{fmtScore(r.game, r.scores[me])}</b></p>
        <p className="muted">等待 {names[opp] ?? '對方'}{m.mode === 'live' && oppScore !== null ? `（即時進度 ${oppScore}）` : ''}…</p>
      </section>
    )
  }
  if (phase === 'sending') return <p className="muted center" role="status">提交成績中…</p>
  if (typeof phase === 'object') {
    return (
      <section className="game-section center">
        <p role="alert">未能提交成績（{fmtScore(r.game, phase.score)}）</p>
        <button className="btn primary" onClick={() => done(phase.score, phase.meta)}>重新提交</button>
      </section>
    )
  }

  // 批次一精修遊戲：貓咪快手 2.0（自帶教學、外觀切換與即時進場倒數）
  if (r.game === 'cattap') {
    return (
      <CatTapGame
        seed={seed}
        difficulty={diff}
        meName={names[me] ?? '你'}
        oppName={names[opp] ?? '對方'}
        oppScore={oppScore}
        onLive={onLive}
        onDone={(score, meta) => done(score, meta)}
      />
    )
  }

  // 批次二精修遊戲：數字競速 2.0（未來霓虹科技競技場）
  return (
    <NumRaceGame
      seed={seed}
      difficulty={diff}
      liveMode={m.mode === 'live'}
      meName={names[me] ?? '你'}
      oppName={names[opp] ?? '對方'}
      oppProgress={oppLive?.r === m.round ? oppLive.s : null}
      onLive={onLive}
      onDone={(score, meta) => done(score, meta)}
    />
  )
}

const fmtScore = (g: GameId, s: number) => (GAMES[g].better === 'low' ? `${(s / 1000).toFixed(1)} 秒` : `${s} 分`)

function Stats({ matches, me, household, onOpen }: { matches: Match[]; me: string; household: Household; onOpen: (id: string) => void }) {
  const names = household.memberNames
  const players = household.members
  const per = perGame(matches)
  const now = new Date(useNow(60_000))
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const champ = (d: Date) => monthlyChampion(matches, d.getFullYear(), d.getMonth()).map((u) => names[u] ?? '?').join('、') || '未有'
  const history = matches
    .filter((m) => m.status !== 'pending' && m.status !== 'active')
    .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))

  return (
    <section className="game-section">
      <h3>戰績</h3>
      <div className="stat-cols">
        {players.map((p) => {
          const s = playerStats(matches, p)
          return (
            <div key={p} className={`stat-card ${p === me ? 'me' : 'partner'}`}>
              <b className="stat-name">{names[p] ?? '?'}</b>
              <span className="stat-big">{s.wins} 勝</span>
              <div className="stat-metrics">
                <span>{s.losses} 負</span>
                <span>{s.draws} 和</span>
                <span>勝率 {s.rate}%</span>
              </div>
              <div className="stat-metrics">
                <span>連勝 {s.streak}（最高 {s.best}）</span>
                <span>彩頭 {s.stakesWon}</span>
              </div>
              <div className="badges">{achievements(matches, p).filter((a) => a.ok).map((a) => <span key={a.id} title={a.title}>{a.emoji} {a.title}</span>)}</div>
            </div>
          )
        })}
      </div>
      <p className="small">👑 本月冠軍：<b>{champ(now)}</b> · 上月：{champ(last)}</p>
      <p className="small">🎨 你畫我猜最高合作分：<b>{coopBest(matches)}</b></p>
      {(() => {
        const ks = klondikeCoopStats(matches)
        if (ks.clears === 0) return null
        return (
          <p className="small">
            🃏 紙牌接龍合作通關：<b>{ks.clears} 次</b>
            {ks.bestTimeMs !== null ? ` · 最快 ${formatKlondikeTime(ks.bestTimeMs)}` : ''}
            {ks.bestMoves !== null ? ` · 最少 ${ks.bestMoves} 步` : ''}
          </p>
        )
      })()}
      <table className="per-game">
        <thead><tr><th>分項勝局</th>{players.map((p) => <th key={p}>{names[p]}</th>)}<th>和局</th></tr></thead>
        <tbody>
          {VERSUS.map((g) => (
            <tr key={g}><td>{GAMES[g].name}</td>{players.map((p) => <td key={p}>{per[g]?.[p] ?? 0}</td>)}<td>{per[g]?.draw ?? 0}</td></tr>
          ))}
        </tbody>
      </table>
      {history.length > 0 && <h3>對局紀錄</h3>}
      {history.map((m) => <MatchRow key={m.id} m={m} me={me} household={household} onOpen={() => onOpen(m.id)} />)}
    </section>
  )
}

function WordBank({ hid, me }: { hid: string; me: string }) {
  const words = useGameWords(hid)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const add = () => {
    const w = text.trim()
    if (!w || w.length > 6) return
    fire(addWord(hid, me, w))
    setText('')
  }
  return (
    <section className="game-section">
      <button className="section-head link" onClick={() => setOpen(!open)}>
        <h3>你畫我猜詞庫</h3>
        <span>{open ? '收起' : `自訂 ${words.length} 個 ›`}</span>
      </button>
      {open && (
        <>
          <div className="row">
            <input className="field" placeholder="新詞（最多 6 字）" maxLength={6} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <button className="btn primary" onClick={add}>新增</button>
          </div>
          <div className="chips">{words.map((w) => <button key={w.id} className="chip" onClick={() => fire(deleteWord(hid, w.id))} aria-label={`刪除 ${w.word}`}>{w.word} ✕</button>)}</div>
          <p className="muted small">另有內置 {BUILTIN_WORDS.length} 個詞彙。</p>
        </>
      )}
    </section>
  )
}
