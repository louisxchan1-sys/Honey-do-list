// 雙人紙牌接龍（Klondike）實戰元件：綠絨＋雙主題牌枱、點選與 Pointer Events 整疊拖放、智能移牌、自動翻牌、一鍵收牌、同牌序對戰與共用一局合作同步。
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  KLONDIKE_CONFIG, applyKlondikeMove, canAutoCollect, canPlaceOnFoundation, canPlaceOnTableau, canRecycleStock,
  canUndoKlondike, createKlondikeRound, findKlondikeHint, findSmartMoveForSource, formatKlondikeTime, foundationCount,
  hasSurpassedEndedOpponent, isKlondikeCleared, remainingRecycles, remainingUndos, unpackKlondikeBoard,
  type CardId, type KlondikeBoard, type KlondikeHint, type KlondikeMove, type KlondikeRoundState,
} from '../lib/klondike'
import { other, type Difficulty, type Match, type Round } from '../lib/games'
import { useNow } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, TutorialModal } from './ArcadeShell'
import { KlondikeCardBack, KlondikeCardFace } from './KlondikeCardArt'

type SelectSource =
  | { zone: 'waste' }
  | { zone: 'foundation'; foundation: number }
  | { zone: 'tableau'; col: number; cardIndex: number }

type DropZone =
  | { zone: 'foundation'; foundation: number }
  | { zone: 'tableau'; toCol: number }

interface DragState {
  source: SelectSource
  cards: CardId[]
  startX: number
  startY: number
  curX: number
  curY: number
  offsetX: number
  offsetY: number
  width: number
  height: number
  active: boolean
  hover: DropZone | null
}

interface Props {
  m: Match
  r: Round
  me: string
  difficulty: Difficulty
  names: Record<string, string>
  onVersusMove: (mv: KlondikeMove) => Promise<unknown>
  onVersusEnd: () => Promise<unknown>
  onCoopMove: (mv: KlondikeMove, expectedSeq: number) => Promise<unknown>
  onCoopPropose: (type: 'restart' | 'end') => Promise<unknown>
  onCoopRespond: (agree: boolean) => Promise<unknown>
}

const sameSource = (a: SelectSource | null, b: SelectSource): boolean => {
  if (!a || a.zone !== b.zone) return false
  if (a.zone === 'waste') return true
  if (a.zone === 'foundation' && b.zone === 'foundation') return a.foundation === b.foundation
  if (a.zone === 'tableau' && b.zone === 'tableau') return a.col === b.col && a.cardIndex === b.cardIndex
  return false
}

function moveFromSourceToDrop(source: SelectSource, drop: DropZone, board: KlondikeBoard): KlondikeMove | null {
  if (drop.zone === 'foundation') {
    if (source.zone === 'waste' && board.waste.length > 0) {
      const card = board.waste[board.waste.length - 1]
      if (canPlaceOnFoundation(card, board.foundations[drop.foundation])) {
        return { type: 'wasteToFoundation', foundation: drop.foundation }
      }
    }
    if (source.zone === 'tableau') {
      const col = board.tableau[source.col]
      if (source.cardIndex === col.length - 1 && col.length > 0) {
        const card = col[col.length - 1]
        if (canPlaceOnFoundation(card, board.foundations[drop.foundation])) {
          return { type: 'tableauToFoundation', fromCol: source.col, foundation: drop.foundation }
        }
      }
    }
    return null
  }

  // drop.zone === 'tableau'
  if (source.zone === 'waste' && board.waste.length > 0) {
    const card = board.waste[board.waste.length - 1]
    if (canPlaceOnTableau(card, board.tableau[drop.toCol])) {
      return { type: 'wasteToTableau', toCol: drop.toCol }
    }
  }
  if (source.zone === 'foundation') {
    const pile = board.foundations[source.foundation]
    if (pile.length > 0 && canPlaceOnTableau(pile[pile.length - 1], board.tableau[drop.toCol])) {
      return { type: 'foundationToTableau', foundation: source.foundation, toCol: drop.toCol }
    }
  }
  if (source.zone === 'tableau' && source.col !== drop.toCol) {
    const col = board.tableau[source.col]
    if (source.cardIndex >= board.faceUpFrom[source.col] && source.cardIndex < col.length) {
      const head = col[source.cardIndex]
      if (canPlaceOnTableau(head, board.tableau[drop.toCol])) {
        return { type: 'tableauToTableau', fromCol: source.col, cardIndex: source.cardIndex, toCol: drop.toCol }
      }
    }
  }
  return null
}

function cardsForSource(board: KlondikeBoard, source: SelectSource): CardId[] {
  if (source.zone === 'waste') return board.waste.length ? [board.waste[board.waste.length - 1]] : []
  if (source.zone === 'foundation') {
    const p = board.foundations[source.foundation]
    return p.length ? [p[p.length - 1]] : []
  }
  return board.tableau[source.col].slice(source.cardIndex)
}

function isHintSource(hint: KlondikeHint | null, zone: 'stock' | 'waste' | 'tableau', col?: number, cardIndex?: number): boolean {
  if (!hint) return false
  const mv = hint.move
  if (zone === 'stock') return mv.type === 'draw'
  if (zone === 'waste') return mv.type === 'wasteToFoundation' || mv.type === 'wasteToTableau'
  if (zone === 'tableau' && mv.type === 'tableauToFoundation') return mv.fromCol === col && cardIndex === -1
  if (zone === 'tableau' && mv.type === 'tableauToTableau') return mv.fromCol === col && mv.cardIndex === cardIndex
  return false
}

function isHintTarget(hint: KlondikeHint | null, zone: 'foundation' | 'tableau', idx: number): boolean {
  if (!hint) return false
  const mv = hint.move
  if (zone === 'foundation') {
    return (mv.type === 'wasteToFoundation' || mv.type === 'tableauToFoundation') && mv.foundation === idx
  }
  return (mv.type === 'wasteToTableau' || mv.type === 'tableauToTableau' || mv.type === 'foundationToTableau') && mv.toCol === idx
}

export function KlondikeGame({
  m,
  r,
  me,
  difficulty,
  names,
  onVersusMove,
  onVersusEnd,
  onCoopMove,
  onCoopPropose,
  onCoopRespond,
}: Props) {
  const shell = useGameShell('klondike')
  const opp = other(m, me)
  const isCoop = m.kind === 'coop'
  const cfg = KLONDIKE_CONFIG[difficulty]
  const now = useNow(1000)

  const kl: KlondikeRoundState = useMemo(
    () => r.klondike ?? createKlondikeRound(m.kind, m.players, ((m.seed ?? 1) + m.round * 7919) >>> 0, difficulty, r.moveAt),
    [r.klondike, m.kind, m.players, m.seed, m.round, difficulty, r.moveAt],
  )

  const myPlayerState = !isCoop ? kl.boards?.[me] : undefined
  const oppPlayerState = !isCoop ? kl.boards?.[opp] : undefined
  const coopState = isCoop ? kl.coop : undefined

  const serverBoardJson = isCoop ? coopState!.boardJson : myPlayerState!.boardJson
  const serverBoard: KlondikeBoard = useMemo(() => unpackKlondikeBoard(serverBoardJson), [serverBoardJson])

  const isPlaying = isCoop
    ? coopState?.status === 'playing'
    : myPlayerState?.status === 'playing'

  // 對戰模式本地樂觀快取與循序同步佇列，確保快速點選與拖放零卡頓且不覆蓋
  const [optimistic, setOptimistic] = useState<{ board: KlondikeBoard; seq: number } | null>(null)
  const pendingCountRef = useRef(0)
  const syncQueueRef = useRef<Promise<unknown>>(Promise.resolve())
  const optimisticBoardRef = useRef<KlondikeBoard | null>(null)

  const serverSeq = isCoop ? (coopState?.moveSeq ?? 0) : (myPlayerState?.seq ?? 0)
  const board: KlondikeBoard = !isCoop && optimistic && optimistic.seq > serverSeq ? optimistic.board : serverBoard

  useEffect(() => {
    optimisticBoardRef.current = !isCoop && optimistic && optimistic.seq > serverSeq ? optimistic.board : null
  }, [isCoop, optimistic, serverSeq])

  const [selected, setSelected] = useState<SelectSource | null>(null)
  const [hint, setHint] = useState<KlondikeHint | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [busyCoop, setBusyCoop] = useState(false)
  const tableRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => {
    dragCleanupRef.current?.()
    dragCleanupRef.current = null
  }, [])

  const showToast = (msg: string) => {
    setToast(msg)
  }
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  // 初次進局播放輕脆發牌音
  const dealtRef = useRef(false)
  useEffect(() => {
    if (!dealtRef.current && board.moves === 0 && isPlaying) {
      dealtRef.current = true
      sfx('cardDeal')
    }
  }, [board.moves, isPlaying])

  const playMoveAudio = (mv: KlondikeMove, res: NonNullable<ReturnType<typeof applyKlondikeMove>>) => {
    if (mv.type === 'undo') {
      sfx('cardUndo')
      return
    }
    if (mv.type === 'autoCollect') {
      for (let i = 0; i < 6; i++) {
        setTimeout(() => sfx('cardFoundation', { combo: i + 3 }), i * 65)
      }
      return
    }
    if (mv.type === 'draw') {
      sfx('cardFlip')
      return
    }
    if (res.movedToFoundation) {
      sfx('cardFoundation', { combo: Math.min(9, res.foundationRank ?? 1) })
      return
    }
    sfx('cardPlace')
    if (res.flipped) setTimeout(() => sfx('cardFlip'), 70)
  }

  const dispatchMove = (mv: KlondikeMove) => {
    if (!isPlaying) return
    setSelected(null)
    setHint(null)
    setConfirmEnd(false)

    if (isCoop) {
      if (busyCoop) return
      const res = applyKlondikeMove(board, mv, difficulty)
      if (!res) {
        sfx('bad')
        return
      }
      playMoveAudio(mv, res)
      setBusyCoop(true)
      const expectedSeq = coopState!.moveSeq
      onCoopMove(mv, expectedSeq)
        .then((after) => {
          if (!after) showToast('伴侶剛移了一步，已同步最新牌面')
        })
        .finally(() => setBusyCoop(false))
      return
    }

    // 對戰模式：於最新本地樂觀牌面驗算，立時更新並依序寫入 Firestore transaction
    const baseBoard = optimisticBoardRef.current ?? serverBoard
    const res = applyKlondikeMove(baseBoard, mv, difficulty)
    if (!res) {
      sfx('bad')
      return
    }
    playMoveAudio(mv, res)
    const nextSeq = Math.max(serverSeq, optimistic?.seq ?? 0) + 1
    optimisticBoardRef.current = res.board
    setOptimistic({ board: res.board, seq: nextSeq })
    pendingCountRef.current += 1

    syncQueueRef.current = syncQueueRef.current
      .then(() => onVersusMove(mv))
      .then((resMove) => {
        if (!resMove) showToast('同步未完成，已還原最新牌面')
      })
      .catch(() => {
        showToast('網絡異常，已還原最新牌面')
      })
      .finally(() => {
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1)
        if (pendingCountRef.current === 0) {
          setOptimistic(null)
        }
      })
  }

  // 計算當前拖放懸停之合法落點
  const findDropTarget = (clientX: number, clientY: number, source: SelectSource): DropZone | null => {
    const root = tableRef.current
    if (!root) return null
    const els = root.querySelectorAll<HTMLElement>('[data-drop-zone]')
    let best: { zone: DropZone; dist: number } | null = null

    els.forEach((el) => {
      const rect = el.getBoundingClientRect()
      const pad = 10
      if (
        clientX < rect.left - pad ||
        clientX > rect.right + pad ||
        clientY < rect.top - pad ||
        clientY > rect.bottom + pad
      ) {
        return
      }
      const raw = el.dataset.dropZone ?? ''
      let candidate: DropZone | null = null
      if (raw.startsWith('foundation-')) {
        candidate = { zone: 'foundation', foundation: Number(raw.slice(11)) }
      } else if (raw.startsWith('tableau-')) {
        candidate = { zone: 'tableau', toCol: Number(raw.slice(8)) }
      }
      if (!candidate) return
      if (!moveFromSourceToDrop(source, candidate, board)) return
      const cx = (rect.left + rect.right) / 2
      const cy = (rect.top + rect.bottom) / 2
      const dist = Math.hypot(clientX - cx, clientY - cy)
      if (!best || dist < best.dist) best = { zone: candidate, dist }
    })

    return best ? (best as { zone: DropZone; dist: number }).zone : null
  }

  const handleCardTap = (source: SelectSource) => {
    if (!isPlaying) return
    // 1. 若已選取另一牌源，且點選處為合法落點 → 直接移牌
    if (selected && !sameSource(selected, source)) {
      const drop: DropZone | null =
        source.zone === 'tableau'
          ? { zone: 'tableau', toCol: source.col }
          : source.zone === 'foundation'
            ? { zone: 'foundation', foundation: source.foundation }
            : null
      if (drop) {
        const mv = moveFromSourceToDrop(selected, drop, board)
        if (mv) {
          dispatchMove(mv)
          return
        }
      }
    }

    // 2. 再次點選同一張牌 → 智能自動移牌（收牌位優先，其次合法牌列／空列放 K）
    if (sameSource(selected, source)) {
      const smart = findSmartMoveForSource(board, source)
      if (smart) {
        dispatchMove(smart)
      } else {
        sfx('bad')
        setSelected(null)
      }
      return
    }

    // 3. 初次點選 → 選取並高亮合法落點
    sfx('tap')
    setSelected(source)
  }

  const beginPointer = (e: React.PointerEvent<HTMLElement>, source: SelectSource) => {
    if (!isPlaying) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()

    const cards = cardsForSource(board, source)
    if (cards.length === 0) return
    const rect = e.currentTarget.getBoundingClientRect()

    const initial: DragState = {
      source,
      cards,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      hover: null,
    }
    dragRef.current = initial

    const onMove = (ev: PointerEvent) => {
      const cur = dragRef.current
      if (!cur) return
      const moved = Math.hypot(ev.clientX - cur.startX, ev.clientY - cur.startY)
      const active = cur.active || moved > 6
      if (!active) return
      if (!cur.active) setSelected(null)
      const hover = findDropTarget(ev.clientX, ev.clientY, cur.source)
      const next: DragState = { ...cur, curX: ev.clientX, curY: ev.clientY, active: true, hover }
      dragRef.current = next
      setDrag(next)
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null
    }
    dragCleanupRef.current?.()
    dragCleanupRef.current = cleanup

    const onUp = (ev: PointerEvent) => {
      cleanup()
      const cur = dragRef.current
      dragRef.current = null
      setDrag(null)
      if (!cur) return
      if (cur.active) {
        const drop = findDropTarget(ev.clientX, ev.clientY, cur.source) ?? cur.hover
        if (drop) {
          const mv = moveFromSourceToDrop(cur.source, drop, board)
          if (mv) {
            dispatchMove(mv)
            return
          }
        }
        sfx('tap')
        return
      }
      handleCardTap(cur.source)
    }

    const onCancel = () => {
      cleanup()
      dragRef.current = null
      setDrag(null)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  const handleEmptySlotClick = (drop: DropZone) => {
    if (!isPlaying || !selected) return
    const mv = moveFromSourceToDrop(selected, drop, board)
    if (mv) dispatchMove(mv)
    else setSelected(null)
  }

  const handleHint = () => {
    if (!isPlaying || !cfg.hints) return
    const h = findKlondikeHint(board, difficulty)
    if (h) {
      sfx('cardHint')
      setHint(h)
      showToast(h.label)
    } else {
      sfx('bad')
      showToast('暫無明顯步法，可考慮悔牌或結束本局')
    }
  }

  const myFoundations = foundationCount(board)
  const oppFoundations = oppPlayerState ? oppPlayerState.foundations : 0
  const showAutoCollect = isPlaying && canAutoCollect(board, difficulty)
  const undoAllowed = isPlaying && canUndoKlondike(board, difficulty)
  const undoLeft = remainingUndos(board, difficulty)
  const recycleLeft = remainingRecycles(board, difficulty)

  const activeStart = isCoop ? (coopState?.startedAt ?? now) : (myPlayerState?.startedAt ?? now)
  const elapsedMs = isPlaying
    ? Math.max(isCoop ? (coopState?.elapsedMs ?? 0) : (myPlayerState?.elapsedMs ?? 0), Math.max(0, now - activeStart))
    : isCoop
      ? (coopState?.elapsedMs ?? 0)
      : (myPlayerState?.elapsedMs ?? 0)

  const canClaimEarlyWin =
    !isCoop &&
    m.mode === 'live' &&
    myPlayerState &&
    oppPlayerState &&
    hasSurpassedEndedOpponent(
      { ...myPlayerState, foundations: myFoundations, score: board.score },
      oppPlayerState,
    )

  // 預先計算已選牌源的合法落點（提供柔和落點高亮）
  const legalTargets = useMemo(() => {
    const fnd = new Set<number>()
    const tab = new Set<number>()
    if (!selected) return { fnd, tab }
    for (let i = 0; i < 4; i++) {
      if (moveFromSourceToDrop(selected, { zone: 'foundation', foundation: i }, board)) fnd.add(i)
    }
    for (let c = 0; c < 7; c++) {
      if (moveFromSourceToDrop(selected, { zone: 'tableau', toCol: c }, board)) tab.add(c)
    }
    return { fnd, tab }
  }, [selected, board])

  // 廢牌區可見扇形（抽 3 張露出最新 3 張，抽 1 張露出最新 1 張）
  const wasteVisibleCount = cfg.drawCount === 3 ? Math.min(3, board.waste.length) : Math.min(1, board.waste.length)
  const visibleWaste = board.waste.slice(board.waste.length - wasteVisibleCount)

  const isCardDragged = (zone: SelectSource['zone'], col?: number, cardIndex?: number, fIdx?: number) => {
    if (!drag?.active) return false
    const s = drag.source
    if (s.zone !== zone) return false
    if (zone === 'waste') return true
    if (zone === 'foundation' && s.zone === 'foundation') return s.foundation === fIdx
    if (zone === 'tableau' && s.zone === 'tableau') return s.col === col && (cardIndex ?? -1) >= s.cardIndex
    return false
  }

  return (
    <div className={`kl-stage theme-${shell.theme}`}>
      <GameToolbar
        game="klondike"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
        compactTheme
      />

      {shell.showTutorial && <TutorialModal game="klondike" difficulty={difficulty} onClose={shell.closeTutorial} />}

      {/* 頂部緊湊雙人進度 HUD */}
      <div className="kl-hud">
        <div className="kl-hud-stats">
          <span className="kl-stat-pill strong">收牌 <b>{myFoundations}/52</b></span>
          <span className="kl-stat-pill">分數 <b>{board.score}</b></span>
          <span className="kl-stat-pill">步數 <b>{board.moves}</b></span>
          <span className="kl-stat-pill kl-time">{formatKlondikeTime(elapsedMs)}</span>
        </div>

        {!isCoop && oppPlayerState && (
          <div className="kl-opp-bar" aria-label="對手進度">
            <span className="kl-opp-name">{names[opp] ?? '對方'}</span>
            <div className="kl-progress-track">
              <i style={{ width: `${Math.round((oppFoundations / 52) * 100)}%` }} />
            </div>
            <span className="kl-opp-meta">
              {oppFoundations}/52 · {oppPlayerState.score}分 ·{' '}
              {oppPlayerState.status === 'cleared' ? '已清場' : oppPlayerState.status === 'ended' ? '已結束' : '遊玩中'}
            </span>
          </div>
        )}

        {isCoop && coopState?.lastAction && (
          <div className="kl-coop-action" role="status">
            <b>{coopState.lastAction.by === me ? '你' : names[coopState.lastAction.by] ?? '伴侶'}</b>：{coopState.lastAction.desc}
          </div>
        )}
      </div>

      {/* 合作提議橫幅（重開新牌／結束本局） */}
      {isCoop && coopState?.proposal && (
        <div className="undo-banner kl-banner">
          <span>
            {coopState.proposal.by === me
              ? `已提議${coopState.proposal.type === 'restart' ? '重開新牌' : '結束本局'}，等待 ${names[opp] ?? '對方'} 確認`
              : `${names[opp] ?? '對方'} 提議${coopState.proposal.type === 'restart' ? '重開新牌' : '結束本局'}`}
          </span>
          <div className="undo-actions">
            {coopState.proposal.by !== me && (
              <button type="button" className="btn-sm primary tap" onClick={() => void onCoopRespond(true)}>
                {coopState.proposal.type === 'restart' ? '同意重開' : '同意結束'}
              </button>
            )}
            <button type="button" className="btn-sm ghost tap" onClick={() => void onCoopRespond(false)}>
              {coopState.proposal.by === me ? '收回提議' : '繼續這局'}
            </button>
          </div>
        </div>
      )}

      {/* 即時對戰：對手已結束且我方已領先時，可提早鎖定勝局或繼續清場 */}
      {canClaimEarlyWin && (
        <div className="undo-banner kl-banner kl-lead-banner">
          <span>{names[opp] ?? '對方'}已結束（{oppFoundations}/52），你已領先！</span>
          <button type="button" className="btn-sm primary tap" onClick={() => void onVersusEnd()}>
            立即結算勝出
          </button>
        </div>
      )}

      {/* 對戰模式：我方已結束／已清場，等待對手 */}
      {!isCoop && myPlayerState && myPlayerState.status !== 'playing' && (
        <div className="kl-wait-banner" role="status">
          <b>{myPlayerState.status === 'cleared' ? '已清場 52/52！' : `已結束本局（${myFoundations}/52 · ${board.score} 分）`}</b>
          <span>等待 {names[opp] ?? '對方'} 完成…</span>
        </div>
      )}

      {toast && <div className="kl-toast" role="status">{toast}</div>}

      {/* 經典牌枱 */}
      <div className="kl-table" ref={tableRef} onClick={() => setSelected(null)}>
        {/* 頂行：左 4 門收牌位 ＋ 右側廢牌區與抽牌堆 */}
        <div className="kl-top-row">
          {[0, 1, 2, 3].map((fIdx) => {
            const pile = board.foundations[fIdx]
            const topCard = pile.length > 0 ? pile[pile.length - 1] : null
            const isSel = selected?.zone === 'foundation' && selected.foundation === fIdx
            const isHover = drag?.active && drag.hover?.zone === 'foundation' && drag.hover.foundation === fIdx
            const isTarget = legalTargets.fnd.has(fIdx) || isHintTarget(hint, 'foundation', fIdx)
            const hiddenByDrag = topCard !== null && isCardDragged('foundation', undefined, undefined, fIdx)
            const underCard = hiddenByDrag && pile.length > 1 ? pile[pile.length - 2] : null

            return (
              <div
                key={`f-${fIdx}`}
                data-drop-zone={`foundation-${fIdx}`}
                className={`kl-slot kl-foundation ${isHover ? 'drop-hover' : ''} ${isTarget ? 'legal-target' : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  if (selected && moveFromSourceToDrop(selected, { zone: 'foundation', foundation: fIdx }, board)) {
                    handleEmptySlotClick({ zone: 'foundation', foundation: fIdx })
                  } else if (topCard === null) {
                    setSelected(null)
                  }
                }}
                aria-label={`收牌位 ${fIdx + 1}`}
              >
                <span className="kl-ratio-spacer" aria-hidden="true" />
                <span className="kl-ace-mark" aria-hidden="true">A</span>
                {underCard !== null && (
                  <div className="kl-card kl-card-abs">
                    <KlondikeCardFace card={underCard} />
                  </div>
                )}
                {topCard !== null && (
                  <div
                    className={`kl-card kl-card-abs ${isSel ? 'selected' : ''} ${hiddenByDrag ? 'dragging-src' : ''}`}
                    onPointerDown={(e) => beginPointer(e, { zone: 'foundation', foundation: fIdx })}
                    onClick={(e) => e.stopPropagation()}
                    data-card-id={topCard}
                  >
                    <KlondikeCardFace card={topCard} />
                  </div>
                )}
              </div>
            )
          })}

          {/* 廢牌區（佔第 5–6 欄寬度以容納抽 3 張扇形展開） */}
          <div className="kl-waste-area" aria-label="廢牌區">
            {visibleWaste.map((card, i) => {
              const isTop = i === visibleWaste.length - 1
              const isSel = isTop && selected?.zone === 'waste'
              const isHnt = isTop && isHintSource(hint, 'waste')
              const hiddenByDrag = isTop && isCardDragged('waste')
              const shiftPx = cfg.drawCount === 3 ? (visibleWaste.length - 1 - i) * 14 : 0
              return (
                <div
                  key={`w-${card}`}
                  className={`kl-card kl-waste-card ${isTop ? 'top' : ''} ${isSel ? 'selected' : ''} ${isHnt ? 'hint-glow' : ''} ${hiddenByDrag ? 'dragging-src' : ''}`}
                  style={{ right: `${shiftPx}px`, zIndex: i + 1 }}
                  onPointerDown={isTop ? (e) => beginPointer(e, { zone: 'waste' }) : undefined}
                  onClick={(e) => e.stopPropagation()}
                  data-card-id={card}
                >
                  <KlondikeCardFace card={card} />
                </div>
              )
            })}
          </div>

          {/* 右上抽牌堆 */}
          <button
            type="button"
            className={`kl-slot kl-stock tap ${isHintSource(hint, 'stock') ? 'hint-glow' : ''}`}
            disabled={!isPlaying || (board.stock.length === 0 && !canRecycleStock(board, difficulty))}
            onClick={(e) => {
              e.stopPropagation()
              dispatchMove({ type: 'draw' })
            }}
            aria-label={board.stock.length > 0 ? `抽牌（剩餘 ${board.stock.length} 張）` : '重整抽牌堆'}
          >
            <span className="kl-ratio-spacer" aria-hidden="true" />
            {board.stock.length > 0 ? (
              <>
                <div className="kl-card kl-card-abs">
                  <KlondikeCardBack theme={shell.theme} />
                </div>
                <span className="kl-stock-count">{board.stock.length}</span>
              </>
            ) : (
              <span className="kl-recycle-icon" aria-hidden="true">
                {canRecycleStock(board, difficulty) ? '↻' : '✕'}
              </span>
            )}
            {recycleLeft !== null && (
              <span className="kl-recycle-badge">剩{recycleLeft}</span>
            )}
          </button>
        </div>

        {/* 下方七列接龍牌列 */}
        <div className="kl-tableau">
          {board.tableau.map((col, colIdx) => {
            const faceUpStart = board.faceUpFrom[colIdx]
            const isHover = drag?.active && drag.hover?.zone === 'tableau' && drag.hover.toCol === colIdx
            const isTarget = legalTargets.tab.has(colIdx) || isHintTarget(hint, 'tableau', colIdx)

            // 動態計算每張牌垂直位置：充裕利用放長牌枱（明牌 28px、暗牌 10px），超長列溫和壓縮避免過長
            const faceUpCount = Math.max(0, col.length - faceUpStart)
            const upStep = faceUpCount >= 10 ? 20 : faceUpCount >= 7 ? 24 : 28
            const downStep = col.length >= 11 ? 7 : 10

            const offsets: number[] = []
            let y = 0
            for (let i = 0; i < col.length; i++) {
              offsets.push(y)
              y += i < faceUpStart ? downStep : upStep
            }
            const colMinHeight = col.length > 0 ? offsets[col.length - 1] + 84 : 84

            return (
              <div
                key={`t-${colIdx}`}
                data-drop-zone={`tableau-${colIdx}`}
                className={`kl-col ${isHover ? 'drop-hover' : ''} ${isTarget ? 'legal-target' : ''}`}
                style={{ minHeight: `${colMinHeight}px` }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (selected && moveFromSourceToDrop(selected, { zone: 'tableau', toCol: colIdx }, board)) {
                    handleEmptySlotClick({ zone: 'tableau', toCol: colIdx })
                  } else if (col.length === 0) {
                    setSelected(null)
                  }
                }}
                aria-label={`第 ${colIdx + 1} 列`}
              >
                <div className="kl-col-empty" aria-hidden="true">
                  <span className="kl-ratio-spacer" />
                  <span className="kl-empty-mark">K</span>
                </div>
                {col.map((card, cardIdx) => {
                  const isFaceUp = cardIdx >= faceUpStart
                  const isLast = cardIdx === col.length - 1
                  const isSel =
                    selected?.zone === 'tableau' &&
                    selected.col === colIdx &&
                    cardIdx >= selected.cardIndex
                  const isHnt =
                    isFaceUp &&
                    (isHintSource(hint, 'tableau', colIdx, cardIdx) ||
                      (isLast && isHintSource(hint, 'tableau', colIdx, -1)))
                  const hiddenByDrag = isFaceUp && isCardDragged('tableau', colIdx, cardIdx)

                  return (
                    <div
                      key={`c-${card}`}
                      className={`kl-card kl-tab-card ${isFaceUp ? 'face-up' : 'face-down'} ${isSel ? 'selected' : ''} ${isHnt ? 'hint-glow' : ''} ${hiddenByDrag ? 'dragging-src' : ''}`}
                      style={{ top: `${offsets[cardIdx]}px`, zIndex: cardIdx + 1 }}
                      onPointerDown={
                        isFaceUp
                          ? (e) => beginPointer(e, { zone: 'tableau', col: colIdx, cardIndex: cardIdx })
                          : undefined
                      }
                      onClick={(e) => e.stopPropagation()}
                      data-card-id={isFaceUp ? card : undefined}
                      data-col={colIdx}
                      data-idx={cardIdx}
                    >
                      <span className="kl-ratio-spacer" aria-hidden="true" />
                      {isFaceUp ? <KlondikeCardFace card={card} /> : <KlondikeCardBack theme={shell.theme} />}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>

      {/* 底部精簡操作列（一鍵收牌、悔牌、提示、結束／重開） */}
      {isPlaying && (
        <div className="kl-controls">
          {showAutoCollect && (
            <button
              type="button"
              className="btn-sm kl-auto-btn tap"
              onClick={() => dispatchMove({ type: 'autoCollect' })}
            >
              ✨ 一鍵收牌
            </button>
          )}
          {cfg.maxUndos !== 0 && (
            <button
              type="button"
              className="btn-sm ghost tap"
              disabled={!undoAllowed}
              onClick={() => dispatchMove({ type: 'undo' })}
            >
              ↶ 悔牌{undoLeft !== null ? ` (${undoLeft})` : ''}
            </button>
          )}
          {cfg.hints && (
            <button type="button" className="btn-sm ghost tap" onClick={handleHint}>
              💡 提示
            </button>
          )}
          {!isCoop ? (
            !confirmEnd ? (
              <button type="button" className="btn-sm ghost kl-end-btn tap" onClick={() => setConfirmEnd(true)}>
                結束本局
              </button>
            ) : (
              <div className="kl-confirm-row">
                <span>鎖定 {myFoundations}/52 張？</span>
                <button
                  type="button"
                  className="btn-sm primary tap"
                  onClick={() => {
                    setConfirmEnd(false)
                    void onVersusEnd()
                  }}
                >
                  確定結束
                </button>
                <button type="button" className="btn-sm ghost tap" onClick={() => setConfirmEnd(false)}>
                  繼續
                </button>
              </div>
            )
          ) : (
            <>
              <button
                type="button"
                className="btn-sm ghost tap"
                disabled={Boolean(coopState?.proposal)}
                onClick={() => void onCoopPropose('restart')}
              >
                ↻ 重開新牌
              </button>
              <button
                type="button"
                className="btn-sm ghost kl-end-btn tap"
                disabled={Boolean(coopState?.proposal)}
                onClick={() => void onCoopPropose('end')}
              >
                結束本局
              </button>
            </>
          )}
        </div>
      )}

      {/* 拖放跟隨浮層（單張或整疊明牌同步跟隨手指） */}
      {drag?.active && (
        <div
          className="kl-drag-layer"
          style={{
            left: `${drag.curX - drag.offsetX}px`,
            top: `${drag.curY - drag.offsetY}px`,
            width: `${drag.width}px`,
          }}
        >
          {drag.cards.map((card, i) => (
            <div
              key={`drag-${card}`}
              className="kl-card kl-drag-card"
              style={{ top: `${i * 26}px`, width: `${drag.width}px`, height: `${drag.height}px`, zIndex: i + 1 }}
            >
              <KlondikeCardFace card={card} />
            </div>
          ))}
        </div>
      )}

      {/* 隱藏的已清場標記供無障礙讀取 */}
      {isKlondikeCleared(board) && <span className="sr-only">已收齊四門 52 張</span>}
    </div>
  )
}
