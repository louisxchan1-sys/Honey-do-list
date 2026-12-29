// 貓咪彈球 2.0：霓虹街機立體「同台上下對打」60fps 2D 物理彈球台（Host 權威同步 + Guest 平滑外推校正 + 雙方鏡像下方視角）。
import { useEffect, useRef, useState } from 'react'
import {
  ARENA_WALLS, PINBALL_BALL_R, PINBALL_DURATION_MS, PINBALL_GOAL_HALF_W, PINBALL_H, PINBALL_W, PINBALL_WIN_GOALS,
  createPinballState, getFlipperGeoms, mapFlipperInput, reconcilePinball, serializePinball, stepPinball, toViewPoint,
  type PinballEvent, type PinballState, type PowerUpKind,
} from '../lib/pinball'
import { other, type Difficulty, type Match, type Round } from '../lib/games'
import { pushPinballInput, pushPinballState, usePinballArenaState, usePinballOppInput } from '../lib/gamesDb'
import { sfx } from '../lib/sfx'
import { useGameShell } from '../lib/useGameShell'
import { GameToolbar, MatchIntroOverlay, TutorialModal } from './ArcadeShell'

interface Props {
  hid: string
  m: Match
  r: Round
  me: string
  difficulty: Difficulty
  names: Record<string, string>
  onFinish: (scores: Record<string, number>) => void
}

interface Palette {
  bg1: string
  bg2: string
  grid: string
  wall: string
  meFlip: string
  oppFlip: string
  bumper1: string
  bumper2: string
  sling: string
  ball: string
}

const PALETTES: Record<string, Palette> = {
  cyber: {
    bg1: '#070b1a', bg2: '#131838', grid: 'rgba(0,240,255,0.07)', wall: '#38bdf8',
    meFlip: '#00f0ff', oppFlip: '#ff3cac', bumper1: '#ff3cac', bumper2: '#00f0ff', sling: '#facc15', ball: '#ffffff',
  },
  cosmic: {
    bg1: '#120926', bg2: '#25144a', grid: 'rgba(200,107,250,0.08)', wall: '#a855f7',
    meFlip: '#38f8c4', oppFlip: '#f472b6', bumper1: '#c084fc', bumper2: '#fbbf24', sling: '#38bdf8', ball: '#fef9c3',
  },
  classic: {
    bg1: '#1d0d11', bg2: '#33151c', grid: 'rgba(255,107,107,0.08)', wall: '#f87171',
    meFlip: '#fbbf24', oppFlip: '#f43f5e', bumper1: '#ef4444', bumper2: '#f59e0b', sling: '#34d399', ball: '#ffffff',
  },
}

const POWERUP_META: Record<PowerUpKind, { icon: string; label: string; color: string }> = {
  multiball: { icon: '⚡', label: '雙球狂歡', color: '#facc15' },
  fireball: { icon: '🔥', label: '高速火球', color: '#fb923c' },
  wide: { icon: '↔', label: '擴大擋板', color: '#34d399' },
  shrink: { icon: '↘', label: '縮小敵板', color: '#f43f5e' },
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  r: number
}

interface TrailPt {
  x: number
  y: number
  fire: boolean
}

export function PinballGame({ hid, m, r, me, difficulty, names, onFinish }: Props) {
  const shell = useGameShell('pinball')
  const opp = other(m, me)
  const isHost = m.players[0] === me
  const isGuest = !isHost
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [introDone, setIntroDone] = useState(false)

  const [hud, setHud] = useState({
    myScore: 0,
    oppScore: 0,
    leftSec: Math.ceil(PINBALL_DURATION_MS / 1000),
    activeBuff: '',
    banner: '',
  })

  // 雙方擋板按壓狀態（本地零延遲 + 遠端同步）
  const myCtrlRef = useRef({ left: false, right: false })
  const [btnState, setBtnState] = useState({ left: false, right: false })
  const oppInputSnap = usePinballOppInput(hid, m.id, opp, true)
  const hostStateSnap = usePinballArenaState(hid, m.id, isGuest)

  const oppCtrlRef = useRef({ left: false, right: false })
  useEffect(() => {
    if (oppInputSnap && oppInputSnap.r === m.round) {
      oppCtrlRef.current = { left: oppInputSnap.left, right: oppInputSnap.right }
    }
  }, [oppInputSnap, m.round])

  const stateRef = useRef<PinballState | null>(null)
  const particlesRef = useRef<Particle[]>([])
  const trailsRef = useRef<Map<number, TrailPt[]>>(new Map())
  const goalFlashRef = useRef(0)
  const finishedRef = useRef(false)
  const lastSeqPlayed = useRef(0)
  const themeRef = useRef(shell.theme)
  useEffect(() => { themeRef.current = shell.theme }, [shell.theme])

  const spawnBurst = (x: number, y: number, color: string, count = 14) => {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4
      const spd = 65 + Math.random() * 170
      particlesRef.current.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 0.36 + Math.random() * 0.2, maxLife: 0.56, color, r: 2.2 + Math.random() * 2.5,
      })
    }
  }

  const triggerEventFx = (ev: PinballEvent) => {
    const pal = PALETTES[themeRef.current] ?? PALETTES.cyber
    if (ev.type === 'bumper') { sfx('bumper'); spawnBurst(ev.x, ev.y, pal.bumper1, 12) }
    else if (ev.type === 'slingshot') { sfx('slingshot'); spawnBurst(ev.x, ev.y, pal.sling, 10) }
    else if (ev.type === 'flipper') { sfx('flipper'); spawnBurst(ev.x, ev.y, ev.side === 'a' ? pal.meFlip : pal.oppFlip, 6) }
    else if (ev.type === 'goal') {
      sfx('goal')
      goalFlashRef.current = 420
      spawnBurst(ev.x, ev.y, '#facc15', 26)
      const meScored = (isHost && ev.side === 'a') || (isGuest && ev.side === 'b')
      setHud((h) => ({ ...h, banner: meScored ? 'GOAL！攻破球門！' : '失球！穩住防守！' }))
      setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1100)
    } else if (ev.type === 'powerup' && ev.powerup) {
      const meta = POWERUP_META[ev.powerup]
      sfx(ev.powerup === 'multiball' ? 'multiball' : 'powerup')
      spawnBurst(ev.x, ev.y, meta.color, 20)
      setHud((h) => ({ ...h, banner: `${meta.icon} ${meta.label}！` }))
      setTimeout(() => setHud((h) => ({ ...h, banner: '' })), 1200)
    } else if (ev.type === 'serve') {
      sfx('go')
    } else if (ev.type === 'shield') {
      sfx('tap')
      spawnBurst(ev.x, ev.y, '#34d399', 8)
    }
  }

  // Guest 接收 Host 權威快照並平滑校正
  useEffect(() => {
    if (!isGuest || !hostStateSnap || hostStateSnap.r !== m.round || !stateRef.current) return
    reconcilePinball(stateRef.current, hostStateSnap)
    if (hostStateSnap.lastEvent && hostStateSnap.seq > lastSeqPlayed.current) {
      lastSeqPlayed.current = hostStateSnap.seq
      triggerEventFx(hostStateSnap.lastEvent)
    }
  }, [isGuest, hostStateSnap, m.round]) // eslint-disable-line react-hooks/exhaustive-deps

  // 發送本地擋板狀態到 Firestore
  const setMyFlippers = (nextLeft: boolean, nextRight: boolean) => {
    const cur = myCtrlRef.current
    if (cur.left === nextLeft && cur.right === nextRight) return
    if ((!cur.left && nextLeft) || (!cur.right && nextRight)) sfx('flipper')
    myCtrlRef.current = { left: nextLeft, right: nextRight }
    setBtnState({ left: nextLeft, right: nextRight })
    pushPinballInput(hid, m.id, me, { r: m.round, left: nextLeft, right: nextRight, ts: Date.now() }).catch(() => {})
  }

  // 鍵盤支援（左右方向鍵 / A、D）
  useEffect(() => {
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault()
        setMyFlippers(down, myCtrlRef.current.right)
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault()
        setMyFlippers(myCtrlRef.current.left, down)
      }
    }
    const kd = onKey(true)
    const ku = onKey(false)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku) }
  }, [hid, m.id, me, m.round]) // eslint-disable-line react-hooks/exhaustive-deps

  const pausedRef = useRef(shell.showTutorial)
  useEffect(() => { pausedRef.current = shell.showTutorial }, [shell.showTutorial])

  // 主 60fps 物理與繪圖循環（打開 ? 教學時僅暫停推進，不重建球台或歸零比數）
  useEffect(() => {
    if (!introDone || r.winner) return
    const state = createPinballState(m.seed + m.round * 31, difficulty)
    stateRef.current = state
    particlesRef.current = []
    trailsRef.current.clear()
    finishedRef.current = false

    let raf = 0
    let lastTs = performance.now()
    let lastPushTs = 0
    let lastHudTs = 0
    let acc = 0
    const STEP = 1 / 60

    const pushNow = (ts: number, keyEvent: PinballEvent | null) => {
      if (!isHost) return
      lastPushTs = ts
      pushPinballState(hid, m.id, serializePinball(state, m.round, Date.now(), keyEvent)).catch(() => {})
    }

    const draw = () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const g = canvas.getContext('2d')
      if (!g) return
      const pal = PALETTES[themeRef.current] ?? PALETTES.cyber
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== PINBALL_W * dpr || canvas.height !== PINBALL_H * dpr) {
        canvas.width = PINBALL_W * dpr
        canvas.height = PINBALL_H * dpr
      }
      g.save()
      g.scale(dpr, dpr)

      // 場地背景與賽博格網
      const bg = g.createLinearGradient(0, 0, 0, PINBALL_H)
      bg.addColorStop(0, pal.bg1)
      bg.addColorStop(0.5, pal.bg2)
      bg.addColorStop(1, pal.bg1)
      g.fillStyle = bg
      g.fillRect(0, 0, PINBALL_W, PINBALL_H)

      g.strokeStyle = pal.grid
      g.lineWidth = 1
      for (let x = 30; x < PINBALL_W; x += 30) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, PINBALL_H); g.stroke()
      }
      for (let y = 30; y < PINBALL_H; y += 30) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(PINBALL_W, y); g.stroke()
      }

      // 中線與發球圓環
      g.strokeStyle = 'rgba(255,255,255,0.12)'
      g.setLineDash([6, 6])
      g.beginPath(); g.moveTo(18, PINBALL_H / 2); g.lineTo(PINBALL_W - 18, PINBALL_H / 2); g.stroke()
      g.setLineDash([])

      // 上下球門發光標記（上方永遠為對手球門、下方永遠為己方球門）
      const gL = PINBALL_W / 2 - PINBALL_GOAL_HALF_W
      const gW = PINBALL_GOAL_HALF_W * 2
      g.fillStyle = 'rgba(255,60,172,0.16)'
      g.fillRect(gL, 0, gW, 14)
      g.fillStyle = 'rgba(0,240,255,0.16)'
      g.fillRect(gL, PINBALL_H - 14, gW, 14)

      // 套用 180° 視角轉換（Guest 鏡像）繪製世界物件
      g.save()
      if (isGuest) {
        g.translate(PINBALL_W, PINBALL_H)
        g.rotate(Math.PI)
      }

      // 邊牆與彈力斜角墊
      for (const seg of ARENA_WALLS) {
        g.save()
        g.strokeStyle = seg.slingshot ? pal.sling : pal.wall
        g.lineWidth = seg.slingshot ? 5.5 : 4
        g.lineCap = 'round'
        g.shadowColor = g.strokeStyle
        g.shadowBlur = seg.slingshot ? 12 : 8
        g.beginPath()
        g.moveTo(seg.x1, seg.y1)
        g.lineTo(seg.x2, seg.y2)
        g.stroke()
        g.restore()
      }

      // 輕鬆模式球門防漏護盾
      if (state.shieldMs > 0) {
        g.save()
        g.strokeStyle = '#34d399'
        g.lineWidth = 5
        g.shadowColor = '#34d399'
        g.shadowBlur = 14
        g.beginPath()
        g.moveTo(gL, PINBALL_H - 12); g.lineTo(gL + gW, PINBALL_H - 12)
        g.moveTo(gL, 12); g.lineTo(gL + gW, 12)
        g.stroke()
        g.restore()
      }

      // 三組中央霓虹彈力蘑菇（Bumpers）
      state.bumpers.forEach((b, idx) => {
        const col = idx === 1 ? pal.bumper2 : pal.bumper1
        const glow = b.flash > 0
        g.save()
        g.beginPath()
        g.arc(b.x, b.y, b.r + (glow ? 3.5 : 0), 0, Math.PI * 2)
        g.fillStyle = glow ? col : 'rgba(15,23,42,0.85)'
        g.shadowColor = col
        g.shadowBlur = glow ? 24 : 12
        g.fill()
        g.lineWidth = 3.5
        g.strokeStyle = col
        g.stroke()
        g.beginPath()
        g.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2)
        g.fillStyle = '#fff'
        g.globalAlpha = glow ? 0.95 : 0.45
        g.fill()
        g.restore()
      })

      // 發球倒數方向箭頭
      if (state.balls.length === 0 && state.serveTimerMs > 0) {
        g.save()
        const ax = PINBALL_W / 2 + Math.cos(state.serveAngle) * 56
        const ay = PINBALL_H / 2 + Math.sin(state.serveAngle) * 56
        g.strokeStyle = '#facc15'
        g.lineWidth = 3
        g.shadowColor = '#facc15'
        g.shadowBlur = 10
        g.beginPath()
        g.moveTo(PINBALL_W / 2, PINBALL_H / 2)
        g.lineTo(ax, ay)
        g.stroke()
        g.restore()
      }

      // 強化道具圈
      if (state.powerup) {
        const pu = state.powerup
        const meta = POWERUP_META[pu.kind]
        const pulse = 1 + Math.sin(performance.now() / 160) * 0.1
        g.save()
        g.beginPath()
        g.arc(pu.x, pu.y, pu.r * pulse, 0, Math.PI * 2)
        g.fillStyle = 'rgba(15,23,42,0.82)'
        g.shadowColor = meta.color
        g.shadowBlur = 16
        g.fill()
        g.lineWidth = 3
        g.strokeStyle = meta.color
        g.stroke()
        g.restore()
      }

      // 雙方四支獨立擋板
      for (const fl of getFlipperGeoms(state)) {
        const isMine = (isHost && fl.side === 'a') || (isGuest && fl.side === 'b')
        const col = isMine ? pal.meFlip : pal.oppFlip
        g.save()
        g.strokeStyle = col
        g.lineWidth = 11
        g.lineCap = 'round'
        g.shadowColor = col
        g.shadowBlur = 14
        g.beginPath()
        g.moveTo(fl.px, fl.py)
        g.lineTo(fl.ex, fl.ey)
        g.stroke()
        g.beginPath()
        g.arc(fl.px, fl.py, 5.5, 0, Math.PI * 2)
        g.fillStyle = '#fff'
        g.fill()
        g.restore()
      }

      // 球體霓虹尾跡與球體本體
      for (const ball of state.balls) {
        const trail = trailsRef.current.get(ball.id) ?? []
        for (let i = 0; i < trail.length; i++) {
          const pt = trail[i]
          const ratio = (i + 1) / trail.length
          g.beginPath()
          g.arc(pt.x, pt.y, PINBALL_BALL_R * ratio * 0.88, 0, Math.PI * 2)
          g.fillStyle = pt.fire ? `rgba(251,146,60,${ratio * 0.55})` : `rgba(56,189,248,${ratio * 0.45})`
          g.fill()
        }
        g.save()
        const isFire = ball.fireMs > 0
        g.beginPath()
        g.arc(ball.x, ball.y, PINBALL_BALL_R, 0, Math.PI * 2)
        g.fillStyle = isFire ? '#fed7aa' : pal.ball
        g.shadowColor = isFire ? '#f97316' : pal.meFlip
        g.shadowBlur = isFire ? 20 : 14
        g.fill()
        g.restore()
      }

      // 碰撞粒子爆發
      for (const p of particlesRef.current) {
        g.save()
        g.globalAlpha = Math.max(0, p.life / p.maxLife)
        g.fillStyle = p.color
        g.beginPath()
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        g.fill()
        g.restore()
      }
      g.restore()

      // 道具圖示文字（正向繪製，不受 180° 翻轉影響）
      if (state.powerup) {
        const vp = toViewPoint(state.powerup.x, state.powerup.y, isGuest)
        g.font = 'bold 16px system-ui'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillStyle = '#fff'
        g.fillText(POWERUP_META[state.powerup.kind].icon, vp.x, vp.y + 1)
      }

      // 進球衝擊光暈
      if (goalFlashRef.current > 0) {
        g.fillStyle = `rgba(250,204,21,${Math.min(0.32, (goalFlashRef.current / 420) * 0.32)})`
        g.fillRect(0, 0, PINBALL_W, PINBALL_H)
      }

      g.restore()
    }

    const loop = (ts: number) => {
      if (pausedRef.current) {
        lastTs = ts
        draw()
        raf = requestAnimationFrame(loop)
        return
      }
      const dt = Math.min(0.05, (ts - lastTs) / 1000)
      lastTs = ts
      acc += dt
      goalFlashRef.current = Math.max(0, goalFlashRef.current - dt * 1000)

      // 推進粒子
      for (const p of particlesRef.current) {
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.life -= dt
      }
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0)

      // 映射雙方擋板輸入至世界座標
      const myWorld = mapFlipperInput(myCtrlRef.current.left, myCtrlRef.current.right, isGuest)
      const oppWorld = mapFlipperInput(oppCtrlRef.current.left, oppCtrlRef.current.right, isHost)
      const inputs = isHost
        ? { aLeft: myWorld.left, aRight: myWorld.right, bLeft: oppWorld.left, bRight: oppWorld.right }
        : { aLeft: oppWorld.left, aRight: oppWorld.right, bLeft: myWorld.left, bRight: myWorld.right }

      let keyEvent: PinballEvent | null = null
      while (acc >= STEP && !state.winner) {
        const evs = stepPinball(state, inputs, STEP)
        acc -= STEP
        for (const ev of evs) {
          if (isHost) triggerEventFx(ev)
          if (ev.type === 'goal' || ev.type === 'powerup' || ev.type === 'serve' || ev.type === 'bumper' || ev.type === 'flipper') {
            keyEvent = ev
          }
        }
        // 更新球體尾跡
        const activeIds = new Set(state.balls.map((b) => b.id))
        for (const k of trailsRef.current.keys()) if (!activeIds.has(k)) trailsRef.current.delete(k)
        for (const b of state.balls) {
          const list = trailsRef.current.get(b.id) ?? []
          list.push({ x: b.x, y: b.y, fire: b.fireMs > 0 })
          if (list.length > 10) list.shift()
          trailsRef.current.set(b.id, list)
        }
      }

      if (isHost && (keyEvent || ts - lastPushTs >= 180 || state.winner)) {
        pushNow(ts, keyEvent)
      }

      if (ts - lastHudTs >= 120 || state.winner) {
        lastHudTs = ts
        const myScore = isHost ? state.scoreA : state.scoreB
        const oppScore = isHost ? state.scoreB : state.scoreA
        const leftSec = Math.max(0, Math.ceil((PINBALL_DURATION_MS - state.clockMs) / 1000))
        const buffs: string[] = []
        if (state.balls.length > 1) buffs.push(`⚡ ${state.balls.length} 球`)
        if ((isHost ? state.effects.wideA : state.effects.wideB) > 0) buffs.push('↔ 寬擋板')
        if ((isHost ? state.effects.shrinkA : state.effects.shrinkB) > 0) buffs.push('↘ 擋板縮小')
        if (state.shieldMs > 0) buffs.push('🛡️ 防漏護盾')
        setHud((h) => ({ ...h, myScore, oppScore, leftSec, activeBuff: buffs.join(' · ') }))
      }

      draw()

      if (state.winner && !finishedRef.current) {
        finishedRef.current = true
        const scores = { [m.players[0]]: state.scoreA, [m.players[1]]: state.scoreB }
        if (isHost) {
          onFinish(scores)
        } else {
          // Guest 等待 Host 寫入，如 1.4 秒內未結算則作備援原子結算
          setTimeout(() => onFinish(scores), 1400)
        }
        return
      }
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [introDone, r.winner, m.seed, m.round, difficulty, isHost, isGuest, hid, m.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // 畫布觸控左／右半屏亦直接控制左右擋板
  const onCanvasPointer = (down: boolean) => (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const isLeft = e.clientX - rect.left < rect.width / 2
    if (isLeft) setMyFlippers(down, myCtrlRef.current.right)
    else setMyFlippers(myCtrlRef.current.left, down)
  }

  return (
    <div className={`pinball-stage theme-${shell.theme}`}>
      <GameToolbar
        game="pinball"
        theme={shell.theme}
        onTheme={shell.setTheme}
        onHelp={shell.openTutorial}
        muted={shell.muted}
        onToggleMute={shell.toggleMute}
        difficulty={difficulty}
      />

      {shell.showTutorial && <TutorialModal game="pinball" difficulty={difficulty} onClose={shell.closeTutorial} />}
      {!shell.showTutorial && !introDone && (
        <MatchIntroOverlay
          game="pinball"
          difficulty={difficulty}
          meName={names[me] ?? '你'}
          oppName={names[opp] ?? '對方'}
          onDone={() => setIntroDone(true)}
        />
      )}

      {/* 霓虹街機記分板 */}
      <div className="pin-hud">
        <span className="pin-side opp">{names[opp] ?? '對方'} <b>{hud.oppScore}</b></span>
        <span className="pin-mid">
          <b>{hud.leftSec}s</b>
          <small>先入 {PINBALL_WIN_GOALS} 球勝</small>
        </span>
        <span className="pin-side me"><b>{hud.myScore}</b> {names[me] ?? '你'}</span>
      </div>

      {hud.activeBuff && <div className="pin-buffs">{hud.activeBuff}</div>}

      <div className="pin-cabinet">
        <canvas
          ref={canvasRef}
          className="pin-canvas"
          width={PINBALL_W}
          height={PINBALL_H}
          onPointerDown={onCanvasPointer(true)}
          onPointerUp={onCanvasPointer(false)}
          onPointerCancel={() => setMyFlippers(false, false)}
          aria-label="貓咪彈球對戰場地"
        />
        {hud.banner && <div className="pin-banner" role="status">{hud.banner}</div>}
      </div>

      {/* 零延遲左右獨立雙擋板實體按鍵 */}
      <div className="pin-controls">
        <button
          type="button"
          className={`flipper-btn left ${btnState.left ? 'pressed' : ''}`}
          onPointerDown={(e) => { e.preventDefault(); setMyFlippers(true, myCtrlRef.current.right) }}
          onPointerUp={(e) => { e.preventDefault(); setMyFlippers(false, myCtrlRef.current.right) }}
          onPointerLeave={() => setMyFlippers(false, myCtrlRef.current.right)}
          onPointerCancel={() => setMyFlippers(false, myCtrlRef.current.right)}
        >
          ◀ 左擋板
        </button>
        <button
          type="button"
          className={`flipper-btn right ${btnState.right ? 'pressed' : ''}`}
          onPointerDown={(e) => { e.preventDefault(); setMyFlippers(myCtrlRef.current.left, true) }}
          onPointerUp={(e) => { e.preventDefault(); setMyFlippers(myCtrlRef.current.left, false) }}
          onPointerLeave={() => setMyFlippers(myCtrlRef.current.left, false)}
          onPointerCancel={() => setMyFlippers(myCtrlRef.current.left, false)}
        >
          右擋板 ▶
        </button>
      </div>
    </div>
  )
}
