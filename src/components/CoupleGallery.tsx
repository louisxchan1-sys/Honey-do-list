// 雙人畫廊（Couple Gallery）與高速筆觸回放播放器（支援 1× / 2× / 4× 重播、收藏檢視與刪除）。
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CANVAS_SIZE, drawTotalDurationMs, parseDrawPayload, type GalleryItem } from '../lib/draw'
import { renderDrawOps } from '../lib/drawCanvas'
import { DIFFICULTY_LABEL } from '../lib/games'
import { deleteGalleryItem } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'

/** 通用高速筆觸回放播放器：可於猜題、每題結算與雙人畫廊中流暢重播整張作品繪製過程。 */
export function DrawReplayCanvas({
  opsJson,
  paperBg = '#fdf8ef',
  defaultSpeed = 2,
  autoPlay = true,
  label = '作品筆觸回放',
}: {
  opsJson: string
  paperBg?: string
  defaultSpeed?: 1 | 2 | 4
  autoPlay?: boolean
  label?: string
}) {
  const ops = useMemo(() => parseDrawPayload(opsJson), [opsJson])
  const totalMs = useMemo(() => Math.max(400, drawTotalDurationMs(ops)), [ops])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [speed, setSpeed] = useState<1 | 2 | 4>(defaultSpeed)
  const [playing, setPlaying] = useState(autoPlay)
  const [progress, setProgress] = useState(autoPlay ? 0 : 1)
  const [runId, setRunId] = useState(0)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    if (!playing) {
      renderDrawOps(ctx, ops, progress >= 0.999 ? Infinity : progress * totalMs, paperBg)
      return
    }

    let raf = 0
    // 高速重播時間基底：無論原畫多長，1× 最多 8 秒播完，2×/4× 再提速
    const baseWallMs = Math.min(8000, Math.max(1200, totalMs))
    const wallDuration = baseWallMs / speed
    const startOffset = progress >= 0.995 ? 0 : progress
    const t0 = performance.now() - startOffset * wallDuration

    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / wallDuration)
      setProgress(p)
      renderDrawOps(ctx, ops, p >= 1 ? Infinity : p * totalMs, paperBg)
      if (p < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        setPlaying(false)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [ops, totalMs, paperBg, speed, playing, runId]) // eslint-disable-line react-hooks/exhaustive-deps

  const restart = () => {
    sfx('tap')
    setProgress(0)
    setPlaying(true)
    setRunId((n) => n + 1)
  }

  const togglePlay = () => {
    sfx('tap')
    if (!playing && progress >= 0.995) {
      restart()
      return
    }
    setPlaying((p) => !p)
  }

  return (
    <div className="replay-box">
      <div className="draw-frame replay-frame">
        <canvas ref={canvasRef} className="draw-canvas" width={CANVAS_SIZE} height={CANVAS_SIZE} aria-label={label} />
      </div>
      <div className="replay-controls">
        <button type="button" className="btn-sm ghost tap" onClick={togglePlay}>
          {playing ? '⏸ 暫停' : progress >= 0.995 ? '↺ 重播' : '▶ 播放'}
        </button>
        <div className="replay-progress" aria-hidden="true">
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <div className="replay-speeds" role="group" aria-label="回放倍速">
          {([1, 2, 4] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={`speed-pill tap ${speed === s ? 'on' : ''}`}
              onClick={() => { sfx('tap'); setSpeed(s) }}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function fmtDate(ms?: number) {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 雙人畫廊（Couple Gallery）展覽與回放檢視彈窗。 */
export function CoupleGalleryModal({
  hid,
  items,
  names,
  onClose,
}: {
  hid: string
  items: GalleryItem[]
  names: Record<string, string>
  onClose: () => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const selected = items.find((x) => x.id === selectedId) ?? null

  const remove = async (id: string) => {
    try {
      await deleteGalleryItem(hid, id)
      sfx('tap')
      setSelectedId(null)
      setConfirmDelete(false)
    } catch (e) {
      console.error(e)
    }
  }

  return createPortal(
    <div className="sheet-backdrop gallery-backdrop" onClick={onClose}>
      <div className="sheet gallery-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="雙人畫廊">
        <div className="sheet-sticky-head">
          <div className="sheet-handle" />
          <div className="gallery-head">
            <h2>🖼️ 雙人畫廊</h2>
            <span className="hl-chip">{items.length} 幅收藏</span>
            <button type="button" className="link tap gallery-close" onClick={onClose}>關閉</button>
          </div>
        </div>

        <div className={`sheet-scroll-body ${selected ? '' : 'gallery-scroll-pad'}`}>
          {selected ? (
            <div className="gallery-detail">
              <div className="gallery-detail-top">
                <button type="button" className="link tap" onClick={() => { setSelectedId(null); setConfirmDelete(false) }}>
                  ‹ 返回畫廊
                </button>
                <b className="gallery-detail-word">「{selected.word}」</b>
                <span className={`diff-badge diff-${selected.difficulty}`}>{DIFFICULTY_LABEL[selected.difficulty]}</span>
              </div>

              <DrawReplayCanvas key={selected.id} opsJson={selected.opsJson} defaultSpeed={2} autoPlay />

              <div className="gallery-meta-chips">
                <span className="hl-chip">🎨 畫家：{names[selected.drawer] ?? '對方'}</span>
                <span className="hl-chip">{selected.guessedCorrect ? '✨ 默契猜中' : '🐾 趣味留念'}</span>
                {selected.createdAt?.toMillis && <span className="hl-chip">📅 {fmtDate(selected.createdAt.toMillis())}</span>}
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="gallery-empty">
              <span aria-hidden="true">🎨</span>
              <p>畫完「你畫我猜」後，一鍵收藏作品即可於此重溫與高速回放筆觸。</p>
            </div>
          ) : (
            <div className="gallery-grid">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="gallery-card tap"
                  onClick={() => { sfx('tap'); setSelectedId(item.id); setConfirmDelete(false) }}
                >
                  <div className="gallery-thumb-wrap">
                    {item.thumb ? (
                      <img src={item.thumb} alt={item.word} className="gallery-thumb" />
                    ) : (
                      <span className="gallery-thumb-fallback">🎨</span>
                    )}
                    <span className={`diff-badge diff-${item.difficulty}`}>{DIFFICULTY_LABEL[item.difficulty]}</span>
                  </div>
                  <b className="gallery-word">{item.word}</b>
                  <small className="gallery-meta">
                    {names[item.drawer] ?? '畫家'}
                    {item.createdAt?.toMillis ? ` · ${fmtDate(item.createdAt.toMillis())}` : ''}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>

        {selected && (
          <div className="sheet-sticky-foot">
            <div className="sheet-actions">
              {confirmDelete ? (
                <>
                  <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>保留</button>
                  <button type="button" className="btn danger" onClick={() => remove(selected.id)}>確認刪除</button>
                </>
              ) : (
                <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>刪除作品</button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
