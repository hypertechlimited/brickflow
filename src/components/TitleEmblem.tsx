export function TitleEmblem() {
  return (
    <div className="flex flex-col items-start gap-2 select-none">
      <svg
        viewBox="0 0 520 112"
        className="w-[min(460px,82vw)] h-auto overflow-visible"
        role="img"
        aria-label="Prism Break"
      >
        <defs>
          <filter id="pb-shadow" x="-10%" y="-10%" width="120%" height="140%">
            <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#000000" floodOpacity="0.82" />
          </filter>
        </defs>
        <g filter="url(#pb-shadow)">
          {/* Crystalline prism emblem */}
          <polygon
            points="44,10 82,34 82,78 44,102 6,78 6,34"
            fill="#0a1628"
            stroke="#22d3ee"
            strokeWidth="3"
          />
          <polygon points="44,10 82,34 44,58 6,34" fill="#06b6d4" fillOpacity="0.28" />
          <polygon points="44,58 82,34 82,78 44,102" fill="#f43f5e" fillOpacity="0.28" />
          <polygon points="44,24 66,44 44,88 22,44" fill="#e0f2fe" stroke="#22d3ee" strokeWidth="1.5" />
          <line x1="44" y1="24" x2="44" y2="88" stroke="#0891b2" strokeWidth="2" />

          {/* Wordmark */}
          <text
            x="104"
            y="58"
            fontFamily="'Chakra Petch', system-ui, sans-serif"
            fontWeight="700"
            fontSize="58"
            letterSpacing="4"
            fill="#f8fafc"
            stroke="#04101a"
            strokeWidth="6"
            paintOrder="stroke fill"
          >
            PRISM
          </text>
          <text
            x="106"
            y="102"
            fontFamily="'Chakra Petch', system-ui, sans-serif"
            fontWeight="700"
            fontSize="44"
            letterSpacing="11"
            fill="#22d3ee"
            stroke="#04101a"
            strokeWidth="5"
            paintOrder="stroke fill"
          >
            BREAK
          </text>
          {/* Crisp angular accent rule */}
          <polygon points="336,84 492,84 480,92 324,92" fill="#f43f5e" />
        </g>
      </svg>
    </div>
  );
}
