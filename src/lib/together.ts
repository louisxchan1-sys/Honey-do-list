import { todayISO } from './dates'

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86400000)

export interface TogetherStats {
  /** 第幾天：開始當日算第 1 天。開始日喺未來時為 0。 */
  days: number
  /** 下一個整百日，及仲有幾多日。今日剛好係整百日時 daysTo100 為 0。 */
  next100: number
  daysTo100: number
  /** 下一個（或今日嘅）週年：第幾年、日期、仲有幾多日。 */
  years: number
  annivDate: string
  daysToAnniv: number
}

export function togetherStats(startDate: string, today = todayISO()): TogetherStats {
  const start = parse(startDate)
  const now = parse(today)
  const days = Math.max(0, daysBetween(start, now) + 1)
  const next100 = days > 0 && days % 100 === 0 ? days : Math.ceil((days + 1) / 100) * 100
  let year = now.getFullYear()
  let anniv = new Date(year, start.getMonth(), start.getDate())
  if (anniv < now || year <= start.getFullYear()) {
    year = Math.max(year + (anniv < now ? 1 : 0), start.getFullYear() + 1)
    anniv = new Date(year, start.getMonth(), start.getDate())
  }
  return {
    days,
    next100,
    daysTo100: next100 - days,
    years: year - start.getFullYear(),
    annivDate: iso(anniv),
    daysToAnniv: daysBetween(now, anniv),
  }
}

/** 將相片裁成正方形並壓細，回傳 JPEG data URL（約 30–60 KB），可直接存入 Firestore。 */
export async function shrinkPhoto(file: File, size = 480): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => fail(new Error('讀唔到呢張相'))
      i.src = url
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')!.drawImage(
      img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size,
    )
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    URL.revokeObjectURL(url)
  }
}
