/**
 * The home hero's drawing: a messy slide (mixed fonts and colours, crooked boxes, a stretched
 * picture) and the same slide cleaned up. CSS-only motion (globals.css `hero-*`), off under
 * reduced motion, where both slides are shown as they are.
 */
export function HeroArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 150"
      role="img"
      aria-label="A messy slide turned into a clean, consistent slide"
      data-testid="hero-art"
      className={className}
    >
      {/* before */}
      <g transform="rotate(-3 78 70)">
        <rect
          x="6"
          y="22"
          width="144"
          height="92"
          rx="8"
          className="fill-surface stroke-line"
          strokeWidth="1.5"
        />
        <g className="hero-wobble">
          <rect
            x="22"
            y="32"
            width="74"
            height="10"
            rx="2"
            fill="#f43f5e"
            transform="rotate(4 59 37)"
          />
        </g>
        <rect x="16" y="52" width="96" height="5" rx="2" fill="#94a3b8" />
        <rect x="27" y="62" width="58" height="8" rx="2" fill="#f59e0b" />
        <rect x="12" y="75" width="82" height="4" rx="2" fill="#10b981" />
        <rect x="20" y="85" width="104" height="5" rx="2" fill="#a855f7" opacity="0.7" />
        <g className="hero-wobble">
          <rect x="98" y="60" width="46" height="16" rx="2" fill="#38bdf8" opacity="0.45" />
          <ellipse cx="121" cy="68" rx="20" ry="5" fill="#0ea5e9" opacity="0.6" />
        </g>
        <rect x="60" y="98" width="100" height="5" rx="2" fill="#94a3b8" opacity="0.8" />
      </g>
      <text x="78" y="138" textAnchor="middle" className="fill-muted text-[11px] font-medium">
        Before
      </text>

      {/* arrow with a sparkle */}
      <path
        d="M160 70h30m-8-7 8 7-8 7"
        fill="none"
        className="stroke-brand"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="hero-spark fill-brand"
        d="M175 38l2.6 6.4L184 47l-6.4 2.6L175 56l-2.6-6.4L166 47l6.4-2.6z"
      />

      {/* after */}
      <rect
        x="202"
        y="18"
        width="152"
        height="98"
        rx="8"
        className="fill-surface stroke-brand"
        strokeWidth="2"
      />
      <rect x="216" y="32" width="86" height="9" rx="2" className="hero-grow fill-brand" />
      {[0, 1, 2].map((i) => (
        <g key={i} className={`hero-grow hero-grow-${i + 2}`}>
          <circle cx="219" cy={57 + i * 14} r="2.4" className="fill-brand" />
          <rect
            x="226"
            y={55 + i * 14}
            width={[62, 54, 58][i]}
            height="4.5"
            rx="2"
            className="fill-muted"
            opacity="0.55"
          />
        </g>
      ))}
      <g className="hero-grow hero-grow-4">
        <rect x="298" y="52" width="42" height="42" rx="4" className="fill-brand-soft" />
        <path d="M302 88l11-14 8 9 6-6 10 11z" className="fill-brand" opacity="0.6" />
        <circle cx="330" cy="62" r="4" className="fill-brand" opacity="0.6" />
      </g>
      <rect x="216" y="102" width="40" height="3" rx="1.5" className="fill-muted" opacity="0.35" />
      <text x="278" y="138" textAnchor="middle" className="fill-ink text-[11px] font-semibold">
        After
      </text>
    </svg>
  );
}
