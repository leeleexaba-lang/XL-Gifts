interface MonogramPreviewProps {
  primaryText: string;
  secondaryText?: string;
  dateText?: string;
  threadHex: string;
  threadName: string;
  fabricHex: string;
  fabricTone?: 'dark' | 'light' | 'neutral';
  styleVariant?: 'laurel' | 'classic' | 'script' | 'minimal' | 'none';
  placement?: string;
}

export function MonogramPreview({
  primaryText,
  secondaryText,
  dateText,
  threadHex,
  threadName,
  fabricHex,
  fabricTone = 'light',
  styleVariant = 'laurel',
  placement,
}: MonogramPreviewProps) {
  const displayPrimary = primaryText.trim() || 'T.M.';
  const displaySecondary = secondaryText?.trim();
  const displayDate = dateText?.trim();

  // Keep subtle readability ring if customer picks ivory thread on ivory fabric
  const lowContrast =
    (fabricTone === 'light' && threadHex.toUpperCase() === '#F4F1EA') ||
    (fabricTone === 'dark' && (threadHex.toUpperCase() === '#17233C' || threadHex.toUpperCase() === '#10192C'));

  const bgSurface = fabricTone === 'dark' ? '#17233C' : fabricTone === 'neutral' ? '#5E7866' : '#F3F0EA';
  const subtleWeave =
    fabricTone === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(23,35,60,0.04)';
  const captionColor = fabricTone === 'light' ? 'text-[#17233C]/70' : 'text-white/75';

  return (
    <div
      className="relative w-full aspect-[4/3] overflow-hidden flex flex-col items-center justify-center p-8 border border-[#E5E7EB]"
      style={{
        backgroundColor: fabricHex || bgSurface,
        backgroundImage: `repeating-linear-gradient(0deg, ${subtleWeave} 0px, ${subtleWeave} 1px, transparent 1px, transparent 6px), repeating-linear-gradient(90deg, ${subtleWeave} 0px, ${subtleWeave} 1px, transparent 1px, transparent 6px)`,
      }}
    >
      <div className="relative flex flex-col items-center justify-center text-center max-w-[82%]">
        {styleVariant === 'laurel' && (
          <svg
            viewBox="0 0 220 150"
            className="w-56 h-38 mb-1"
            aria-hidden="true"
          >
            {/* Delicate stitched laurel wreath */}
            <path
              d="M72 126 C40 105, 36 52, 74 28"
              fill="none"
              stroke={threadHex}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M148 126 C180 105, 184 52, 146 28"
              fill="none"
              stroke={threadHex}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {[36, 54, 72, 90, 108].map((y, idx) => {
              const offset = idx === 2 ? 0 : idx === 1 || idx === 3 ? 6 : 16;
              return (
                <g key={y} stroke={threadHex} strokeWidth="1.3" fill={threadHex} fillOpacity="0.25">
                  <ellipse cx={45 + offset} cy={y} rx="5" ry="2.2" transform={`rotate(-35 ${45 + offset} ${y})`} />
                  <ellipse cx={175 - offset} cy={y} rx="5" ry="2.2" transform={`rotate(35 ${175 - offset} ${y})`} />
                </g>
              );
            })}
            <line x1="92" y1="130" x2="128" y2="130" stroke={threadHex} strokeWidth="1.4" />
            <text
              x="110"
              y={displaySecondary ? '72' : '82'}
              textAnchor="middle"
              fill={threadHex}
              fontFamily="Georgia, serif"
              fontSize={displayPrimary.length > 8 ? '17' : '26'}
              letterSpacing="2"
              stroke={lowContrast ? 'rgba(23,35,60,0.35)' : 'none'}
              strokeWidth={lowContrast ? '0.6' : '0'}
            >
              {displayPrimary}
            </text>
            {displaySecondary && (
              <text
                x="110"
                y="98"
                textAnchor="middle"
                fill={threadHex}
                fontFamily="Georgia, serif"
                fontSize={displaySecondary.length > 8 ? '14' : '18'}
                letterSpacing="1.6"
                opacity="0.92"
              >
                &amp; {displaySecondary}
              </text>
            )}
          </svg>
        )}

        {styleVariant !== 'laurel' && (
          <div
            className="px-6 py-4"
            style={{
              borderTop: styleVariant === 'classic' ? `1px solid ${threadHex}` : undefined,
              borderBottom: styleVariant === 'classic' ? `1px solid ${threadHex}` : undefined,
            }}
          >
            <p
              className="leading-tight break-words"
              style={{
                color: threadHex,
                fontFamily:
                  styleVariant === 'script'
                    ? 'Georgia, "Times New Roman", serif'
                    : '"Plus Jakarta Sans", sans-serif',
                fontStyle: styleVariant === 'script' ? 'italic' : 'normal',
                fontWeight: styleVariant === 'minimal' ? 500 : 400,
                fontSize: displayPrimary.length > 12 ? '1.65rem' : '2.25rem',
                letterSpacing: styleVariant === 'script' ? '0.02em' : '0.12em',
                textShadow: lowContrast ? '0 0 2px rgba(23,35,60,0.45)' : '0 1px 1px rgba(0,0,0,0.12)',
              }}
            >
              {displayPrimary}
            </p>
            {displaySecondary && (
              <p
                className="mt-1.5 text-lg tracking-widest"
                style={{
                  color: threadHex,
                  fontFamily:
                    styleVariant === 'script'
                      ? 'Georgia, serif'
                      : '"Plus Jakarta Sans", sans-serif',
                  fontStyle: styleVariant === 'script' ? 'italic' : 'normal',
                }}
              >
                &amp; {displaySecondary}
              </p>
            )}
          </div>
        )}

        {displayDate && (
          <p
            className="mt-1 text-xs font-mono tracking-[0.22em]"
            style={{ color: threadHex }}
          >
            {displayDate}
          </p>
        )}
      </div>

      <div
        className={`absolute bottom-3 left-4 right-4 flex items-center justify-between text-[11px] ${captionColor}`}
      >
        <span>Indicative embroidery preview · {threadName} thread</span>
        {placement && <span className="hidden sm:inline truncate max-w-[45%]">{placement}</span>}
      </div>

      {lowContrast && (
        <div className="absolute top-3 left-4 right-4 text-center text-[11px] bg-white/90 text-[#17233C] px-3 py-1 border border-[#E5E7EB]">
          Tone-on-tone selection: subtle low-contrast stitch finish.
        </div>
      )}
    </div>
  );
}
