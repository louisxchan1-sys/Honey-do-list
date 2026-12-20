import { useState } from 'react'
import type { GameId } from '../lib/games'

const ART: Record<GameId, { bg: string; fur: string; prop: React.ReactNode }> = {
  gomoku: { bg: '#f3e3c3', fur: '#f0a35e', prop: <><circle cx="16" cy="50" r="6" fill="#2b2a28" /><circle cx="48" cy="50" r="6" fill="#fff" stroke="#2b2a28" strokeWidth="1.5" /></> },
  connect4: { bg: '#dbe7f6', fur: '#8f8f9c', prop: <><rect x="40" y="38" width="20" height="20" rx="3" fill="#4d6fb8" /><circle cx="46" cy="44" r="2.6" fill="#e2725b" /><circle cx="54" cy="52" r="2.6" fill="#f2c94c" /></> },
  cattap: { bg: '#fde2d6', fur: '#f6c28b', prop: <path d="M6 44l8-4-2 8 8-2-6 8" stroke="#e2725b" strokeWidth="2.5" fill="none" strokeLinecap="round" /> },
  memory: { bg: '#e6f0e8', fur: '#d9cbb8', prop: <><rect x="4" y="38" width="13" height="18" rx="3" fill="#5f9471" /><rect x="47" y="38" width="13" height="18" rx="3" fill="#fff" stroke="#5f9471" strokeWidth="1.5" /><text x="53.5" y="51" fontSize="9" textAnchor="middle">🐟</text></> },
  pinball: { bg: '#ece6f5', fur: '#4a4a4a', prop: <><circle className="art-bounce" cx="52" cy="14" r="6" fill="#f2a7bd" /><path d="M42 58h18" stroke="#8a6bb8" strokeWidth="4" strokeLinecap="round" /></> },
  numrace: { bg: '#fff1d6', fur: '#e9e4dc', prop: <text x="50" y="18" fontSize="13" fontWeight="800" fill="#b8513c" textAnchor="middle">1+2</text> },
  draw: { bg: '#f8e4ea', fur: '#f0a35e', prop: <><path d="M46 56l12-12 3 3-12 12h-3z" fill="#c2607e" /><path d="M6 58c6-6 10 2 16-4" stroke="#8a6bb8" strokeWidth="2" fill="none" /></> },
}

/** 每款遊戲一隻貓：同一個樣，唔同毛色同道具；輕量 CSS 動畫（耳仔郁、道具彈）。 */
export function GameArt({ game, size = 64 }: { game: GameId; size?: number }) {
  const a = ART[game]
  return (
    <svg className="game-art" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect width="64" height="64" rx="18" fill={a.bg} />
      <g className="art-cat">
        <path className="art-ear" d="M18 26l2-13 9 8z" fill={a.fur} />
        <path className="art-ear r" d="M46 26l-2-13-9 8z" fill={a.fur} />
        <ellipse cx="32" cy="34" rx="16" ry="14" fill={a.fur} />
        <circle cx="26" cy="32" r="2.2" fill="#2b2a28" />
        <circle cx="38" cy="32" r="2.2" fill="#2b2a28" />
        <path d="M30 38q2 2 4 0" stroke="#2b2a28" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <path d="M14 36h7M14 40h7M43 36h7M43 40h7" stroke="#2b2a28" strokeWidth="0.8" opacity="0.5" />
      </g>
      {a.prop}
    </svg>
  )
}

const COLORS = ['#e2725b', '#5f9471', '#c2607e', '#8a6bb8', '#f2c94c', '#4d6fb8']

/** 勝利灑花：純 CSS 動畫，3 秒後由父層拿走。 */
export function Confetti() {
  const [bits] = useState(() => Array.from({ length: 48 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.8 + Math.random() * 1.2, color: COLORS[i % COLORS.length], rot: Math.random() * 360,
  })))
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, rotate: `${b.rot}deg` }} />
      ))}
    </div>
  )
}
