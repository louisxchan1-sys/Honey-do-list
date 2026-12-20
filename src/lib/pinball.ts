// 貓咪彈球 2.0 引擎：同台上下對打 2D 物理彈球台（固定子步防穿牆、雙擋板力學、三彈力蘑菇、左右斜角墊、中央道具與多球、鏡像視角轉換）。
import type { Difficulty } from './gomoku.ts'

export const PINBALL_W = 360
export const PINBALL_H = 600
export const PINBALL_BALL_R = 9
export const PINBALL_WIN_GOALS = 5
export const PINBALL_DURATION_MS = 90_000
export const PINBALL_GOAL_HALF_W = 72
export const PINBALL_WALL = 14

export type PowerUpKind = 'multiball' | 'fireball' | 'wide' | 'shrink'
export type PinballSide = 'a' | 'b'

export interface PinballConfig {
  flipperLen: number
  baseSpeed: number
  maxSpeed: number
  shieldMs: number
  powerupIntervalMs: number
  powerupPool: readonly PowerUpKind[]
}

export const PINBALL_CONFIG: Record<Difficulty, PinballConfig> = {
  easy: {
    flipperLen: 76,
    baseSpeed: 295,
    maxSpeed: 500,
    shieldMs: 3200,
    powerupIntervalMs: 8500,
    powerupPool: ['wide', 'multiball'],
  },
  standard: {
    flipperLen: 66,
    baseSpeed: 375,
    maxSpeed: 660,
    shieldMs: 0,
    powerupIntervalMs: 7500,
    powerupPool: ['multiball', 'fireball', 'wide', 'shrink'],
  },
  expert: {
    flipperLen: 56,
    baseSpeed: 455,
    maxSpeed: 800,
    shieldMs: 0,
    powerupIntervalMs: 5600,
    powerupPool: ['multiball', 'fireball', 'shrink', 'multiball', 'wide'],
  },
}

export interface PinballBall {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  lastTouch: PinballSide
  fireMs: number
}

export interface PinballBumper {
  id: number
  x: number
  y: number
  r: number
  flash: number
}

export interface PinballPowerUp {
  id: number
  kind: PowerUpKind
  x: number
  y: number
  r: number
  ttlMs: number
}

export interface FlipperPair {
  left: boolean
  right: boolean
  leftAngle: number
  rightAngle: number
  leftOmega: number
  rightOmega: number
}

export interface PinballEffects {
  wideA: number
  wideB: number
  shrinkA: number
  shrinkB: number
}

export interface PinballEvent {
  type: 'serve' | 'flipper' | 'bumper' | 'slingshot' | 'powerup' | 'goal' | 'shield'
  x: number
  y: number
  side?: PinballSide
  powerup?: PowerUpKind
}

export interface PinballState {
  difficulty: Difficulty
  rngState: number
  clockMs: number
  scoreA: number
  scoreB: number
  balls: PinballBall[]
  nextBallId: number
  bumpers: PinballBumper[]
  powerup: PinballPowerUp | null
  powerupCooldownMs: number
  nextPowerupId: number
  effects: PinballEffects
  flippersA: FlipperPair
  flippersB: FlipperPair
  serveTimerMs: number
  serveAngle: number
  nextServeSide: PinballSide
  shieldMs: number
  seq: number
  winner: PinballSide | 'draw' | null
}

/** 視角轉換：Host（A）睇原世界座標；Guest（B）做 180 度鏡像旋轉，令雙方自己永遠位於下方球門。 */
export function toViewPoint(x: number, y: number, isGuest: boolean): { x: number; y: number } {
  return isGuest ? { x: PINBALL_W - x, y: PINBALL_H - y } : { x, y }
}

export function toWorldPoint(vx: number, vy: number, isGuest: boolean): { x: number; y: number } {
  return isGuest ? { x: PINBALL_W - vx, y: PINBALL_H - vy } : { x: vx, y: vy }
}

/** Guest 按下自己畫面的左／右擋板時，在世界座標（上方）對應左右互換。 */
export function mapFlipperInput(left: boolean, right: boolean, isGuest: boolean): { left: boolean; right: boolean } {
  return isGuest ? { left: right, right: left } : { left, right }
}

function nextRand(state: PinballState): number {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0
  let t = state.rngState
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
  slingshot?: boolean
}

/** 場地固定邊牆、四角導流斜壁與左右彈力斜角墊（上下完全對稱）。 */
export const ARENA_WALLS: readonly Segment[] = [
  // 左牆與右牆
  { x1: PINBALL_WALL, y1: 58, x2: PINBALL_WALL, y2: PINBALL_H - 58 },
  { x1: PINBALL_W - PINBALL_WALL, y1: 58, x2: PINBALL_W - PINBALL_WALL, y2: PINBALL_H - 58 },
  // 底部導流斜壁（連到 A 方球門邊緣）
  { x1: PINBALL_WALL, y1: PINBALL_H - 58, x2: PINBALL_W / 2 - PINBALL_GOAL_HALF_W, y2: PINBALL_H - 18 },
  { x1: PINBALL_W - PINBALL_WALL, y1: PINBALL_H - 58, x2: PINBALL_W / 2 + PINBALL_GOAL_HALF_W, y2: PINBALL_H - 18 },
  // 頂部導流斜壁（連到 B 方球門邊緣）
  { x1: PINBALL_WALL, y1: 58, x2: PINBALL_W / 2 - PINBALL_GOAL_HALF_W, y2: 18 },
  { x1: PINBALL_W - PINBALL_WALL, y1: 58, x2: PINBALL_W / 2 + PINBALL_GOAL_HALF_W, y2: 18 },
  // 左右彈力斜角墊（Slingshots，上下對稱）
  { x1: PINBALL_WALL + 4, y1: PINBALL_H - 154, x2: 52, y2: PINBALL_H - 102, slingshot: true },
  { x1: PINBALL_W - PINBALL_WALL - 4, y1: PINBALL_H - 154, x2: PINBALL_W - 52, y2: PINBALL_H - 102, slingshot: true },
  { x1: PINBALL_WALL + 4, y1: 154, x2: 52, y2: 102, slingshot: true },
  { x1: PINBALL_W - PINBALL_WALL - 4, y1: 154, x2: PINBALL_W - 52, y2: 102, slingshot: true },
]

export const DEFAULT_BUMPERS: readonly { x: number; y: number; r: number }[] = [
  { x: 96, y: 300, r: 22 },
  { x: 180, y: 300, r: 24 },
  { x: 264, y: 300, r: 22 },
]

function pickServeAngle(state: PinballState): number {
  const towardBottom = state.nextServeSide === 'a'
  const spread = (nextRand(state) - 0.5) * 0.95 // ±27°
  return (towardBottom ? Math.PI / 2 : -Math.PI / 2) + spread
}

export function createPinballState(seed: number, difficulty: Difficulty): PinballState {
  const cfg = PINBALL_CONFIG[difficulty]
  const state: PinballState = {
    difficulty,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    clockMs: 0,
    scoreA: 0,
    scoreB: 0,
    balls: [],
    nextBallId: 1,
    bumpers: DEFAULT_BUMPERS.map((b, i) => ({ id: i, ...b, flash: 0 })),
    powerup: null,
    powerupCooldownMs: cfg.powerupIntervalMs * 0.6,
    nextPowerupId: 1,
    effects: { wideA: 0, wideB: 0, shrinkA: 0, shrinkB: 0 },
    flippersA: { left: false, right: false, leftAngle: 0.42, rightAngle: Math.PI - 0.42, leftOmega: 0, rightOmega: 0 },
    flippersB: { left: false, right: false, leftAngle: -0.42, rightAngle: -Math.PI + 0.42, leftOmega: 0, rightOmega: 0 },
    serveTimerMs: 900,
    serveAngle: Math.PI / 2,
    nextServeSide: 'a',
    shieldMs: cfg.shieldMs,
    seq: 0,
    winner: null,
  }
  state.nextServeSide = nextRand(state) < 0.5 ? 'a' : 'b'
  state.serveAngle = pickServeAngle(state)
  return state
}

export interface FlipperGeom {
  side: PinballSide
  px: number
  py: number
  ex: number
  ey: number
  angle: number
  omega: number
  len: number
}

export function getFlipperGeoms(state: PinballState): FlipperGeom[] {
  const baseLen = PINBALL_CONFIG[state.difficulty].flipperLen
  const scaleA = (state.effects.wideA > 0 ? 1.32 : 1) * (state.effects.shrinkA > 0 ? 0.74 : 1)
  const scaleB = (state.effects.wideB > 0 ? 1.32 : 1) * (state.effects.shrinkB > 0 ? 0.74 : 1)
  const lenA = Math.min(92, Math.max(40, baseLen * scaleA))
  const lenB = Math.min(92, Math.max(40, baseLen * scaleB))

  const leftPx = PINBALL_W / 2 - PINBALL_GOAL_HALF_W - 6
  const rightPx = PINBALL_W / 2 + PINBALL_GOAL_HALF_W + 6
  const botY = PINBALL_H - 38
  const topY = 38

  const mk = (side: PinballSide, px: number, py: number, angle: number, omega: number, len: number): FlipperGeom => ({
    side,
    px,
    py,
    ex: px + Math.cos(angle) * len,
    ey: py + Math.sin(angle) * len,
    angle,
    omega,
    len,
  })

  return [
    mk('a', leftPx, botY, state.flippersA.leftAngle, state.flippersA.leftOmega, lenA),
    mk('a', rightPx, botY, state.flippersA.rightAngle, state.flippersA.rightOmega, lenA),
    mk('b', leftPx, topY, state.flippersB.leftAngle, state.flippersB.leftOmega, lenB),
    mk('b', rightPx, topY, state.flippersB.rightAngle, state.flippersB.rightOmega, lenB),
  ]
}

function updateFlipperAngle(cur: number, target: number, dt: number): { angle: number; omega: number } {
  const speed = 22 // rad/s
  const diff = target - cur
  if (Math.abs(diff) <= speed * dt) return { angle: target, omega: diff / Math.max(dt, 1e-4) }
  const step = Math.sign(diff) * speed * dt
  return { angle: cur + step, omega: Math.sign(diff) * speed }
}

function collideSegment(
  ball: PinballBall,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number,
  restitution: number,
  extraImpulse = 0,
): { hit: boolean; t: number; nx: number; ny: number } {
  const dx = x2 - x1
  const dy = y2 - y1
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-6) return { hit: false, t: 0, nx: 0, ny: 0 }
  const t = Math.max(0, Math.min(1, ((ball.x - x1) * dx + (ball.y - y1) * dy) / lenSq))
  const cx = x1 + t * dx
  const cy = y1 + t * dy
  const distX = ball.x - cx
  const distY = ball.y - cy
  const dist = Math.hypot(distX, distY)
  if (dist >= radius || dist < 1e-6) return { hit: false, t, nx: 0, ny: 0 }
  const nx = distX / dist
  const ny = distY / dist
  ball.x = cx + nx * radius
  ball.y = cy + ny * radius
  const vn = ball.vx * nx + ball.vy * ny
  if (vn < 0) {
    ball.vx -= (1 + restitution) * vn * nx
    ball.vy -= (1 + restitution) * vn * ny
  }
  if (extraImpulse > 0) {
    ball.vx += nx * extraImpulse
    ball.vy += ny * extraImpulse
  }
  return { hit: true, t, nx, ny }
}

function clampSpeed(ball: PinballBall, minSpd: number, maxSpd: number) {
  const spd = Math.hypot(ball.vx, ball.vy)
  const cap = ball.fireMs > 0 ? maxSpd * 1.3 : maxSpd
  if (spd < 1e-3) {
    ball.vy = minSpd
    return
  }
  if (spd < minSpd) {
    const s = minSpd / spd
    ball.vx *= s
    ball.vy *= s
  } else if (spd > cap) {
    const s = cap / spd
    ball.vx *= s
    ball.vy *= s
  }
  // 防止球近乎完全水平無限彈跳
  if (Math.abs(ball.vy) < minSpd * 0.22) {
    ball.vy = (ball.vy >= 0 ? 1 : -1) * minSpd * 0.26
  }
}

function spawnBallFromCenter(state: PinballState, angle: number, lastTouch: PinballSide): PinballBall {
  const cfg = PINBALL_CONFIG[state.difficulty]
  const offset = 36 // 避開中央蘑菇半徑
  return {
    id: state.nextBallId++,
    x: PINBALL_W / 2 + Math.cos(angle) * offset,
    y: PINBALL_H / 2 + Math.sin(angle) * offset,
    vx: Math.cos(angle) * cfg.baseSpeed,
    vy: Math.sin(angle) * cfg.baseSpeed,
    lastTouch,
    fireMs: 0,
  }
}

export interface PinballInputs {
  aLeft: boolean
  aRight: boolean
  bLeft: boolean
  bRight: boolean
}

/** 推進物理模擬 dtSec 秒（內建 4 子步防穿牆），回傳本幀觸發的音效／特效事件。 */
export function stepPinball(state: PinballState, inputs: PinballInputs, dtSec: number): PinballEvent[] {
  if (state.winner) return []
  const events: PinballEvent[] = []
  const dt = Math.min(dtSec, 0.05)
  const dtMs = dt * 1000
  const cfg = PINBALL_CONFIG[state.difficulty]

  state.clockMs = Math.min(PINBALL_DURATION_MS, state.clockMs + dtMs)
  state.shieldMs = Math.max(0, state.shieldMs - dtMs)
  state.effects.wideA = Math.max(0, state.effects.wideA - dtMs)
  state.effects.wideB = Math.max(0, state.effects.wideB - dtMs)
  state.effects.shrinkA = Math.max(0, state.effects.shrinkA - dtMs)
  state.effects.shrinkB = Math.max(0, state.effects.shrinkB - dtMs)
  for (const b of state.bumpers) b.flash = Math.max(0, b.flash - dtMs)

  // 更新擋板輸入與角度
  state.flippersA.left = inputs.aLeft
  state.flippersA.right = inputs.aRight
  state.flippersB.left = inputs.bLeft
  state.flippersB.right = inputs.bRight

  const aL = updateFlipperAngle(state.flippersA.leftAngle, inputs.aLeft ? -0.48 : 0.42, dt)
  const aR = updateFlipperAngle(state.flippersA.rightAngle, inputs.aRight ? Math.PI + 0.48 : Math.PI - 0.42, dt)
  state.flippersA.leftAngle = aL.angle
  state.flippersA.leftOmega = aL.omega
  state.flippersA.rightAngle = aR.angle
  state.flippersA.rightOmega = aR.omega

  const bL = updateFlipperAngle(state.flippersB.leftAngle, inputs.bLeft ? 0.48 : -0.42, dt)
  const bR = updateFlipperAngle(state.flippersB.rightAngle, inputs.bRight ? -Math.PI - 0.48 : -Math.PI + 0.42, dt)
  state.flippersB.leftAngle = bL.angle
  state.flippersB.leftOmega = bL.omega
  state.flippersB.rightAngle = bR.angle
  state.flippersB.rightOmega = bR.omega

  // 中央發球倒數
  if (state.balls.length === 0) {
    state.serveTimerMs -= dtMs
    if (state.serveTimerMs <= 0) {
      const ball = spawnBallFromCenter(state, state.serveAngle, state.nextServeSide)
      state.balls.push(ball)
      state.shieldMs = cfg.shieldMs
      events.push({ type: 'serve', x: ball.x, y: ball.y })
      state.nextServeSide = state.nextServeSide === 'a' ? 'b' : 'a'
      state.serveAngle = pickServeAngle(state)
    }
  }

  // 強化道具生成與生命週期
  if (state.powerup) {
    state.powerup.ttlMs -= dtMs
    if (state.powerup.ttlMs <= 0) state.powerup = null
  } else if (state.balls.length > 0) {
    state.powerupCooldownMs -= dtMs
    if (state.powerupCooldownMs <= 0) {
      const kind = cfg.powerupPool[Math.floor(nextRand(state) * cfg.powerupPool.length)]
      const px = 86 + nextRand(state) * (PINBALL_W - 172)
      const py = nextRand(state) < 0.5 ? 215 + nextRand(state) * 35 : 350 + nextRand(state) * 35
      state.powerup = { id: state.nextPowerupId++, kind, x: px, y: py, r: 17, ttlMs: 9500 }
      state.powerupCooldownMs = cfg.powerupIntervalMs
    }
  }

  const flippers = getFlipperGeoms(state)
  const substeps = 4
  const subDt = dt / substeps
  const minSpd = cfg.baseSpeed * 0.72
  const scored: { ballIdx: number; scorer: PinballSide }[] = []

  for (let step = 0; step < substeps; step++) {
    for (let bi = 0; bi < state.balls.length; bi++) {
      const ball = state.balls[bi]
      ball.fireMs = Math.max(0, ball.fireMs - (dtMs / substeps))
      ball.x += ball.vx * subDt
      ball.y += ball.vy * subDt

      // 場地牆與斜角墊
      for (const seg of ARENA_WALLS) {
        const res = collideSegment(
          ball,
          seg.x1,
          seg.y1,
          seg.x2,
          seg.y2,
          PINBALL_BALL_R,
          seg.slingshot ? 1.18 : 0.94,
          seg.slingshot ? 120 : 0,
        )
        if (res.hit && seg.slingshot) {
          events.push({ type: 'slingshot', x: ball.x, y: ball.y })
        }
      }

      // 輕鬆模式球門防漏護盾
      if (state.shieldMs > 0) {
        const gL = PINBALL_W / 2 - PINBALL_GOAL_HALF_W
        const gR = PINBALL_W / 2 + PINBALL_GOAL_HALF_W
        if (collideSegment(ball, gL, PINBALL_H - 12, gR, PINBALL_H - 12, PINBALL_BALL_R, 0.95).hit) {
          events.push({ type: 'shield', x: ball.x, y: PINBALL_H - 12 })
        }
        if (collideSegment(ball, gL, 12, gR, 12, PINBALL_BALL_R, 0.95).hit) {
          events.push({ type: 'shield', x: ball.x, y: 12 })
        }
      }

      // 雙方四支獨立擋板（帶角速度擊球力學）
      for (const fl of flippers) {
        const hit = collideSegment(ball, fl.px, fl.py, fl.ex, fl.ey, PINBALL_BALL_R + 5.5, 0.88)
        if (hit.hit) {
          ball.lastTouch = fl.side
          const lever = Math.max(18, hit.t * fl.len)
          const tipSpeed = Math.abs(fl.omega) * lever
          if (tipSpeed > 80) {
            // 擋板強力揮拍：沿法線施加額外動量並帶一點邊角方向控制
            const boost = Math.min(340, tipSpeed * 0.42)
            ball.vx += hit.nx * boost + (ball.x - PINBALL_W / 2) * 0.35
            ball.vy += hit.ny * boost + (fl.side === 'a' ? -90 : 90)
          }
          events.push({ type: 'flipper', x: ball.x, y: ball.y, side: fl.side })
        }
      }

      // 三組中央霓虹彈力蘑菇（Bumpers）
      for (const bmp of state.bumpers) {
        const dx = ball.x - bmp.x
        const dy = ball.y - bmp.y
        const dist = Math.hypot(dx, dy)
        const minDist = bmp.r + PINBALL_BALL_R
        if (dist < minDist && dist > 1e-4) {
          const nx = dx / dist
          const ny = dy / dist
          ball.x = bmp.x + nx * minDist
          ball.y = bmp.y + ny * minDist
          const spd = Math.max(cfg.baseSpeed * 1.15, Math.hypot(ball.vx, ball.vy) * 1.1)
          ball.vx = nx * spd
          ball.vy = ny * spd
          bmp.flash = 220
          events.push({ type: 'bumper', x: bmp.x, y: bmp.y })
        }
      }

      // 中央強化道具圈
      if (state.powerup) {
        const pu = state.powerup
        if (Math.hypot(ball.x - pu.x, ball.y - pu.y) < pu.r + PINBALL_BALL_R) {
          const owner = ball.lastTouch
          const opp: PinballSide = owner === 'a' ? 'b' : 'a'
          if (pu.kind === 'multiball' && state.balls.length < 3) {
            const extraAngle = (owner === 'a' ? -Math.PI / 2 : Math.PI / 2) + (nextRand(state) - 0.5) * 0.8
            state.balls.push(spawnBallFromCenter(state, extraAngle, owner))
          } else if (pu.kind === 'fireball') {
            ball.fireMs = 6000
            ball.vx *= 1.38
            ball.vy *= 1.38
          } else if (pu.kind === 'wide') {
            if (owner === 'a') state.effects.wideA = 8000
            else state.effects.wideB = 8000
          } else if (pu.kind === 'shrink') {
            if (opp === 'a') state.effects.shrinkA = 7000
            else state.effects.shrinkB = 7000
          }
          events.push({ type: 'powerup', x: pu.x, y: pu.y, side: owner, powerup: pu.kind })
          state.powerup = null
        }
      }

      clampSpeed(ball, minSpd, cfg.maxSpeed)

      // 球門進球檢查
      if (ball.y < -PINBALL_BALL_R) {
        scored.push({ ballIdx: bi, scorer: 'a' })
      } else if (ball.y > PINBALL_H + PINBALL_BALL_R) {
        scored.push({ ballIdx: bi, scorer: 'b' })
      }
    }

    if (scored.length > 0) break
  }

  // 結算進球（移除已進球的球體）
  if (scored.length > 0) {
    const remove = new Set(scored.map((s) => s.ballIdx))
    for (const s of scored) {
      if (s.scorer === 'a') state.scoreA++
      else state.scoreB++
      events.push({ type: 'goal', x: PINBALL_W / 2, y: s.scorer === 'a' ? 12 : PINBALL_H - 12, side: s.scorer })
    }
    state.balls = state.balls.filter((_, idx) => !remove.has(idx))
    if (state.balls.length === 0) state.serveTimerMs = 950
  }

  // 勝負判定：先達 5 球立即勝出，或 90 秒時間到比較得分
  if (state.scoreA >= PINBALL_WIN_GOALS) state.winner = 'a'
  else if (state.scoreB >= PINBALL_WIN_GOALS) state.winner = 'b'
  else if (state.clockMs >= PINBALL_DURATION_MS) {
    state.winner = state.scoreA > state.scoreB ? 'a' : state.scoreB > state.scoreA ? 'b' : 'draw'
  }

  return events
}

/** Host 寫入 Firestore 的緊湊快照。 */
export interface PinballSnapshot {
  r: number
  seq: number
  ts: number
  clockMs: number
  scoreA: number
  scoreB: number
  serveTimerMs: number
  serveAngle: number
  shieldMs: number
  effects: PinballEffects
  powerup: PinballPowerUp | null
  balls: PinballBall[]
  winner: PinballSide | 'draw' | null
  lastEvent: PinballEvent | null
}

export function serializePinball(state: PinballState, round: number, ts: number, lastEvent: PinballEvent | null): PinballSnapshot {
  state.seq++
  return {
    r: round,
    seq: state.seq,
    ts,
    clockMs: Math.round(state.clockMs),
    scoreA: state.scoreA,
    scoreB: state.scoreB,
    serveTimerMs: Math.round(state.serveTimerMs),
    serveAngle: Number(state.serveAngle.toFixed(3)),
    shieldMs: Math.round(state.shieldMs),
    effects: {
      wideA: Math.round(state.effects.wideA),
      wideB: Math.round(state.effects.wideB),
      shrinkA: Math.round(state.effects.shrinkA),
      shrinkB: Math.round(state.effects.shrinkB),
    },
    powerup: state.powerup ? { ...state.powerup, x: Math.round(state.powerup.x), y: Math.round(state.powerup.y), ttlMs: Math.round(state.powerup.ttlMs) } : null,
    balls: state.balls.map((b) => ({
      ...b,
      x: Number(b.x.toFixed(1)),
      y: Number(b.y.toFixed(1)),
      vx: Number(b.vx.toFixed(1)),
      vy: Number(b.vy.toFixed(1)),
      fireMs: Math.round(b.fireMs),
    })),
    winner: state.winner,
    lastEvent,
  }
}

/** Guest 收到 Host 權威快照後做平滑校正，避免球體閃現或比分錯亂。 */
export function reconcilePinball(local: PinballState, snap: PinballSnapshot): void {
  if (snap.seq <= local.seq) return
  local.seq = snap.seq
  local.clockMs = snap.clockMs
  local.scoreA = snap.scoreA
  local.scoreB = snap.scoreB
  local.serveTimerMs = snap.serveTimerMs
  local.serveAngle = snap.serveAngle
  local.shieldMs = snap.shieldMs
  local.effects = { ...snap.effects }
  local.powerup = snap.powerup ? { ...snap.powerup } : null
  local.winner = snap.winner

  const localById = new Map(local.balls.map((b) => [b.id, b]))
  local.balls = snap.balls.map((sb) => {
    const cur = localById.get(sb.id)
    if (!cur) return { ...sb }
    const dist = Math.hypot(cur.x - sb.x, cur.y - sb.y)
    // 偏差小於 42px 做柔和插值，大偏差（如剛撞擊或發球）立即對齊
    const blend = dist < 42 ? 0.45 : 1
    return {
      ...sb,
      x: cur.x + (sb.x - cur.x) * blend,
      y: cur.y + (sb.y - cur.y) * blend,
      vx: sb.vx,
      vy: sb.vy,
    }
  })
}
