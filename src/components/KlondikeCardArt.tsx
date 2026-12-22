// 紙牌接龍原創高對比向量牌面（A–K＋原創貓咪人頭牌）與 Honey-do 貓咪幾何牌背。
import { RANK_LABEL, isRed, rankOf, suitOf, type CardId, type Suit } from '../lib/klondike'

function SuitGlyph({ suit, className = '' }: { suit: Suit; className?: string }) {
  const fill = suit === 1 || suit === 3 ? '#d62828' : '#161b26'
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {suit === 0 && (
        // ♠
        <path
          d="M12 2.2C7.4 7.3 3.2 10.6 3.2 14.4c0 2.7 2 4.6 4.4 4.6 1.5 0 2.7-.7 3.4-1.8-.2 2-.9 3.6-2.5 4.8h7c-1.6-1.2-2.3-2.8-2.5-4.8.7 1.1 1.9 1.8 3.4 1.8 2.4 0 4.4-1.9 4.4-4.6 0-3.8-4.2-7.1-8.8-12.2Z"
          fill={fill}
        />
      )}
      {suit === 1 && (
        // ♥
        <path
          d="M12 21.3 4.1 13.4c-2.2-2.2-2.2-5.7 0-7.8 2-2 5.3-2 7.3.1l.6.6.6-.6c2-2.1 5.3-2.1 7.3-.1 2.2 2.1 2.2 5.6 0 7.8L12 21.3Z"
          fill={fill}
        />
      )}
      {suit === 2 && (
        // ♣
        <path
          d="M12 2.6a4.3 4.3 0 0 0-3.7 6.5 4.4 4.4 0 1 0-1.5 8.5c1.5 0 2.8-.7 3.7-1.9-.2 2.2-1 4-2.4 5.3h7.8c-1.4-1.3-2.2-3.1-2.4-5.3.9 1.2 2.2 1.9 3.7 1.9a4.4 4.4 0 1 0-1.5-8.5A4.3 4.3 0 0 0 12 2.6Z"
          fill={fill}
        />
      )}
      {suit === 3 && (
        // ♦
        <path d="M12 2 20.6 12 12 22 3.4 12 12 2Z" fill={fill} />
      )}
    </svg>
  )
}

function CourtCatArt({ rank, suit }: { rank: number; suit: Suit }) {
  const red = suit === 1 || suit === 3
  const primary = red ? '#c81e2b' : '#1e293b'
  const accent = red ? '#f59e0b' : '#3b82f6'
  const robe = red ? '#fee2e2' : '#e2e8f0'
  const fur = rank === 13 ? '#f0a75a' : rank === 12 ? '#f7d6b5' : '#9aa4b8'
  const earInner = '#f7c5b8'

  return (
    <svg className="kl-court-svg" viewBox="0 0 56 54" aria-hidden="true">
      {/* 經典宮廷畫框 */}
      <rect x="2" y="2" width="52" height="50" rx="5" fill={robe} stroke={primary} strokeWidth="1.4" />
      <rect x="4.5" y="4.5" width="47" height="45" rx="3.5" fill="none" stroke={accent} strokeWidth="0.8" opacity="0.65" />

      {/* 披風肩飾 */}
      <path d="M8 50c2-10 10-14 20-14s18 4 20 14Z" fill={primary} />
      <path d="M18 37l10 8 10-8" fill="none" stroke="#fde68a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

      {/* 貓咪頭像 */}
      <path d="M17 24l1.5-10 7.5 6zM39 24l-1.5-10-7.5 6z" fill={fur} stroke="#332820" strokeWidth="1" />
      <path d="M19 22l1-5.8 4.4 3.5zM37 22l-1-5.8-4.4 3.5z" fill={earInner} />
      <ellipse cx="28" cy="27" rx="11.5" ry="9.8" fill={fur} stroke="#332820" strokeWidth="1" />
      <circle cx="24" cy="26.5" r="1.5" fill="#1e1b18" />
      <circle cx="32" cy="26.5" r="1.5" fill="#1e1b18" />
      <path d="M26.5 30.2q1.5 1.4 3 0" stroke="#1e1b18" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M14 28h5M14 30.5h4.5M37 28h5M37.5 30.5h4.5" stroke="#5b4a3e" strokeWidth="0.9" strokeLinecap="round" />

      {/* K 皇冠 / Q 冠冕玫瑰 / J 騎士帽羽 */}
      {rank === 13 && (
        <path d="M18 16.5 20.5 8l7.5 5 7.5-5 2.5 8.5Z" fill="#facc15" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
      )}
      {rank === 12 && (
        <g>
          <path d="M19 16.5 23 10l5 4 5-4 4 6.5Z" fill="#fde047" stroke="#b45309" strokeWidth="1.1" strokeLinejoin="round" />
          <circle cx="28" cy="10.5" r="2.6" fill="#e11d48" />
        </g>
      )}
      {rank === 11 && (
        <g>
          <path d="M17 17c4-6 18-6 22 0Z" fill={primary} />
          <path d="M35 12c4-5 9-5 11-2-3 1-5 3-8 4Z" fill="#fbbf24" />
        </g>
      )}
    </svg>
  )
}

/** 正面牌張：左上特大點數、右上高對比花色、中央大花色或貓咪人頭牌，針對 360px 窄屏最佳化。 */
export function KlondikeCardFace({ card }: { card: CardId }) {
  const suit = suitOf(card)
  const rank = rankOf(card)
  const red = isRed(card)
  const label = RANK_LABEL[rank]
  const isTen = rank === 10
  const isCourt = rank >= 11

  return (
    <div className={`kl-card-face ${red ? 'red' : 'black'}`}>
      <div className="kl-card-head">
        <span className={`kl-rank ${isTen ? 'ten' : ''}`}>{label}</span>
        <SuitGlyph suit={suit} className="kl-head-suit" />
      </div>
      <div className="kl-card-body">
        {isCourt ? (
          <CourtCatArt rank={rank} suit={suit} />
        ) : (
          <SuitGlyph suit={suit} className={`kl-center-suit ${rank === 1 ? 'ace' : ''}`} />
        )}
      </div>
    </div>
  )
}

const BACK_PALETTE: Record<string, { bg1: string; bg2: string; line: string; badge: string; cat: string }> = {
  felt: { bg1: '#a21c2c', bg2: '#6f111d', line: '#f8d88e', badge: '#540d16', cat: '#fce3a4' },
  midnight: { bg1: '#1d4ed8', bg2: '#172554', line: '#93c5fd', badge: '#0f1b3d', cat: '#dbeafe' },
  teahouse: { bg1: '#2e6148', bg2: '#1a3b2b', line: '#f2d3a2', badge: '#132b20', cat: '#f7e4c2' },
}

/** 原創 Honey-do 貓咪幾何紋飾牌背（隨牌枱主題協調配色）。 */
export function KlondikeCardBack({ theme }: { theme: string }) {
  const p = BACK_PALETTE[theme] ?? BACK_PALETTE.felt
  return (
    <div className="kl-card-back" aria-hidden="true">
      <svg viewBox="0 0 60 84" className="kl-back-svg">
        <defs>
          <linearGradient id={`klb-${theme}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.bg1} />
            <stop offset="100%" stopColor={p.bg2} />
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="54" height="78" rx="5.5" fill={`url(#klb-${theme})`} />
        <rect x="6" y="6" width="48" height="72" rx="3.5" fill="none" stroke={p.line} strokeWidth="1.2" opacity="0.78" />
        {/* 幾何菱形花紋 */}
        <path
          d="M30 10 50 42 30 74 10 42Z M30 18 44 42 30 66 16 42Z"
          fill="none"
          stroke={p.line}
          strokeWidth="0.95"
          opacity="0.45"
        />
        <circle cx="13" cy="13" r="1.8" fill={p.line} opacity="0.7" />
        <circle cx="47" cy="13" r="1.8" fill={p.line} opacity="0.7" />
        <circle cx="13" cy="71" r="1.8" fill={p.line} opacity="0.7" />
        <circle cx="47" cy="71" r="1.8" fill={p.line} opacity="0.7" />
        {/* Honey-do 貓咪徽章 */}
        <circle cx="30" cy="42" r="13.5" fill={p.badge} stroke={p.line} strokeWidth="1.2" />
        <path d="M21.5 39l1.5-8 6 4.8zM38.5 39l-1.5-8-6 4.8z" fill={p.cat} />
        <ellipse cx="30" cy="43.5" rx="9" ry="7.2" fill={p.cat} />
        <circle cx="26.8" cy="43" r="1.2" fill={p.badge} />
        <circle cx="33.2" cy="43" r="1.2" fill={p.badge} />
        <path d="M28.5 46.2q1.5 1.3 3 0" stroke={p.badge} strokeWidth="1.1" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  )
}
