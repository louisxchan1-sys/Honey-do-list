// 小遊戲 2.0 場景美術與勝利灑花：七款遊戲專屬精細手繪貓咪場景縮圖。
import { useState } from 'react'
import type { GameId } from '../lib/games'

/** 七款遊戲各自專屬的場景縮圖（支援大廳卡片與列表小圖示）。 */
export function GameArt({ game, size = 76 }: { game: GameId; size?: number }) {
  return (
    <svg className={`game-art art-${game}`} viewBox="0 0 96 96" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={`bg-${game}`} x1="0" y1="0" x2="1" y2="1">
          {game === 'gomoku' && <><stop offset="0%" stopColor="#f5dfb9" /><stop offset="100%" stopColor="#d7a86b" /></>}
          {game === 'connect4' && <><stop offset="0%" stopColor="#dbeaff" /><stop offset="100%" stopColor="#8bb2ec" /></>}
          {game === 'cattap' && <><stop offset="0%" stopColor="#352044" /><stop offset="55%" stopColor="#7a2c3b" /><stop offset="100%" stopColor="#df6a3f" /></>}
          {game === 'pinball' && <><stop offset="0%" stopColor="#0d132b" /><stop offset="55%" stopColor="#1e1b4b" /><stop offset="100%" stopColor="#3b1654" /></>}
          {game === 'memory' && <><stop offset="0%" stopColor="#e3f2e7" /><stop offset="100%" stopColor="#a9d1b6" /></>}
          {game === 'numrace' && <><stop offset="0%" stopColor="#fff1cc" /><stop offset="100%" stopColor="#f4c47c" /></>}
          {game === 'draw' && <><stop offset="0%" stopColor="#fce4ee" /><stop offset="100%" stopColor="#e8b4cc" /></>}
        </linearGradient>
        <radialGradient id="stone-black" cx="32%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#6a6560" />
          <stop offset="55%" stopColor="#262422" />
          <stop offset="100%" stopColor="#121110" />
        </radialGradient>
        <radialGradient id="stone-white" cx="32%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#ede7dc" />
          <stop offset="100%" stopColor="#cfc5b5" />
        </radialGradient>
      </defs>

      <rect width="96" height="96" rx="22" fill={`url(#bg-${game})`} />

      {/* 各款遊戲專屬背景與機關場景 */}
      {game === 'gomoku' && (
        <g>
          {/* 日式庭園竹影與木盤格線 */}
          <path d="M8 14c12 4 18 12 22 24M14 8c6 10 10 16 12 26" stroke="#5b7a52" strokeWidth="2.5" strokeLinecap="round" opacity="0.28" fill="none" />
          <rect x="10" y="48" width="76" height="38" rx="8" fill="#c99555" stroke="#8b5e2d" strokeWidth="1.5" />
          <path d="M22 48v38M35 48v38M48 48v38M61 48v38M74 48v38M10 60h76M10 73h76" stroke="#784e22" strokeWidth="1" opacity="0.55" />
          <circle cx="48" cy="60" r="2.2" fill="#5e3a16" />
          {/* 玉石棋子 */}
          <circle cx="22" cy="73" r="6.5" fill="url(#stone-black)" />
          <circle cx="35" cy="73" r="6.5" fill="url(#stone-black)" />
          <circle cx="48" cy="73" r="6.5" fill="url(#stone-black)" />
          <circle cx="74" cy="60" r="6.5" fill="url(#stone-white)" stroke="#b8ab98" strokeWidth="0.8" />
          <circle cx="61" cy="73" r="6.5" fill="url(#stone-white)" stroke="#b8ab98" strokeWidth="0.8" />
          {/* 橘貓 */}
          <g transform="translate(48 34)"><g className="art-cat">
            <path d="M-16-4l2-15 10 9zM16-4l-2-15-10 9z" fill="#e99a52" />
            <path d="M-12-6l1-9 6 6zM12-6l-1-9-6 6z" fill="#f7c9a9" />
            <ellipse cx="0" cy="4" rx="18" ry="15" fill="#f0a65c" />
            <path d="M-4-9v5M0-10v6M4-9v5" stroke="#c8732d" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="-6.5" cy="3" r="2.4" fill="#2b2520" />
            <circle cx="6.5" cy="3" r="2.4" fill="#2b2520" />
            <circle cx="-5.8" cy="2.2" r="0.8" fill="#fff" />
            <circle cx="7.2" cy="2.2" r="0.8" fill="#fff" />
            <path d="M-2.5 8.5q2.5 2.5 5 0" stroke="#2b2520" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </g></g>
        </g>
      )}

      {game === 'connect4' && (
        <g>
          {/* 立體透明棋架與重力下墜棋子 */}
          <rect x="14" y="42" width="68" height="44" rx="9" fill="#2f5fa8" stroke="#1e437d" strokeWidth="2" />
          {[26, 41, 56, 71].map((cx) =>
            [54, 71].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="6.2" fill="#edf4ff" />),
          )}
          <circle cx="26" cy="71" r="5.6" fill="#ee5a52" />
          <circle cx="41" cy="71" r="5.6" fill="#f6c542" />
          <circle cx="56" cy="71" r="5.6" fill="#ee5a52" />
          <circle cx="41" cy="54" r="5.6" fill="#ee5a52" />
          <circle className="art-bounce" cx="56" cy="24" r="6.8" fill="#f6c542" stroke="#d49c1a" strokeWidth="1.5" />
          {/* 灰藍貓 */}
          <g transform="translate(32 28)"><g className="art-cat">
            <path d="M-13-2l1-13 9 7zM13-2l-1-13-9 7z" fill="#7e879c" />
            <ellipse cx="0" cy="4" rx="15" ry="13" fill="#929bb0" />
            <circle cx="-5.5" cy="3" r="2.2" fill="#23252b" />
            <circle cx="5.5" cy="3" r="2.2" fill="#23252b" />
            <circle cx="-4.9" cy="2.3" r="0.8" fill="#fff" />
            <circle cx="6.1" cy="2.3" r="0.8" fill="#fff" />
            <path d="M-2 7.5q2 2 4 0" stroke="#23252b" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </g></g>
        </g>
      )}

      {game === 'cattap' && (
        <g>
          {/* 夏日祭典暖光燈籠 */}
          <path d="M0 15q48 10 96 0" stroke="#ffd27d" strokeWidth="1.5" fill="none" opacity="0.8" />
          <ellipse cx="22" cy="20" rx="8" ry="10" fill="#ef473a" stroke="#ffd166" strokeWidth="1.2" />
          <ellipse cx="74" cy="20" rx="8" ry="10" fill="#f59e0b" stroke="#fff0b3" strokeWidth="1.2" />
          <line x1="22" y1="10" x2="22" y2="30" stroke="#ffd166" strokeWidth="0.9" opacity="0.6" />
          <line x1="74" y1="10" x2="74" y2="30" stroke="#fff0b3" strokeWidth="0.9" opacity="0.6" />
          {/* 木質攤台與洞口 */}
          <rect x="8" y="60" width="80" height="28" rx="9" fill="#a86432" stroke="#6c3b19" strokeWidth="1.5" />
          <ellipse cx="32" cy="70" rx="15" ry="7" fill="#512812" />
          <ellipse cx="68" cy="72" rx="13" ry="6" fill="#512812" />
          {/* 彈出祭典貓 */}
          <g transform="translate(32 54)"><g className="art-bounce">
            <path d="M-12-4l1-12 8 7zM12-4l-1-12-8 7z" fill="#f6c28b" />
            <ellipse cx="0" cy="4" rx="14" ry="13" fill="#f9cfa0" />
            <rect x="-12" y="-7" width="24" height="4.5" rx="2" fill="#e63946" />
            <circle cx="-5" cy="3" r="2.2" fill="#2b211b" />
            <circle cx="5" cy="3" r="2.2" fill="#2b211b" />
            <path d="M-2.5 8q2.5 2.5 5 0" stroke="#2b211b" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </g></g>
          {/* 黃金罐頭 */}
          <g transform="translate(68 60)">
            <ellipse cx="0" cy="4" rx="11" ry="6.5" fill="#fbbf24" stroke="#fff3c4" strokeWidth="1.4" />
            <rect x="-11" y="-2" width="22" height="7" fill="#f59e0b" />
            <ellipse cx="0" cy="-2" rx="11" ry="5" fill="#fde68a" stroke="#d97706" strokeWidth="1" />
            <path d="M-4-14l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fff7cc" />
          </g>
        </g>
      )}

      {game === 'pinball' && (
        <g>
          {/* 霓虹賽博彈球台軌道與蘑菇 */}
          <rect x="10" y="10" width="76" height="76" rx="16" fill="none" stroke="#00f0ff" strokeWidth="2" opacity="0.65" />
          <circle cx="28" cy="34" r="9" fill="#17204d" stroke="#ff3cac" strokeWidth="2.4" />
          <circle cx="68" cy="34" r="9" fill="#17204d" stroke="#00f0ff" strokeWidth="2.4" />
          <circle cx="48" cy="24" r="6" fill="#ffd93d" opacity="0.9" />
          {/* 雙發光擋板 */}
          <path d="M18 72l22 7" stroke="#00f0ff" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M78 72l-22 7" stroke="#ff3cac" strokeWidth="5.5" strokeLinecap="round" />
          {/* 發光彈球與軌跡 */}
          <path d="M32 54l16-14" stroke="#00f0ff" strokeWidth="3" strokeLinecap="round" opacity="0.45" />
          <circle className="art-bounce" cx="50" cy="48" r="6" fill="#fff" stroke="#00f0ff" strokeWidth="2.5" />
          {/* 黑貓剪影徽章 */}
          <g transform="translate(48 56)"><g className="art-cat">
            <path d="M-10-4l1-9 6 5zM10-4l-1-9-6 5z" fill="#2c2b3c" stroke="#c86bfa" strokeWidth="1" />
            <ellipse cx="0" cy="2" rx="11" ry="9" fill="#2c2b3c" stroke="#c86bfa" strokeWidth="1" />
            <circle cx="-4" cy="1" r="1.8" fill="#00f0ff" />
            <circle cx="4" cy="1" r="1.8" fill="#00f0ff" />
          </g></g>
        </g>
      )}

      {game === 'memory' && (
        <g>
          <rect x="12" y="48" width="22" height="30" rx="5" fill="#4f8562" stroke="#fff" strokeWidth="1.5" />
          <rect x="62" y="48" width="22" height="30" rx="5" fill="#fff" stroke="#4f8562" strokeWidth="1.8" />
          <text x="73" y="68" fontSize="14" textAnchor="middle">🐟</text>
          <g transform="translate(48 38)"><g className="art-cat">
            <path d="M-14-3l2-13 9 8zM14-3l-2-13-9 8z" fill="#d9c6b0" />
            <ellipse cx="0" cy="4" rx="16" ry="14" fill="#e5d5c2" />
            <circle cx="-6" cy="3" r="2.2" fill="#2b2a28" />
            <circle cx="6" cy="3" r="2.2" fill="#2b2a28" />
            <path d="M-2 8q2 2 4 0" stroke="#2b2a28" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </g></g>
        </g>
      )}

      {game === 'numrace' && (
        <g>
          <rect x="44" y="14" width="40" height="22" rx="7" fill="#fff8eb" stroke="#c6693a" strokeWidth="1.6" />
          <text x="64" y="29" fontSize="13" fontWeight="800" fill="#b8513c" textAnchor="middle">7×8</text>
          <g transform="translate(38 56)"><g className="art-cat">
            <path d="M-14-4l2-13 9 8zM14-4l-2-13-9 8z" fill="#ede7df" />
            <ellipse cx="0" cy="4" rx="16" ry="14" fill="#f7f3ee" stroke="#d5cabd" strokeWidth="1" />
            <circle cx="-6" cy="3" r="4.5" fill="none" stroke="#5b4f45" strokeWidth="1.4" />
            <circle cx="6" cy="3" r="4.5" fill="none" stroke="#5b4f45" strokeWidth="1.4" />
            <line x1="-1.5" y1="3" x2="1.5" y2="3" stroke="#5b4f45" strokeWidth="1.4" />
            <circle cx="-6" cy="3" r="1.8" fill="#2b2a28" />
            <circle cx="6" cy="3" r="1.8" fill="#2b2a28" />
          </g></g>
        </g>
      )}

      {game === 'draw' && (
        <g>
          <rect x="14" y="54" width="68" height="28" rx="6" fill="#fff" stroke="#d99cb4" strokeWidth="1.5" />
          <path d="M22 72c10-12 18 4 28-6s16 4 22-4" stroke="#8a6bb8" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M68 38l14-14 4 4-14 14-6 2z" fill="#c2607e" />
          <g transform="translate(42 36)"><g className="art-cat">
            <path d="M-14-3l2-13 9 8zM14-3l-2-13-9 8z" fill="#f0a35e" />
            <ellipse cx="0" cy="4" rx="16" ry="14" fill="#f5b374" />
            <circle cx="-5.5" cy="3" r="2.2" fill="#2b2a28" />
            <circle cx="5.5" cy="3" r="2.2" fill="#2b2a28" />
            <path d="M-2 8q2 2 4 0" stroke="#2b2a28" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </g></g>
        </g>
      )}
    </svg>
  )
}

const COLORS = ['#e2725b', '#5f9471', '#c2607e', '#8a6bb8', '#f6c542', '#38bdf8', '#ff4d9e']

/** 勝利灑花演出：純 CSS 動畫，3 秒後自動清除。 */
export function Confetti() {
  const [bits] = useState(() =>
    Array.from({ length: 56 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.55,
      dur: 1.7 + Math.random() * 1.25,
      color: COLORS[i % COLORS.length],
      rot: Math.random() * 360,
      round: i % 3 === 0,
    })),
  )
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i
          key={i}
          className={b.round ? 'dot' : ''}
          style={{
            left: `${b.left}%`,
            background: b.color,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.dur}s`,
            rotate: `${b.rot}deg`,
          }}
        />
      ))}
    </div>
  )
}
