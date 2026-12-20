// 小遊戲專區：大廳（雙欄貓咪卡）、開局、對局畫面、戰績、詞庫。
import { useEffect, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import {
  BUILTIN_WORDS, GAMES, VERSUS, accept, achievements, canPlay, coopBest, current, editStake, expire, forfeit, matchTitle,
  monthlyChampion, move, need, other, perGame, pickFirst, playerStats, randomMove, roundWinners, submitDrawing, submitGuess,
  submitScore, validStake, voteCancel, waitingOn, MOVE_MS, type GameChoice, type GameId, type Match, type Mode, type Stake,
} from '../lib/games'
import { act, addWord, beat, deleteWord, newMatch, pushScore, useNow, useGameWords, type LiveMatch } from '../lib/gamesDb'
import { isMuted, setMuted, sfx } from '../lib/sfx'
import type { Household } from '../lib/types'
import { DrawGuess } from './DrawGuess'
import { Confetti, GameArt } from './GameArt'
import { Board, CatTap, Memory, NumRace, Pinball } from './GamePlay'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))
const WHEEL_DEFAULT = ['洗碗', '倒垃圾', '按摩十分鐘', '請飲珍奶']
const ALL: GameId[] = [...VERSUS, 'draw']

interface Props { user: User; household: Household; matches: LiveMatch[] | null; openMatch: string | null; setOpenMatch: (id: string | null) => void }

export function Games({ user, household, matches, openMatch, setOpenMatch }: Props) {
  const me = user.uid
  const partner = household.members.find((m) => m !== me)
  const [creating, setCreating] = useState<GameChoice | 'draw' | null>(null)
  const [muted, setMute] = useState(isMuted)
  const m = matches?.find((x) => x.id === openMatch)
  if (m) return <MatchView key={m.id} m={m} me={me} household={household} onClose={() => setOpenMatch(null)} onRematch={() => setCreating(m.kind === 'coop' ? 'draw' : m.games.length > 1 ? 'mixed' : m.games[0])} creating={creating} setCreating={setCreating} setOpenMatch={setOpenMatch} />

  const open = (matches ?? []).filter((x) => x.status === 'pending' || x.status === 'active')
    .sort((a, b) => Number(waitingOn(b).includes(me)) - Number(waitingOn(a).includes(me)))
  return (
    <div className="app games">
      <header className="topbar">
        <h1>小遊戲</h1>
        <button className="link tap" onClick={() => { setMuted(!muted); setMute(!muted) }} aria-label={muted ? '開聲' : '靜音'}>{muted ? '🔇' : '🔊'}</button>
      </header>
      {!partner ? <p className="banner">伴侶加入之後先可以一齊玩。</p> : (
        <>
          {open.length > 0 && (
            <section className="game-section">
              <h3>未完成挑戰</h3>
              {open.map((x) => <MatchRow key={x.id} m={x} me={me} household={household} onOpen={() => setOpenMatch(x.id)} />)}
            </section>
          )}
          <div className="lobby">
            {ALL.map((g) => (
              <button key={g} className="lobby-card tap" onClick={() => { sfx('tap'); setCreating(g) }}>
                <GameArt game={g} size={72} />
                <b>{GAMES[g].name}</b>
                <small>{GAMES[g].blurb}</small>
                {GAMES[g].coop && <span className="pill both">合作</span>}
              </button>
            ))}
            <button className="lobby-card tap alt" onClick={() => setCreating('random')}><span className="lobby-emoji">🎲</span><b>隨機一款</b><small>由貓抽</small></button>
            <button className="lobby-card tap alt" onClick={() => setCreating('mixed')}><span className="lobby-emoji">🏆</span><b>綜合賽</b><small>抽三款唔重複</small></button>
          </div>
          <Stats matches={matches ?? []} me={me} household={household} onOpen={setOpenMatch} />
          <WordBank hid={household.id} me={me} />
        </>
      )}
      {creating && partner && <NewMatchSheet choice={creating} hid={household.id} me={me} partner={partner}
        onClose={() => setCreating(null)} onCreated={(id) => { setCreating(null); setOpenMatch(id) }} />}
    </div>
  )
}

const statusLabel = (m: Match, me: string, names: Record<string, string>) => {
  if (m.status === 'pending') return m.accepted.includes(me) ? '等對方同意' : '待接受'
  if (m.status === 'active') return waitingOn(m).includes(me) ? '輪到你' : '等對方'
  if (m.status === 'void') return '逾期作廢'
  if (m.status === 'cancelled') return '已取消'
  if (m.kind === 'coop') return `合作 ${m.score} 分`
  if (m.winner === 'draw') return '和局'
  return `${m.winner === me ? '你' : names[m.winner!] ?? '對方'}贏${m.endReason === 'forfeit' ? '（斷線判負）' : ''}`
}

export function MatchRow({ m, me, household, onOpen }: { m: Match; me: string; household: Household; onOpen: () => void }) {
  const mine = waitingOn(m).includes(me)
  return (
    <button className={`match-row tap ${mine ? 'mine' : ''}`} onClick={onOpen}>
      <GameArt game={m.games[0]} size={40} />
      <span className="match-row-text">
        <b>{matchTitle(m)}</b>
        <small>{m.mode === 'live' ? '即時' : '非同步'}{m.kind === 'versus' ? ` · ${m.bestOf} 局 ${need(m.bestOf)} 勝` : ''}{m.stakeResult && ` · 彩頭：${m.stakeResult}`}</small>
      </span>
      <span className={`pill ${mine ? 'me' : 'partner'}`}>{statusLabel(m, me, household.memberNames)}</span>
    </button>
  )
}

/** 聊天室邀請卡／結果卡。 */
export function MatchCard({ id, matches, me, household, onOpen }: { id: string; matches: Match[] | null; me: string; household: Household; onOpen: () => void }) {
  const m = matches?.find((x) => x.id === id)
  if (!m) return <div className="mention gone">{matches === null ? '載入中…' : '對局已刪除'}</div>
  const ended = m.status !== 'pending' && m.status !== 'active'
  return (
    <button className="mention match-card" onClick={e => { e.stopPropagation(); onOpen() }}>
      <GameArt game={m.games[0]} size={44} />
      <span>
        <b>{ended ? '🎮 對局結果' : '🎮 一齊玩'}：{matchTitle(m)}</b>
        <small>{statusLabel(m, me, household.memberNames)}{m.stakeResult ? ` · 彩頭：${m.stakeResult}` : m.status === 'pending' && m.stake.kind !== 'none' ? ' · 有彩頭' : ''}</small>
      </span>
    </button>
  )
}

function NewMatchSheet({ choice: initial, hid, me, partner, onClose, onCreated }: {
  choice: GameChoice | 'draw'; hid: string; me: string; partner: string; onClose: () => void; onCreated: (id: string) => void
}) {
  const [choice, setChoice] = useState(initial)
  const coop = choice === 'draw'
  const liveOnly = choice !== 'random' && choice !== 'mixed' && !canPlay(choice, 'async')
  const [mode, setMode] = useState<Mode>('live')
  const [bestOf, setBestOf] = useState<3 | 5>(3)
  const [stake, setStake] = useState<Stake>({ kind: 'none' })
  const [busy, setBusy] = useState(false)
  const m = liveOnly ? 'live' : mode
  const submit = () => {
    setBusy(true)
    fire(newMatch(hid, me, partner, { choice, mode: m, bestOf, stake: coop ? { kind: 'none' } : stake }).then((id) => { sfx('good'); onCreated(id) }).finally(() => setBusy(false)))
  }
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>開一局</h2>
        <div className="chips">
          {[...ALL, 'random', 'mixed'].map((g) => (
            <button key={g} className={`chip ${choice === g ? 'on' : ''}`} onClick={() => setChoice(g as GameChoice)}>
              {g === 'random' ? '🎲 隨機' : g === 'mixed' ? '🏆 綜合賽' : GAMES[g as GameId].name}
            </button>
          ))}
        </div>
        <div className="segmented">
          <button className={m === 'live' ? 'on' : ''} onClick={() => setMode('live')}>即時</button>
          <button className={m === 'async' ? 'on' : ''} disabled={liveOnly} onClick={() => setMode('async')}>非同步</button>
        </div>
        {m === 'async' && <p className="muted small">輪到你起計 48 小時，逾期整場作廢。</p>}
        {!coop && (
          <>
            <div className="segmented">
              <button className={bestOf === 3 ? 'on' : ''} onClick={() => setBestOf(3)}>三局兩勝</button>
              <button className={bestOf === 5 ? 'on' : ''} onClick={() => setBestOf(5)}>五局三勝</button>
            </div>
            <StakeEditor stake={stake} onChange={setStake} />
          </>
        )}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={busy || (!coop && !validStake(stake))} onClick={submit}>邀請對方</button>
        </div>
      </div>
    </div>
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
        <input className="field" placeholder="輸咗要做咩？例如：洗一星期碗" maxLength={60} value={stake.text}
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
              <button className="link" disabled={stake.options.length <= 2} aria-label="刪除呢項"
                onClick={() => onChange({ kind: 'wheel', options: stake.options.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          {stake.options.length < 8 && <button className="link" onClick={() => onChange({ kind: 'wheel', options: [...stake.options, ''] })}>＋ 加一項</button>}
          <p className="muted small">輸家完場時轉一次，結果自動變成佢嘅待辦。</p>
        </div>
      )}
    </div>
  )
}

const stakeLabel = (s: Stake) => (s.kind === 'none' ? '無彩頭' : s.kind === 'text' ? s.text : `轉盤：${s.options.join('／')}`)

interface ViewProps {
  m: LiveMatch; me: string; household: Household; onClose: () => void; onRematch: () => void
  creating: GameChoice | 'draw' | null; setCreating: (c: GameChoice | 'draw' | null) => void; setOpenMatch: (id: string | null) => void
}

function MatchView({ m, me, household, onClose, onRematch, creating, setCreating, setOpenMatch }: ViewProps) {
  const hid = household.id
  const names = household.memberNames
  const opp = other(m, me)
  const r = current(m)
  const run = (change: (x: Match) => ReturnType<typeof accept>, onError?: () => void) =>
    act(hid, m.id, me, x => expire(x, Date.now()) ?? (x.round === m.round ? change(x) : null))
      .catch(e => { console.error(e); onError?.() })
  const [editing, setEditing] = useState<Stake | null>(null)
  const [party, setParty] = useState(false)
  const ended = m.status !== 'pending' && m.status !== 'active'
  const now = useNow(1000)

  // 完場聲效同灑花（只喺睇緊嗰陣變完場先播）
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

  // 即時五子棋／四連棋：輪到我超過 15 秒就代我隨機落一步。
  // shortcut: 用兩部機各自嘅時鐘，差幾秒冇所謂；要嚴格就用伺服器時間。
  useEffect(() => {
    if (!live || !r || r.turn !== me || now - r.moveAt < MOVE_MS) return
    run((x) => { const c = current(x); return c ? move(x, me, randomMove(c.game, c.board, Math.random), Date.now()) : null })
  }, [live, r?.turn, r?.moveAt, Math.floor(now / 1000)]) // eslint-disable-line react-hooks/exhaustive-deps

  const wins = roundWinners(m)
  const tally = (p: string) => wins.filter((w) => w === p).length
  return (
    <div className="app games">
      {party && <Confetti />}
      <header className="topbar">
        <button className="link tap" onClick={onClose}>‹ 大廳</button>
        <h1 className="match-title">{matchTitle(m)}</h1>
        <span className="muted small">{m.mode === 'live' ? '即時' : '非同步'}</span>
      </header>

      {m.kind === 'versus' && m.status !== 'pending' && (
        <div className="scoreline">
          <span className="me">{names[me] ?? '我'} <b>{tally(me)}</b></span>
          <small>{m.bestOf} 局 {need(m.bestOf)} 勝{r && !ended ? ` · 第 ${m.round + 1} 局 ${GAMES[r.game].name}` : ''}</small>
          <span className="partner"><b>{tally(opp)}</b> {names[opp] ?? '對方'}</span>
        </div>
      )}
      {m.kind === 'coop' && m.status !== 'pending' && (
        <div className="scoreline"><small>合作得分</small><b>{m.score}</b><small>{ended ? '完' : `第 ${m.round + 1}／5 題`}</small></div>
      )}

      {m.status === 'pending' && (
        <section className="game-section">
          <p>{m.createdBy === me ? '你' : names[m.createdBy]}邀請{m.createdBy === me ? names[opp] ?? '對方' : '你'}：{m.games.map((g) => GAMES[g].name).join('、')}</p>
          {m.kind === 'versus' && <p>{m.bestOf} 局 {need(m.bestOf)} 勝 · 彩頭：<b>{stakeLabel(m.stake)}</b></p>}
          {editing ? (
            <>
              <StakeEditor stake={editing} onChange={setEditing} />
              <div className="sheet-actions">
                <button className="btn ghost" onClick={() => setEditing(null)}>算</button>
                <button className="btn primary" disabled={!validStake(editing)} onClick={() => { run((x) => editStake(x, me, editing)); setEditing(null) }}>改彩頭並同意</button>
              </div>
            </>
          ) : (
            <div className="sheet-actions">
              {m.accepted.includes(me) ? <p className="muted">等 {names[opp] ?? '對方'} 同意…</p> : (
                <button className="btn primary" onClick={() => { sfx('good'); run((x) => accept(x, me, Date.now(), m.stake)) }}>同意，開始</button>
              )}
              {m.kind === 'versus' && <button className="btn ghost" onClick={() => setEditing(m.stake)}>改彩頭</button>}
              <button className="btn danger" onClick={() => run((x) => voteCancel(x, me, Date.now()))}>{m.createdBy === me ? '收回' : '拒絕'}</button>
            </div>
          )}
          {m.kind === 'versus' && <p className="muted small">雙方同意後先開局，彩頭即鎖定。</p>}
        </section>
      )}

      {m.status === 'active' && r && <RoundView key={m.round} m={m} r={r} me={me} names={names} hid={hid} run={run} />}

      {m.status === 'active' && (
        <button className="link cancel-vote" disabled={m.cancelVotes.includes(me)} onClick={() => run((x) => voteCancel(x, me, Date.now()))}>
          {m.cancelVotes.includes(me) ? '已提議取消，等對方同意' : m.cancelVotes.length ? '對方提議取消，同意？' : '提議取消呢場'}
        </button>
      )}

      {ended && (
        <section className="game-section result">
          <p className="result-big">{statusLabel(m, me, names)}</p>
          {m.stakeResult && m.stake.kind === 'wheel' && <Wheel options={m.stake.options} result={m.stakeResult} />}
          {m.stakeResult && <p>彩頭：<b>{m.stakeResult}</b> → 已加到 {names[other(m, m.winner!)] ?? '輸家'} 嘅待辦</p>}
          {m.endReason === 'forfeit' && <p className="muted small">斷線判負：記戰績，唔派彩頭。</p>}
          {(m.status === 'void' || m.winner === 'draw') && <p className="muted small">冇勝負，唔派彩頭。</p>}
          <button className="btn primary" onClick={onRematch}>再戰</button>
        </section>
      )}
      {creating && <NewMatchSheet choice={creating} hid={hid} me={me} partner={opp}
        onClose={() => setCreating(null)} onCreated={(id) => { setCreating(null); setOpenMatch(id) }} />}
    </div>
  )
}

function RoundView({ m, r, me, names, hid, run }: {
  m: LiveMatch; r: NonNullable<ReturnType<typeof current>>; me: string; names: Record<string, string>; hid: string
  run: (change: (x: Match) => ReturnType<typeof accept>, onError?: () => void) => void
}) {
  const opp = other(m, me)
  const seed = m.seed + m.round
  const [phase, setPhase] = useState<'ready' | 'playing' | 'sending' | number>('ready')
  const done = (score: number) => {
    // 等對局快照確認交分，避免同一局再次顯示「開始」。
    setPhase('sending')
    run(x => submitScore(x, me, score, Date.now()), () => setPhase(score))
  }
  const onLive = m.mode === 'live' ? (s: number) => fire(pushScore(hid, m.id, me, m.round, s)) : undefined

  if (m.kind === 'coop') return <DrawGuess m={m} r={r} me={me} seed={seed} hid={hid} names={names}
    onDraw={(word, strokes) => run((x) => submitDrawing(x, me, word, strokes, Date.now()))}
    onGuess={(guess, ms) => run((x) => submitGuess(x, me, guess, ms, Date.now()))} />

  if (r.pickBy) {
    return r.pickBy === me ? (
      <section className="game-section">
        <p>決勝局！你上局輸咗，揀邊個先：</p>
        <div className="sheet-actions">
          <button className="btn primary" onClick={() => run((x) => pickFirstSafe(x, me, me))}>我先</button>
          <button className="btn ghost" onClick={() => run((x) => pickFirstSafe(x, me, opp))}>{names[opp] ?? '對方'}先</button>
        </div>
      </section>
    ) : <p className="muted center">等 {names[opp] ?? '對方'} 揀決勝局先手…</p>
  }
  if (r.board) return <Board r={r} me={me} players={m.players} live={m.mode === 'live'} names={names}
    onMove={(cell) => run((x) => move(x, me, cell, Date.now()))} />

  const oppLive = m.live?.[opp]
  const oppScore = r.scores[opp] ?? (oppLive?.r === m.round ? oppLive.s : null)
  if (me in r.scores) {
    return (
      <section className="game-section center">
        <p>你交咗：<b>{fmtScore(r.game, r.scores[me])}</b></p>
        <p className="muted">等 {names[opp] ?? '對方'}{m.mode === 'live' && oppScore !== null ? `（而家 ${oppScore}）` : ''}…</p>
      </section>
    )
  }
  if (phase === 'sending') return <p className="muted center" role="status">交分中…</p>
  if (typeof phase === 'number') return (
    <section className="game-section center">
      <p role="alert">未能交分，成績為 {fmtScore(r.game, phase)}</p>
      <button className="btn primary" onClick={() => done(phase)}>重新交分</button>
    </section>
  )
  if (phase === 'ready') {
    return (
      <section className="game-section center">
        <GameArt game={r.game} size={96} />
        <p><b>{GAMES[r.game].name}</b>：{GAMES[r.game].blurb}</p>
        <p className="muted small">兩人同一題，各自玩{GAMES[r.game].better === 'low' ? '，用時少者勝' : '，分高者勝'}。</p>
        <button className="btn primary" onClick={() => {
          sfx('tap')
          if (r.game === 'pinball' || r.game === 'cattap') onLive?.(0)
          setPhase('playing')
        }}>開始</button>
      </section>
    )
  }
  const props = { seed, onDone: done, onLive }
  return (
    <>
      {m.mode === 'live' && <p className="opp-live">{names[opp] ?? '對方'}：{oppScore ?? '–'}</p>}
      {r.game === 'cattap' ? <CatTap {...props} /> : r.game === 'memory' ? <Memory {...props} />
        : r.game === 'pinball' ? <Pinball {...props} /> : <NumRace {...props} />}
    </>
  )
}

const pickFirstSafe = (x: Match, me: string, first: string) => pickFirst(x, me, first, Date.now())
const fmtScore = (g: GameId, s: number) => (GAMES[g].better === 'low' ? `${(s / 1000).toFixed(1)} 秒` : `${s} 分`)

function Stats({ matches, me, household, onOpen }: { matches: Match[]; me: string; household: Household; onOpen: (id: string) => void }) {
  const names = household.memberNames
  const players = household.members
  const per = perGame(matches)
  const now = new Date(useNow(60_000))
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const champ = (d: Date) => monthlyChampion(matches, d.getFullYear(), d.getMonth()).map((u) => names[u] ?? '?').join('、') || '未有'
  const history = matches.filter((m) => m.status !== 'pending' && m.status !== 'active').sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
  return (
    <section className="game-section">
      <h3>戰績</h3>
      <div className="stat-cols">
        {players.map((p) => {
          const s = playerStats(matches, p)
          return (
            <div key={p} className={`stat-card ${p === me ? 'me' : 'partner'}`}>
              <b>{names[p] ?? '?'}</b>
              <span className="stat-big">{s.wins} 勝</span>
              <small>{s.losses} 負 · {s.draws} 和 · 勝率 {s.rate}%</small>
              <small>連勝 {s.streak}（最高 {s.best}）· 贏彩頭 {s.stakesWon}</small>
              <div className="badges">{achievements(matches, p).filter((a) => a.ok).map((a) => <span key={a.id} title={a.title}>{a.emoji} {a.title}</span>)}</div>
            </div>
          )
        })}
      </div>
      <p className="small">👑 本月冠軍：<b>{champ(now)}</b> · 上月：{champ(last)}</p>
      <p className="small">🎨 你畫我猜最高合作分：<b>{coopBest(matches)}</b></p>
      <table className="per-game">
        <thead><tr><th>分項勝局</th>{players.map(p => <th key={p}>{names[p]}</th>)}<th>和局</th></tr></thead>
        <tbody>
          {VERSUS.map((g) => (
            <tr key={g}><td>{GAMES[g].name}</td>{players.map((p) => <td key={p}>{per[g]?.[p] ?? 0}</td>)}<td>{per[g]?.draw ?? 0}</td></tr>
          ))}
        </tbody>
      </table>
      {history.length > 0 && <h3>歷史</h3>}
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
      <button className="section-head link" onClick={() => setOpen(!open)}><h3>你畫我猜詞庫</h3><span>{open ? '收起' : `自訂 ${words.length} 個 ›`}</span></button>
      {open && (
        <>
          <div className="row">
            <input className="field" placeholder="新詞（最多 6 字）" maxLength={6} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <button className="btn primary" onClick={add}>加</button>
          </div>
          <div className="chips">{words.map((w) => <button key={w.id} className="chip" onClick={() => fire(deleteWord(hid, w.id))} aria-label={`刪除 ${w.word}`}>{w.word} ✕</button>)}</div>
          <p className="muted small">另有內置 {BUILTIN_WORDS.length} 個詞。</p>
        </>
      )}
    </section>
  )
}
