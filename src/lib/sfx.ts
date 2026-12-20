// 小遊戲音效：Web Audio 即場合成，冇音檔；靜音記喺本機。震動沿用 haptics。
import { haptic } from './haptics'

const KEY = 'games-muted'
let ctx: AudioContext | null = null
export const isMuted = () => localStorage.getItem(KEY) === '1'
export const setMuted = (on: boolean) => localStorage.setItem(KEY, on ? '1' : '0')

const SOUNDS = {
  tap: [[660, 0.05]],
  good: [[880, 0.06], [1320, 0.08]],
  bad: [[220, 0.12]],
  win: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.22]],
  lose: [[392, 0.14], [330, 0.14], [262, 0.26]],
} as const satisfies Record<string, readonly (readonly [number, number])[]>

export type Sound = keyof typeof SOUNDS

export function sfx(kind: Sound) {
  haptic(kind === 'win' ? 'success' : kind === 'lose' ? 'alert' : 'tap')
  if (isMuted()) return
  try {
    ctx ??= new AudioContext()
    let t = ctx.currentTime
    for (const [freq, len] of SOUNDS[kind]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = kind === 'bad' || kind === 'lose' ? 'triangle' : 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.18, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + len)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + len)
      t += len * 0.9
    }
  } catch {
    // 冇 Web Audio（或者未有用戶手勢）就靜靜略過。
  }
}
