export function BrandLogo({
  inverted = false,
  size = 'md',
  showTagline = false,
}: {
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}) {
  const iconDim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-12 h-12' : 'w-10 h-10';
  const titleSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className={`${iconDim} rounded-xl flex items-center justify-center shrink-0 shadow-sm ${
          inverted
            ? 'bg-white/15 border border-white/25 backdrop-blur-sm'
            : 'bg-brand-gradient shadow-blue-600/20'
        }`}
      >
        <svg viewBox="0 0 40 40" className="w-6 h-6" fill="none" aria-hidden="true">
          {/* Stylized microphone & speech wave crest */}
          <rect x="16" y="7" width="8" height="14" rx="4" fill="#FFFFFF" />
          <path
            d="M11.5 17.5C11.5 22.1944 15.3056 26 20 26C24.6944 26 28.5 22.1944 28.5 17.5"
            stroke="#93C5FD"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M20 26V32M15.5 32H24.5"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Soundwave accents */}
          <path
            d="M7 14V20M33 14V20"
            stroke="#BAE6FD"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="leading-tight">
        <div
          className={`font-display font-extrabold tracking-tight ${titleSize} ${
            inverted ? 'text-white' : 'text-slate-900'
          }`}
        >
          BIDANG-<span className={inverted ? 'text-sky-300' : 'text-blue-600'}>DILA</span>
        </div>
        {showTagline && (
          <div
            className={`text-xs font-medium mt-0.5 ${
              inverted ? 'text-blue-100' : 'text-slate-500'
            }`}
          >
            Husay sa Pagsasalita, Lakas sa Pagpapahayag.
          </div>
        )}
      </div>
    </div>
  );
}
