// 記憶翻牌 2.0 精品原創手繪貓咪收藏卡組（10 款收藏貓＋貓眼透視＋搗蛋換位）與 3 套精緻卡背紋飾 SVG。
import { FACE_PEEK, FACE_SWAP } from '../lib/memory'

const CAT_PALETTES = [
  { bg1: '#fff3df', bg2: '#f9d5a7', fur: '#ee9a4d', ear: '#f9c7a4', stripe: '#c56b22', accent: '#e04f47', prop: 'fish' }, // 0 橘子肥貓
  { bg1: '#fff6f0', bg2: '#f6d8cc', fur: '#fcf8f2', ear: '#f4b8b8', stripe: '#d97736', accent: '#2f2b29', prop: 'ribbon' }, // 1 三花和貓
  { bg1: '#f4efe6', bg2: '#ded1be', fur: '#efe2ce', ear: '#594236', stripe: '#594236', accent: '#3ca6c4', prop: 'crown' }, // 2 暹羅貴族
  { bg1: '#eaf2fb', bg2: '#c5d8ee', fur: '#7d8fa8', ear: '#c7b8c4', stripe: '#56677f', accent: '#f0b429', prop: 'bell' }, // 3 英短藍貓
  { bg1: '#fdf0f6', bg2: '#f3cde0', fur: '#fffaf7', ear: '#b8968a', stripe: '#c9aba0', accent: '#5aa9e6', prop: 'heart' }, // 4 布偶甜心
  { bg1: '#eef0f4', bg2: '#cfd5e0', fur: '#2e313b', ear: '#e3a8b3', stripe: '#ffffff', accent: '#e1495b', prop: 'bowtie' }, // 5 賓士紳士
  { bg1: '#eef7ef', bg2: '#c6e2ca', fur: '#b8b2a6', ear: '#e8b9b1', stripe: '#5a554c', accent: '#3e8e5c', prop: 'leaf' }, // 6 虎斑探險
  { bg1: '#f8f5ff', bg2: '#dfd5f7', fur: '#ffffff', ear: '#f6bfd0', stripe: '#d8cee8', accent: '#9c78db', prop: 'pearl' }, // 7 雪白波斯
  { bg1: '#fff8e1', bg2: '#f8df95', fur: '#f5be6b', ear: '#f6ccb3', stripe: '#d18a2a', accent: '#d93829', prop: 'coin' }, // 8 招財捲耳
  { bg1: '#ececff', bg2: '#c5c7f6', fur: '#43406b', ear: '#9e8fd8', stripe: '#7b73b5', accent: '#facc15', prop: 'star' }, // 9 星空魔法
] as const

export function MemoryCardFace({ faceId }: { faceId: number }) {
  if (faceId === FACE_PEEK) {
    return (
      <svg className="mem-svg" viewBox="0 0 84 104" aria-hidden="true">
        <defs>
          <linearGradient id="mem-peek-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#133834" />
            <stop offset="100%" stopColor="#091d1d" />
          </linearGradient>
        </defs>
        <rect width="84" height="104" rx="10" fill="url(#mem-peek-bg)" />
        <rect x="4" y="4" width="76" height="96" rx="7" fill="none" stroke="#facc15" strokeWidth="1.4" strokeDasharray="3 2" opacity="0.8" />
        {/* 透視光環 */}
        <circle cx="42" cy="44" r="24" fill="#2dd4bf" opacity="0.16" />
        <circle cx="42" cy="44" r="16" fill="none" stroke="#5eead4" strokeWidth="1.4" opacity="0.7" />
        {/* 神秘貓耳與發光貓眼 */}
        <path d="M22 44l4-20 12 10zM62 44l-4-20-12 10z" fill="#1e5650" stroke="#5eead4" strokeWidth="1.2" />
        <ellipse cx="42" cy="47" rx="20" ry="15" fill="#174440" stroke="#5eead4" strokeWidth="1.3" />
        <ellipse cx="34" cy="46" rx="5.2" ry="3.8" fill="#fef08a" />
        <ellipse cx="50" cy="46" rx="5.2" ry="3.8" fill="#fef08a" />
        <ellipse cx="34" cy="46" rx="1.6" ry="3.4" fill="#0f172a" />
        <ellipse cx="50" cy="46" rx="1.6" ry="3.4" fill="#0f172a" />
        <circle cx="32.5" cy="44.8" r="1" fill="#fff" />
        <circle cx="48.5" cy="44.8" r="1" fill="#fff" />
        <rect x="13" y="75" width="58" height="18" rx="9" fill="#facc15" />
        <text x="42" y="88" fontSize="11" fontWeight="900" fill="#142924" textAnchor="middle">貓眼透視</text>
      </svg>
    )
  }

  if (faceId === FACE_SWAP) {
    return (
      <svg className="mem-svg" viewBox="0 0 84 104" aria-hidden="true">
        <defs>
          <linearGradient id="mem-swap-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3b164e" />
            <stop offset="100%" stopColor="#1b0b2b" />
          </linearGradient>
        </defs>
        <rect width="84" height="104" rx="10" fill="url(#mem-swap-bg)" />
        <rect x="4" y="4" width="76" height="96" rx="7" fill="none" stroke="#f472b6" strokeWidth="1.4" strokeDasharray="3 2" opacity="0.85" />
        {/* 互換雙箭頭光軌 */}
        <path d="M18 32c10-14 38-14 48 0" fill="none" stroke="#f472b6" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M61 27l6 6-8 1" fill="none" stroke="#f472b6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M66 58c-10 14-38 14-48 0" fill="none" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M23 63l-6-6 8-1" fill="none" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {/* 搗蛋俏皮貓 */}
        <path d="M24 44l3-16 10 8zM60 44l-3-16-10 8z" fill="#2c1d3d" stroke="#fbbf24" strokeWidth="1.2" />
        <ellipse cx="42" cy="46" rx="17" ry="13" fill="#35204c" stroke="#f472b6" strokeWidth="1.2" />
        <path d="M32 45l5 2-5 2M52 45l-5 2 5 2" stroke="#fde047" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M37 53q5 4 10 0" stroke="#f9a8d4" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <rect x="13" y="75" width="58" height="18" rx="9" fill="#f472b6" />
        <text x="42" y="88" fontSize="11" fontWeight="900" fill="#24082c" textAnchor="middle">搗蛋換位</text>
      </svg>
    )
  }

  const p = CAT_PALETTES[faceId % CAT_PALETTES.length]
  const isTux = faceId === 5
  const isCalico = faceId === 1
  const isSiamese = faceId === 2

  return (
    <svg className="mem-svg" viewBox="0 0 84 104" aria-hidden="true">
      <defs>
        <linearGradient id={`mcat-bg-${faceId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.bg1} />
          <stop offset="100%" stopColor={p.bg2} />
        </linearGradient>
      </defs>
      <rect width="84" height="104" rx="10" fill={`url(#mcat-bg-${faceId})`} />
      <rect x="4" y="4" width="76" height="96" rx="7" fill="none" stroke="#ffffff" strokeWidth="1.6" opacity="0.8" />
      <circle cx="42" cy="48" r="27" fill="#ffffff" opacity="0.45" />

      {/* 貓耳 */}
      <path d="M20 44l4-20 13 10zM64 44l-4-20-13 10z" fill={isSiamese ? p.ear : p.fur} stroke="#3d342e" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M23 41l2.5-12 8 6.5zM61 41l-2.5-12-8 6.5z" fill={p.ear} opacity="0.85" />

      {/* 貓頭 */}
      <ellipse cx="42" cy="52" rx="22" ry="18" fill={p.fur} stroke="#3d342e" strokeWidth="1.6" />

      {/* 花紋變化 */}
      {isCalico && (
        <>
          <path d="M23 44c5-7 13-9 17-6-4 5-6 10-14 11z" fill="#e5863d" />
          <path d="M51 37c6 1 11 5 12 11-5 1-10-2-12-11z" fill="#322c29" />
        </>
      )}
      {isTux && <path d="M30 56q12-8 24 0c-3 8-8 13-12 13s-9-5-12-13z" fill="#ffffff" />}
      {isSiamese && <ellipse cx="42" cy="56" rx="12" ry="8.5" fill="#6b5142" opacity="0.85" />}
      {!isCalico && !isTux && !isSiamese && (
        <path d="M36 36v6M42 35v7M48 36v6" stroke={p.stripe} strokeWidth="2.1" strokeLinecap="round" opacity="0.7" />
      )}

      {/* 五官 */}
      <circle cx="34" cy="51" r="2.8" fill={faceId === 9 ? '#fde047' : '#26211e'} />
      <circle cx="50" cy="51" r="2.8" fill={faceId === 9 ? '#fde047' : '#26211e'} />
      <circle cx="35" cy="49.9" r="0.95" fill="#fff" />
      <circle cx="51" cy="49.9" r="0.95" fill="#fff" />
      <ellipse cx="27" cy="56" rx="3.2" ry="1.8" fill="#f59eb3" opacity="0.6" />
      <ellipse cx="57" cy="56" rx="3.2" ry="1.8" fill="#f59eb3" opacity="0.6" />
      <path d="M40.5 55.5h3l-1.5 2z" fill="#e07b8a" />
      <path d="M38 58.5q2 2.2 4 0q2 2.2 4 0" stroke="#3d342e" strokeWidth="1.4" fill="none" strokeLinecap="round" />

      {/* 專屬小道具徽章 */}
      {p.prop === 'fish' && (
        <g transform="translate(42 82)">
          <ellipse cx="-2" cy="0" rx="9" ry="5" fill={p.accent} />
          <path d="M6 0l6-4.5v9z" fill={p.accent} />
          <circle cx="-6" cy="-1" r="1.2" fill="#fff" />
        </g>
      )}
      {p.prop === 'ribbon' && (
        <g transform="translate(42 82)">
          <path d="M0 0l-9-5v10zM0 0l9-5v10z" fill="#e05a6d" />
          <circle cx="0" cy="0" r="2.6" fill="#ffd166" />
        </g>
      )}
      {p.prop === 'crown' && (
        <path d="M32 33l3-10 7 6 7-6 3 10z" fill="#facc15" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
      )}
      {p.prop === 'bell' && (
        <g transform="translate(42 82)">
          <circle cx="0" cy="0" r="6.5" fill="#facc15" stroke="#a16207" strokeWidth="1.3" />
          <line x1="-6" y1="1" x2="6" y2="1" stroke="#a16207" strokeWidth="1.2" />
          <circle cx="0" cy="3" r="1.3" fill="#a16207" />
        </g>
      )}
      {p.prop === 'heart' && (
        <path d="M42 88c-7-5-10-9-10-12.5a5 5 0 0 1 10-1a5 5 0 0 1 10 1c0 3.5-3 7.5-10 12.5z" fill="#f06595" />
      )}
      {p.prop === 'bowtie' && (
        <g transform="translate(42 82)">
          <path d="M0 0l-10-5v10zM0 0l10-5v10z" fill="#e1495b" />
          <circle cx="0" cy="0" r="2.4" fill="#fff" />
        </g>
      )}
      {p.prop === 'leaf' && (
        <path d="M34 86c2-9 10-12 16-10-2 8-9 12-16 10z" fill="#469b61" stroke="#245c36" strokeWidth="1.2" />
      )}
      {p.prop === 'pearl' && (
        <g transform="translate(42 83)">
          {[-10, -5, 0, 5, 10].map((x) => <circle key={x} cx={x} cy={Math.abs(x) * 0.15} r="2.4" fill="#fff" stroke="#a992d6" strokeWidth="1" />)}
        </g>
      )}
      {p.prop === 'coin' && (
        <g transform="translate(42 82)">
          <ellipse cx="0" cy="0" rx="10" ry="6.5" fill="#fbbf24" stroke="#b45309" strokeWidth="1.3" />
          <rect x="-3" y="-2.5" width="6" height="5" fill="#d97706" rx="1" />
        </g>
      )}
      {p.prop === 'star' && (
        <path d="M42 74l2.4 5.2 5.6.6-4.2 3.8 1.2 5.4-5-2.8-5 2.8 1.2-5.4-4.2-3.8 5.6-.6z" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
      )}
    </svg>
  )
}

export function MemoryCardBack({ theme }: { theme: string }) {
  if (theme === 'matcha') {
    return (
      <svg className="mem-svg" viewBox="0 0 84 104" aria-hidden="true">
        <defs>
          <linearGradient id="mb-matcha" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c7c5c" />
            <stop offset="100%" stopColor="#2c4e38" />
          </linearGradient>
        </defs>
        <rect width="84" height="104" rx="10" fill="url(#mb-matcha)" />
        <rect x="5" y="5" width="74" height="94" rx="7" fill="none" stroke="#e8dbb8" strokeWidth="1.5" opacity="0.85" />
        <path d="M12 24q10-8 20 0t20 0t20 0M12 80q10-8 20 0t20 0t20 0" fill="none" stroke="#d8caa2" strokeWidth="1.2" opacity="0.45" />
        <circle cx="42" cy="52" r="19" fill="#f5ecd6" opacity="0.92" />
        <path d="M31 50l2-11 8 6zM53 50l-2-11-8 6z" fill="#3a6347" />
        <ellipse cx="42" cy="54" rx="11" ry="9" fill="#3a6347" />
        <circle cx="38" cy="53" r="1.5" fill="#f5ecd6" />
        <circle cx="46" cy="53" r="1.5" fill="#f5ecd6" />
      </svg>
    )
  }

  if (theme === 'starry') {
    return (
      <svg className="mem-svg" viewBox="0 0 84 104" aria-hidden="true">
        <defs>
          <linearGradient id="mb-starry" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#262869" />
            <stop offset="100%" stopColor="#121235" />
          </linearGradient>
        </defs>
        <rect width="84" height="104" rx="10" fill="url(#mb-starry)" />
        <rect x="5" y="5" width="74" height="94" rx="7" fill="none" stroke="#c084fc" strokeWidth="1.4" opacity="0.75" />
        <circle cx="18" cy="20" r="1.5" fill="#fde047" />
        <circle cx="66" cy="24" r="1.3" fill="#e9d5ff" />
        <circle cx="20" cy="84" r="1.2" fill="#e9d5ff" />
        <circle cx="64" cy="82" r="1.6" fill="#fde047" />
        <path d="M51 34a18 18 0 1 0 0 36 14 14 0 1 1 0-36z" fill="#fde047" opacity="0.9" />
        <path d="M33 50l2-9 6 5zM47 50l-2-9-6 5z" fill="#c084fc" />
        <ellipse cx="40" cy="53" rx="8.5" ry="7" fill="#c084fc" />
      </svg>
    )
  }

  // 預設：皇室金貓（royal）
  return (
    <svg className="mem-svg" viewBox="0 0 84 104" aria-hidden="true">
      <defs>
        <linearGradient id="mb-royal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3c2a54" />
          <stop offset="100%" stopColor="#1e162e" />
        </linearGradient>
      </defs>
      <rect width="84" height="104" rx="10" fill="url(#mb-royal)" />
      <rect x="5" y="5" width="74" height="94" rx="7" fill="none" stroke="#eab308" strokeWidth="1.5" opacity="0.88" />
      <path d="M42 14L70 52 42 90 14 52z" fill="none" stroke="#fde047" strokeWidth="1.1" opacity="0.45" />
      <path d="M34 39l2.5-7 5.5 4 5.5-4 2.5 7z" fill="#facc15" />
      <path d="M31 53l2-10 7 6zM53 53l-2-10-7 6z" fill="#eab308" />
      <ellipse cx="42" cy="56" rx="11.5" ry="9" fill="#eab308" />
      <circle cx="38" cy="55" r="1.5" fill="#231934" />
      <circle cx="46" cy="55" r="1.5" fill="#231934" />
    </svg>
  )
}
