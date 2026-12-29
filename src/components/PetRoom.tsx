import './PetRoom.css'

/** Fixed sprite canvas anchors the paws, food and forehead across all eight images. */
export function PetRoom({ src, sick, eating, happy, snack, pat, onLockedSnack, onLockedPat }: {
  src: string
  sick: boolean
  eating: boolean
  happy: boolean
  snack?: () => void
  pat?: () => void
  onLockedSnack?: () => void
  onLockedPat?: () => void
}) {
  return (
    <div className={`pet-stage${sick ? ' sick' : ''}`}>
      <svg className="pet-room" viewBox="0 0 360 242" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#fff9e9" d="M0 164h360v10H0z"/>
        <path fill="#e9bd95" d="M0 174h360v68H0z"/>
        <path stroke="#c3916d" opacity=".52" d="M0 175h360M0 191h360M0 214h360M67 175l-10 16m240 0 12 23m-180 0-8 28"/>
        <path fill="#fff9ce" opacity=".4" d="M14 96h76l152 146H85z"/>
        <ellipse cx="185" cy="210" rx="144" ry="27" fill="#ad7158" opacity=".44"/>
        <ellipse cx="183" cy="207" rx="144" ry="27" fill="#d98271" stroke="#b66856" strokeWidth="2"/>
        <ellipse cx="183" cy="207" rx="136" ry="22" fill="#f5aa8c" stroke="#ffebbc" strokeWidth="2" strokeDasharray="5 4"/>
      </svg>
      <svg className="pet-window" width="102" height="200" viewBox="0 0 102 200" aria-hidden="true">
        <g stroke="#d9ae87" strokeWidth="2">
          <rect x="14" y="17" width="78" height="91" rx="9" fill="#fff9e9"/>
          <rect x="20" y="23" width="66" height="77" rx="5" fill="#b9dede"/>
          <circle cx="68" cy="42" r="10" fill="#ffedac" stroke="none"/>
          <path fill="white" stroke="none" d="M21 58q6-14 16-7 12-2 14 7zm36 24q3-10 11-8 6-11 17-4v12z"/>
          <path stroke="#fff9e9" strokeWidth="5" d="M53 22v80M20 62h66"/>
          <rect x="9" y="102" width="88" height="9" rx="3" fill="#f5d2a9"/>
        </g>
        <ellipse cx="48" cy="188" rx="29" ry="5" fill="#ac7258" opacity=".34"/>
        <g stroke="#63805d" strokeWidth="2" fill="#a3bd82">
          <path d="M42 164q-26-4-28-28 24 3 28 28zm0-1q-9-30 7-42 11 21-7 42z"/>
          <path fill="#80a878" d="M43 165q8-31 30-26-4 22-30 26z"/>
        </g>
        <path stroke="#ac6a52" strokeWidth="2" fill="#db8966" d="M24 160h38l-5 25q-14 4-28 0z"/>
        <rect x="21" y="157" width="44" height="8" rx="3" stroke="#ac6a52" strokeWidth="2" fill="#ffb794"/>
      </svg>
      <svg className="pet-stars" width="104" height="84" viewBox="256 0 104 84" aria-hidden="true">
        <g stroke="#af7954" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M275 0v31m37-31v58m26-58v23" strokeDasharray="3 2"/>
          {[ [275,33], [312,60], [338,25] ].map(([x,y]) =>
            <path key={x} transform={`translate(${x} ${y})`} fill="#ffce68" d="M0-10l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>
          )}
        </g>
      </svg>
      <div className={`pet-actor${eating ? ' eating' : ''}`}>
        <button className={`pet-touch${pat ? '' : ' locked'}`} aria-label="摸摸貓頭" onClick={pat ?? onLockedPat}>
          <img key={src} src={src} alt="" width="192" height="192" />
        </button>
        {happy && <span className="pet-hearts" aria-hidden="true">
          {[0,1,2,3,4].map(i => <svg key={i} viewBox="0 0 24 23">
            <path fill="currentColor" stroke="#992f4e" strokeWidth="1.6" d="M12 21C10 19 1 13 1 7a6 6 0 0 1 11-3A6 6 0 0 1 23 7c0 6-9 12-11 14Z"/>
            <path stroke="white" strokeWidth="2.6" strokeLinecap="round" d="M5 8q0-2 2-2"/>
          </svg>)}
        </span>}
        <button className={`pet-dish${snack ? '' : ' locked'}`} onClick={snack ?? onLockedSnack} aria-label="放小食入碗">
          <svg viewBox="0 0 84 50" aria-hidden="true">
            <ellipse cx="44" cy="42" rx="39" ry="6" fill="#773e30" opacity=".38"/>
            <path stroke="#613e37" strokeWidth="2.5" fill="#df715a" d="M12 14h60l7 23q-2 8-37 8T5 37z"/>
            <path fill="#b55143" d="M7 37q55 9 64-21l6 21q-21 14-70 0"/>
            <ellipse cx="42" cy="14" rx="32" ry="10" fill="#ffe8bd" stroke="#613e37" strokeWidth="2.5"/>
            <ellipse cx="42" cy="14" rx="26" ry="6" fill="#9a5038"/>
            {eating && [25,51,34,59,43,30,48].map((x,i) =>
              <circle key={x} cx={x} cy={i < 5 ? 14 : 9} r="4" stroke="#713a20" strokeWidth="1.6" fill="#ffc362" style={{ animationDelay: i * 65 + 'ms' }}/>
            )}
            <path stroke="#fff5ce" strokeWidth="3" strokeLinecap="round" d="M16 26l-2 6"/>
            <path fill="#fff1cd" d="M42 39q-11-7-5-10 3-1 5 2 2-3 5-2 6 3-5 10"/>
          </svg>
        </button>
      </div>
    </div>
  )
}
