// 震動回饋：Android Chrome 支援 navigator.vibrate；iPhone Safari 冇呢個 API，就靜靜咁略過（仍有點擊動畫）。

const PATTERNS = {
  tap: 8,
  success: [12, 40, 18],
  alert: [180, 80, 180, 80, 260],
} as const

export type Haptic = keyof typeof PATTERNS

export function haptic(kind: Haptic = 'tap') {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(PATTERNS[kind] as number | number[])
  } catch {
    // Some browsers throw when vibration is blocked (e.g. before any user gesture).
  }
}
