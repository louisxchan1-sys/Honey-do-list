export const APP_SHARE_TITLE = 'Honey-do 家務清單'

interface ShareNavigator {
  share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>
  clipboard?: { writeText?: (text: string) => Promise<void> }
}

/** 回傳純淨根網址（window.location.origin），唔帶 ?page=、?gcal= 等參數。 */
export function appShareUrl(input = typeof window !== 'undefined' ? window.location.origin : ''): string {
  if (!input) return ''
  try {
    return new URL(input).origin
  } catch {
    return input
  }
}

export function canNativeShare(nav: ShareNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined): boolean {
  return typeof nav?.share === 'function'
}

export async function copyAppLink(
  url: string,
  nav: ShareNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
): Promise<boolean> {
  if (!url || typeof nav?.clipboard?.writeText !== 'function') return false
  try {
    await nav.clipboard.writeText(url)
    return true
  } catch {
    return false
  }
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed'

export async function shareAppLink(
  url: string,
  nav: ShareNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
): Promise<ShareOutcome> {
  if (!url) return 'failed'
  if (typeof nav?.share === 'function') {
    try {
      await nav.share({ title: APP_SHARE_TITLE, url })
      return 'shared'
    } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
    }
  }
  return (await copyAppLink(url, nav)) ? 'copied' : 'failed'
}
