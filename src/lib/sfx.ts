// 小遊戲立體音效引擎：純 Web Audio API 即場合成（無背景音樂、零音檔），配合細膩震動回饋；靜音偏好記於 localStorage。
const KEY = 'games-muted'
let ctx: AudioContext | null = null
let noiseBuf: AudioBuffer | null = null

export const isMuted = () => typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'
export const setMuted = (on: boolean) => {
  if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, on ? '1' : '0')
}

export type Sound =
  | 'tap'
  | 'good'
  | 'bad'
  | 'win'
  | 'lose'
  | 'woodStone'
  | 'forbidden'
  | 'gravityDrop'
  | 'popOut'
  | 'combo'
  | 'golden'
  | 'bomb'
  | 'bumper'
  | 'flipper'
  | 'slingshot'
  | 'multiball'
  | 'powerup'
  | 'goal'
  | 'fever'
  | 'countdown'
  | 'go'
  | 'cardFlip'
  | 'cardDeal'
  | 'cardPlace'
  | 'cardFoundation'
  | 'cardUndo'
  | 'cardHint'
  | 'peek'
  | 'cardSwap'
  | 'laser'
  | 'paintFill'
  | 'brush'

export interface SfxOptions {
  /** 連擊次數，決定遞增音階高度。 */
  combo?: number
  /** 四連棋下墜格數（0–6），影響重力音效微調。 */
  rows?: number
}

const VIBRATE: Partial<Record<Sound, number | number[]>> = {
  tap: 6,
  woodStone: 10,
  forbidden: [22, 28, 22],
  gravityDrop: [10, 45, 7],
  popOut: [16, 25, 10],
  combo: 12,
  golden: [10, 22, 16],
  bomb: [40, 30, 60],
  bumper: 9,
  flipper: 7,
  slingshot: 11,
  multiball: [18, 30, 18, 30, 26],
  powerup: [12, 24, 18],
  goal: [24, 40, 36],
  fever: [16, 30, 16],
  countdown: 8,
  go: [16, 24, 24],
  cardFlip: 7,
  cardDeal: [6, 18, 6],
  cardPlace: 8,
  cardFoundation: 10,
  cardUndo: 6,
  cardHint: [8, 18, 8],
  peek: [10, 20, 14],
  cardSwap: [14, 22, 14],
  laser: 8,
  paintFill: 10,
  brush: 5,
  good: 10,
  bad: [30, 30, 30],
  win: [16, 35, 22, 35, 40],
  lose: [50, 40, 80],
}

function vibrate(pattern: number | number[] | undefined) {
  if (!pattern) return
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern)
  } catch {
    // 不支援或未獲手勢授權時靜默略過
  }
}

function audioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function getNoise(c: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf
  const len = Math.floor(c.sampleRate * 0.25)
  const buf = c.createBuffer(1, len, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  noiseBuf = buf
  return buf
}

function tone(
  c: AudioContext,
  freq: number,
  start: number,
  dur: number,
  opts: { type?: OscillatorType; gain?: number; endFreq?: number } = {},
) {
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = opts.type ?? 'sine'
  osc.frequency.setValueAtTime(freq, start)
  if (opts.endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), start + dur)
  const peak = opts.gain ?? 0.16
  g.gain.setValueAtTime(0.0008, start)
  g.gain.linearRampToValueAtTime(peak, start + Math.min(0.008, dur * 0.2))
  g.gain.exponentialRampToValueAtTime(0.0008, start + dur)
  osc.connect(g).connect(c.destination)
  osc.start(start)
  osc.stop(start + dur + 0.01)
}

function noiseBurst(c: AudioContext, start: number, dur: number, filterFreq: number, q: number, gain: number) {
  const src = c.createBufferSource()
  src.buffer = getNoise(c)
  const filt = c.createBiquadFilter()
  filt.type = 'bandpass'
  filt.frequency.setValueAtTime(filterFreq, start)
  filt.Q.value = q
  const g = c.createGain()
  g.gain.setValueAtTime(gain, start)
  g.gain.exponentialRampToValueAtTime(0.0008, start + dur)
  src.connect(filt).connect(g).connect(c.destination)
  src.start(start)
  src.stop(start + dur + 0.01)
}

const COMBO_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98]

export function sfx(kind: Sound, opts?: SfxOptions) {
  vibrate(VIBRATE[kind])
  if (isMuted()) return
  try {
    const c = audioCtx()
    if (!c) return
    const t = c.currentTime

    switch (kind) {
      case 'tap':
        tone(c, 740, t, 0.045, { type: 'sine', gain: 0.11, endFreq: 520 })
        break
      case 'woodStone':
        // 木盤共鳴 + 玉石清脆落子聲
        noiseBurst(c, t, 0.032, 1650, 2.2, 0.22)
        tone(c, 310, t, 0.065, { type: 'triangle', gain: 0.18, endFreq: 165 })
        tone(c, 1980, t, 0.025, { type: 'sine', gain: 0.09, endFreq: 1420 })
        break
      case 'forbidden':
        tone(c, 210, t, 0.08, { type: 'sawtooth', gain: 0.1, endFreq: 165 })
        tone(c, 165, t + 0.085, 0.09, { type: 'sawtooth', gain: 0.09, endFreq: 130 })
        break
      case 'gravityDrop': {
        const dropDelay = Math.min(0.16, 0.05 + (opts?.rows ?? 3) * 0.018)
        tone(c, 520, t, dropDelay, { type: 'sine', gain: 0.05, endFreq: 240 })
        // 主撞擊 + 回彈小敲擊
        noiseBurst(c, t + dropDelay, 0.03, 980, 1.8, 0.2)
        tone(c, 260, t + dropDelay, 0.055, { type: 'triangle', gain: 0.2, endFreq: 140 })
        tone(c, 320, t + dropDelay + 0.065, 0.035, { type: 'triangle', gain: 0.1, endFreq: 210 })
        break
      }
      case 'popOut':
        tone(c, 420, t, 0.06, { type: 'square', gain: 0.08, endFreq: 180 })
        noiseBurst(c, t + 0.05, 0.04, 1200, 1.5, 0.18)
        tone(c, 290, t + 0.09, 0.05, { type: 'triangle', gain: 0.14, endFreq: 180 })
        break
      case 'combo': {
        const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, (opts?.combo ?? 1) - 1))
        const f = COMBO_SCALE[idx]
        tone(c, f, t, 0.09, { type: 'triangle', gain: 0.16, endFreq: f * 1.03 })
        tone(c, f * 1.5, t + 0.035, 0.08, { type: 'sine', gain: 0.09 })
        break
      }
      case 'golden':
        // 黃金罐頭清脆鐘聲和弦
        tone(c, 1046.5, t, 0.22, { type: 'sine', gain: 0.17 })
        tone(c, 1318.5, t + 0.045, 0.24, { type: 'sine', gain: 0.15 })
        tone(c, 1568.0, t + 0.09, 0.28, { type: 'sine', gain: 0.14 })
        tone(c, 2093.0, t + 0.13, 0.3, { type: 'triangle', gain: 0.1 })
        break
      case 'bomb':
        // 炸彈悶響
        tone(c, 150, t, 0.24, { type: 'sawtooth', gain: 0.22, endFreq: 42 })
        noiseBurst(c, t, 0.22, 320, 0.8, 0.28)
        break
      case 'bumper':
        tone(c, 680, t, 0.085, { type: 'triangle', gain: 0.17, endFreq: 1120 })
        tone(c, 1360, t + 0.02, 0.06, { type: 'sine', gain: 0.08 })
        break
      case 'flipper':
        noiseBurst(c, t, 0.024, 2100, 1.4, 0.16)
        tone(c, 220, t, 0.04, { type: 'square', gain: 0.09, endFreq: 380 })
        break
      case 'slingshot':
        tone(c, 420, t, 0.075, { type: 'sawtooth', gain: 0.1, endFreq: 860 })
        break
      case 'multiball':
        // 多球警報霓虹音階
        [587, 784, 988, 1175, 1568].forEach((f, i) => {
          tone(c, f, t + i * 0.06, 0.11, { type: 'sawtooth', gain: 0.11 })
        })
        break
      case 'powerup':
        tone(c, 523, t, 0.14, { type: 'sine', gain: 0.14, endFreq: 1046 })
        tone(c, 784, t + 0.07, 0.16, { type: 'triangle', gain: 0.12, endFreq: 1568 })
        break
      case 'goal':
        tone(c, 523.25, t, 0.14, { type: 'triangle', gain: 0.18 })
        tone(c, 659.25, t + 0.09, 0.14, { type: 'triangle', gain: 0.18 })
        tone(c, 1046.5, t + 0.18, 0.3, { type: 'sine', gain: 0.2 })
        break
      case 'fever':
        tone(c, 659.25, t, 0.08, { type: 'triangle', gain: 0.15 })
        tone(c, 880.0, t + 0.085, 0.1, { type: 'triangle', gain: 0.16 })
        tone(c, 1318.5, t + 0.18, 0.16, { type: 'sine', gain: 0.16 })
        break
      case 'countdown':
        tone(c, 660, t, 0.08, { type: 'triangle', gain: 0.14 })
        break
      case 'go':
        tone(c, 880, t, 0.12, { type: 'triangle', gain: 0.17 })
        tone(c, 1318.5, t + 0.05, 0.2, { type: 'sine', gain: 0.16 })
        break
      case 'cardFlip':
        noiseBurst(c, t, 0.035, 2400, 1.4, 0.14)
        tone(c, 460, t, 0.055, { type: 'triangle', gain: 0.1, endFreq: 720 })
        break
      case 'cardDeal':
        [0, 0.035, 0.07, 0.105].forEach((offset, i) => {
          noiseBurst(c, t + offset, 0.025, 2200 + i * 260, 1.6, 0.11)
        })
        break
      case 'cardPlace':
        noiseBurst(c, t, 0.028, 1400, 1.8, 0.16)
        tone(c, 320, t, 0.045, { type: 'triangle', gain: 0.12, endFreq: 190 })
        break
      case 'cardFoundation': {
        const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, (opts?.combo ?? 1) - 1))
        const f = COMBO_SCALE[idx]
        tone(c, f, t, 0.11, { type: 'sine', gain: 0.15, endFreq: f * 1.02 })
        tone(c, f * 1.5, t + 0.03, 0.12, { type: 'triangle', gain: 0.09 })
        break
      }
      case 'cardUndo':
        noiseBurst(c, t, 0.03, 1800, 1.4, 0.1)
        tone(c, 520, t, 0.07, { type: 'sine', gain: 0.09, endFreq: 330 })
        break
      case 'cardHint':
        tone(c, 880, t, 0.1, { type: 'sine', gain: 0.12 })
        tone(c, 1174.66, t + 0.06, 0.14, { type: 'triangle', gain: 0.11 })
        break
      case 'peek':
        tone(c, 740, t, 0.16, { type: 'sine', gain: 0.12, endFreq: 1180 })
        tone(c, 1180, t + 0.08, 0.18, { type: 'triangle', gain: 0.11, endFreq: 1480 })
        break
      case 'cardSwap':
        tone(c, 520, t, 0.11, { type: 'sawtooth', gain: 0.08, endFreq: 280 })
        tone(c, 310, t + 0.09, 0.12, { type: 'sawtooth', gain: 0.08, endFreq: 660 })
        break
      case 'laser': {
        const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, (opts?.combo ?? 1) - 1))
        const f = COMBO_SCALE[idx] * 1.15
        tone(c, f, t, 0.065, { type: 'sine', gain: 0.14, endFreq: f * 1.42 })
        tone(c, f * 0.5, t, 0.05, { type: 'triangle', gain: 0.07 })
        break
      }
      case 'paintFill':
        tone(c, 340, t, 0.09, { type: 'sine', gain: 0.14, endFreq: 680 })
        noiseBurst(c, t + 0.02, 0.04, 1100, 1.2, 0.1)
        break
      case 'brush':
        noiseBurst(c, t, 0.025, 1900, 1.6, 0.08)
        break
      case 'good':
        tone(c, 880, t, 0.06, { type: 'sine', gain: 0.14 })
        tone(c, 1320, t + 0.055, 0.08, { type: 'sine', gain: 0.14 })
        break
      case 'bad':
        tone(c, 220, t, 0.12, { type: 'triangle', gain: 0.16, endFreq: 150 })
        break
      case 'win':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          tone(c, f, t + i * 0.085, i === 4 ? 0.34 : 0.12, { type: i === 4 ? 'sine' : 'triangle', gain: 0.16 })
        })
        break
      case 'lose':
        [392, 349.23, 311.13, 261.63].forEach((f, i) => {
          tone(c, f, t + i * 0.12, i === 3 ? 0.32 : 0.13, { type: 'triangle', gain: 0.14 })
        })
        break
    }
  } catch {
    // 無 Web Audio 或未獲手勢授權時靜默略過
  }
}
